#!/usr/bin/env bun
/**
 * Self-check: admin order-item transfer edge cases.
 *
 * Asserts, against a SCRATCH postgres database (never prod), that the
 * transfer refuses/accepts exactly what checkout would:
 *   1.  Same-target and invalid-collection targets are refused.
 *   2.  Draft / archived (ended travel) targets are refused.
 *   3.  A doc-level soldOut target without any free date is refused.
 *   4.  A doc-level soldOut target with a free row accepts a transfer:
 *       auto-pick skips full rows, chosen dates work, rows decrement.
 *   5.  Insufficient spots on the chosen date refuses WITHOUT mutating
 *       any counter; an exact-fit transfer empties the row and re-sells
 *       the doc as soldOut.
 *   6.  Early-bird: allocation split across the EB boundary, expired EB
 *       deadlines price regular, EB give-back restores the source row.
 *   7.  Source-side release restores the row the item was booked on.
 *   8.  Unpaid (pending) orders swap items without touching counters.
 *   9.  Concurrent transfer / inventory locks produce clear errors.
 *  10.  Destinations: doc-level decrement + availableSpots mirror +
 *       bookingStatus transitions; source restore.
 *
 * Scratch DB setup (schema copied from a read-only prod dump):
 *   docker run -d --name sons-scratch-pg -e POSTGRES_PASSWORD=scratch \
 *     -e POSTGRES_DB=sonsofmountains -p 55432:5432 postgres:16-alpine
 *   ssh sons "docker exec sons-of-mountains-postgres-1 pg_dump -U postgres --schema-only sonsofmountains" \
 *     | docker exec -i sons-scratch-pg psql -U postgres -d sonsofmountains -v ON_ERROR_STOP=1
 *   docker run -d --name sons-scratch-redis -p 55433:6379 redis:7-alpine
 *
 * Run:
 *   DATABASE_URI=postgres://postgres:scratch@localhost:55432/sonsofmountains \
 *   REDIS_URL=redis://localhost:55433 RESEND_API_KEY=re_dummy \
 *     bun scripts/self-check-transfer-edge-cases.ts
 */
import 'dotenv/config'
import { Client } from 'pg'

let failures = 0
function assert(cond: boolean, label: string, detail?: unknown) {
  if (cond) console.log(`  ok: ${label}`)
  else {
    failures++
    console.error(`FAIL: ${label}`, detail ?? '')
  }
}

const DB_TAG = `transfer-edge-${Date.now()}`
const MAIN = '2027-07-01T12:00:00.000Z'
const ROW_A = '2027-08-15T12:00:00.000Z'
const ROW_B = '2027-10-20T12:00:00.000Z'

async function main() {
  const { getPayload } = await import('payload')
  const { default: config } = await import('../src/payload/payload.config')
  const payload = await getPayload({ config })
  const { transferOrderItem } = await import('../src/lib/order-transfer')
  const { claimIdempotencyKey, releaseIdempotencyKey } = await import('../src/lib/security/rate-limit')

  async function makePaidOrder(item: Record<string, unknown>): Promise<any> {
    const order = await payload.create({
      collection: 'orders',
      data: {
        status: 'pending', email: `${DB_TAG}@t.test`, firstName: 'T', lastName: 'R', phone: '1',
        currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
        items: [item] as any,
      } as any,
      overrideAccess: true,
    }) as any
    const raw = new Client({ connectionString: process.env.DATABASE_URI })
    await raw.connect()
    await raw.query('UPDATE orders SET status = \'paid\', spots_decremented_at = now() WHERE id = $1', [order.id])
    await raw.end()
    return order
  }

  async function makeTrip(data: Record<string, unknown>): Promise<any> {
    try {
      return await payload.create({
        collection: 'trips',
        data: {
          price: 100,
          spotsTotal: 12,
          spotsAvailable: 12,
          status: 'active',
          ...data,
          title: `Edge ${DB_TAG} ${data.slug as string}`,
          slug: `${DB_TAG}-${data.slug as string}`,
        } as any,
        overrideAccess: true,
      }) as any
    } catch (e: any) {
      console.error('makeTrip failed for', data.slug, JSON.stringify(e?.data ?? e, null, 1).slice(0, 600))
      throw e
    }
  }

  async function paidTransfer(orderId: number | string, target: unknown, date?: string | null) {
    return await payload.update({
      collection: 'orders', id: orderId as any, overrideAccess: true,
      data: { transferItemTo: target as any, ...(date ? { transferItemToStartDate: date } : {}) },
    })
  }

  async function tripRow(tripId: any, rowId: string) {
    const doc = await payload.findByID({ collection: 'trips', id: tripId, overrideAccess: true }) as any
    return doc.departureDates.find((r: any) => r.id === rowId)
  }

  // --- 1. Same target refused.
  const sameTrip = await makeTrip({ slug: 'same', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z' })
  const o1 = await makePaidOrder({ itemType: 'trip', trip: sameTrip.id, quantity: 1, participantCount: 1, startDate: MAIN })
  let err: Error | null = null
  try { await paidTransfer(o1.id, { relationTo: 'trips', value: sameTrip.id }) } catch (e) { err = e as Error }
  assert(err?.message.includes('already the item'), '1. same target refused', err?.message)

  // --- 2. Invalid collection refused.
  err = null
  try { await paidTransfer(o1.id, { relationTo: 'products', value: '00000000-0000-0000-0000-000000000000' }) } catch (e) { err = e as Error }
  assert(err?.message.includes('trip, program, or destination'), '2. non-transferable collection refused', err?.message)

  // --- 3. Draft target refused.
  const draftTrip = await makeTrip({ slug: 'draft', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', status: 'draft' })
  err = null
  try { await paidTransfer(o1.id, { relationTo: 'trips', value: draftTrip.id }) } catch (e) { err = e as Error }
  assert(err?.message.includes('draft'), '3. draft target refused', err?.message)

  // --- 4. Archived (ended travel) target refused.
  const archivedTrip = await makeTrip({ slug: 'archived', startDate: '2026-06-01T00:00:00.000Z', endDate: '2026-06-05T00:00:00.000Z', status: 'archived' })
  err = null
  try { await paidTransfer(o1.id, { relationTo: 'trips', value: archivedTrip.id }) } catch (e) { err = e as Error }
  assert(err?.message.includes('archived'), '4. archived target refused', err?.message)

  // --- 5. SoldOut target without any free date refused.
  const soldOutNoRows = await makeTrip({ slug: 'soldout-norows', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 0, status: 'soldOut' })
  err = null
  try { await paidTransfer(o1.id, { relationTo: 'trips', value: soldOutNoRows.id }) } catch (e) { err = e as Error }
  assert(err?.message.includes('Not enough spots remain'), '5. soldOut target, no free date, refused', err?.message)

  // --- 6. SoldOut target with rows: auto-pick skips the full first-upcoming
  // row and books the next one with spots; doc stays soldOut-capable.
  const soldOutRows = await makeTrip({
    slug: 'soldout-rows', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 0, status: 'soldOut',
    departureDates: [
      { startDate: ROW_A, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 0 },
      { startDate: ROW_B, endDate: '2027-10-24T00:00:00.000Z', spotsRemaining: 3 },
    ],
  }) as any
  const o6 = await makePaidOrder({ itemType: 'trip', trip: soldOutNoRows.id, quantity: 1, participantCount: 1, startDate: MAIN })
  await paidTransfer(o6.id, { relationTo: 'trips', value: soldOutRows.id })
  const after6 = await payload.findByID({ collection: 'orders', id: o6.id, overrideAccess: true }) as any
  assert(new Date(after6.items[0].startDate).getTime() === new Date(ROW_B).getTime(), '6. auto-pick skips full row, books the next with spots', after6.items[0]?.startDate)
  const rowB6 = await tripRow(soldOutRows.id, soldOutRows.departureDates[1].id)
  assert(rowB6.spotsRemaining === 2, '6. target row decremented (3→2)', rowB6)
  const doc6 = await payload.findByID({ collection: 'trips', id: soldOutRows.id, overrideAccess: true }) as any
  assert(doc6.status === 'active', '6. doc flips soldOut→active (total > 0)', doc6.status)

  // --- 7. Insufficient spots on chosen date: refused, nothing mutated.
  // (Uses ROW_A, emptied by case 6, so qty 2 cannot fit.)
  const source7 = await makeTrip({ slug: 'src7', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 11 })
  const o7 = await makePaidOrder({ itemType: 'trip', trip: source7.id, quantity: 2, participantCount: 2, startDate: MAIN })
  err = null
  try {
    await paidTransfer(o7.id, { relationTo: 'trips', value: soldOutRows.id }, ROW_A)
  } catch (e) { err = e as Error }
  assert(err?.message.includes('Not enough spots remain') && err.message.includes(ROW_A.slice(0, 10)), '7. insufficient spots refused, error names the date', err?.message)
  const rowA7 = await tripRow(soldOutRows.id, soldOutRows.departureDates[0].id)
  assert(rowA7.spotsRemaining === 0, '7. refused transfer mutated nothing (row unchanged)', rowA7)
  const src7 = await payload.findByID({ collection: 'trips', id: source7.id, overrideAccess: true }) as any
  assert(src7.spotsAvailable === 11, '7. refused transfer left the source untouched', src7.spotsAvailable)

  // --- 8. Exact fit: qty 2 into a row with exactly 2 empties the row and the
  // doc goes back to soldOut (total 0).
  const exactTarget = await makeTrip({
    slug: 'exact', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 0, status: 'soldOut',
    departureDates: [{ startDate: ROW_A, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 2 }],
  }) as any
  const o8 = await makePaidOrder({ itemType: 'trip', trip: source7.id, quantity: 2, participantCount: 2, startDate: MAIN })
  await paidTransfer(o8.id, { relationTo: 'trips', value: exactTarget.id }, ROW_A)
  const rowA8 = await tripRow(exactTarget.id, exactTarget.departureDates[0].id)
  assert(rowA8.spotsRemaining === 0, '8. exact fit: row emptied (2→0)', rowA8)
  const doc8 = await payload.findByID({ collection: 'trips', id: exactTarget.id, overrideAccess: true }) as any
  assert(doc8.status === 'soldOut', '8. exact fit: doc re-soldOut (total 0)', doc8.status)

  // --- 9. Early-bird split across the EB boundary: qty 2, row EB remaining 1.
  const ebTarget = await makeTrip({
    slug: 'eb-split', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 12, spotsTotal: 12,
    earlyBirdPrice: 60, earlyBirdUntil: '2027-06-01T00:00:00.000Z',
    departureDates: [{
      startDate: ROW_A, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 5,
      earlyBirdSpotsRemaining: 1, earlyBirdUntil: '2027-08-01T00:00:00.000Z',
    }],
  }) as any
  const o9 = await makePaidOrder({ itemType: 'trip', trip: source7.id, quantity: 2, participantCount: 2, startDate: MAIN })
  await paidTransfer(o9.id, { relationTo: 'trips', value: ebTarget.id }, ROW_A)
  const after9 = await payload.findByID({ collection: 'orders', id: o9.id, overrideAccess: true }) as any
  const item9 = after9.items[0]
  assert(item9.earlyBirdCount === 1 && item9.regularCount === 1, '9. EB split: 1 early-bird + 1 regular', { eb: item9.earlyBirdCount, reg: item9.regularCount })
  assert(item9.earlyBirdPrice === 60 && item9.regularPrice === 100, '9. EB split prices (60/100)', { eb: item9.earlyBirdPrice, reg: item9.regularPrice })
  const rowA9 = await tripRow(ebTarget.id, ebTarget.departureDates[0].id)
  assert(rowA9.spotsRemaining === 3 && rowA9.earlyBirdSpotsRemaining === 0, '9. target row spots 5→3, EB 1→0', rowA9)

  // --- 10. Expired EB deadline on the chosen date prices regular only.
  const ebExpired = await makeTrip({
    slug: 'eb-expired', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 12, spotsTotal: 12,
    earlyBirdPrice: 60, earlyBirdUntil: '2020-01-01T00:00:00.000Z',
  }) as any
  const o10 = await makePaidOrder({ itemType: 'trip', trip: source7.id, quantity: 1, participantCount: 1, startDate: MAIN })
  await paidTransfer(o10.id, { relationTo: 'trips', value: ebExpired.id })
  const after10 = await payload.findByID({ collection: 'orders', id: o10.id, overrideAccess: true }) as any
  assert(after10.items[0].earlyBirdCount === 0 && after10.items[0].regularCount === 1 && after10.items[0].regularPrice === 100, '10. expired EB prices regular', after10.items[0])

  // --- 11. Source release restores the ROW the item was on, including EB.
  const rowSource = await makeTrip({
    slug: 'row-src', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 12, spotsTotal: 12,
    departureDates: [{
      startDate: ROW_A, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 4,
      earlyBirdSpotsRemaining: 0, earlyBirdUntil: '2027-08-01T00:00:00.000Z',
    }],
  }) as any
  const o11 = await makePaidOrder({ itemType: 'trip', trip: rowSource.id, quantity: 1, participantCount: 1, startDate: ROW_A, earlyBirdCount: 1, earlyBirdPrice: 60, regularCount: 0, regularPrice: 100 })
  await paidTransfer(o11.id, { relationTo: 'trips', value: ebExpired.id })
  const rowSrc11 = await tripRow(rowSource.id, rowSource.departureDates[0].id)
  assert(rowSrc11.spotsRemaining === 5, '11. source row restored (4→5)', rowSrc11)
  assert(rowSrc11.earlyBirdSpotsRemaining === 1, '11. source row EB restored (0→1)', rowSrc11)
  const doc11 = await payload.findByID({ collection: 'trips', id: rowSource.id, overrideAccess: true }) as any
  assert(doc11.spotsAvailable === 12, '11. source doc-level untouched by row release', doc11.spotsAvailable)

  // --- 12. Unpaid order: items swap, counters do not move.
  const unpaidSrc = await makeTrip({ slug: 'unpaid-src', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 10 })
  const unpaidTgt = await makeTrip({ slug: 'unpaid-tgt', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 7 })
  const o12 = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-unpaid@t.test`, firstName: 'T', lastName: 'R', phone: '1',
      currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: unpaidSrc.id, quantity: 1, participantCount: 1, startDate: MAIN }],
    } as any,
    overrideAccess: true,
  }) as any
  await paidTransfer(o12.id, { relationTo: 'trips', value: unpaidTgt.id })
  const after12 = await payload.findByID({ collection: 'orders', id: o12.id, overrideAccess: true }) as any
  assert((after12.items[0].trip?.id ?? after12.items[0].trip) === unpaidTgt.id, '12. unpaid order: item swapped', after12.items[0]?.trip)
  const src12 = await payload.findByID({ collection: 'trips', id: unpaidSrc.id, overrideAccess: true }) as any
  const tgt12 = await payload.findByID({ collection: 'trips', id: unpaidTgt.id, overrideAccess: true }) as any
  assert(src12.spotsAvailable === 10 && tgt12.spotsAvailable === 7, '12. unpaid order: no counter movement', { src: src12.spotsAvailable, tgt: tgt12.spotsAvailable })
  assert(typeof after12.transferNote === 'string' && after12.transferNote.includes('Transferred'), '12. unpaid order: transferNote written', after12.transferNote)

  // --- 13. Concurrency locks produce clear errors.
  const lockTrip = await makeTrip({ slug: 'lock-tgt', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 5 })
  const o13 = await makePaidOrder({ itemType: 'trip', trip: source7.id, quantity: 1, participantCount: 1, startDate: MAIN })
  const token = await claimIdempotencyKey(`order-transfer:${o13.id}`, 60)
  assert(!!token, '13. lock claimed for the test', token)
  err = null
  try { await paidTransfer(o13.id, { relationTo: 'trips', value: lockTrip.id }) } catch (e) { err = e as Error }
  assert(err?.message.includes('already in progress'), '13. concurrent transfer refused with clear error', err?.message)
  await releaseIdempotencyKey(`order-transfer:${o13.id}`, token as string)
  const invToken = await claimIdempotencyKey('inventory-decrement:global', 60)
  err = null
  try { await paidTransfer(o13.id, { relationTo: 'trips', value: lockTrip.id }) } catch (e) { err = e as Error }
  assert(err?.message.includes('Inventory is currently being updated'), '13. inventory lock refused with clear error', err?.message)
  await releaseIdempotencyKey('inventory-decrement:global', invToken as string)

  // --- 14. Destinations: doc-level decrement + availableSpots mirror +
  // bookingStatus; source restore; soldOut destination row-date transfer.
  // Media requires an actual uploaded file payload.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const media = await payload.create({
    collection: 'media',
    data: { alt: `edge ${DB_TAG}` } as any,
    file: { data: png, buffer: png, mimetype: 'image/png', name: `edge-${DB_TAG}.png`, size: png.length },
    overrideAccess: true,
  }) as any
  const destSrc = await payload.create({
    collection: 'destinations',
    data: {
      name: `Edge src ${DB_TAG}`, slug: `edge-src-${DB_TAG}`, type: 'bulgaria', heroImage: media.id, introText: 'Edge test intro.',
      price: 100, startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12, spotsAvailable: 11, availableSpots: 11, bookingStatus: 'active',
    } as any,
    overrideAccess: true,
  }) as any
  const destTgt = await payload.create({
    collection: 'destinations',
    data: {
      name: `Edge tgt ${DB_TAG}`, slug: `edge-tgt-${DB_TAG}`, type: 'bulgaria', heroImage: media.id, introText: 'Edge test intro.',
      price: 100, startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12, spotsAvailable: 10, availableSpots: 10, bookingStatus: 'active',
    } as any,
    overrideAccess: true,
  }) as any
  const o14 = await makePaidOrder({ itemType: 'destination', destination: destSrc.id, quantity: 1, participantCount: 1, startDate: MAIN })
  await paidTransfer(o14.id, { relationTo: 'destinations', value: destTgt.id })
  const dSrc14 = await payload.findByID({ collection: 'destinations', id: destSrc.id, overrideAccess: true }) as any
  const dTgt14 = await payload.findByID({ collection: 'destinations', id: destTgt.id, overrideAccess: true }) as any
  assert(dSrc14.spotsAvailable === 12 && dSrc14.availableSpots === 12, '14. destination source restored (availableSpots mirrored)', { spots: dSrc14.spotsAvailable, avail: dSrc14.availableSpots })
  assert(dTgt14.spotsAvailable === 9 && dTgt14.availableSpots === 9, '14. destination target decremented (availableSpots mirrored)', { spots: dTgt14.spotsAvailable, avail: dTgt14.availableSpots })
  assert(dTgt14.bookingStatus === 'active', '14. destination target stays active', dTgt14.bookingStatus)
  const after14 = await payload.findByID({ collection: 'orders', id: o14.id, overrideAccess: true }) as any
  assert((after14.items[0].destination?.id ?? after14.items[0].destination) === destTgt.id, '14. destination item moved', after14.items[0]?.destination)

  // --- 15. Auto-pick keeps the old date when the target has a matching row
  // with enough spots.
  const matchTarget = await makeTrip({
    slug: 'match', startDate: MAIN, endDate: '2027-07-05T00:00:00.000Z', spotsAvailable: 12, spotsTotal: 12,
    departureDates: [{ startDate: ROW_A, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 4 }],
  }) as any
  const o15 = await makePaidOrder({ itemType: 'trip', trip: source7.id, quantity: 1, participantCount: 1, startDate: ROW_A })
  await paidTransfer(o15.id, { relationTo: 'trips', value: matchTarget.id })
  const after15 = await payload.findByID({ collection: 'orders', id: o15.id, overrideAccess: true }) as any
  assert(new Date(after15.items[0].startDate).getTime() === new Date(ROW_A).getTime(), '15. auto-pick keeps the matching old date', after15.items[0]?.startDate)

  // --- 16. transferOrderItem refuses non-update operations directly.
  err = null
  try {
    await transferOrderItem(payload, { transferItemTo: { relationTo: 'trips', value: matchTarget.id } }, { items: [] }, 'create')
  } catch (e) { err = e as Error }
  assert(err?.message.includes('only available when editing'), '16. create-operation refused', err?.message)

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
  // Open handles (payload pool, redis, scheduled hooks) would keep bun alive
  process.exit(failures > 0 ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
