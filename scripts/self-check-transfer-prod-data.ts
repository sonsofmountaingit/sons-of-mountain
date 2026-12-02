#!/usr/bin/env bun
/**
 * Prod-data transfer verification: runs against a SCRATCH copy of the real
 * prod database (full dump), never prod itself.
 *
 *  A. Consistency: for the destinations touched by the three real transfers
 *     (orders 28/139/143), recompute taken spots from paid orders + per-date
 *     rows and check the counters the floating bar / travel stats display
 *     actually match reality.
 *  B. Live transfer on real documents: re-transfer order 139 (currently on
 *     destination 21, row 2027-02-10, 1 EB participant) to destination 23's
 *     row 2027-02-27, chosen via transferItemToStartDate. Assert item move,
 *     target row decrement, source row restore, EB give-back, transferNote,
 *     field clearing, and that the displayed counts (docSpotsRemaining,
 *     taken/free for travel stats) move exactly as expected.
 *
 * Run:
 *   DATABASE_URI=postgres://postgres:scratch@localhost:55432/sonsofmountains \
 *   REDIS_URL=redis://localhost:55433 RESEND_API_KEY=re_dummy \
 *     bun scripts/self-check-transfer-prod-data.ts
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

const TAG = `prodverify-${Date.now()}`

async function main() {
  const { getPayload } = await import('payload')
  const { default: config } = await import('../src/payload/payload.config')
  const payload = await getPayload({ config })
  const { docSpotsRemaining } = await import('../src/lib/early-bird')

  const raw = new Client({ connectionString: process.env.DATABASE_URI })
  await raw.connect()

  // --- A. Consistency of the real transferred orders.
  const { rows: itemRows } = await raw.query(
    `SELECT _parent_id, destination_id, start_date, quantity, participant_count, early_bird_count
     FROM orders_items WHERE _parent_id IN (28, 139, 143) ORDER BY _parent_id`,
  )
  assert(itemRows.length === 3, 'A: the three real transferred orders have one item each', itemRows.length)
  assert(itemRows.every((r) => r.destination_id && r.start_date), 'A: every transferred item points at a destination with a start date', itemRows)

  // For each involved destination: taken (from paid orders, per-date aware) vs counters.
  const { rows: destIds } = await raw.query(
    `SELECT DISTINCT destination_id FROM orders_items WHERE _parent_id IN (28,139,143)`,
  )
  for (const { destination_id } of destIds) {
    const { rows: destRows } = await raw.query(
      `SELECT spots_total, spots_available, early_bird_spots_remaining FROM destinations WHERE id = $1`, [destination_id],
    )
    const dest = destRows[0]
    if (!dest) continue
    const { rows: rowRows } = await raw.query(
      `SELECT start_date, spots_remaining, early_bird_spots_remaining FROM destinations_departure_dates WHERE _parent_id = $1`,
      [destination_id],
    )
    const { rows: bookedRows } = await raw.query(
      `SELECT o.id, oi.start_date, COALESCE(oi.quantity, oi.participant_count, 1) AS qty, COALESCE(oi.early_bird_count, 0) AS eb
       FROM orders o JOIN orders_items oi ON oi._parent_id = o.id
       WHERE o.status IN ('paid','partial') AND oi.destination_id = $1`, [destination_id],
    )
    const docBooked = bookedRows.filter((b) => !rowRows.some((r) => r.start_date && b.start_date && new Date(r.start_date).getTime() === new Date(b.start_date).getTime()))
      .reduce((s, b) => s + Number(b.qty), 0)
    const docTakenOk = Number(dest.spots_available) === Number(dest.spots_total) - docBooked
    let rowsOk = true
    for (const r of rowRows) {
      const rowBooked = bookedRows.filter((b) => b.start_date && r.start_date && new Date(b.start_date).getTime() === new Date(r.start_date).getTime())
        .reduce((s, b) => s + Number(b.qty), 0)
      if (r.spots_remaining != null && Number(r.spots_remaining) !== Number(dest.spots_total) - rowBooked) rowsOk = false
    }
    assert(docTakenOk, `A: destination ${destination_id} doc-level counter = total − doc-date taken`, { spots_available: dest.spots_available, spots_total: dest.spots_total, docBooked })
    assert(rowsOk, `A: destination ${destination_id} row counters = total − row-date taken`, rowRows)
  }

  // --- B. Live transfer of order 139 on real documents.
  const before = {
    order: await payload.findByID({ collection: 'orders', id: 139 as any, overrideAccess: true }) as any,
    src: await payload.findByID({ collection: 'destinations', id: '21' as any, overrideAccess: true }) as any,
    tgt: await payload.findByID({ collection: 'destinations', id: '23' as any, overrideAccess: true }) as any,
  }
  const srcRowBefore = before.src.departureDates.find((r: any) => r.startDate?.startsWith('2027-02-10'))
  const tgtRowBefore = before.tgt.departureDates.find((r: any) => r.startDate?.startsWith('2027-02-27'))
  assert(!!before.order && before.order.items?.[0]?.destination?.id == 21 || String(before.order.items?.[0]?.destination) === '21', 'B: order 139 item is on destination 21', before.order.items?.[0])
  assert(!!srcRowBefore && !!tgtRowBefore, 'B: source row (2027-02-10) and target row (2027-02-27) exist', { srcRowBefore, tgtRowBefore })
  const srcDocSpotsBefore = before.src.spotsAvailable
  const tgtDocSpotsBefore = before.tgt.spotsAvailable
  const srcRowSpotsBefore = srcRowBefore?.spotsRemaining
  const tgtRowSpotsBefore = tgtRowBefore?.spotsRemaining
  const srcRowEbBefore = srcRowBefore?.earlyBirdSpotsRemaining
  const tgtRowEbBefore = tgtRowBefore?.earlyBirdSpotsRemaining
  const item139 = before.order.items[0]
  assert(item139.earlyBirdCount === 1, 'B: order 139 item is 1 early-bird participant', item139)

  // Display-side counts BEFORE (what the floating bar would show).
  const srcDisplayBefore = docSpotsRemaining(before.src)
  const tgtDisplayBefore = docSpotsRemaining(before.tgt)

  try {
    await payload.update({
      collection: 'orders', id: 139 as any, overrideAccess: true,
      data: {
        transferItemTo: { relationTo: 'destinations', value: '23' },
        transferItemToStartDate: tgtRowBefore.startDate,
      } as any,
    })
  } catch (e: any) {
    console.error('B: update failed:', JSON.stringify(e?.data ?? e, null, 1).slice(0, 800))
    throw e
  }

  const after = {
    order: await payload.findByID({ collection: 'orders', id: 139 as any, overrideAccess: true }) as any,
    src: await payload.findByID({ collection: 'destinations', id: '21' as any, overrideAccess: true }) as any,
    tgt: await payload.findByID({ collection: 'destinations', id: '23' as any, overrideAccess: true }) as any,
  }
  const srcRowAfter = after.src.departureDates.find((r: any) => r.startDate?.startsWith('2027-02-10'))
  const tgtRowAfter = after.tgt.departureDates.find((r: any) => r.startDate?.startsWith('2027-02-27'))

  assert(String(after.order.items[0].destination?.id ?? after.order.items[0].destination) === '23', 'B: item now points at destination 23', after.order.items[0])
  assert(new Date(after.order.items[0].startDate).getTime() === new Date(tgtRowBefore.startDate).getTime(), 'B: item startDate is the CHOSEN 2027-02-27 row date', after.order.items[0]?.startDate)
  // The transfer consumes EB only while the chosen row still has EB left
  // (getPriceBreakdown): an exhausted row prices regular and must stay put.
  const tgtEbExpected = (tgtRowEbBefore ?? 0) > 0 ? (tgtRowEbBefore as number) - 1 : tgtRowEbBefore
  assert(tgtRowAfter.spotsRemaining === tgtRowSpotsBefore - 1, `B: target row decremented (${tgtRowSpotsBefore}→${tgtRowSpotsBefore - 1})`, tgtRowAfter)
  assert(tgtRowAfter.earlyBirdSpotsRemaining === tgtEbExpected, `B: target row EB ${tgtRowEbBefore}→${tgtEbExpected} (regular reprice when exhausted)`, tgtRowAfter)
  assert(after.tgt.spotsAvailable === tgtDocSpotsBefore, 'B: target doc-level untouched (row has own counter)', { before: tgtDocSpotsBefore, after: after.tgt.spotsAvailable })
  assert(srcRowAfter.spotsRemaining === srcRowSpotsBefore + 1, `B: source row restored (${srcRowSpotsBefore}→${srcRowSpotsBefore + 1})`, srcRowAfter)
  assert(srcRowAfter.earlyBirdSpotsRemaining === (srcRowEbBefore ?? 0) + 1, `B: source row EB restored (${srcRowEbBefore}→${(srcRowEbBefore ?? 0) + 1})`, srcRowAfter)
  assert(after.src.spotsAvailable === srcDocSpotsBefore, 'B: source doc-level untouched', { before: srcDocSpotsBefore, after: after.src.spotsAvailable })
  assert(after.order.transferNote?.includes('destination #21') && after.order.transferNote.includes('destination #23'), 'B: transferNote recorded', after.order.transferNote)
  assert(after.order.transferItemTo == null && after.order.transferItemToStartDate == null, 'B: transfer fields cleared after save', { to: after.order.transferItemTo, date: after.order.transferItemToStartDate })

  // Display-side counts AFTER: the target gains a date-level allocation so the
  // floating bar's best-remaining number must not exceed reality.
  const tgtDisplayAfter = docSpotsRemaining(after.tgt)
  const srcDisplayAfter = docSpotsRemaining(after.src)
  assert(tgtDisplayAfter === Math.max(after.tgt.spotsAvailable, ...after.tgt.departureDates.map((r: any) => r.spotsRemaining ?? 0)), 'B: floating-bar count for destination 23 = max(doc-level, rows) and stays truthful', tgtDisplayAfter)
  assert(srcDisplayAfter >= srcDisplayBefore, 'B: floating-bar count for destination 21 improved or unchanged after release', { before: srcDisplayBefore, after: srcDisplayAfter })

  // Travel-stats-style taken/total for destination 23 after the transfer.
  const takenTgt = after.tgt.spotsTotal - tgtDisplayAfter
  assert(takenTgt >= 0 && takenTgt <= after.tgt.spotsTotal, 'B: travel-stats derived taken/free stays within capacity for destination 23', { taken: takenTgt, total: after.tgt.spotsTotal })

  await raw.end()
  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
  process.exit(failures > 0 ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
