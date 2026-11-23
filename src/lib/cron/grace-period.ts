import { getPayload } from 'payload'
import config from '@payload-config'
import { escapeHtml } from '@/lib/escape-html'
import { notifyWaitlist } from '@/lib/stripe-webhooks'
import { applyDateIncrement, totalSpotsRemaining } from '@/lib/spots'

type BasePayload = ReturnType<typeof getPayload> extends Promise<infer T> ? T : never

export const BOOKABLE_COLLECTIONS = { trip: 'trips', program: 'programs', destination: 'destinations' } as const

async function getGracePeriodDays(payload: BasePayload, doc: any, collection: 'orders' | 'registrations'): Promise<number> {
  try {
    let bookable: { collection: string; id: string } | null = null
    const relId = (rel: any) => (typeof rel === 'string' ? rel : rel?.id)
    if (collection === 'registrations') {
      if (doc.trip) bookable = { collection: 'trips', id: relId(doc.trip) }
      else if (doc.program) bookable = { collection: 'programs', id: relId(doc.program) }
      else if (doc.destination) bookable = { collection: 'destinations', id: relId(doc.destination) }
    } else {
      const item = (doc.items ?? []).find((i: any) => i.itemType in BOOKABLE_COLLECTIONS)
      if (item) {
        const id = relId(item[item.itemType])
        if (id) bookable = { collection: (BOOKABLE_COLLECTIONS as any)[item.itemType], id }
      }
    }
    if (!bookable) return 5
    const record = await payload.findByID({ collection: bookable.collection as any, id: bookable.id }).catch(() => null)
    return (record as any)?.graceperiodDays ?? 5
  } catch {
    return 5
  }
}

// Releases the allocation the way the checkout webhook consumed it: a booking
// on a per-departure-date row gives its spots back to that row's counters via
// applyDateIncrement, a main-date booking back to the doc-level counters.
// Early-bird give-back mirrors the webhook's decrement rule: the booking's
// own earlyBirdCount when known, otherwise the same Math.min(participants,
// remaining EB) fallback the webhook applied. Registrations never consume EB
// (decrementRegistrationSpots is doc-level regular-only), so their release
// gives back regular spots only.
export async function freeSpotAndNotifyWaitlist(payload: BasePayload, doc: any, collection: 'orders' | 'registrations') {
  const relId = (rel: any) => (typeof rel === 'string' ? rel : rel?.id)
  const bump = async (bookableCollection: 'trips' | 'programs' | 'destinations', id: string, item: any, participantCount: number, ebCount: number | null) => {
    const record = await payload.findByID({ collection: bookableCollection, id }).catch(() => null)
    if (!record) return
    // ebCount === null means "unknown": mirror the webhook's fallback heuristic
    // instead of inventing (or withholding) early-bird give-back.
    const ebGiveBack = ebCount ?? Math.min(participantCount, (record as any).earlyBirdSpotsRemaining ?? 0)
    const inc = applyDateIncrement(record, item, participantCount, ebGiveBack)
    const statusField = bookableCollection === 'destinations' ? 'bookingStatus' : 'status'
    await payload.update({
      collection: bookableCollection,
      id,
      data: {
        spotsAvailable: inc.spotsAvailable,
        earlyBirdSpotsRemaining: inc.earlyBirdSpotsRemaining,
        ...(inc.departureDates ? { departureDates: inc.departureDates } : {}),
        ...(bookableCollection === 'destinations' ? { availableSpots: inc.spotsAvailable } : {}),
        [statusField]: totalSpotsRemaining(record, inc.spotsAvailable, inc.departureDates) === 0 ? 'soldOut' : 'active',
      } as any,
    })
    await notifyWaitlist(payload, bookableCollection === 'trips' ? 'trip' : bookableCollection === 'programs' ? 'program' : 'destination', id)
  }

  if (collection === 'registrations') {
    // Registrations never consume per-date rows (no startDate on the collection,
    // decrementRegistrationSpots is doc-level only), so their release must stay
    // doc-level and regular-spots only.
    const participantCount = doc.participantCount ?? 1
    const emptyItem = {}
    if (doc.trip) await bump('trips', relId(doc.trip), emptyItem, participantCount, 0)
    else if (doc.program) await bump('programs', relId(doc.program), emptyItem, participantCount, 0)
    else if (doc.destination) await bump('destinations', relId(doc.destination), emptyItem, participantCount, 0)
  } else {
    for (const item of (doc.items ?? []) as any[]) {
      if (!(item.itemType in BOOKABLE_COLLECTIONS)) continue
      const id = relId(item[item.itemType])
      if (!id) continue
      // null EB = unknown → bump mirrors the webhook's Math.min fallback
      await bump((BOOKABLE_COLLECTIONS as any)[item.itemType], id, item, item.quantity ?? item.participantCount ?? 1, item.earlyBirdCount ?? null)
    }
  }
}

async function cancelAndFreeSpot(payload: BasePayload, doc: any, collection: 'orders' | 'registrations') {
  // Only release a spot after the cancellation is durably stored. This prevents a
  // stale/manual flag from repeatedly increasing availability on later cron runs.
  const cancelled = await payload.update({ collection, id: doc.id, data: { status: 'cancelled', manualCancelRequested: false } as any })
  if ((cancelled as any).status !== 'cancelled') {
    throw new Error(`Unable to cancel ${collection} ${doc.id}; spot was not released.`)
  }
  await freeSpotAndNotifyWaitlist(payload, cancelled, collection)
}

// Run daily — sends overdue notices for failed installments, then auto-cancels once the
// configured grace period has elapsed with no successful retry. Also honors manualCancelRequested.
export async function runGracePeriodCheck() {
  const payload = await getPayload({ config })
  const { resend } = await import('@/lib/resend')
  const from = process.env.RESEND_FROM_EMAIL ?? 'noreply@sonsofmountain.com'
  const now = new Date()

  for (const collection of ['orders', 'registrations'] as const) {
    // Manual override — admin-requested immediate cancellation
    const manualDocs = await payload.find({
      collection,
      where: { and: [{ manualCancelRequested: { equals: true } }, { status: { not_equals: 'cancelled' } }] },
      limit: 50,
    })
    for (const doc of manualDocs.docs as any[]) {
      await cancelAndFreeSpot(payload, doc, collection)
    }

    // Automated grace-period flow for failed installments
    const docs = await payload.find({
      collection,
      where: {
        and: [
          { paymentMode: { equals: 'installments' } },
          { status: { not_equals: 'cancelled' } },
        ],
      },
      limit: 100,
    })

    for (const doc of docs.docs as any[]) {
      const installments = (doc.installments ?? []) as any[]
      const failedRow = installments.find((r) => r.status === 'failed' && r.firstFailedAt)
      if (!failedRow) continue

      if (!failedRow.overdueNoticeSent && doc.email) {
        const safeFirstName = escapeHtml(String(doc.firstName ?? ''))
        await resend.emails.send({
          from,
          to: doc.email,
          subject: `Payment overdue — action required`,
          html: `<p>Hi ${safeFirstName},</p><p>We were unable to charge your payment method for the <strong>${escapeHtml(failedRow.label)}</strong> installment of <strong>€${failedRow.amount.toFixed(2)}</strong>. Please update your payment details within the grace period to avoid cancellation.</p>`,
        }).catch(() => {})

        const idx = installments.findIndex((r) => r === failedRow)
        installments[idx] = { ...failedRow, overdueNoticeSent: true }
        await payload.update({ collection, id: doc.id, data: { installments } as any })
        continue
      }

      const gracePeriodDays = await getGracePeriodDays(payload, doc, collection)
      const firstFailedAt = new Date(failedRow.firstFailedAt)
      const daysSinceFailed = Math.floor((now.getTime() - firstFailedAt.getTime()) / 86400000)

      if (daysSinceFailed >= gracePeriodDays) {
        await cancelAndFreeSpot(payload, doc, collection)
      }
    }
  }
}
