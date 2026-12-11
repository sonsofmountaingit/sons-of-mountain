// Occupancy statistics for the admin Статистика view.
//
// Availability model (see src/lib/early-bird.ts and src/lib/spots.ts):
// - the doc-level counters (spotsTotal / spotsAvailable) belong to the main
//   startDate, and spotsTotal is the capacity of ONE departure;
// - every departureDates row carries its own spotsRemaining, except rows whose
//   counter is null — those share the doc-level counters;
// - a row duplicating the main startDate is ignored (the doc covers it).
// Occupancy comes from paid/partial orders and paid registrations, attributed to
// the departure the customer booked.
import { sameDate } from '@/lib/early-bird'

export type StatKind = 'trip' | 'destination' | 'program'

export type Occupant = {
  name: string
  email: string | null
  phone: string | null
  participantCount: number
  // seats charged the early-bird price on this item (orders only)
  earlyBirdCount: number
  status: string
  startDate: string | null
  source: 'registration' | 'order'
  recordId: string
}

export type DepartureBucket = {
  key: string
  // null for the bucket holding bookings without a usable date
  startDate: string | null
  endDate: string | null
  capacity: number | null
  remaining: number | null
  taken: number
  // true when this departure has no counter of its own and shares the doc-level one
  shared: boolean
  // early-bird seats sold on this departure, and this row's own early-bird counters
  earlyBirdTaken: number
  earlyBirdTotal: number | null
  earlyBirdRemaining: number | null
  occupants: Occupant[]
}

export type StatRow = {
  id: string
  kind: StatKind
  title: string
  capacity: number | null
  taken: number
  remaining: number | null
  dates: DepartureBucket[]
  // early-bird pool lives on the doc: total, remaining, and the seats sold from it
  earlyBirdTotal: number | null
  earlyBirdRemaining: number | null
  earlyBirdTaken: number
}

type DepartureDateRow = {
  startDate?: string | null
  endDate?: string | null
  spotsRemaining?: number | null
  earlyBirdSpots?: number | null
  earlyBirdSpotsRemaining?: number | null
}

export type BookableDoc = {
  id?: unknown
  title?: unknown
  name?: unknown
  startDate?: string | null
  endDate?: string | null
  spotsTotal?: number | null
  spotsAvailable?: number | null
  earlyBirdSpots?: number | null
  earlyBirdSpotsRemaining?: number | null
  departureDates?: DepartureDateRow[] | null
}

const idOf = (value: unknown): string | null => {
  if (value == null) return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id == null ? null : String(id)
  }
  return String(value) || null
}

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

const occupantPax = (record: Record<string, unknown>): number => {
  const participants = num(record.participantCount)
  if (participants != null) return participants
  const quantity = num(record.quantity)
  return quantity != null ? quantity : 1
}

function departureBuckets(doc: BookableDoc): DepartureBucket[] {
  const capacity = num(doc.spotsTotal)
  const mainDate = typeof doc.startDate === 'string' && doc.startDate ? doc.startDate : null
  const buckets: DepartureBucket[] = []

  if (mainDate) {
    buckets.push({
      key: `main:${mainDate}`,
      startDate: mainDate,
      endDate: typeof doc.endDate === 'string' ? doc.endDate : null,
      capacity,
      remaining: num(doc.spotsAvailable),
      taken: 0,
      shared: false,
      earlyBirdTaken: 0,
      earlyBirdTotal: null,
      earlyBirdRemaining: null,
      occupants: [],
    })
  }

  for (const row of doc.departureDates ?? []) {
    if (!row?.startDate || sameDate(row.startDate, mainDate)) continue
    const own = num(row.spotsRemaining)
    buckets.push({
      key: `row:${row.startDate}`,
      startDate: row.startDate,
      endDate: row.endDate ?? null,
      capacity,
      // without its own counter the row is served by the doc-level counter, which
      // the main bucket already reports
      remaining: own,
      taken: 0,
      shared: own == null,
      earlyBirdTaken: 0,
      earlyBirdTotal: num(row.earlyBirdSpots),
      earlyBirdRemaining: num(row.earlyBirdSpotsRemaining),
      occupants: [],
    })
  }

  return buckets
}

function bucketForDate(buckets: DepartureBucket[], startDate: string | null): DepartureBucket | undefined {
  if (!startDate) return undefined
  return buckets.find((b) => b.startDate && sameDate(b.startDate, startDate))
}

function emptyBucket(): DepartureBucket {
  return {
    key: 'undated',
    startDate: null,
    endDate: null,
    capacity: null,
    remaining: null,
    taken: 0,
    shared: false,
    earlyBirdTaken: 0,
    earlyBirdTotal: null,
    earlyBirdRemaining: null,
    occupants: [],
  }
}

export function buildStatRow(kind: StatKind, doc: BookableDoc): StatRow {
  const buckets = departureBuckets(doc)
  const undated = emptyBucket()
  const dates = [...buckets, undated]
  return {
    id: String(doc.id ?? ''),
    kind,
    title: String(doc.title ?? doc.name ?? ''),
    capacity: null,
    taken: 0,
    remaining: null,
    dates,
    earlyBirdTotal: num(doc.earlyBirdSpots),
    earlyBirdRemaining: num(doc.earlyBirdSpotsRemaining),
    earlyBirdTaken: 0,
  }
}

function addOccupant(row: StatRow, occupant: Occupant) {
  const target = bucketForDate(row.dates, occupant.startDate) ?? row.dates[row.dates.length - 1]
  target.taken += occupant.participantCount
  target.earlyBirdTaken += occupant.earlyBirdCount
  target.occupants.push(occupant)
}

function finalize(row: StatRow): StatRow {
  const real = row.dates.filter((b) => b.key !== 'undated')
  // A shared departure draws from the doc-level counter, so it must not add its own
  // capacity — otherwise the totals would claim more seats than exist.
  const capacityParts = real.filter((b) => !b.shared && b.capacity != null)
  const remainingParts = real.filter((b) => !b.shared && b.remaining != null)
  const taken = real.reduce((sum, b) => sum + b.taken, 0)
  // Early-bird seats are normal seats with a different price. A departure consumes
  // the doc-level early-bird pool unless it holds a counter of its own; those own
  // counters have no per-departure quota, so they cannot be recomputed.
  const earlyBirdTaken = real.reduce((sum, b) => sum + (b.earlyBirdRemaining == null ? b.earlyBirdTaken : 0), 0)
  return {
    ...row,
    capacity: capacityParts.length ? capacityParts.reduce((sum, b) => sum + (b.capacity as number), 0) : null,
    remaining: remainingParts.length ? remainingParts.reduce((sum, b) => sum + (b.remaining as number), 0) : null,
    taken,
    earlyBirdTaken,
  }
}

export function buildTravelStats(input: {
  trips: BookableDoc[]
  programs: BookableDoc[]
  destinations: BookableDoc[]
  registrations: Record<string, unknown>[]
  orders: Record<string, unknown>[]
}): StatRow[] {
  const rows = new Map<string, StatRow>()
  const register = (kind: StatKind, docs: BookableDoc[]) => {
    for (const doc of docs) {
      const row = buildStatRow(kind, doc)
      rows.set(`${kind}:${row.id}`, row)
    }
  }
  register('trip', input.trips)
  register('program', input.programs)
  register('destination', input.destinations)

  const locate = (record: Record<string, unknown>): StatRow | undefined => {
    const key =
      (idOf(record.trip) && `trip:${idOf(record.trip)}`) ||
      (idOf(record.program) && `program:${idOf(record.program)}`) ||
      (idOf(record.destination) && `destination:${idOf(record.destination)}`) ||
      null
    return key ? rows.get(key) : undefined
  }

  for (const registration of input.registrations) {
    const row = locate(registration)
    if (!row) continue
    addOccupant(row, {
      name: [registration.firstName, registration.lastName].filter(Boolean).join(' ') || String(registration.email ?? ''),
      email: (registration.email as string) ?? null,
      phone: (registration.phone as string) ?? null,
      participantCount: occupantPax(registration),
      earlyBirdCount: 0,
      status: String(registration.status ?? ''),
      startDate: (registration.startDate as string) ?? null,
      source: 'registration',
      recordId: String(registration.id ?? ''),
    })
  }

  for (const order of input.orders) {
    for (const item of (order.items as Record<string, unknown>[]) ?? []) {
      const row = locate(item)
      if (!row) continue
      addOccupant(row, {
        name: [order.firstName, order.lastName].filter(Boolean).join(' ') || String(order.email ?? ''),
        email: (order.email as string) ?? null,
        phone: (order.phone as string) ?? null,
        participantCount: occupantPax(item),
        earlyBirdCount: num(item.earlyBirdCount) ?? 0,
        status: String(order.status ?? ''),
        startDate: (item.startDate as string) ?? null,
        source: 'order',
        recordId: String(order.id ?? ''),
      })
    }
  }

  return Array.from(rows.values())
    .map(finalize)
    .sort((a, b) => a.title.localeCompare(b.title))
}

export type ReconciliationPlan = {
  // doc-level counter to write for the main departure, null when it must not change
  docSpotsAvailable: number | null
  // doc-level early-bird counter, null when the item has no pool or it already matches
  docEarlyBirdSpotsRemaining: number | null
  // per-row counters to write; rows sharing the doc counter are never touched
  rows: { startDate: string; spotsRemaining: number }[]
  // per-departure early-bird counters, only for rows that declare their own quota
  rowsEarlyBird: { startDate: string; earlyBirdSpotsRemaining: number }[]
  // counters that are too low when judged from the records we can see, but raising
  // them could hand out seats that were already sold on dates we cannot attribute
  withheld: string[]
}

// Makes the stored counters agree with the bookings we can see: a departure gets
// capacity - taken. Shared-counter rows are left alone because their number lives
// on the doc, and items without a capacity are untouched.
export function planReconciliation(row: StatRow): ReconciliationPlan {
  const plan: ReconciliationPlan = {
    docSpotsAvailable: null,
    docEarlyBirdSpotsRemaining: null,
    rows: [],
    rowsEarlyBird: [],
    withheld: [],
  }
  const undated = row.dates.find((b) => b.key === 'undated')
  // Bookings without a departure cannot be attributed to any counter, so both a raise
  // (resurrecting sold seats) and a raise-to-capacity (overstating what is free) are
  // wrong. Such items are left untouched and flagged.
  if ((undated?.taken ?? 0) > 0 || (undated?.earlyBirdTaken ?? 0) > 0) {
    plan.withheld.push('undated-bookings')
    return plan
  }
  for (const bucket of row.dates) {
    if (bucket.key === 'undated' || bucket.capacity == null) continue
    const next = Math.max(0, bucket.capacity - bucket.taken)
    if (bucket.key.startsWith('main:')) {
      if (bucket.remaining !== next) plan.docSpotsAvailable = next
      continue
    }
    if (bucket.shared || !bucket.startDate) continue
    if (bucket.remaining !== next) plan.rows.push({ startDate: bucket.startDate, spotsRemaining: next })
    // a departure that declares its own early-bird quota can be verified too
    if (bucket.earlyBirdTotal != null) {
      const nextEarlyBird = Math.max(0, bucket.earlyBirdTotal - bucket.earlyBirdTaken)
      if (bucket.earlyBirdRemaining !== nextEarlyBird) {
        plan.rowsEarlyBird.push({ startDate: bucket.startDate, earlyBirdSpotsRemaining: nextEarlyBird })
      }
    }
  }
  // early-bird pool is doc-level: total minus the seats sold at early-bird price
  if (row.earlyBirdTotal != null) {
    const nextEarlyBird = Math.max(0, row.earlyBirdTotal - row.earlyBirdTaken)
    if (row.earlyBirdRemaining !== nextEarlyBird) plan.docEarlyBirdSpotsRemaining = nextEarlyBird
  }
  return plan
}
