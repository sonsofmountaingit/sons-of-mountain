import assert from 'node:assert/strict'
import { buildTravelStats, planReconciliation } from './travel-stats'
import { applyDateIncrement } from './spots'

const MAIN = '2027-01-02T12:00:00.000Z'
const ALT = '2027-03-06T12:00:00.000Z'

const doc = (over: Record<string, unknown> = {}) => ({
  id: 17,
  title: 'Зимен Вихрен',
  startDate: MAIN,
  endDate: '2027-01-03T12:00:00.000Z',
  spotsTotal: 12,
  spotsAvailable: 6,
  departureDates: [
    // duplicates the main date → ignored
    { startDate: MAIN, endDate: '2027-01-03T12:00:00.000Z', spotsRemaining: 6 },
    { startDate: ALT, endDate: '2027-03-07T12:00:00.000Z', spotsRemaining: 10 },
  ],
  ...over,
})

const order = (startDate: string | null, quantity = 1) => ({
  id: 1,
  firstName: 'A',
  lastName: 'B',
  email: 'a@b.c',
  phone: '1',
  status: 'paid',
  items: [{ destination: 17, startDate, quantity, participantCount: quantity }],
})

const base = { trips: [], programs: [] as any[], registrations: [] as any[], orders: [] as any[] }

// 1. two departures → one bucket each, occupancy lands on the booked date
let rows = buildTravelStats({
  ...base,
  destinations: [doc() as any],
  orders: [order(ALT, 2) as any, order(MAIN, 1) as any],
})
let row = rows[0]
assert.equal(row.dates.filter((d) => d.key !== 'undated').length, 2, 'main + one row, duplicate ignored')
assert.equal(row.dates[0].taken, 1, 'main date occupancy')
assert.equal(row.dates[1].taken, 2, 'second date occupancy')
assert.equal(row.dates[0].remaining, 6, 'main remaining from doc counter')
assert.equal(row.dates[1].remaining, 10, 'second date remaining from its own counter')
assert.equal(row.capacity, 24, 'capacity is per departure (12 + 12)')
assert.equal(row.remaining, 16, 'remaining excludes the shared bucket, none here')
assert.equal(row.taken, 3)

// 2. booking without a date falls into the undated bucket and is not counted as dated
rows = buildTravelStats({ ...base, destinations: [doc() as any], orders: [order(null, 3) as any] })
row = rows[0]
assert.equal(row.dates.at(-1)?.key, 'undated')
assert.equal(row.dates.at(-1)?.taken, 3)
assert.equal(row.taken, 0, 'undated bookings are kept out of the dated totals')

// 3. unknown date (not among departures) also goes to undated
rows = buildTravelStats({ ...base, destinations: [doc() as any], orders: [order('2027-05-05T12:00:00.000Z') as any] })
assert.equal(rows[0].dates.at(-1)?.taken, 1)

// 4. a row without its own counter shares the doc counter: flagged, not double counted
rows = buildTravelStats({
  ...base,
  destinations: [
    {
      ...doc(),
      departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: null }],
    } as any,
  ],
  orders: [order(ALT, 4) as any],
})
row = rows[0]
const alt = row.dates.find((d) => d.startDate === ALT)!
assert.equal(alt.shared, true, 'shared counter flagged')
assert.equal(alt.remaining, null, 'no independent remaining for shared row')
assert.equal(alt.taken, 4, 'bookings still attributed to that date')
assert.equal(row.remaining, 6, 'totals only sum independent counters')
assert.equal(row.capacity, 12, 'shared departure adds no capacity of its own')

// 5. registrations count by their own startDate
rows = buildTravelStats({
  ...base,
  destinations: [doc() as any],
  registrations: [{ id: 5, destination: 17, firstName: 'R', email: 'r@b.c', participantCount: 2, status: 'paid', startDate: ALT }],
})
row = rows[0]
assert.equal(row.dates.find((d) => d.startDate === ALT)?.taken, 2)

// 6. item without departure rows → single main bucket
rows = buildTravelStats({ ...base, destinations: [doc({ departureDates: null }) as any], orders: [order(MAIN, 2) as any] })
row = rows[0]
assert.equal(row.dates.filter((d) => d.key !== 'undated').length, 1)
assert.equal(row.capacity, 12)
assert.equal(row.taken, 2)
assert.equal(row.remaining, 6)

console.log('travel-stats aggregation: all assertions passed')

// reconcile: counters are rewritten to capacity - taken, shared rows untouched
rows = buildTravelStats({
  ...base,
  destinations: [
    {
      ...doc(),
      departureDates: [
        { startDate: MAIN, endDate: null, spotsRemaining: 6 },
        { startDate: ALT, endDate: null, spotsRemaining: 9 },
        { startDate: '2027-04-04T12:00:00.000Z', endDate: null, spotsRemaining: null },
      ],
    } as any,
  ],
  orders: [order(MAIN, 1) as any, order(ALT, 2) as any],
})
const plan = planReconciliation(rows[0])
assert.equal(plan.docSpotsAvailable, 11, 'main counter becomes capacity - taken')
assert.deepEqual(plan.rows, [{ startDate: ALT, spotsRemaining: 10 }], 'only rows whose counter is wrong are written, shared row untouched')
assert.equal(plan.docEarlyBirdSpotsRemaining, null, 'no early-bird pool on this item, so nothing written')

// reconcile: a perfectly matching item produces an empty plan
rows = buildTravelStats({
  ...base,
  destinations: [doc({ spotsAvailable: 11, departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: 10 }] }) as any],
  orders: [order(MAIN, 1) as any, order(ALT, 2) as any],
})
const clean = planReconciliation(rows[0])
assert.equal(clean.docSpotsAvailable, null, 'no write when the counter already matches')
assert.equal(clean.rows.length, 0)

// reconcile: items without capacity are never touched
rows = buildTravelStats({ ...base, destinations: [doc({ spotsTotal: null }) as any], orders: [order(MAIN, 1) as any] })
const noCapacity = planReconciliation(rows[0])
assert.equal(noCapacity.docSpotsAvailable, null)
assert.equal(noCapacity.rows.length, 0)

// early-bird: same seats, different price — the doc pool is recomputed from sales
rows = buildTravelStats({
  ...base,
  destinations: [
    doc({
      earlyBirdSpots: 4,
      earlyBirdSpotsRemaining: 3,
      spotsAvailable: 11,
      departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: 10 }],
    }) as any,
  ],
  orders: [
    { ...order(MAIN, 1), items: [{ destination: 17, startDate: MAIN, quantity: 1, participantCount: 1, earlyBirdCount: 1 }] } as any,
    { ...order(ALT, 1), items: [{ destination: 17, startDate: ALT, quantity: 1, participantCount: 1, earlyBirdCount: 1 }] } as any,
  ],
})
const ebPlan = planReconciliation(rows[0])
assert.equal(rows[0].earlyBirdTaken, 2, 'both departures drew from the doc early-bird pool')
assert.equal(ebPlan.docEarlyBirdSpotsRemaining, 2, 'pool becomes total - sold')

// early-bird: a departure with its own counter is not recomputed (no per-date quota)
rows = buildTravelStats({
  ...base,
  destinations: [
    doc({
      earlyBirdSpots: 4,
      earlyBirdSpotsRemaining: 4,
      spotsAvailable: 12,
      departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: 12, earlyBirdSpotsRemaining: 1 }],
    }) as any,
  ],
  orders: [{ ...order(ALT, 1), items: [{ destination: 17, startDate: ALT, quantity: 1, participantCount: 1, earlyBirdCount: 1 }] } as any],
})
const ownEb = planReconciliation(rows[0])
assert.equal(rows[0].earlyBirdTaken, 0, 'own counter consumed, doc pool untouched')
assert.equal(ownEb.docEarlyBirdSpotsRemaining, null, 'doc pool left alone')

// an item with bookings that have no departure is left completely untouched
rows = buildTravelStats({
  ...base,
  destinations: [doc({ spotsAvailable: 20, earlyBirdSpots: 2, earlyBirdSpotsRemaining: 0 }) as any],
  orders: [
    { ...order(null, 1), items: [{ destination: 17, startDate: null, quantity: 1, participantCount: 1, earlyBirdCount: 1 }] } as any,
  ],
})
const withheld = planReconciliation(rows[0])
assert.equal(withheld.docSpotsAvailable, null, 'no seat counter written')
assert.equal(withheld.docEarlyBirdSpotsRemaining, null, 'no early-bird counter written')
assert.deepEqual(withheld.rows, [], 'no departure written')
assert.deepEqual(withheld.withheld, ['undated-bookings'], 'reason reported')

// per-departure quota: a row that declares earlyBirdSpots is reconciled too
rows = buildTravelStats({
  ...base,
  destinations: [
    doc({
      spotsAvailable: 11,
      earlyBirdSpots: 4,
      earlyBirdSpotsRemaining: 4,
      departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: 10, earlyBirdSpots: 3, earlyBirdSpotsRemaining: 3 }],
    }) as any,
  ],
  orders: [
    { ...order(ALT, 2), items: [{ destination: 17, startDate: ALT, quantity: 2, participantCount: 2, earlyBirdCount: 2 }] } as any,
  ],
})
const rowQuota = planReconciliation(rows[0])
assert.deepEqual(rowQuota.rowsEarlyBird, [{ startDate: ALT, earlyBirdSpotsRemaining: 1 }], 'row quota minus sold')
assert.equal(rowQuota.docEarlyBirdSpotsRemaining, null, 'doc pool untouched by that sale')

// per-departure quota: a matching row produces no write
rows = buildTravelStats({
  ...base,
  destinations: [
    doc({
      departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: 12, earlyBirdSpots: 3, earlyBirdSpotsRemaining: 1 }],
      spotsAvailable: 12,
    }) as any,
  ],
  orders: [
    { ...order(ALT, 2), items: [{ destination: 17, startDate: ALT, quantity: 2, participantCount: 2, earlyBirdCount: 2 }] } as any,
  ],
})
assert.deepEqual(planReconciliation(rows[0]).rowsEarlyBird, [], 'nothing to write when it already matches')

// per-departure quota: a row without a quota keeps its counter untouched
rows = buildTravelStats({
  ...base,
  destinations: [
    doc({ departureDates: [{ startDate: ALT, endDate: null, spotsRemaining: 12, earlyBirdSpotsRemaining: 2 }], spotsAvailable: 12, earlyBirdSpots: null }) as any,
  ],
})
assert.deepEqual(planReconciliation(rows[0]).rowsEarlyBird, [], 'no quota means no recompute')

console.log('travel-stats early-bird: all assertions passed')
console.log('travel-stats reconcile: all assertions passed')

// a give-back may never restore more early-bird seats than the quota allows
const incrementDoc = {
  spotsAvailable: 10,
  earlyBirdSpots: 3,
  earlyBirdSpotsRemaining: 2,
  startDate: MAIN,
  departureDates: [{ startDate: ALT, spotsRemaining: 8, earlyBirdSpots: 2, earlyBirdSpotsRemaining: 1 }],
}
const docGiveBack = applyDateIncrement(incrementDoc, { startDate: MAIN }, 1, 5)
assert.equal(docGiveBack.earlyBirdSpotsRemaining, 3, 'doc pool clamped to quota 3')
const rowGiveBack = applyDateIncrement(incrementDoc, { startDate: ALT }, 1, 5)
assert.equal(rowGiveBack.departureDates?.[0].earlyBirdSpotsRemaining, 2, 'row counter clamped to its quota 2')
const noQuota = applyDateIncrement({ ...incrementDoc, earlyBirdSpots: null, departureDates: [] }, { startDate: MAIN }, 1, 2)
assert.equal(noQuota.earlyBirdSpotsRemaining, 4, 'without a quota the old behaviour is kept')

console.log('travel-stats give-back clamp: all assertions passed')
