#!/usr/bin/env bun
/**
 * Self-check: per-departure-date spot release and row-counter healing.
 *
 * Asserts, against a SCRATCH postgres database (never prod):
 *   1. Checkout decrement on a row date consumes that row's counters only.
 *   2. Grace-path release (freeSpotAndNotifyWaitlist) gives the spots back to
 *      the same row, leaves doc-level counters untouched, and flips soldOut →
 *      active.
 *   3. runSyncSoldOut() heals drifted row counters to spotsTotal − booked.
 *
 * Scratch DB setup (schema copied from a read-only prod dump):
 *   docker run -d --name sons-scratch-pg -e POSTGRES_PASSWORD=scratch \
 *     -e POSTGRES_DB=sonsofmountains -p 55432:5432 postgres:16-alpine
 *   ssh sons "docker exec sons-of-mountains-postgres-1 pg_dump -U postgres --schema-only sonsofmountains" \
 *     | docker exec -i sons-scratch-pg psql -U postgres -d sonsofmountains -v ON_ERROR_STOP=1
 *
 * Run:
 *   DATABASE_URI=postgres://postgres:scratch@localhost:55432/sonsofmountains \
 *     bun scripts/self-check-spot-release.ts
 */
import 'dotenv/config'

let failures = 0
function assert(cond: boolean, label: string, detail?: unknown) {
  if (cond) console.log(`  ok: ${label}`)
  else {
    failures++
    console.error(`FAIL: ${label}`, detail ?? '')
  }
}
function eq(a: unknown, b: unknown) { return JSON.stringify(a) === JSON.stringify(b) }

async function main() {
  const { getPayload } = await import('payload')
  const { default: config } = await import('../src/payload/payload.config')
  const payload = await getPayload({ config })
  const { decrementOrderItemsSpotsAndStockUnlocked } = await import('../src/lib/stripe-webhooks')
  const { freeSpotAndNotifyWaitlist } = await import('../src/lib/cron/grace-period')
  const { runSyncSoldOut } = await import('../src/lib/cron/sync-sold-out')
  const { transferOrderItem } = await import('../src/lib/order-transfer')

  const ROW_DATE = '2027-08-15T00:00:00.000Z'
  const MAIN_DATE = '2027-07-01T00:00:00.000Z'
  const DB_TAG = `selfcheck-${Date.now()}`

  // --- Seed offering: main date + one row with its own counters + one without
  const trip = await payload.create({
    collection: 'trips',
    data: {
      title: `Self-check ${DB_TAG}`,
      slug: `self-check-${DB_TAG}`,
      price: 100,
      startDate: MAIN_DATE,
      endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12,
      spotsAvailable: 12,
      earlyBirdSpots: 2,
      earlyBirdSpotsRemaining: 2,
      status: 'active',
      departureDates: [
        { startDate: ROW_DATE, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 12, earlyBirdSpotsRemaining: 2 },
        { startDate: '2027-09-10T00:00:00.000Z' },
      ],
    } as any,
    overrideAccess: true,
  }) as any
  const rowId = trip.departureDates.find((r: any) => r.spotsRemaining != null).id

  // --- 1. Real checkout decrement path on the row date
  const item = { itemType: 'trip', trip: trip.id, quantity: 2, participantCount: 2, earlyBirdCount: 2, startDate: ROW_DATE }
  const order = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}@t.test`, firstName: 'S', lastName: 'C', phone: '1',
      currency: 'EUR', totalAmount: 200, paymentMode: 'full', participationType: 'solo',
      items: [item],
    } as any,
    overrideAccess: true,
  }) as any
  await decrementOrderItemsSpotsAndStockUnlocked(payload, [item])
  const afterDecrement = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
  const rowAfterDecrement = afterDecrement.departureDates.find((r: any) => r.id === rowId)
  assert(rowAfterDecrement.spotsRemaining === 10, 'decrement: row spotsRemaining 12→10', rowAfterDecrement)
  assert(rowAfterDecrement.earlyBirdSpotsRemaining === 0, 'decrement: row earlyBird 2→0', rowAfterDecrement)
  assert(afterDecrement.spotsAvailable === 12, 'decrement: doc-level spotsAvailable untouched (12)', afterDecrement.spotsAvailable)
  assert(afterDecrement.earlyBirdSpotsRemaining === 2, 'decrement: doc-level earlyBird untouched (2)', afterDecrement.earlyBirdSpotsRemaining)
  assert(afterDecrement.status === 'active', 'decrement: status stays active', afterDecrement.status)

  // --- 2. Grace-path release restores exactly what the decrement consumed
  const cancelled = await payload.update({ collection: 'orders', id: order.id, data: { status: 'cancelled' } as any, overrideAccess: true })
  await freeSpotAndNotifyWaitlist(payload, cancelled, 'orders')
  const afterRelease = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
  const rowAfterRelease = afterRelease.departureDates.find((r: any) => r.id === rowId)
  assert(rowAfterRelease.spotsRemaining === 12, 'release: row spotsRemaining restored to 12', rowAfterRelease)
  assert(rowAfterRelease.earlyBirdSpotsRemaining === 2, 'release: row earlyBird restored to 2', rowAfterRelease)
  assert(afterRelease.spotsAvailable === 12, 'release: doc-level spotsAvailable untouched (12)', afterRelease.spotsAvailable)
  assert(afterRelease.earlyBirdSpotsRemaining === 2, 'release: doc-level earlyBird untouched (2)', afterRelease.earlyBirdSpotsRemaining)
  assert(afterRelease.status === 'active', 'release: status active', afterRelease.status)

  // Release without early-bird info must not invent EB give-back (regular only)
  const itemNoEb = { itemType: 'trip', trip: trip.id, quantity: 1, participantCount: 1, startDate: ROW_DATE }
  await decrementOrderItemsSpotsAndStockUnlocked(payload, [itemNoEb])
  const afterDec2 = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
  const rowAfterDec2 = afterDec2.departureDates.find((r: any) => r.id === rowId)
  assert(rowAfterDec2.spotsRemaining === 11, 'decrement2 (no EB info): row spots 12→11', rowAfterDec2)
  assert(rowAfterDec2.earlyBirdSpotsRemaining === 1, 'decrement2 (no EB info): webhook fallback consumes 1 EB (2→1)', rowAfterDec2)
  const order2 = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-2@t.test`, firstName: 'S', lastName: 'C', phone: '1',
      currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
      items: [itemNoEb],
    } as any,
    overrideAccess: true,
  }) as any
  const cancelled2 = await payload.update({ collection: 'orders', id: order2.id, data: { status: 'cancelled' } as any, overrideAccess: true })
  await freeSpotAndNotifyWaitlist(payload, cancelled2, 'orders')
  const afterRelease2 = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
  const rowAfterRelease2 = afterRelease2.departureDates.find((r: any) => r.id === rowId)
  assert(rowAfterRelease2.spotsRemaining === 12, 'release2: row spots restored to 12', rowAfterRelease2)
  assert(rowAfterRelease2.earlyBirdSpotsRemaining === 2, 'release2: row earlyBird mirrored back (1→2)', rowAfterRelease2)

  // --- 3. soldOut flip: main-date booking consumes the last doc-level spot
  // (row already at 0), status goes soldOut; release flips it back to active.
  await payload.update({
    collection: 'trips', id: trip.id, overrideAccess: true,
    data: { spotsAvailable: 1, earlyBirdSpotsRemaining: 0, departureDates: trip.departureDates.map((r: any) => r.id === rowId ? { ...r, spotsRemaining: 0, earlyBirdSpotsRemaining: 0 } : r), status: 'active' },
  })
  const soldOutItem = { itemType: 'trip', trip: trip.id, quantity: 1, participantCount: 1, startDate: MAIN_DATE }
  const order3 = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-3@t.test`, firstName: 'S', lastName: 'C', phone: '1',
      currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
      items: [soldOutItem],
    } as any,
    overrideAccess: true,
  }) as any
  await decrementOrderItemsSpotsAndStockUnlocked(payload, [soldOutItem])
  const afterDec3 = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
  assert(afterDec3.status === 'soldOut', 'decrement3: status soldOut when total is 0', afterDec3.status)
  const cancelled3 = await payload.update({ collection: 'orders', id: order3.id, data: { status: 'cancelled' } as any, overrideAccess: true })
  await freeSpotAndNotifyWaitlist(payload, cancelled3, 'orders')
  const afterRelease3 = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
  assert(afterRelease3.status === 'active', 'release3: status flips soldOut→active on give-back', afterRelease3.status)
  assert(afterRelease3.spotsAvailable === 1, 'release3: doc-level restored to 1', afterRelease3.spotsAvailable)
  assert(afterRelease3.departureDates.find((r: any) => r.id === rowId).spotsRemaining === 0, 'release3: row untouched by main-date release (0)', afterRelease3.departureDates)
  // Restore the counters so the drift-heal case starts from a known state
  await payload.update({
    collection: 'trips', id: trip.id, overrideAccess: true,
    data: { spotsAvailable: 12, earlyBirdSpotsRemaining: 2, departureDates: afterRelease3.departureDates.map((r: any) => ({ ...r, spotsRemaining: r.id === rowId ? 12 : r.spotsRemaining, earlyBirdSpotsRemaining: r.id === rowId ? 2 : r.earlyBirdSpotsRemaining })), status: 'active' },
  })

  // --- 4. Drift heal via the sync cron
  // Seed the authoritative booking as a pending order (hooks are harmless on
  // pending), then flip status='paid' with a direct SQL update — bypassing the
  // payment hooks (Stripe sync, Redis idempotency, Resend emails) that the real
  // checkout path attaches to a paid create. The sync cron only reads order
  // status; the raw flip is exactly what its authoritative source sees.
  const paidOrder = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-paid@t.test`, firstName: 'P', lastName: 'D', phone: '1',
      currency: 'EUR', totalAmount: 200, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: trip.id, quantity: 2, participantCount: 2, earlyBirdCount: 2, startDate: ROW_DATE }],
    } as any,
    overrideAccess: true,
  }) as any
  const { Client } = await import('pg')
  const raw = new Client({ connectionString: process.env.DATABASE_URI })
  await raw.connect()
  await raw.query('UPDATE orders SET status = \'paid\' WHERE id = $1', [paidOrder.id])
  await raw.end()
  await payload.update({
    collection: 'trips', id: trip.id, overrideAccess: true,
    data: { spotsAvailable: 14, departureDates: (await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any).departureDates.map((r: any) => r.id === rowId ? { ...r, spotsRemaining: 14, earlyBirdSpotsRemaining: 4 } : r) },
  })
  // The sync is eventually-consistent under pool churn; retry the cron until
  // the drift is healed (max 3 attempts) before failing.
  let healed: any = null
  let sync: { ok: true; updated: number } | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    sync = await runSyncSoldOut()
    healed = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
    const hr = (healed.departureDates ?? []).find((r: any) => r.id === rowId)
    if (hr?.spotsRemaining === 10 && healed.spotsAvailable === 12) break
    await new Promise((r) => setTimeout(r, 800))
  }
  assert(!!sync && sync.ok && sync.updated >= 1, 'heal: sync cron processed trips', sync)
  const healedRow = healed.departureDates.find((r: any) => r.id === rowId)
  assert(healedRow.spotsRemaining === 10, 'heal: row spotsRemaining 14→10 (spotsTotal 12 − 2 booked)', healedRow)
  assert(healedRow.earlyBirdSpotsRemaining === 0, 'heal: row earlyBird 4→0 (earlyBirdSpots 2 − 2 booked)', healedRow)
  assert(healed.spotsAvailable === 12, 'heal: doc-level spotsAvailable 14→12 (row booking belongs to the row, not doc-level)', healed.spotsAvailable)
  assert(healed.earlyBirdSpotsRemaining === 2, 'heal: doc-level earlyBird 14-case EB stays at capacity 2 (no doc-level EB bookings)', healed.earlyBirdSpotsRemaining)
  assert(healed.status === 'active', 'heal: status active (row still has spots)', healed.status)

  // --- 5. Registrations release stays doc-level only (mirror of their decrement)
  const regTrip = await payload.create({
    collection: 'trips',
    data: {
      title: `Self-check reg ${DB_TAG}`,
      slug: `self-check-reg-${DB_TAG}`,
      price: 100,
      startDate: MAIN_DATE,
      endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12,
      spotsAvailable: 10, // 2 already "consumed" doc-level by the registration
      status: 'active',
      departureDates: [{ startDate: ROW_DATE, spotsRemaining: 12 }],
    } as any,
    overrideAccess: true,
  }) as any
  const registration = await payload.create({
    collection: 'registrations',
    data: { trip: regTrip.id, participantCount: 2, status: 'paid', firstName: 'S', lastName: 'C', email: `${DB_TAG}-reg@t.test`, phone: '+359888888888' } as any,
    overrideAccess: true,
  }) as any
  await freeSpotAndNotifyWaitlist(payload, registration, 'registrations')
  const afterRegRelease = await payload.findByID({ collection: 'trips', id: regTrip.id, overrideAccess: true }) as any
  assert(afterRegRelease.spotsAvailable === 12, 'registration release: doc-level 10→12', afterRegRelease.spotsAvailable)
  assert(eq(afterRegRelease.departureDates[0].spotsRemaining, 12), 'registration release: row untouched (12)', afterRegRelease.departureDates)

  // --- 6. Admin order-item transfer with an admin-chosen transferItemToStartDate
  // (paid order → spots consumed): the item must land on the SECOND departure
  // row, that row's counters must pay for it (not row 1), repricing must use
  // that row's early-bird settings, and both transfer fields must clear.
  const SECOND_DATE = '2027-10-20T00:00:00.000Z'
  const transferSource = await payload.create({
    collection: 'trips',
    data: {
      title: `Self-check transfer-src ${DB_TAG}`,
      slug: `self-check-transfer-src-${DB_TAG}`,
      price: 100,
      startDate: MAIN_DATE,
      endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12,
      spotsAvailable: 12,
      earlyBirdSpotsRemaining: 2,
      status: 'active',
    } as any,
    overrideAccess: true,
  }) as any
  const transferTarget = await payload.create({
    collection: 'trips',
    data: {
      title: `Self-check transfer-tgt ${DB_TAG}`,
      slug: `self-check-transfer-tgt-${DB_TAG}`,
      price: 100,
      earlyBirdPrice: 80,
      earlyBirdUntil: '2026-01-01T00:00:00.000Z', // doc-level EB expired — rows carry their own
      startDate: MAIN_DATE,
      endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12,
      spotsAvailable: 12,
      earlyBirdSpotsRemaining: 2,
      status: 'active',
      departureDates: [
        // Row 1: EB deadline 2027-01-01 with 2 EB spots — must NOT be used
        { startDate: ROW_DATE, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 10, earlyBirdUntil: '2027-01-01T00:00:00.000Z', earlyBirdSpotsRemaining: 2 },
        // Row 2 (the chosen one): only 1 EB spot → earlyBirdCount must be 1, not 2
        { startDate: SECOND_DATE, endDate: '2027-10-24T00:00:00.000Z', spotsRemaining: 5, earlyBirdUntil: '2027-02-01T00:00:00.000Z', earlyBirdSpotsRemaining: 1 },
      ],
    } as any,
    overrideAccess: true,
  }) as any
  const targetRow1 = transferTarget.departureDates.find((r: any) => r.startDate === ROW_DATE)
  const targetRow2 = transferTarget.departureDates.find((r: any) => r.startDate === SECOND_DATE)
  const transferOrder = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-transfer@t.test`, firstName: 'T', lastName: 'R', phone: '1',
      currency: 'EUR', totalAmount: 200, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: transferSource.id, quantity: 2, participantCount: 2, earlyBirdCount: 2, startDate: MAIN_DATE }],
    } as any,
    overrideAccess: true,
  }) as any
  // Flip to paid via raw SQL — bypasses checkout hooks; the transfer hook only
  // reads the status from the stored doc.
  const raw2 = new Client({ connectionString: process.env.DATABASE_URI })
  await raw2.connect()
  await raw2.query('UPDATE orders SET status = \'paid\', spots_decremented_at = now() WHERE id = $1', [transferOrder.id])
  await raw2.end()

  await payload.update({
    collection: 'orders', id: transferOrder.id, overrideAccess: true,
    data: { transferItemTo: { relationTo: 'trips', value: transferTarget.id }, transferItemToStartDate: SECOND_DATE },
  })
  const transferred = await payload.findByID({ collection: 'orders', id: transferOrder.id, overrideAccess: true }) as any
  const targetAfterTransfer = await payload.findByID({ collection: 'trips', id: transferTarget.id, overrideAccess: true }) as any
  const sourceAfterTransfer = await payload.findByID({ collection: 'trips', id: transferSource.id, overrideAccess: true }) as any
  const transferredItem = transferred.items.find((it: any) => it.itemType === 'trip')
  const row1After = targetAfterTransfer.departureDates.find((r: any) => r.id === targetRow1.id)
  const row2After = targetAfterTransfer.departureDates.find((r: any) => r.id === targetRow2.id)
  assert((transferredItem.trip?.id ?? transferredItem.trip) === transferTarget.id, 'transfer: item points at the target trip', transferredItem?.trip)
  assert(transferredItem.startDate === SECOND_DATE, 'transfer: item startDate is the CHOSEN second row date', transferredItem?.startDate)
  assert(row2After.spotsRemaining === 3, 'transfer: spot decrement hit the second row (5→3)', row2After)
  assert(row1After.spotsRemaining === 10, 'transfer: first row untouched (10)', row1After)
  assert(row2After.earlyBirdSpotsRemaining === 0, 'transfer: row2 EB 1→0 (earlyBirdCount 1 = row2\'s setting)', row2After)
  assert(targetAfterTransfer.spotsAvailable === 12, 'transfer: doc-level spotsAvailable untouched (12)', targetAfterTransfer.spotsAvailable)
  assert(transferredItem.earlyBirdCount === 1, 'transfer: repricing used row2 early-bird (earlyBirdCount 1, not 2)', transferredItem)
  assert(transferredItem.earlyBirdPrice === 80 && transferredItem.unitPrice === 90, 'transfer: repricing 1×80 + 1×100 = 180 → unit 90', transferredItem)
  assert(sourceAfterTransfer.spotsAvailable === 14, 'transfer: old trip got its spots back (12→14)', sourceAfterTransfer.spotsAvailable)
  assert(transferred.transferItemTo == null && transferred.transferItemToStartDate == null, 'transfer: both transfer fields cleared after save', transferred)
  assert(typeof transferred.transferNote === 'string' && transferred.transferNote.includes('#' + transferSource.id), 'transfer: transferNote written', transferred.transferNote)

  // Negative case: a transferItemToStartDate matching no row throws, listing the valid dates.
  const paidOrder2 = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-transfer2@t.test`, firstName: 'T', lastName: 'R', phone: '1',
      currency: 'EUR', totalAmount: 200, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: transferSource.id, quantity: 1, participantCount: 1, startDate: MAIN_DATE }],
    } as any,
    overrideAccess: true,
  }) as any
  const raw3 = new Client({ connectionString: process.env.DATABASE_URI })
  await raw3.connect()
  await raw3.query('UPDATE orders SET status = \'paid\', spots_decremented_at = now() WHERE id = $1', [paidOrder2.id])
  await raw3.end()
  let threw: Error | null = null
  try {
    await payload.update({
      collection: 'orders', id: paidOrder2.id, overrideAccess: true,
      data: { transferItemTo: { relationTo: 'trips', value: transferTarget.id }, transferItemToStartDate: '2030-01-01T00:00:00.000Z' },
    })
  } catch (err) {
    threw = err as Error
  }
  const message = threw?.message ?? ''
  assert(!!threw, 'transfer: bad transferItemToStartDate is refused', message)
  assert(message.includes('2027-07-01') && message.includes('2027-08-15') && message.includes('2027-10-20'), 'transfer: error lists all valid dates', message)
  const unpaidCheck = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-transfer3@t.test`, firstName: 'T', lastName: 'R', phone: '1',
      currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: transferSource.id, quantity: 1, participantCount: 1, startDate: MAIN_DATE }],
    } as any,
    overrideAccess: true,
  }) as any
  // Backward compatibility: no transferItemToStartDate → auto-pick keeps the old
  // startDate (matching row fallback would use it, otherwise first upcoming).
  await payload.update({
    collection: 'orders', id: unpaidCheck.id, overrideAccess: true,
    data: { transferItemTo: { relationTo: 'trips', value: transferTarget.id } },
  })
  const autoTransferred = await payload.findByID({ collection: 'orders', id: unpaidCheck.id, overrideAccess: true }) as any
  assert(autoTransferred.items[0].startDate === ROW_DATE, 'transfer (auto-pick, no chosen date): first upcoming departure row (2027-08-15)', autoTransferred.items[0]?.startDate)

  // --- 7. Transfer INTO a doc-level soldOut trip via a row date with free spots:
  // checkout accepts such a booking (doc soldOut only blocks dates without their
  // own counter), so the admin transfer must accept it too and decrement the row.
  const soldOutTarget = await payload.create({
    collection: 'trips',
    data: {
      title: `Self-check transfer-soldout-tgt ${DB_TAG}`,
      slug: `self-check-transfer-soldout-tgt-${DB_TAG}`,
      price: 100,
      startDate: MAIN_DATE,
      endDate: '2027-07-05T00:00:00.000Z',
      spotsTotal: 12,
      spotsAvailable: 0,
      status: 'soldOut',
      departureDates: [
        { startDate: ROW_DATE, endDate: '2027-08-19T00:00:00.000Z', spotsRemaining: 5 },
      ],
    } as any,
    overrideAccess: true,
  }) as any
  const soldOutTargetRow = soldOutTarget.departureDates[0]
  const paidOrder3 = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-transfer4@t.test`, firstName: 'T', lastName: 'R', phone: '1',
      currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: transferSource.id, quantity: 1, participantCount: 1, startDate: MAIN_DATE }],
    } as any,
    overrideAccess: true,
  }) as any
  const raw4 = new Client({ connectionString: process.env.DATABASE_URI })
  await raw4.connect()
  await raw4.query('UPDATE orders SET status = \'paid\', spots_decremented_at = now() WHERE id = $1', [paidOrder3.id])
  await raw4.end()
  await payload.update({
    collection: 'orders', id: paidOrder3.id, overrideAccess: true,
    data: { transferItemTo: { relationTo: 'trips', value: soldOutTarget.id }, transferItemToStartDate: ROW_DATE },
  })
  const soldOutAfter = await payload.findByID({ collection: 'trips', id: soldOutTarget.id, overrideAccess: true }) as any
  const soldOutOrder = await payload.findByID({ collection: 'orders', id: paidOrder3.id, overrideAccess: true }) as any
  const soldOutRowAfter = soldOutAfter.departureDates.find((r: any) => r.id === soldOutTargetRow.id)
  assert((soldOutOrder.items[0].trip?.id ?? soldOutOrder.items[0].trip) === soldOutTarget.id, 'transfer into soldOut doc: item moved', soldOutOrder.items[0]?.trip)
  assert(soldOutRowAfter.spotsRemaining === 4, 'transfer into soldOut doc: row decremented (5→4)', soldOutRowAfter)
  assert(soldOutAfter.status === 'active', 'transfer into soldOut doc: doc flips soldOut→active (total > 0)', soldOutAfter.status)

  // --- 8. Transferring AWAY from an archived trip must not resurrect it.
  // 'archived' is hook-derived from endDate (travel ended), so use a past endDate
  // like production does; a future-dated trip cannot stay archived by design.
  const archivedSource = await payload.create({
    collection: 'trips',
    data: {
      title: `Self-check transfer-archived-src ${DB_TAG}`,
      slug: `self-check-transfer-archived-src-${DB_TAG}`,
      price: 100,
      startDate: '2026-06-01T00:00:00.000Z',
      endDate: '2026-06-05T00:00:00.000Z',
      spotsTotal: 12,
      spotsAvailable: 11,
      status: 'archived',
    } as any,
    overrideAccess: true,
  }) as any
  const paidOrder4 = await payload.create({
    collection: 'orders',
    data: {
      status: 'pending', email: `${DB_TAG}-transfer5@t.test`, firstName: 'T', lastName: 'R', phone: '1',
      currency: 'EUR', totalAmount: 100, paymentMode: 'full', participationType: 'solo',
      items: [{ itemType: 'trip', trip: archivedSource.id, quantity: 1, participantCount: 1, startDate: MAIN_DATE }],
    } as any,
    overrideAccess: true,
  }) as any
  const raw5 = new Client({ connectionString: process.env.DATABASE_URI })
  await raw5.connect()
  await raw5.query('UPDATE orders SET status = \'paid\', spots_decremented_at = now() WHERE id = $1', [paidOrder4.id])
  await raw5.end()
  await payload.update({
    collection: 'orders', id: paidOrder4.id, overrideAccess: true,
    data: { transferItemTo: { relationTo: 'trips', value: transferTarget.id }, transferItemToStartDate: ROW_DATE },
  })
  const archivedAfter = await payload.findByID({ collection: 'trips', id: archivedSource.id, overrideAccess: true }) as any
  assert(archivedAfter.status === 'archived', 'transfer from archived doc: status stays archived', archivedAfter.status)
  assert(archivedAfter.spotsAvailable === 12, 'transfer from archived doc: spots given back (11→12)', archivedAfter.spotsAvailable)

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
  // Open handles (payload pool, redis, scheduled hooks) would keep bun alive
  process.exit(failures > 0 ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
