'use client'

import Image from 'next/image'
import { useCartStore, type CartItem } from '@/lib/cart-store'
import { formatPrice } from '@/lib/currency'
import { useTranslations } from '@/lib/use-translations'

export function CartItemRow({ item }: { item: CartItem }) {
  const { removeItem, updateQuantity } = useCartStore()
  const { t, language } = useTranslations()
  const locale = language === 'EN' ? 'en-US' : 'bg-BG'
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long' })

  return (
    <div className="flex gap-3 py-4">
      {item.image && (
        <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded">
          <Image src={item.image} alt={item.title} fill className="object-cover" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1">
        <p className="text-sm font-medium">{item.title}</p>
        {item.variantLabel && <p className="text-xs opacity-60">{item.variantLabel}</p>}
        {item.startDate && (
          <p className="text-xs opacity-60">
            {day(item.startDate)}
            {item.endDate && item.endDate !== item.startDate ? ` – ${day(item.endDate)}` : ''}
          </p>
        )}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => updateQuantity(item.id, item.quantity - 1)}
              className="flex h-9 w-9 items-center justify-center rounded border text-base hover:bg-gray-100 sm:h-6 sm:w-6 sm:text-sm"
            >
              −
            </button>
            <span className="w-6 text-center text-sm">{item.quantity}</span>
            <button
              onClick={() => updateQuantity(item.id, item.quantity + 1)}
              className="flex h-9 w-9 items-center justify-center rounded border text-base hover:bg-gray-100 sm:h-6 sm:w-6 sm:text-sm"
            >
              +
            </button>
          </div>
          <p className="text-sm font-semibold">
            {formatPrice(item.priceBreakdown?.totalPrice ?? item.unitPrice * item.quantity)}
          </p>
        </div>
        {item.priceBreakdown && item.priceBreakdown.earlyBirdCount > 0 && item.priceBreakdown.regularCount > 0 && (
          <p className="text-xs text-green-600">
            {item.priceBreakdown.earlyBirdCount} × {formatPrice(item.priceBreakdown.earlyBirdPrice)} {t.shop.early_bird}
            {' + '}
            {item.priceBreakdown.regularCount} × {formatPrice(item.priceBreakdown.regularPrice)} {t.shop.regular}
          </p>
        )}
      </div>
      <button
        onClick={() => removeItem(item.id)}
        className="flex-shrink-0 text-gray-400 hover:text-gray-700"
        aria-label={t.shop.remove_item}
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}
