// A departure must carry its own allocation: with several dates, each date sells
// its own full allotment instead of sharing the doc-level pool.
import assert from 'node:assert/strict'
import { ensurePerDateSpots } from './ensurePerDateSpots'

const MAIN = '2027-01-17T12:00:00.000Z'
const ALT1 = '2027-02-18T12:00:00.000Z'
const ALT2 = '2027-03-18T12:00:00.000Z'

const run = (data: Record<string, unknown>) =>
  (ensurePerDateSpots as unknown as (args: { data: Record<string, unknown> }) => Record<string, unknown>)({ data })

// rows without a counter get the full allocation, rows keeping their own are untouched
const filled = run({
  spotsTotal: 12,
  startDate: MAIN,
  departureDates: [
    { startDate: MAIN, spotsRemaining: null }, // duplicates the main date
    { startDate: ALT1, spotsRemaining: null },
    { startDate: ALT2, spotsRemaining: 7 },
  ],
})
const rows = filled.departureDates as Record<string, unknown>[]
assert.equal(rows[0].spotsRemaining, null, 'the main-date row stays with the doc counter')
assert.equal(rows[1].spotsRemaining, 12, 'new date starts with the full allocation')
assert.equal(rows[2].spotsRemaining, 7, 'an explicit counter is never overwritten')

// nothing happens without a total or without dates
assert.deepEqual(
  (run({ spotsTotal: null, startDate: MAIN, departureDates: [{ startDate: ALT1, spotsRemaining: null }] }).departureDates as Record<string, unknown>[])[0].spotsRemaining,
  null,
  'no total means nothing to allocate',
)
assert.deepEqual(run({ spotsTotal: 12, startDate: MAIN, departureDates: [] }).departureDates, [])

// a row added without a startDate is left alone rather than guessed
const partial = run({ spotsTotal: 12, startDate: MAIN, departureDates: [{ startDate: null, spotsRemaining: null }] })
assert.equal((partial.departureDates as Record<string, unknown>[])[0].spotsRemaining, null)

console.log('per-date allocation hook: all assertions passed')
