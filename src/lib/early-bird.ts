// Per-departure-date allocation: the doc-level counters cover the main
// startDate; each departureDates row may carry its own counters. Rows without
// one fall back to the doc-level counters.
export type DepartureDateRow = {
  startDate?: string | null
  endDate?: string | null
  spotsRemaining?: number | null
  earlyBirdUntil?: string | null
  earlyBirdSpotsRemaining?: number | null
} | null | undefined

export function sameDate(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false
  const ta = new Date(a).getTime()
  const tb = new Date(b).getTime()
  return Number.isFinite(ta) && ta === tb
}

// The departure-date row for a booked start date. Rows duplicating the main date
// are ignored — the main date is covered by the doc-level counters.
export function departureRowForDate(
  departureDates: DepartureDateRow[] | null | undefined,
  selectedStartDate: string | null | undefined,
  mainStartDate?: string | null,
): DepartureDateRow {
  if (!selectedStartDate) return undefined
  return (departureDates ?? []).find(
    (r) => r?.startDate && sameDate(r.startDate, selectedStartDate) && !sameDate(r.startDate, mainStartDate),
  )
}

// Early-bird spots remaining for the selected date: the row's own counter when
// set, otherwise the doc-level counter.
export function earlyBirdSpotsForDate(
  departureDates: DepartureDateRow[] | null | undefined,
  selectedStartDate: string | null | undefined,
  docLevel: number | null | undefined,
  mainStartDate?: string | null,
): number | null {
  const row = departureRowForDate(departureDates, selectedStartDate, mainStartDate)
  if (row?.earlyBirdSpotsRemaining != null) return row.earlyBirdSpotsRemaining
  return docLevel ?? null
}

// Spots remaining for the selected date: the row's own counter when set,
// otherwise the doc-level counter.
export function spotsForDate(
  departureDates: DepartureDateRow[] | null | undefined,
  selectedStartDate: string | null | undefined,
  docLevel: number | null | undefined,
  mainStartDate?: string | null,
): number | null {
  const row = departureRowForDate(departureDates, selectedStartDate, mainStartDate)
  if (row?.spotsRemaining != null) return row.spotsRemaining
  return docLevel ?? null
}

// Early-bird deadline for the selected date: the row's own deadline when set,
// otherwise the doc-level deadline.
export function earlyBirdUntilForDate(
  departureDates: DepartureDateRow[] | null | undefined,
  selectedStartDate: string | null | undefined,
  docLevel: string | null | undefined,
  mainStartDate?: string | null,
): string | null {
  const row = departureRowForDate(departureDates, selectedStartDate, mainStartDate)
  if (row?.earlyBirdUntil) return row.earlyBirdUntil
  return docLevel ?? null
}

// Best remaining allocation across the main date and all dated rows — used by
// page-level badges that don't know which date the visitor will pick.
export function docEarlyBirdSpotsRemaining(doc: {
  earlyBirdSpotsRemaining?: number | null
  earlyBirdSpots?: number | null
  departureDates?: DepartureDateRow[] | null
  startDate?: string | null
}): number | null {
  const docLevel = doc.earlyBirdSpotsRemaining ?? doc.earlyBirdSpots ?? null
  const rowValues = (doc.departureDates ?? [])
    .filter((r): r is NonNullable<DepartureDateRow> => !!r?.startDate && !sameDate(r.startDate, doc.startDate) && r.earlyBirdSpotsRemaining != null)
    .map((r) => r.earlyBirdSpotsRemaining as number)
  if (!rowValues.length) return docLevel
  return Math.max(docLevel ?? 0, ...rowValues)
}

export function docSpotsRemaining(doc: {
  spotsAvailable?: number | null
  departureDates?: DepartureDateRow[] | null
  startDate?: string | null
}): number | null {
  const docLevel = doc.spotsAvailable ?? null
  const rowValues = (doc.departureDates ?? [])
    .filter((r): r is NonNullable<DepartureDateRow> => !!r?.startDate && !sameDate(r.startDate, doc.startDate) && r.spotsRemaining != null)
    .map((r) => r.spotsRemaining as number)
  if (!rowValues.length) return docLevel
  return Math.max(docLevel ?? 0, ...rowValues)
}
