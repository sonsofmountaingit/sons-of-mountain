import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { CartItem } from '@/lib/cart-store'
import { resolvePaymentPlan } from '@/lib/pricing/payment-plan'
import { getDynamicPrice, getPriceBreakdown } from '@/lib/pricing/dynamic'
import { isBookingDeadlinePassed } from '@/lib/booking-deadline'
import { z } from 'zod'
import { claimIdempotencyKey, completeIdempotencyKey, enforceRateLimit, getClientIp, getIdempotencyValue, releaseIdempotencyKey } from '@/lib/security/rate-limit'
import { releaseCheckoutPromotions, reserveCheckoutPromotions } from '@/lib/checkout-promotions'
import { earlyBirdSpotsForDate, earlyBirdUntilForDate, spotsForDate } from '@/lib/early-bird'

const cartItemSchema = z.object({
  id: z.string().max(200),
  type: z.enum(['trip', 'product', 'program', 'destination', 'gift-voucher', 'bundle']),
  title: z.string().trim().min(1).max(500),
  unitPrice: z.number().finite().nonnegative(),
  quantity: z.number().int().min(1).max(100),
  tripId: z.string().max(100).optional(),
  productId: z.string().max(100).optional(),
  programId: z.string().max(100).optional(),
  destinationId: z.string().max(100).optional(),
  bundleId: z.string().max(100).optional(),
  voucherId: z.string().max(100).optional(),
  variantId: z.string().max(200).optional(),
}).passthrough().superRefine((item, ctx) => {
  const idByType = { trip: item.tripId, product: item.productId, program: item.programId, destination: item.destinationId, bundle: item.bundleId, 'gift-voucher': item.voucherId }
  if (!idByType[item.type]) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Missing item reference' })
})

const cartCheckoutContactSchema = z.object({
  customerEmail: z.string().trim().email(),
  confirmEmail: z.string().trim().email(),
}).refine(
  ({ customerEmail, confirmEmail }) => customerEmail.toLowerCase() === confirmEmail.toLowerCase(),
  { message: 'Email addresses do not match', path: ['confirmEmail'] },
)

type CheckoutType = 'registration' | 'order' | 'voucher' | 'cart' | 'deposit' | 'bundle'

class CheckoutError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message)
  }
}

const COLLECTION_MAP: Record<string, 'registrations' | 'orders' | 'gift-vouchers'> = {
  registration: 'registrations',
  order: 'orders',
  voucher: 'gift-vouchers',
  cart: 'orders',
  deposit: 'registrations',
  bundle: 'orders',
}

export async function POST(req: NextRequest) {
  let idempotencyKey = ''
  let checkoutCorrelationId = ''
  let lockToken: string | null = null
  let lockCompleted = false
  let createdOrderId: string | number | null = null
  let stripeSessionCreated = false
  try {
    const { stripe: stripeClient } = await import('@/lib/stripe')
    if (!stripeClient) return NextResponse.json({ error: 'Payments are temporarily unavailable' }, { status: 503 })
    const stripe = stripeClient
    const body = await req.json()
    // New clients send an idempotency key. Generate a request-scoped fallback
    // for legacy clients so existing integrations continue to work; only the
    // explicit key can deduplicate a retry across requests.
    const suppliedIdempotencyKey = req.headers.get('idempotency-key')?.trim()
    if (suppliedIdempotencyKey && suppliedIdempotencyKey.length > 128) {
      return NextResponse.json({ error: 'Invalid Idempotency-Key' }, { status: 400 })
    }
    idempotencyKey = suppliedIdempotencyKey || crypto.randomUUID()
    checkoutCorrelationId = crypto.randomUUID()
    const cachedCheckoutUrl = await getIdempotencyValue(idempotencyKey)
    if (cachedCheckoutUrl && cachedCheckoutUrl !== '__processing__' && !cachedCheckoutUrl.includes('"status":"processing"')) return NextResponse.json({ url: cachedCheckoutUrl })
    lockToken = await claimIdempotencyKey(idempotencyKey)
    if (cachedCheckoutUrl === '__processing__' || !lockToken) {
      return NextResponse.json({ error: 'This checkout request is already being processed.' }, { status: 409 })
    }
    const requestLimit = await enforceRateLimit(`checkout:ip:${getClientIp(req)}`, 20, 3600)
    if (!requestLimit.allowed) {
      return NextResponse.json({ error: 'Too many checkout attempts. Please try again later.' }, { status: 429, headers: { 'Retry-After': String(requestLimit.retryAfterSeconds) } })
    }
    const {
      type = 'cart' as CheckoutType,
      recordId,
      orderId,
      tripId,
      amount,
      currency = 'eur',
      description,
      successPath,
      cancelPath,
      // Cart checkout fields
      items,
      discountCodeId,
      giftVoucherId,
      loyaltyPointsRedeemed,
      paymentMode,
      shippingAddress,
      corporatePeopleCount,
      customerEmail,
      enableBnpl,
      participationType,
      carpool,
      carpoolRideId,
    } = body

    if (typeof currency !== 'string' || currency.toLowerCase() !== 'eur') {
      return NextResponse.json({ error: 'Only EUR checkout is supported.' }, { status: 400 })
    }

    const base = (process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3000').replace(/\/$/, '')
    if (!process.env.NEXT_PUBLIC_SERVER_URL && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Checkout is temporarily unavailable', reference: checkoutCorrelationId }, { status: 503 })
    }
    const payload = await getPayload({ config })

    const { user: authUser } = await payload.auth({ headers: req.headers }).catch(() => ({ user: null }))
    if (typeof customerEmail === 'string' && customerEmail.trim()) {
      const emailLimit = await enforceRateLimit(`checkout:email:${customerEmail.trim().toLowerCase()}`, 10, 3600)
      if (!emailLimit.allowed) {
        return NextResponse.json({ error: 'Too many checkout attempts. Please try again later.' }, { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSeconds) } })
      }
    }
    let linkedCustomerId = authUser?.collection === 'customers' ? authUser.id : null
    if (!linkedCustomerId && customerEmail) {
      const existingCust = await payload.find({
        collection: 'customers',
        where: { email: { equals: customerEmail } },
        limit: 1,
        depth: 0,
      }).catch(() => null)
      if (existingCust?.docs?.[0]) {
        linkedCustomerId = existingCust.docs[0].id
      }
    }

    const shopSettings = await payload.findGlobal({ slug: 'shop', depth: 0 }).catch(() => null)
    const bnplMin = (shopSettings as any)?.bnplMinOrderAmount ?? 100

    // Legacy single-item checkout (registrations, vouchers, orders)
    if (type !== 'cart') {
      const id = recordId ?? orderId
      if (!id || !amount) return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })

      // Server-side amount validation: look up the record and verify the price
      const collection = COLLECTION_MAP[type] ?? 'registrations'
      let resolvedPaymentModeLegacy = 'full'
      let firstInstallmentAmount: number | undefined
      try {
        const record = await payload.findByID({ collection, id, overrideAccess: true, depth: 0 })
        const storedAmount =
          (record as any).totalAmount ??
          (record as any).amount ??
          (record as any).price
        if (storedAmount != null && Math.abs(amount - storedAmount) > 0.01) {
          return NextResponse.json({ error: 'Amount mismatch with server record' }, { status: 400 })
        }
        resolvedPaymentModeLegacy = (record as any).paymentMode ?? 'full'
        const recordInstallments = (record as any).installments as Array<{ amount: number }> | undefined
        firstInstallmentAmount = recordInstallments?.[0]?.amount
      } catch {
        // Record not found — let Stripe handle the error downstream
      }

      const paymentMethods: any[] = ['card']

      const chargeAmount = resolvedPaymentModeLegacy === 'installments' && firstInstallmentAmount != null
        ? firstInstallmentAmount
        : resolvedPaymentModeLegacy === 'deposit'
          ? (firstInstallmentAmount ?? body.depositAmount ?? amount)
          : amount

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        payment_method_types: paymentMethods,
        line_items: [
          {
            price_data: {
              currency,
              product_data: { name: description ?? 'Sons of Mountains' },
              unit_amount: Math.round(chargeAmount * 100),
            },
            quantity: 1,
          },
        ],
        success_url: successPath
          ? `${base}${successPath}?session_id={CHECKOUT_SESSION_ID}`
          : `${base}/shop/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: cancelPath ? `${base}${cancelPath}` : `${base}/shop/cancel`,
        payment_intent_data: { setup_future_usage: 'off_session' },
        metadata: { recordId: id, type, tripId: tripId ?? '', paymentMode: resolvedPaymentModeLegacy },
        customer_email: customerEmail,
      }, { idempotencyKey: `checkout:${idempotencyKey}` })

      await payload.update({
        collection,
        id,
        data: { stripeSessionId: session.id, customer: linkedCustomerId ?? undefined } as any,
      }).catch(() => null)
      if (session.url && lockToken) {
        await completeIdempotencyKey(idempotencyKey, lockToken, session.url)
        lockCompleted = true
      }
      return NextResponse.json({ url: session.url })
    }

    // Multi-item cart checkout
    if (!Array.isArray(items) || !items.length) return NextResponse.json({ error: 'Cart is empty' }, { status: 400 })
    const parsedItems = z.array(cartItemSchema).max(100).safeParse(items)
    if (!parsedItems.success) return NextResponse.json({ error: 'Invalid cart contents' }, { status: 400 })
    items.splice(0, items.length, ...parsedItems.data as CartItem[])

    const contact = cartCheckoutContactSchema.safeParse({ customerEmail, confirmEmail: body.confirmEmail })
    if (!contact.success) {
      return NextResponse.json({ error: 'Please enter matching valid email addresses' }, { status: 400 })
    }
    body.customerEmail = contact.data.customerEmail.toLowerCase()



    // Server-side price validation/recomputation for each cart item — never trust the
    // client's unitPrice/priceBreakdown (it may be stale, e.g. cart added before early-bird
    // spots ran out). For bookable items (trip/program/destination) we recompute the
    // authoritative breakdown from the live record and overwrite the item in place.
    const bookableCollectionMap: Record<string, string> = { trip: 'trips', program: 'programs', destination: 'destinations' }
    for (const item of items as CartItem[]) {
      try {
        const collectionMap: Record<string, string> = {
          trip: 'trips', product: 'products', program: 'programs', destination: 'destinations', bundle: 'bundles',
        }
        const col = collectionMap[item.type]
        const docId = item.tripId ?? item.productId ?? item.programId ?? item.destinationId ?? item.bundleId
        if (!col || !docId || Number.isNaN(Number(docId))) {
          return NextResponse.json({ error: `Invalid reference for "${item.title}".` }, { status: 400 })
        }
        const doc = await payload.findByID({ collection: col as any, id: docId, overrideAccess: true, depth: 0 }).catch(() => null)
        if (!doc) {
          return NextResponse.json({
            error: `"${item.title}" вече не е достъпен. Моля, премахнете го от количката и опитайте отново.`,
          }, { status: 400 })
        }

        if (bookableCollectionMap[item.type]) {
            const spotsAvailable = spotsForDate((doc as any)?.departureDates, item.startDate, (doc as any)?.spotsAvailable, (doc as any)?.startDate)
            if (spotsAvailable != null && spotsAvailable < item.quantity) {
              return NextResponse.json({
                error: `Only ${spotsAvailable} spots left for "${item.title}".`,
              }, { status: 400 })
            }
            if (isBookingDeadlinePassed((doc as any)?.bookingDeadline)) {
              return NextResponse.json({
                error: `Booking deadline has passed for "${item.title}".`,
              }, { status: 400 })
            }
            const basePrice = (doc as any)?.spotsTotal != null && spotsAvailable != null
              ? getDynamicPrice((doc as any).price, (doc as any).spotsTotal, spotsAvailable)
              : (doc as any)?.price
            if (typeof basePrice !== 'number' || !Number.isFinite(basePrice) || basePrice < 0) {
              return NextResponse.json({ error: `Price is unavailable for "${item.title}".` }, { status: 400 })
            }
            const breakdown = getPriceBreakdown(
              item.quantity,
              basePrice,
              (doc as any)?.earlyBirdPrice,
              earlyBirdUntilForDate((doc as any)?.departureDates, item.startDate, (doc as any)?.earlyBirdUntil, (doc as any)?.startDate),
              earlyBirdSpotsForDate((doc as any)?.departureDates, item.startDate, (doc as any)?.earlyBirdSpotsRemaining, (doc as any)?.startDate),
            )
            item.unitPrice = breakdown.totalPrice / item.quantity
            item.priceBreakdown = breakdown
            continue
          }

          const expectedPrice =
            (doc as any)?.price ??
            (doc as any)?.bundlePrice ??
            (doc as any)?.pricePerPerson
          if (typeof expectedPrice !== 'number' || !Number.isFinite(expectedPrice)) {
            return NextResponse.json({ error: `Price is unavailable for "${item.title}".` }, { status: 400 })
          }
          const priceMatchesRegular = Math.abs(item.unitPrice - expectedPrice) <= 0.01
          if (!priceMatchesRegular) {
            return NextResponse.json({
              error: `Price mismatch for "${item.title}": expected €${expectedPrice.toFixed(2)}, got €${item.unitPrice.toFixed(2)}`,
            }, { status: 400 })
          }
      } catch (error) {
        console.error(`[checkout] Price validation failed (${checkoutCorrelationId}):`, error)
        return NextResponse.json({ error: 'Could not validate cart items', reference: checkoutCorrelationId }, { status: 500 })
      }
    }
    // Server-side discount/voucher/loyalty validation — never trust the client's
    // discountAmount/voucherAmount/orderTotal (it may not reflect real eligibility).
    const cartSubtotal = (items as CartItem[]).reduce(
      (sum, item) => sum + (item.priceBreakdown?.totalPrice ?? item.unitPrice * item.quantity),
      0,
    )

    let serverDiscountAmount = 0
    let validatedDiscountCodeId: string | null = null
    if (discountCodeId) {
      const dc = await payload.findByID({ collection: 'discount-codes', id: discountCodeId, depth: 0 }).catch(() => null)
      if (dc && (dc as any).isActive) {
        const scope = (dc as any).applicableTo
        const idOf = (rel: unknown) => {
          const id = typeof rel === 'string' || typeof rel === 'number' ? rel : (rel as { id?: string | number } | null | undefined)?.id
          return id == null ? null : String(id)
        }
        const scopeMatches = scope === 'all' || !scope ||
          (scope === 'trips' && (items as CartItem[]).some((item) => item.type === 'trip')) ||
          (scope === 'products' && (items as CartItem[]).some((item) => item.type === 'product')) ||
          (scope === 'programs' && (items as CartItem[]).some((item) => item.type === 'program')) ||
          (scope === 'destinations' && (items as CartItem[]).some((item) => item.type === 'destination')) ||
          (scope === 'specific-trip' && (items as CartItem[]).some((item) => item.type === 'trip' && idOf(item.tripId) === idOf((dc as any).specificTrip))) ||
          (scope === 'specific-program' && (items as CartItem[]).some((item) => item.type === 'program' && idOf(item.programId) === idOf((dc as any).specificProgram))) ||
          (scope === 'specific-destination' && (items as CartItem[]).some((item) => item.type === 'destination' && idOf(item.destinationId) === idOf((dc as any).specificDestination)))
        if (!scopeMatches) return NextResponse.json({ error: 'Discount code does not apply to the items in this cart.' }, { status: 400 })

        const discountType = (dc as any).type
        const discountValue = Number((dc as any).value ?? 0)
        if (!Number.isFinite(discountValue) || discountValue < 0 || (discountType === 'percent' && discountValue > 100)) {
          return NextResponse.json({ error: 'Invalid discount configuration.' }, { status: 400 })
        }
        const now = new Date()
        const startsAt = (dc as any).startsAt ? new Date((dc as any).startsAt) : null
        const expiresAt = (dc as any).expiresAt ? new Date((dc as any).expiresAt) : null
        const maxUses = (dc as any).maxUses
        const usedCount = (dc as any).usedCount ?? 0
        const minOrderAmount = (dc as any).minOrderAmount
        const notExpired = (!startsAt || startsAt <= now) && (!expiresAt || expiresAt >= now)
        const underMaxUses = maxUses == null || usedCount < maxUses
        const meetsMin = minOrderAmount == null || cartSubtotal >= minOrderAmount
        if (notExpired && underMaxUses && meetsMin) {
          const value = discountValue
          serverDiscountAmount = discountType === 'percent'
            ? Math.round(cartSubtotal * (value / 100) * 100) / 100
            : Math.min(value, cartSubtotal)
          validatedDiscountCodeId = discountCodeId
        }
      }
    }

    let serverVoucherAmount = 0
    let validatedGiftVoucherId: string | null = null
    if (giftVoucherId) {
      const gv = await payload.findByID({ collection: 'gift-vouchers', id: giftVoucherId, depth: 0 }).catch(() => null)
      if (!gv || !(gv as any).paidAt || (gv as any).status !== 'active') {
        return NextResponse.json({ error: 'This voucher is invalid or its payment has not been confirmed.' }, { status: 400 })
      }

      const expiresAt = (gv as any).expiresAt ? new Date((gv as any).expiresAt) : null
      if (expiresAt && expiresAt < new Date()) {
        return NextResponse.json({ error: 'This voucher has expired.' }, { status: 400 })
      }

      const matchesRestrictedOffering = (items as CartItem[]).some((item) =>
        ((gv as any).forDestination && item.destinationId === String((gv as any).forDestination)) ||
        ((gv as any).forTrip && item.tripId === String((gv as any).forTrip)) ||
        ((gv as any).forProgram && item.programId === String((gv as any).forProgram)),
      )
      const isRestricted = (gv as any).forDestination || (gv as any).forTrip || (gv as any).forProgram
      if (isRestricted && !matchesRestrictedOffering) {
        return NextResponse.json({ error: 'This voucher is valid only for its selected destination, trip, or program.' }, { status: 400 })
      }

      const afterDiscount = Math.max(0, cartSubtotal - serverDiscountAmount)
      serverVoucherAmount = Math.min((gv as any).amount ?? 0, afterDiscount)
      validatedGiftVoucherId = giftVoucherId
    }

    // Validate loyalty point redemption against the customer's actual balance
    let serverLoyaltyPoints = 0
    if (loyaltyPointsRedeemed && customerEmail) {
      const custResult = await payload.find({ collection: 'customers', where: { email: { equals: customerEmail } }, limit: 1, depth: 0 }).catch(() => null)
      const availablePoints = (custResult?.docs[0] as any)?.loyaltyPoints ?? 0
      serverLoyaltyPoints = Math.max(0, Math.min(Number(loyaltyPointsRedeemed) || 0, availablePoints))
    }
    const loyaltyDiscountAmount = serverLoyaltyPoints / 100

    const totalDeduction = serverDiscountAmount + serverVoucherAmount + loyaltyDiscountAmount
    if (![cartSubtotal, serverDiscountAmount, serverVoucherAmount, loyaltyDiscountAmount, totalDeduction].every(Number.isFinite)) {
      return NextResponse.json({ error: 'Could not calculate checkout total', reference: checkoutCorrelationId }, { status: 400 })
    }
    const calculatedServerTotal = Math.max(0, cartSubtotal - totalDeduction)
    const isZeroTotal = Math.round(calculatedServerTotal * 100) === 0
    // Keep the database, Stripe metadata, and reconciliation checks identical for
    // discounts that only leave a sub-cent floating-point remainder.
    const serverTotal = isZeroTotal ? 0 : calculatedServerTotal

    // Resolve the authoritative payment plan server-side from the booked item's config —
    // never trust the client for payment mode/amounts, same principle as the price validation above.
    if (paymentMode && !['full', 'deposit', 'installments'].includes(paymentMode)) {
      return NextResponse.json({ error: 'Invalid payment mode' }, { status: 400 })
    }
    let resolvedPaymentMode: string = paymentMode ?? 'full'
    let resolvedInstallments: Array<{ label: string; amount: number; dueDate: string }> = []
    const bookableItem = (items as CartItem[]).find((i) => i.type === 'trip' || i.type === 'program' || i.type === 'destination')
    if (bookableItem) {
      const collectionMap: Record<string, string> = { trip: 'trips', program: 'programs', destination: 'destinations' }
      const col = collectionMap[bookableItem.type]
      const docId = bookableItem.tripId ?? bookableItem.programId ?? bookableItem.destinationId
      if (col && docId && !Number.isNaN(Number(docId))) {
        const doc = await payload.findByID({ collection: col as any, id: docId, depth: 0 }).catch(() => null)
        if (doc) {
          // Client may opt into full payment when the resolved plan would otherwise be
          // deposit/installments — this only ever narrows toward full, never fabricates a
          // cheaper plan than the record's own config, so it's safe to trust from the client.
          const payInFull = paymentMode === 'full'
          // Resolve against the actual charged amount (early-bird mix, quantity), already
          // validated above against the record's regular/early-bird prices — not the record's
          // flat regular price — so deposit/installment splits sum to what's really being charged.
          const chargedAmount = bookableItem.priceBreakdown?.totalPrice ?? bookableItem.unitPrice * bookableItem.quantity
          const record = { ...(doc as any), price: chargedAmount }
          const plan = resolvePaymentPlan(record, new Date(), payInFull)
          resolvedPaymentMode = plan.mode === 'installments3' ? 'installments' : plan.mode
          resolvedInstallments = plan.installments.map((inst) => ({
            label: inst.label,
            amount: inst.amount,
            dueDate: inst.dueDate.toISOString(),
          }))
        }
      }
    }
    // A fully discounted or fully voucher-funded sale is complete after Stripe
    // confirms no payment is required. It must never schedule future installments.
    if (isZeroTotal) {
      resolvedPaymentMode = 'full'
      resolvedInstallments = []
    } else if (resolvedInstallments.length > 0) {
      const scheduleTotal = resolvedInstallments.reduce((sum, installment) => sum + installment.amount, 0)
      if (!Number.isFinite(scheduleTotal) || scheduleTotal <= 0) {
        return NextResponse.json({ error: 'Invalid payment schedule', reference: checkoutCorrelationId }, { status: 400 })
      }
      const adjusted = resolvedInstallments.map((installment) => ({
        ...installment,
        amount: Math.round((installment.amount / scheduleTotal) * serverTotal * 100) / 100,
      }))
      const roundedTotal = adjusted.reduce((sum, installment) => sum + installment.amount, 0)
      adjusted[adjusted.length - 1].amount = Math.round((adjusted[adjusted.length - 1].amount + serverTotal - roundedTotal) * 100) / 100
      resolvedInstallments = adjusted
    }
    // Build line items — use stored Stripe Price IDs where available
    const lineItems: any[] = await Promise.all((items as CartItem[]).map(async (item) => {
      let stripePriceId: string | null = null
      try {
        const collectionMap: Record<string, string> = {
          trip: 'trips', product: 'products', program: 'programs', destination: 'destinations', bundle: 'bundles',
        }
        const col = collectionMap[item.type]
        const docId = item.tripId ?? item.productId ?? item.programId ?? item.destinationId ?? item.bundleId
        if (col && docId && !Number.isNaN(Number(docId))) {
          const doc = await payload.findByID({ collection: col as any, id: docId, depth: 0 }).catch(() => null)
          stripePriceId = (doc as any)?.stripePriceId ?? null
        }
      } catch {}

      if (stripePriceId) return { price: stripePriceId, quantity: item.quantity }
      return {
        price_data: {
          currency,
          product_data: {
            name: item.title,
            metadata: { itemType: item.type, itemId: item.tripId ?? item.productId ?? item.programId ?? item.destinationId ?? item.bundleId ?? '' },
          },
          unit_amount: Math.round(item.unitPrice * 100),
        },
        quantity: item.quantity,
      }
    }))
    const freePaymentMethodCount = [validatedDiscountCodeId, validatedGiftVoucherId, serverLoyaltyPoints > 0 ? 'loyalty' : null].filter(Boolean).length
    const freePaymentMethod = freePaymentMethodCount > 1
      ? 'mixed'
      : validatedGiftVoucherId
        ? 'gift_voucher'
        : serverLoyaltyPoints > 0
          ? 'loyalty'
          : 'discount'

    // Create pending order record
    const orderRecord = await payload.create({
      collection: 'orders',
      data: {
        status: 'pending',
        email: customerEmail ?? '',
        firstName: body.firstName ?? '',
        lastName: body.lastName ?? '',
        phone: body.phone ?? '',
        customer: linkedCustomerId ?? undefined,
        currency: currency.toUpperCase(),
        subtotal: cartSubtotal,
        totalAmount: serverTotal,
        discountAmount: serverDiscountAmount,
        voucherAmountApplied: serverVoucherAmount,
        loyaltyDiscountAmount,
        paymentMethod: isZeroTotal ? freePaymentMethod : 'card',
        paymentStatus: 'pending',
        checkoutCorrelationId,
        discountCode: validatedDiscountCodeId ?? null,
        giftVoucher: validatedGiftVoucherId ?? null,
        loyaltyPointsRedeemed: serverLoyaltyPoints,
        paymentMode: resolvedPaymentMode,
        installments: resolvedPaymentMode === 'installments' || resolvedPaymentMode === 'deposit' ? resolvedInstallments : undefined,
        depositPaid: undefined,
        remainingBalance: resolvedPaymentMode === 'deposit' ? resolvedInstallments[1]?.amount : undefined,
        remainingDueDate: resolvedPaymentMode === 'deposit' ? resolvedInstallments[1]?.dueDate : undefined,
        shippingAddress: shippingAddress ?? undefined,
        corporatePeopleCount: corporatePeopleCount ?? 1,
        items: (items as CartItem[]).map((item) => {
          const toId = (v: string | undefined | null) =>
            v != null && !Number.isNaN(Number(v)) ? Number(v) : null
          return {
          itemType: item.type,
          trip: toId(item.tripId),
          product: toId(item.productId),
          program: toId(item.programId),
          destination: toId(item.destinationId),
          bundle: toId(item.bundleId),
          variantId: item.variantId ?? null,
          startDate: item.startDate ?? null,
          quantity: item.quantity,
          participantCount: item.quantity,
          unitPrice: item.unitPrice,
          earlyBirdCount: item.priceBreakdown?.earlyBirdCount ?? null,
          earlyBirdPrice: item.priceBreakdown?.earlyBirdPrice ?? null,
          regularCount: item.priceBreakdown?.regularCount ?? null,
          regularPrice: item.priceBreakdown?.regularPrice ?? null,
        }}),
        participationType: participationType ?? 'solo',
        carpoolDetails: participationType === 'organizer' && carpool
          ? { participationType: 'organizer', carpool }
          : participationType === 'join' && carpoolRideId
            ? { participationType: 'join', carpoolRideId: String(carpoolRideId) }
            : null,
      },
    })
    createdOrderId = orderRecord.id
    await reserveCheckoutPromotions(payload, {
      orderId: orderRecord.id,
      customerId: linkedCustomerId,
      customerEmail,
      discountCodeId: validatedDiscountCodeId,
      giftVoucherId: validatedGiftVoucherId,
      voucherAmount: serverVoucherAmount,
    })

    // Carpool is finalized by the Stripe webhook only after payment succeeds.
    // This prevents failed, abandoned, and zero-payment sessions from creating rides prematurely.
    const paymentMethods: any[] = ['card']

    // Resolve Stripe customer ID for saved payment methods
    let stripeCustomerId: string | undefined
    if (customerEmail) {
      const custResult = await payload.find({ collection: 'customers', where: { email: { equals: customerEmail } }, limit: 1, depth: 0 }).catch(() => null)
      stripeCustomerId = (custResult?.docs[0] as any)?.stripeCustomerId ?? undefined
    }

    // For deposit/installment plans, charge only the first installment now — the rest is
    // collected later off-session by the balance-charge cron using the saved payment method.
    // Discount/voucher/loyalty deductions are applied to whatever is charged right now
    // (first installment or full total) — never to the record's flat/regular price.
    const firstChargeAmount = resolvedInstallments.length > 0
      ? resolvedInstallments[0].amount
      : serverTotal
    const chargeNowLineItems = resolvedInstallments.length > 0 || totalDeduction > 0
      ? [{
          price_data: {
            currency,
            product_data: {
              name: resolvedInstallments.length > 0
                ? `${bookableItem?.title ?? 'Sons of Mountains'} — ${resolvedInstallments[0].label}`
                : 'Sons of Mountains — Order',
            },
            unit_amount: Math.round(firstChargeAmount * 100),
          },
          quantity: 1,
        }]
      : lineItems

    if (!stripeCustomerId && resolvedInstallments.length > 1 && customerEmail) {
      const created = await stripe.customers.create({
        email: customerEmail,
        name: `${body.firstName ?? ''} ${body.lastName ?? ''}`.trim() || undefined,
      })
      stripeCustomerId = created.id
      await payload.update({
        collection: 'customers',
        where: { email: { equals: customerEmail } },
        data: { stripeCustomerId } as any,
      }).catch(() => null)
    }

    const sessionParams: any = {
      mode: 'payment',
      // Keep the same Live Stripe Checkout flow for €0 sales. Stripe infers that
      // no payment is required from the zero total; payment_method_collection is
      // only valid for recurring-price sessions and causes Stripe to reject this
      // one-time checkout.
      payment_method_types: paymentMethods,
      line_items: chargeNowLineItems,
      success_url: `${base}/shop/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/shop/cancel`,
      customer_email: stripeCustomerId ? undefined : customerEmail,
      customer: stripeCustomerId,
      ...(isZeroTotal ? {} : {
        payment_intent_data: {
          setup_future_usage: stripeCustomerId || resolvedInstallments.length > 1 ? 'off_session' : undefined,
          metadata: { orderId: orderRecord.id },
        },
      }),
      metadata: {
        orderId: orderRecord.id,
        totalAmount: String(serverTotal),
        type: 'cart',
        paymentMode: resolvedPaymentMode,
        discountCodeId: validatedDiscountCodeId ?? '',
        giftVoucherId: validatedGiftVoucherId ?? '',
        loyaltyPointsRedeemed: String(serverLoyaltyPoints),
        checkoutCorrelationId,
      },
    }
    const session = await stripe.checkout.sessions.create(sessionParams, { idempotencyKey: `checkout:${idempotencyKey}` })
    stripeSessionCreated = true

    const expectedLiveMode = process.env.STRIPE_LIVEMODE
      ? process.env.STRIPE_LIVEMODE === 'true'
      : process.env.NODE_ENV === 'production'
    if (session.livemode !== expectedLiveMode || session.amount_total !== Math.round(firstChargeAmount * 100)) {
      console.error('[checkout] Stripe session verification failed', {
        checkoutCorrelationId,
        orderId: orderRecord.id,
        stripeSessionId: session.id,
        expectedLiveMode,
        actualLiveMode: session.livemode,
        expectedAmount: Math.round(firstChargeAmount * 100),
        actualAmount: session.amount_total,
      })
      throw new Error('Stripe Checkout session verification failed')
    }

    await payload.update({ collection: 'orders', id: orderRecord.id, data: { stripeSessionId: session.id } })
    if (session.url && lockToken) {
      await completeIdempotencyKey(idempotencyKey, lockToken, session.url)
      lockCompleted = true
    }

    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error('[checkout] CAUGHT ERROR:', {
      checkoutCorrelationId,
      orderId: createdOrderId,
      stripeSessionCreated,
      error: err instanceof Error ? err.message : String(err),
    })
    if (createdOrderId && !stripeSessionCreated) {
      const payload = await getPayload({ config }).catch(() => null)
      await releaseCheckoutPromotions(payload!, createdOrderId).catch(() => undefined)
      await payload?.update({
        collection: 'orders',
        id: createdOrderId,
        data: {
          status: 'cancelled',
          paymentStatus: 'failed',
          checkoutFailureReason: err instanceof Error ? err.message.slice(0, 500) : 'Checkout failed',
        } as any,
        overrideAccess: true,
      }).catch(() => undefined)
    }
    if (err instanceof CheckoutError) {
      return NextResponse.json({ error: err.message, reference: checkoutCorrelationId || undefined }, { status: err.status })
    }
    return NextResponse.json({ error: 'Internal error', reference: checkoutCorrelationId || undefined }, { status: 500 })
  } finally {
    if (lockToken && !lockCompleted) {
      await releaseIdempotencyKey(idempotencyKey, lockToken).catch(() => undefined)
    }
  }
}
