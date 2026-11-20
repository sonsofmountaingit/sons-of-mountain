import { getPayload } from 'payload'
import config from '@payload-config'
import { hasTravelEnded } from '@/lib/travel-status'
import { sameDate } from '@/lib/early-bird'

type OrderItem = {
  itemType?: string
  trip?: string | number | { id: string | number } | null
  program?: string | number | { id: string | number } | null
  destination?: string | number | { id: string | number } | null
  quantity?: number
  participantCount?: number
  earlyBirdCount?: number
  startDate?: string | null
}

// A paid first installment or deposit reserves the participant's place. It remains
// occupied until the grace-period job cancels a failed payment plan.
type PaidOrder = { items?: OrderItem[] }

type Registration = {
  status?: string
  trip?: string | number | { id: string | number } | null
  program?: string | number | { id: string | number } | null
  destination?: string | number | { id: string | number } | null
  participantCount?: number
}

function relatedId(value: string | number | { id: string | number } | null | undefined): string | null {
  if (value == null) return null
  return typeof value === 'object' ? String(value.id) : String(value)
}

async function bookedSpots(payload: Awaited<ReturnType<typeof getPayload>>, itemType: 'trip' | 'program' | 'destination', itemId: string, rowStartDates?: string[]): Promise<number> {
  const [orders, registrations] = await Promise.all([
    payload.find({
      collection: 'orders',
      where: { status: { in: ['paid', 'partial'] } },
      limit: 0,
      pagination: false,
      depth: 0,
    }),
    payload.find({
      collection: 'registrations',
      where: { status: { in: ['pending', 'confirmed', 'paid'] } },
      limit: 0,
      pagination: false,
      depth: 0,
    }),
  ])

  const orderSpots = (orders.docs as PaidOrder[]).reduce((total, order) => total + (order.items ?? []).reduce((itemTotal, item) => {
    if (item.itemType !== itemType || relatedId(item[itemType]) !== itemId) return itemTotal
    // Bookings on a per-date departure row belong to that row's allocation, not
    // the doc-level (main-date) counter — only the webhook decrements rows.
    if (rowStartDates?.length && item.startDate && rowStartDates.some((d) => sameDate(d, item.startDate))) return itemTotal
    return itemTotal + (item.quantity ?? item.participantCount ?? 1)
  }, 0), 0)

  const registrationSpots = (registrations.docs as Registration[]).reduce((total, registration) => {
    if (relatedId(registration[itemType]) !== itemId) return total
    return total + (registration.participantCount ?? 1)
  }, 0)

  return orderSpots + registrationSpots
}

async function bookedEarlyBirdSpots(
  payload: Awaited<ReturnType<typeof getPayload>>,
  itemType: 'trip' | 'program' | 'destination',
  itemId: string,
  rowStartDates?: string[],
): Promise<number> {
  const { docs } = await payload.find({
    collection: 'orders',
    where: { status: { in: ['paid', 'partial'] } },
    limit: 0,
    pagination: false,
    depth: 0,
  })

  return (docs as PaidOrder[]).reduce((total, order) => total + (order.items ?? []).reduce((itemTotal, item) => {
    if (item.itemType !== itemType || relatedId(item[itemType]) !== itemId) return itemTotal
    // Bookings on a per-date departure row belong to that row's allocation, not
    // the doc-level (main-date) counter — only the webhook decrements rows.
    if (rowStartDates?.length && (item as OrderItem & { startDate?: string }).startDate && rowStartDates.some((d) => sameDate(d, (item as OrderItem & { startDate?: string }).startDate))) return itemTotal
    return itemTotal + ((item as OrderItem & { earlyBirdCount?: number }).earlyBirdCount ?? 0)
  }, 0), 0)
}

export async function runSyncSoldOut(): Promise<{ ok: true; updated: number }> {
  const payload = await getPayload({ config })

  const { docs: trips } = await payload.find({
    collection: 'trips',
    where: { and: [{ status: { not_equals: 'draft' } }, { status: { not_equals: 'archived' } }] },
    limit: 500,
    pagination: false,
  })

  let updated = 0
  for (const trip of trips) {
    const t = trip as { id: string; spotsAvailable?: number; spotsTotal?: number; earlyBirdSpots?: number | null; earlyBirdSpotsRemaining?: number | null; endDate?: string | null; startDate?: string | null; departureDates?: { startDate?: string | null; spotsRemaining?: number | null; earlyBirdSpotsRemaining?: number | null }[] | null }
    // Only rows with their own counters draw from a separate allocation.
    const tripRowDates = (t.departureDates ?? []).filter((r) => r?.spotsRemaining != null).map((r) => r.startDate).filter((s): s is string => !!s && !sameDate(s, t.startDate))
    const spotsAvailable = Math.max(0, (t.spotsTotal ?? 0) - await bookedSpots(payload, 'trip', String(t.id), tripRowDates))
    const tripEbRowDates = (t.departureDates ?? []).filter((r) => r?.earlyBirdSpotsRemaining != null).map((r) => r.startDate).filter((s): s is string => !!s && !sameDate(s, t.startDate))
    const earlyBirdSpotsRemaining = t.earlyBirdSpots == null
      ? null
      : Math.max(0, t.earlyBirdSpots - await bookedEarlyBirdSpots(payload, 'trip', String(t.id), tripEbRowDates))
    const rowSpotsLeft = (t.departureDates ?? []).filter((r) => r?.startDate && !sameDate(r.startDate, t.startDate) && r.spotsRemaining != null).reduce((s, r) => s + (r.spotsRemaining ?? 0), 0)
    const status = hasTravelEnded(t.endDate) ? 'archived' : (spotsAvailable + rowSpotsLeft) === 0 ? 'soldOut' : 'active'
    if (t.spotsAvailable !== spotsAvailable || t.earlyBirdSpotsRemaining !== earlyBirdSpotsRemaining || (trip as { status?: string }).status !== status) {
      await payload.update({ collection: 'trips', id: t.id, data: { spotsAvailable, earlyBirdSpotsRemaining, status } })
      updated++
    }
  }

  const { docs: programs } = await payload.find({
    collection: 'programs',
    where: { and: [{ status: { not_equals: 'draft' } }, { status: { not_equals: 'archived' } }] },
    limit: 500,
    pagination: false,
  })

  for (const program of programs) {
    const p = program as { id: string; spotsAvailable?: number; spotsTotal?: number; earlyBirdSpots?: number | null; earlyBirdSpotsRemaining?: number | null; endDate?: string | null }
    const spotsAvailable = Math.max(0, (p.spotsTotal ?? 0) - await bookedSpots(payload, 'program', String(p.id)))
    const earlyBirdSpotsRemaining = p.earlyBirdSpots == null
      ? null
      : Math.max(0, p.earlyBirdSpots - await bookedEarlyBirdSpots(payload, 'program', String(p.id)))
    const status = hasTravelEnded(p.endDate) ? 'archived' : spotsAvailable === 0 ? 'soldOut' : 'active'
    if (p.spotsAvailable !== spotsAvailable || p.earlyBirdSpotsRemaining !== earlyBirdSpotsRemaining || (program as { status?: string }).status !== status) {
      await payload.update({ collection: 'programs', id: p.id, data: { spotsAvailable, earlyBirdSpotsRemaining, status } })
      updated++
    }
  }

  const { docs: destinations } = await payload.find({
    collection: 'destinations',
    where: { and: [{ _status: { not_equals: 'draft' } }, { bookingStatus: { not_equals: 'archived' } }] },
    limit: 500,
    pagination: false,
  })

  for (const destination of destinations) {
    const d = destination as { id: string; spotsAvailable?: number; availableSpots?: number; spotsTotal?: number; earlyBirdSpots?: number | null; earlyBirdSpotsRemaining?: number | null; endDate?: string | null; startDate?: string | null; departureDates?: { startDate?: string | null; spotsRemaining?: number | null; earlyBirdSpotsRemaining?: number | null }[] | null }
    // Only rows with their own counters draw from a separate allocation.
    const destRowDates = (d.departureDates ?? []).filter((r) => r?.spotsRemaining != null).map((r) => r.startDate).filter((s): s is string => !!s && !sameDate(s, d.startDate))
    const spotsAvailable = Math.max(0, (d.spotsTotal ?? 0) - await bookedSpots(payload, 'destination', String(d.id), destRowDates))
    const destEbRowDates = (d.departureDates ?? []).filter((r) => r?.earlyBirdSpotsRemaining != null).map((r) => r.startDate).filter((s): s is string => !!s && !sameDate(s, d.startDate))
    const earlyBirdSpotsRemaining = d.earlyBirdSpots == null
      ? null
      : Math.max(0, d.earlyBirdSpots - await bookedEarlyBirdSpots(payload, 'destination', String(d.id), destEbRowDates))
    const rowSpotsLeft = (d.departureDates ?? []).filter((r) => r?.startDate && !sameDate(r.startDate, d.startDate) && r.spotsRemaining != null).reduce((s, r) => s + (r.spotsRemaining ?? 0), 0)
    const bookingStatus = hasTravelEnded(d.endDate) ? 'archived' : (spotsAvailable + rowSpotsLeft) === 0 ? 'soldOut' : 'active'
    if (d.spotsAvailable !== spotsAvailable || d.availableSpots !== spotsAvailable || d.earlyBirdSpotsRemaining !== earlyBirdSpotsRemaining || (destination as { bookingStatus?: string }).bookingStatus !== bookingStatus) {
      await payload.update({ collection: 'destinations', id: d.id, data: { spotsAvailable, availableSpots: spotsAvailable, earlyBirdSpotsRemaining, bookingStatus } })
      updated++
    }
  }

  return { ok: true, updated }
}
