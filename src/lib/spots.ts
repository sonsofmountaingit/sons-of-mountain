// --- Inventory counters (shared by the Stripe webhook decrement path and the
// --- admin order-transfer path). Per-departure-date allocation: the doc-level
// --- counters cover the main startDate; each departureDates row may carry its
// --- own counters.
import { departureRowForDate, sameDate, spotsForDate } from '@/lib/early-bird'

export { spotsForDate }

// Decrement targets: the booked date's own row counters when the doc uses
// per-date allocation, otherwise the doc-level counters (main-date allocation).
export function applyDateDecrement(doc: any, item: any, spotsDecrement: number, ebDecrement: number): { spotsAvailable: number; earlyBirdSpotsRemaining: number; departureDates?: any[] } {
  const docSpots = doc.spotsAvailable ?? 0
  const docEb = doc.earlyBirdSpotsRemaining ?? 0
  const row = departureRowForDate(doc.departureDates, item.startDate, doc.startDate) as { spotsRemaining?: number | null; earlyBirdSpotsRemaining?: number | null } | undefined
  const rowHasSpots = row?.spotsRemaining != null
  const rowHasEb = row?.earlyBirdSpotsRemaining != null
  if (!rowHasSpots && !rowHasEb) {
    return {
      spotsAvailable: Math.max(0, docSpots - spotsDecrement),
      earlyBirdSpotsRemaining: Math.max(0, docEb - ebDecrement),
    }
  }
  return {
    spotsAvailable: rowHasSpots ? docSpots : Math.max(0, docSpots - spotsDecrement),
    earlyBirdSpotsRemaining: rowHasEb ? docEb : Math.max(0, docEb - ebDecrement),
    departureDates: doc.departureDates.map((r: any) =>
      r === row
        ? {
            ...r,
            spotsRemaining: rowHasSpots ? Math.max(0, r.spotsRemaining - spotsDecrement) : r.spotsRemaining,
            earlyBirdSpotsRemaining: rowHasEb ? Math.max(0, r.earlyBirdSpotsRemaining - ebDecrement) : r.earlyBirdSpotsRemaining,
          }
        : r,
    ),
  }
}

// Give-back mirror of applyDateDecrement: adds the spots back to the row the
// item occupied, or to the doc-level counters when the item booked the main
// date. Used when an admin transfer releases the old item's allocation.
export function applyDateIncrement(doc: any, item: any, spotsIncrement: number, ebIncrement: number): { spotsAvailable: number; earlyBirdSpotsRemaining: number; departureDates?: any[] } {
  const docSpots = doc.spotsAvailable ?? 0
  const docEb = doc.earlyBirdSpotsRemaining ?? 0
  const row = departureRowForDate(doc.departureDates, item.startDate, doc.startDate) as { spotsRemaining?: number | null; earlyBirdSpotsRemaining?: number | null; earlyBirdSpots?: number | null } | undefined
  const rowHasSpots = row?.spotsRemaining != null
  const rowHasEb = row?.earlyBirdSpotsRemaining != null
  // A give-back must never restore more early-bird seats than the quota allows.
  const capEb = (current: number, quota: number | null | undefined) =>
    quota != null ? Math.min(quota, current + ebIncrement) : current + ebIncrement
  if (!rowHasSpots && !rowHasEb) {
    return {
      spotsAvailable: docSpots + spotsIncrement,
      earlyBirdSpotsRemaining: capEb(docEb, doc.earlyBirdSpots),
    }
  }
  return {
    spotsAvailable: rowHasSpots ? docSpots : docSpots + spotsIncrement,
    earlyBirdSpotsRemaining: rowHasEb ? docEb : capEb(docEb, doc.earlyBirdSpots),
    departureDates: doc.departureDates.map((r: any) =>
      r === row
        ? {
            ...r,
            spotsRemaining: rowHasSpots ? r.spotsRemaining + spotsIncrement : r.spotsRemaining,
            earlyBirdSpotsRemaining: rowHasEb ? capEb(r.earlyBirdSpotsRemaining, r.earlyBirdSpots) : r.earlyBirdSpotsRemaining,
          }
        : r,
    ),
  }
}

// Total remaining across the doc-level (main date) and all per-date rows —
// used for the soldOut status so other dates stay bookable when one date fills.
export function totalSpotsRemaining(doc: any, spotsAvailable: number, departureDates?: any[]): number {
  const rowSum = (departureDates ?? doc.departureDates ?? [])
    .filter((r: any) => r?.startDate && !sameDate(r.startDate, doc.startDate) && r.spotsRemaining != null)
    .reduce((s: number, r: any) => s + r.spotsRemaining, 0)
  return spotsAvailable + rowSum
}

export function getSpotsLabel(
  spotsAvailable: number | null | undefined,
  spotsTotal: number | null | undefined,
): number | null {
  if (spotsAvailable == null || spotsTotal == null || spotsTotal <= 0) return null
  return spotsAvailable <= spotsTotal * 0.5 ? spotsAvailable : spotsTotal
}

export function isSpotsLow(
  spotsAvailable: number | null | undefined,
  spotsTotal: number | null | undefined,
): boolean {
  if (spotsAvailable == null || spotsTotal == null || spotsTotal <= 0) return false
  return spotsAvailable <= spotsTotal * 0.5
}

/**
 * Returns the correct word for spots depending on count and language:
 * - BG: 1 -> "място", != 1 -> "места"
 * - EN: 1 -> "spot", != 1 -> "spots"
 */
export function getSpotWord(count: number, language: 'BG' | 'EN' = 'BG'): string {
  if (language === 'EN') {
    return count === 1 ? 'spot' : 'spots'
  }
  return count === 1 ? 'място' : 'места'
}

/**
 * Returns uppercase variant for badges:
 * - BG: 1 -> "МЯСТО", != 1 -> "МЕСТА"
 * - EN: 1 -> "SPOT", != 1 -> "SPOTS"
 */
export function getSpotWordUpper(count: number, language: 'BG' | 'EN' = 'BG'): string {
  if (language === 'EN') {
    return count === 1 ? 'SPOT' : 'SPOTS'
  }
  return count === 1 ? 'МЯСТО' : 'МЕСТА'
}

/**
 * Formats spots count with the right word:
 * e.g. formatSpots(1, 'BG') -> "1 място"
 *      formatSpots(3, 'BG') -> "3 места"
 */
export function formatSpots(count: number, language: 'BG' | 'EN' = 'BG'): string {
  return `${count} ${getSpotWord(count, language)}`
}
