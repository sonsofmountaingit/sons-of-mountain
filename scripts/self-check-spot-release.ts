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
  await runSyncSoldOut()
  const healed = await payload.findByID({ collection: 'trips', id: trip.id, overrideAccess: true }) as any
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

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
  // Open handles (payload pool, redis, scheduled hooks) would keep bun alive
  process.exit(failures > 0 ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
