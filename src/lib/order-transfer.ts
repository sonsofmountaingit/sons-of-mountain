import type { BasePayload } from 'payload'
import { claimIdempotencyKey, releaseIdempotencyKey } from '@/lib/security/rate-limit'
import { applyDateIncrement, spotsForDate, totalSpotsRemaining } from '@/lib/spots'
import { departureRowForDate, earlyBirdSpotsForDate, earlyBirdUntilForDate, sameDate } from '@/lib/early-bird'
import { getDynamicPrice, getPriceBreakdown } from '@/lib/pricing/dynamic'
import { decrementOrderItemsSpotsAndStockUnlocked, notifyWaitlist } from '@/lib/stripe-webhooks'

const TRANSFERABLE = {
  trips: { itemType: 'trip', field: 'trip', statusField: 'status', label: 'trip' },
  programs: { itemType: 'program', field: 'program', statusField: 'status', label: 'program' },
  destinations: { itemType: 'destination', field: 'destination', statusField: 'bookingStatus', label: 'destination' },
} as const

type TransferableCollection = keyof typeof TRANSFERABLE

function relationIdOf(value: unknown): string | number | undefined {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'string' || typeof id === 'number') return id
  }
  return undefined
}

// A mixed (polymorphic) relationship arrives from the admin UI as
// { relationTo, value } or as a bare id; normalise both to a collection + id.
function normalizeTransferTarget(raw: unknown): { collection: TransferableCollection; id: string | number } | null {
  let collection: unknown = raw
  let value: unknown = raw
  if (raw && typeof raw === 'object' && 'relationTo' in (raw as Record<string, unknown>)) {
    collection = (raw as { relationTo?: unknown }).relationTo
    value = (raw as { value?: unknown }).value
  }
  const slug = typeof collection === 'string' ? collection : undefined
  if (!slug || !(slug in TRANSFERABLE)) return null
  const id = relationIdOf(value)
  if (id == null) return null
  return { collection: slug as TransferableCollection, id }
}

function firstUpcomingDeparture(doc: any): string | null {
  const now = Date.now()
  const rows = (doc?.departureDates ?? [])
    .filter((r: any) => r?.startDate)
    .sort((a: any, b: any) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
  return rows.find((r: any) => new Date(r.startDate).getTime() >= now)?.startDate ?? null
}

function itemTotal(item: any): number {
  if (item.earlyBirdCount != null || item.regularCount != null) {
    return (item.earlyBirdCount ?? 0) * (item.earlyBirdPrice ?? 0) + (item.regularCount ?? 0) * (item.regularPrice ?? 0)
  }
  return (item.unitPrice ?? 0) * (item.quantity ?? item.participantCount ?? 1)
}

function itemQuantity(item: any): number {
  return item.quantity ?? item.participantCount ?? 1
}

/**
 * Admin "order item transfer": moves an order's matching line item to a new
 * trip/program/destination chosen via the `transferItemTo` sidebar field — or
 * to a different departure date of the item's current trip/program/destination
 * (same target + a differing `transferItemToStartDate`).
 * Runs inside the Orders beforeChange hook: swaps the item, corrects spot and
 * per-date-row counters on both sides (only for orders whose status already
 * consumed spots: 'paid' or 'partial'), recalculates totals, records the
 * transferNote, and clears `transferItemTo` so the dropdown resets after save.
 * No Stripe charge/refund is issued — any price delta is only recorded.
 */
export async function transferOrderItem(payload: BasePayload, data: any, originalDoc: any, operation: string): Promise<void> {
  const target = normalizeTransferTarget(data.transferItemTo)
  if (!target) {
    throw new Error('Transfer target must be a trip, program, or destination from the list.')
  }
  if (operation !== 'update') {
    throw new Error('Item transfer is only available when editing an existing order.')
  }

  const spec = TRANSFERABLE[target.collection]
  // Ensure the (possibly swapped) items array is persisted even when the save
  // only carried the transfer target and not the items array itself.
  const items = data.items?.length ? data.items : (data.items = (originalDoc?.items ?? []).map((it: any) => ({ ...it })))
  const index = items.findIndex((it: any) => it.itemType === spec.itemType)
  if (index === -1) {
    throw new Error(`This order has no ${spec.label} line item to transfer.`)
  }
  const oldItem = { ...items[index] }
  // Legacy orders can hold a line item whose relation was nulled when the linked
  // doc was deleted. No inventory is held in that item's name then, so the
  // transfer still runs and only the target's counters move.
  const oldId = relationIdOf(oldItem[spec.field]) ?? null
  // Coerce the target id to the collection's ID type (destinations use numeric
  // ids; the admin REST can hand us string ids) so the swapped item survives
  // Payload's relationship ID validation.
  const idType = (payload.collections as any)[target.collection]?.customIDType ?? (payload.db as any).defaultIDType
  const targetId: string | number = idType === 'number' ? Number(target.id) : target.id
  // A date-only move (same trip/program/destination, different departure date)
  // is allowed: the requested start date must be a bookable date of this doc
  // (validated below against validDates) and must differ from the current one.
  const requestedStartDate = typeof data.transferItemToStartDate === 'string' && data.transferItemToStartDate.trim() ? data.transferItemToStartDate.trim() : null
  const dateOnlyMove = oldId != null && String(oldId) === String(targetId)
  if (dateOnlyMove && !requestedStartDate) {
    throw new Error(`The selected ${spec.label} is already the item on this order. To move it to another date of the same ${spec.label}, pick a different departure date under "Transfer date".`)
  }

  const targetDoc = await payload.findByID({ collection: target.collection, id: targetId as any }).catch(() => null)
  if (!targetDoc) {
    throw new Error(`The selected ${spec.label} could not be found.`)
  }
  // A doc-level soldOut target may still accept a transfer when the chosen
  // (or auto-picked) date is a departure row with its own free counters —
  // the same rule checkout applies. Draft/unavailable/archived stay refused.
  const targetStatus = (targetDoc as any)[spec.statusField]
  if (targetStatus && targetStatus !== 'active' && targetStatus !== 'soldOut') {
    throw new Error(`The selected ${spec.label} is ${targetStatus} and cannot accept a transfer.`)
  }

  // Choose the transferred item's startDate. The admin may pick it explicitly
  // via `transferItemToStartDate`; it must exactly match the target's main
  // startDate or one of its departure rows (sameDate semantics from early-bird).
  // When unset, auto-pick the first candidate with enough spots: the old date
  // (when the target has a matching departure row), then the target's first
  // upcoming departure row, then the target's main startDate.
  const targetMain: string | null = (targetDoc as any).startDate ?? null
  const rowDates: string[] = ((targetDoc as any).departureDates ?? [])
    .map((r: any) => r?.startDate)
    .filter((d: any): d is string => typeof d === 'string')
  const validDates = [...(targetMain ? [targetMain] : []), ...rowDates]
  const oldStartDate: string | null = oldItem.startDate ?? null
  const matchingRow = oldStartDate
    ? (targetDoc as any).departureDates?.find((r: any) => r?.startDate && sameDate(r.startDate, oldStartDate) && !sameDate(r.startDate, targetMain))
    : null
  const chosenStartDate = requestedStartDate
  if (chosenStartDate && !validDates.some((d) => sameDate(d, chosenStartDate))) {
    throw new Error(
      `transferItemToStartDate "${chosenStartDate}" is not a bookable date of the selected ${spec.label}. Valid dates: ` +
      (validDates.length ? validDates.map((d) => d.slice(0, 10)).join(', ') : 'none'),
    )
  }
  const participantCount = itemQuantity(oldItem)
  const spotsLeftOn = (date: string | null): number | null =>
    date == null ? null : spotsForDate((targetDoc as any).departureDates, date, (targetDoc as any).spotsAvailable, targetMain)
  const autoCandidates = [
    ...new Set([
      matchingRow ? oldStartDate : null,
      firstUpcomingDeparture(targetDoc),
      targetMain,
      ...[...rowDates].sort((a, b) => new Date(a).getTime() - new Date(b).getTime()),
    ]),
  ]
  const newStartDate: string | null = chosenStartDate
    ?? (autoCandidates.find((d) => d != null && ((spotsLeftOn(d) ?? Infinity) >= participantCount))
      ?? autoCandidates.find((d) => d != null)
      ?? null)
  if (dateOnlyMove && oldStartDate && newStartDate && sameDate(newStartDate, oldStartDate)) {
    throw new Error(`The item is already booked on ${oldStartDate.slice(0, 10)} — pick a different departure date.`)
  }
  const spotsAtDate = spotsForDate((targetDoc as any).departureDates, newStartDate, (targetDoc as any).spotsAvailable, targetMain)
  // A date-only move between two dates sharing one allocation pool (both main/
  // doc-level, or both the same row) is a net zero change — the give-back funds
  // the take — so the oversell and sold-out checks would wrongly refuse it on a
  // fully booked doc. Different pools still need real room on the target pool.
  const poolOf = (date: string | null) => {
    const r = date == null ? null : departureRowForDate((targetDoc as any).departureDates, date, targetMain)
    return r?.spotsRemaining != null ? `row:${r.startDate}` : 'doc'
  }
  const samePool = dateOnlyMove && poolOf(oldStartDate) === poolOf(newStartDate)
  if (!samePool && spotsAtDate != null && spotsAtDate < participantCount) {
    throw new Error(`Not enough spots remain on the selected ${spec.label} for ${newStartDate ?? 'the selected date'} (${spotsAtDate} left) — transfer refused to avoid overselling.`)
  }
  if (!samePool && totalSpotsRemaining(targetDoc, spotsAtDate ?? 0) === 0) {
    throw new Error(`The selected ${spec.label} is fully sold out — transfer refused.`)
  }

  // Price the transferred item the way checkout prices the same booking:
  // dynamic pricing keys off the chosen date's remaining spots (row counter
  // when the date has one, doc-level otherwise), not the doc-level field.
  const basePrice = (targetDoc as any).spotsTotal != null && spotsAtDate != null
    ? getDynamicPrice((targetDoc as any).price, (targetDoc as any).spotsTotal, spotsAtDate)
    : (targetDoc as any).price
  if (typeof basePrice !== 'number' || !Number.isFinite(basePrice)) {
    throw new Error(`The selected ${spec.label} has no valid price to transfer to.`)
  }
  const breakdown = getPriceBreakdown(
    participantCount,
    basePrice,
    (targetDoc as any).earlyBirdPrice,
    earlyBirdUntilForDate((targetDoc as any).departureDates, newStartDate, (targetDoc as any).earlyBirdUntil, targetMain),
    earlyBirdSpotsForDate((targetDoc as any).departureDates, newStartDate, (targetDoc as any).earlyBirdSpotsRemaining, targetMain),
  )

  const effectiveStatus = data.status ?? originalDoc?.status
  const spotsConsumed = effectiveStatus === 'paid' || effectiveStatus === 'partial'

  if (spotsConsumed) {
    // One transfer lock plus the shared global inventory lock (never nested
    // inside itself); the unlocked decrement path is reused for the new item so
    // its counters follow exactly the same rules as a paid checkout.
    const transferKey = `order-transfer:${originalDoc.id}`
    const transferToken = await claimIdempotencyKey(transferKey, 300)
    if (!transferToken) throw new Error('A transfer is already in progress for this order; retry in a moment.')
    const inventoryKey = 'inventory-decrement:global'
    const inventoryToken = await claimIdempotencyKey(inventoryKey, 60).catch(() => null)
    if (!inventoryToken) {
      await releaseIdempotencyKey(transferKey, transferToken).catch(() => undefined)
      throw new Error('Inventory is currently being updated; retry the transfer.')
    }
    try {
      // Old item: give its allocation back — doc-level counters AND the matching
      // per-date row, then flip soldOut → active and ping the waitlist. The old
      // item's type equals the transfer target type, so the collection is the same.
      if (oldId != null) {
        const oldDoc = await payload.findByID({ collection: target.collection, id: oldId as any })
        const inc = applyDateIncrement(oldDoc, oldItem, participantCount, oldItem.earlyBirdCount ?? Math.min(participantCount, (oldDoc as any).earlyBirdSpotsRemaining ?? 0))
        const oldRemaining = totalSpotsRemaining(oldDoc, inc.spotsAvailable, inc.departureDates)
        const updateData: Record<string, unknown> = {
          spotsAvailable: inc.spotsAvailable,
          earlyBirdSpotsRemaining: inc.earlyBirdSpotsRemaining,
          [spec.statusField]: oldRemaining === 0 ? 'soldOut' : 'active',
        }
        if (inc.departureDates) updateData.departureDates = inc.departureDates
        if (target.collection === 'destinations') updateData.availableSpots = inc.spotsAvailable
        await payload.update({ collection: target.collection, id: oldId as any, data: updateData as any })
        if (oldRemaining > 0) await notifyWaitlist(payload, spec.itemType, String(oldId))
      }

      // New item: same decrement rules as checkout, for this single item.
      await decrementOrderItemsSpotsAndStockUnlocked(payload, [{
        itemType: spec.itemType,
        [spec.field]: targetId,
        quantity: participantCount,
        participantCount: oldItem.participantCount,
        startDate: newStartDate,
        earlyBirdCount: breakdown.earlyBirdCount,
      }])
    } finally {
      await releaseIdempotencyKey(inventoryKey, inventoryToken).catch(() => undefined)
      await releaseIdempotencyKey(transferKey, transferToken).catch(() => undefined)
    }
  }

  // Swap the item's fields in place, keeping participant details and counts.
  const item = items[index]
  item[spec.field] = targetId
  item.startDate = newStartDate
  item.unitPrice = breakdown.totalPrice / participantCount
  item.earlyBirdCount = breakdown.earlyBirdCount
  item.earlyBirdPrice = breakdown.earlyBirdPrice
  item.regularCount = breakdown.regularCount
  item.regularPrice = breakdown.regularPrice

  // Recalculate totals the way checkout stores them.
  const subtotal = items.reduce((sum: number, it: any) => sum + (it.unitPrice ?? 0) * itemQuantity(it), 0)
  data.subtotal = subtotal
  const deductions = (data.discountAmount ?? originalDoc?.discountAmount ?? 0)
    + (data.voucherAmountApplied ?? originalDoc?.voucherAmountApplied ?? 0)
    + (data.loyaltyDiscountAmount ?? originalDoc?.loyaltyDiscountAmount ?? 0)
  data.totalAmount = Math.max(0, subtotal - deductions)

  const delta = Math.round((breakdown.totalPrice - itemTotal(oldItem)) * 100) / 100
  const datePart = oldStartDate && newStartDate && !sameDate(newStartDate, oldStartDate) ? ` (${oldStartDate.slice(0, 10)} → ${newStartDate.slice(0, 10)})` : ''
  const fromLabel = oldId != null ? `${spec.label} #${oldId}` : `unlinked ${spec.label} item`
  data.transferNote = `Transferred ${fromLabel} → ${spec.label} #${targetId}${datePart} on ${new Date().toISOString()}; participants ${participantCount}; price delta ${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`
  // Clear the dropdown (and its chosen date) so the transfer is one-shot per save.
  data.transferItemTo = null
  data.transferItemToStartDate = null
}

