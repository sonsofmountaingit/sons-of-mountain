import type { CollectionBeforeChangeHook } from 'payload'
import { sameDate } from '@/lib/early-bird'

/**
 * Every departure carries its own full seat allocation. A departure row without
 * a spotsRemaining counter falls back to the doc-level pool, which makes several
 * dates share one allotment — something we do not want.
 *
 * This hook fills the missing counters from spotsTotal on save, so a new date
 * always starts with the item's full allocation. Existing bookings are not
 * consulted here: the doc-level counter keeps whatever the admin/decrement logic
 * already holds for the main date, and a fresh date starts full.
 *
 * Rows that duplicate the main startDate are left alone — the doc counters cover
 * that date.
 */
export const ensurePerDateSpots: CollectionBeforeChangeHook = ({ data }) => {
  const total = typeof data?.spotsTotal === 'number' ? data.spotsTotal : null
  const mainDate = typeof data?.startDate === 'string' ? data.startDate : null
  const rows = Array.isArray(data?.departureDates) ? data.departureDates : null
  if (total == null || !rows?.length) return data

  data.departureDates = rows.map((row: Record<string, unknown>) => {
    const startDate = typeof row?.startDate === 'string' ? row.startDate : null
    if (!startDate || sameDate(startDate, mainDate)) return row
    if (row.spotsRemaining != null) return row
    return { ...row, spotsRemaining: total }
  })

  return data
}
