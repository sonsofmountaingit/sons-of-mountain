// Regression guard for the counters touched today: a sale followed by a refund
// must return the exact numbers it started from, for doc-level and per-date
// counters, and the early-bird clamp must only bite at the quota.
import assert from 'node:assert/strict'
import { applyDateDecrement, applyDateIncrement, totalSpotsRemaining } from './spots'

const MAIN = '2027-01-02T12:00:00.000Z'
const ALT = '2027-03-06T12:00:00.000Z'
const item = { startDate: ALT }

// doc-level only
const plain: any = { spotsAvailable: 10, earlyBirdSpots: 4, earlyBirdSpotsRemaining: 3, startDate: MAIN, departureDates: [] }
const dec = applyDateDecrement(plain, { startDate: MAIN }, 2, 1)
assert.equal(dec.spotsAvailable, 8)
assert.equal(dec.earlyBirdSpotsRemaining, 2)
const back = applyDateIncrement({ ...plain, ...dec, departureDates: [] }, { startDate: MAIN }, 2, 1)
assert.equal(back.spotsAvailable, 10, 'seats restored exactly')
assert.equal(back.earlyBirdSpotsRemaining, 3, 'early-bird restored exactly, quota 4 not reached')

// per-date row with its own counters and its own early-bird quota
const withRow: any = {
  spotsAvailable: 10,
  earlyBirdSpots: 4,
  earlyBirdSpotsRemaining: 3,
  startDate: MAIN,
  departureDates: [
    { startDate: MAIN, spotsRemaining: null, earlyBirdSpotsRemaining: null, earlyBirdSpots: null },
    { startDate: ALT, spotsRemaining: 5, earlyBirdSpotsRemaining: 2, earlyBirdSpots: 2 },
  ],
}
const decRow = applyDateDecrement(withRow, item, 1, 2)
assert.equal(decRow.departureDates?.[1].spotsRemaining, 4)
assert.equal(decRow.departureDates?.[1].earlyBirdSpotsRemaining, 0)
assert.equal(decRow.spotsAvailable, 10, 'doc seats untouched when the row owns its counter')
const backRow = applyDateIncrement({ ...withRow, ...decRow }, item, 1, 2)
assert.equal(backRow.departureDates?.[1].spotsRemaining, 5)
assert.equal(backRow.departureDates?.[1].earlyBirdSpotsRemaining, 2, 'row early-bird restored exactly')

// the clamp bites only when a give-back would exceed the quota
const exhausted: any = { ...withRow, departureDates: [{ startDate: ALT, spotsRemaining: 5, earlyBirdSpotsRemaining: 0, earlyBirdSpots: 2 }] }
const overGive = applyDateIncrement(exhausted, item, 0, 5)
assert.equal(overGive.departureDates?.[0].earlyBirdSpotsRemaining, 2, 'never above quota')

// a doc without any quota keeps the old unrestricted behaviour
const noQuota: any = { spotsAvailable: 10, earlyBirdSpotsRemaining: 1, startDate: MAIN, departureDates: [] }
assert.equal(applyDateIncrement(noQuota, { startDate: MAIN }, 1, 2).earlyBirdSpotsRemaining, 3)

// soldOut maths still sums the doc counter plus every distinct departure, and the
// main-date duplicate row (no own counter) is not counted twice
assert.equal(totalSpotsRemaining(withRow, 10, withRow.departureDates), 15, 'doc 10 + second date 5')
assert.equal(totalSpotsRemaining({ ...withRow, departureDates: [{ startDate: ALT, spotsRemaining: 5 }] }, 10, [{ startDate: ALT, spotsRemaining: 5 }]), 15)

console.log('spots counters: all regression assertions passed')
