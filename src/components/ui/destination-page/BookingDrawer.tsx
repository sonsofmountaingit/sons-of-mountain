'use client'

import { useEffect, useRef, useState } from 'react'
import { useCartStore } from '@/lib/cart-store'
import { useRouter } from 'next/navigation'
import { formatPrice } from '@/lib/currency'
import { useTranslations } from '@/lib/use-translations'
import { gtagEvent } from '@/lib/gtag'
import { earlyBirdSpotsForDate, earlyBirdUntilForDate, spotsForDate } from '@/lib/early-bird'

interface Props {
  open: boolean
  onClose: () => void
  tripId: string
  tripTitle: string
  price: number
  currency: string
  spotsAvailable?: number | null
  depositAmount?: number | null
  startDate?: string | null
  endDate?: string | null
  departureDates?: { startDate: string; endDate?: string | null; earlyBirdUntil?: string | null; earlyBirdSpotsRemaining?: number | null }[] | null
  durationDays?: number | null
  month?: string | null
  itemType?: 'trip' | 'program' | 'destination'
  earlyBirdPrice?: number | null
  earlyBirdUntil?: string | null
  earlyBirdSpots?: number | null
  included?: { item?: string | null }[] | null
  notIncluded?: { item?: string | null }[] | null
}

export function BookingDrawer({
  open, onClose, tripId, tripTitle, price, currency,
  spotsAvailable, depositAmount, startDate, endDate, departureDates,
  durationDays, month, itemType = 'trip',
  earlyBirdPrice, earlyBirdUntil, earlyBirdSpots,
  included, notIncluded,
}: Props) {
  const { t, language } = useTranslations()
  const includedItems = included ?? []
  const notIncludedItems = notIncluded ?? []
  const locale = language === 'EN' ? 'en-US' : 'bg-BG'
  const formatDate = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  const formatDateShort = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  // Main start/end date is the initial departure; array rows are extra ones.
  const dates = [
    ...(startDate ? [{ startDate, endDate: endDate ?? null }] : []),
    ...(departureDates ?? []).filter((d) => d.startDate && d.startDate !== startDate),
  ]
  const [dateIdx, setDateIdx] = useState(0)
  const selectedDate = dates.length ? dates[Math.min(dateIdx, dates.length - 1)] : null
  const effStart = selectedDate?.startDate ?? startDate
  const effEnd = selectedDate ? (selectedDate.endDate ?? selectedDate.startDate) : endDate
  // Early-bird allocation is per departure date: a row with its own counter
  // overrides the doc-level counter for that date.
  const ebSpotsForDate = earlyBirdSpotsForDate(departureDates, selectedDate?.startDate, earlyBirdSpots, startDate)
  // Early-bird deadline is per departure date: a row with its own deadline
  // overrides the doc-level deadline for that date.
  const ebUntilForDate = earlyBirdUntilForDate(departureDates, selectedDate?.startDate, earlyBirdUntil, startDate)
  // Availability is per departure date: a row with its own counter overrides the
  // doc-level counter for that date.
  const spotsForSelectedDate = spotsForDate(departureDates, selectedDate?.startDate, spotsAvailable, startDate)
  const isEarlyBird = !!(
    earlyBirdPrice &&
    ebUntilForDate &&
    new Date(ebUntilForDate) > new Date() &&
    (ebSpotsForDate == null || ebSpotsForDate > 0)
  )
  const effectivePrice = isEarlyBird ? earlyBirdPrice! : price
  const earlyBirdSpotsLeft = isEarlyBird && ebSpotsForDate != null && ebSpotsForDate > 0
    ? ebSpotsForDate
    : null
  const addItem = useCartStore(s => s.addItem)
  const router = useRouter()
  const drawerRef = useRef<HTMLDivElement>(null)
  const [qty, setQty] = useState(1)
  const maxQty = spotsForSelectedDate ?? 99
  const earlyBirdCount = earlyBirdSpotsLeft != null ? Math.min(qty, earlyBirdSpotsLeft) : 0
  const regularCount = qty - earlyBirdCount
  const totalPrice = earlyBirdCount * effectivePrice + regularCount * price

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  function handleBook() {
    const priceBreakdown = earlyBirdCount > 0
      ? {
          earlyBirdCount,
          earlyBirdPrice: earlyBirdPrice!,
          regularCount,
          regularPrice: price,
          totalPrice,
        }
      : undefined

    // The selected departure is part of the identity, otherwise a second date for
    // the same item merges into the first cart line and loses its date.
    const cartId = `${itemType}-${tripId}${effStart ? `-${effStart}` : ''}`
    addItem({
      id: cartId,
      type: itemType,
      title: isEarlyBird ? `${tripTitle} (${t.destination_page.early_bird_label})` : tripTitle,
      unitPrice: priceBreakdown ? priceBreakdown.totalPrice / qty : effectivePrice,
      quantity: qty,
      priceBreakdown,
      tripId: itemType === 'trip' ? tripId : undefined,
      programId: itemType === 'program' ? tripId : undefined,
      destinationId: itemType === 'destination' ? tripId : undefined,
      spotsAvailable: spotsForSelectedDate ?? undefined,
      depositAmount: depositAmount ?? undefined,
      startDate: effStart ?? undefined,
      endDate: effEnd ?? undefined,
    })
    gtagEvent('add_to_cart', {
      currency,
      value: totalPrice,
      items: [{ item_id: cartId, item_name: tripTitle, price: effectivePrice, item_category: itemType, quantity: qty }],
    })
    router.push('/shop/checkout')
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={t.a11y.booking}
        className={`fixed top-0 right-0 h-full w-full max-w-md z-[70] bg-white shadow-2xl flex flex-col transition-transform duration-400 ease-out ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-6 pb-4 sm:pb-5 border-b border-neutral-100">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[9px] sm:text-[10px] font-semibold tracking-[0.2em] uppercase text-black/40 mb-1">{t.destination_page.booking_label}</p>
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight leading-tight">{tripTitle}</h2>
            </div>
            <button onClick={onClose} aria-label={t.a11y.close} className="mt-1 text-black/40 hover:text-black transition-colors flex-shrink-0">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col gap-4 sm:gap-5">

          {/* Date picker — shown when the admin set more than one departure date */}
          {dates.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {dates.map((d, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setDateIdx(i)
                    // Keep qty within the newly selected date's availability.
                    const nextMax = spotsForDate(departureDates, dates[i].startDate, spotsAvailable, startDate) ?? 99
                    setQty(q => Math.min(q, nextMax))
                  }}
                  aria-pressed={i === dateIdx}
                  className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                    i === (dateIdx < dates.length ? dateIdx : 0)
                      ? 'border-orange-700 bg-orange-50 text-orange-700'
                      : 'border-neutral-200 text-black hover:border-neutral-400'
                  }`}
                >
                  {d.endDate && d.endDate !== d.startDate
                    ? `${formatDateShort(d.startDate)} – ${formatDateShort(d.endDate)}`
                    : formatDateShort(d.startDate)}
                </button>
              ))}
            </div>
          )}

          {/* Trip summary */}
          <div className="bg-neutral-50 rounded-lg p-3 sm:p-4 flex flex-col gap-1.5 sm:gap-2 text-xs sm:text-sm">
            <p className="font-black text-sm sm:text-base text-black uppercase tracking-tight mb-1">{tripTitle}</p>
            {(effStart || month) && (
              <div className="flex items-center gap-2 text-black">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                <span>
                  {effStart && effEnd
                    ? `${formatDate(effStart)} – ${formatDate(effEnd)}`
                    : effStart ? formatDate(effStart) : month}
                </span>
              </div>
            )}
            {durationDays && (
              <div className="flex items-center gap-2 text-black">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </svg>
                <span>{durationDays} {durationDays === 1 ? t.destination_page.trip_summary_day : t.destination_page.trip_summary_days}</span>
              </div>
            )}
            {spotsForSelectedDate != null && (
              <div className="flex items-center gap-2 text-black">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                </svg>
                <span className={spotsForSelectedDate <= 3 ? 'text-orange-600 font-semibold' : ''}>
                  {spotsForSelectedDate} {t.destination_page.available_spots}
                </span>
              </div>
            )}
          </div>

          {/* Price breakdown */}
          <div className="border border-neutral-100 rounded-lg p-4 flex flex-col gap-3">
            {isEarlyBird && (
              <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 rounded-md px-3 py-2">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                <span className="text-xs font-semibold text-orange-700">
                  {t.destination_page.early_bird_pricing_until} {new Date(ebUntilForDate!).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}
                  {earlyBirdSpotsLeft != null && (
                    <> · <span className="text-orange-600">{earlyBirdSpotsLeft} {earlyBirdSpotsLeft === 1 ? t.destination_page.spot_left : t.destination_page.spots_left}</span></>
                  )}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-sm text-black">{t.destination_page.price_per_person}</span>
              <span className="flex items-baseline gap-2">
                <span className="text-xl font-black text-black">{formatPrice(effectivePrice)}</span>
                {isEarlyBird && <span className="text-sm line-through text-black/40">{formatPrice(price)}</span>}
              </span>
            </div>

            {/* Qty picker */}
            <div className="flex items-center justify-between border-t border-neutral-100 pt-3">
              <span className="text-sm text-black">{t.destination_page.number_of_people}</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setQty(q => Math.max(1, q - 1))}
                  disabled={qty <= 1}
                  className="w-8 h-8 rounded-full border border-neutral-200 flex items-center justify-center text-lg leading-none text-black hover:border-neutral-400 disabled:opacity-30 transition-colors"
                  aria-label={t.a11y.decrease}
                >−</button>
                <span className="w-5 text-center font-semibold text-sm text-black">{qty}</span>
                <button
                  onClick={() => setQty(q => Math.min(maxQty, q + 1))}
                  disabled={qty >= maxQty}
                  className="w-8 h-8 rounded-full border border-neutral-200 flex items-center justify-center text-lg leading-none text-black hover:border-neutral-400 disabled:opacity-30 transition-colors"
                  aria-label={t.a11y.increase}
                >+</button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm border-t border-neutral-100 pt-2">
              <span className="text-black">{t.destination_page.total}</span>
              <span className="font-black text-black">{formatPrice(totalPrice)}</span>
            </div>

            {earlyBirdCount > 0 && regularCount > 0 && (
              <p className="text-xs text-orange-700">
                {earlyBirdCount} × {formatPrice(earlyBirdPrice!)} {t.destination_page.early_bird_label} + {regularCount} × {formatPrice(price)} {t.destination_page.early_bird_regular}
              </p>
            )}

            {depositAmount && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-black">{t.destination_page.booking_deposit}</span>
                <span className="font-semibold text-green-700">{formatPrice(depositAmount * qty)}</span>
              </div>
            )}
            {depositAmount && (
              <p className="text-xs text-black/50">{t.destination_page.balance_due}</p>
            )}
          </div>

          {(includedItems.length > 0 || notIncludedItems.length > 0) && (
            <div className="border border-neutral-100 rounded-lg p-4 flex flex-col gap-2 text-xs sm:text-sm">
              {includedItems.length > 0 && (
                <>
                  <p className="text-[10px] font-bold tracking-[0.2em] text-black uppercase">{t.destination_page.included_in_price}</p>
                  <ul className="flex flex-col gap-1">
                    {includedItems.map((it, i) => it.item && (
                      <li key={i} className="flex items-start gap-2 text-black">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-shrink-0 text-green-700"><path d="M20 6L9 17l-5-5"/></svg>
                        <span>{it.item}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {notIncludedItems.length > 0 && (
                <>
                  <p className="text-[10px] font-bold tracking-[0.2em] text-[#aaa] uppercase mt-1">{t.destination_page.not_included}</p>
                  <ul className="flex flex-col gap-1">
                    {notIncludedItems.map((it, i) => it.item && (
                      <li key={i} className="flex items-start gap-2 text-black">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-shrink-0 text-neutral-400"><path d="M18 6L6 18M6 6l12 12"/></svg>
                        <span>{it.item}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer CTAs */}
        <div className="px-6 py-5 border-t border-neutral-100 flex flex-col gap-3">
          <button
            onClick={handleBook}
            className="w-full bg-orange-700 hover:bg-orange-800 text-white font-black uppercase tracking-widest text-sm py-4 rounded-sm transition-colors"
          >
            {depositAmount ? `${t.destination_page.book_deposit_prefix} ${formatPrice(depositAmount)}` : t.destination_page.book_now}
          </button>
          <button
            onClick={onClose}
            className="w-full border border-neutral-200 hover:border-neutral-400 text-black text-sm py-3 rounded-sm transition-colors"
          >
            {t.destination_page.keep_browsing}
          </button>
        </div>
      </div>
    </>
  )
}
