'use client'

import { useRef, useState, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { signIn } from '@/lib/auth-client'
import { mediaUrl } from '@/lib/media-url'
import { toast } from 'sonner'
import { useTranslations } from '@/lib/use-translations'

export type CalendarItem = {
  id: string
  // Stable collection id (trip/program/destination doc id) used for wishlist,
  // waitlist and favorites — `id` differs per departure row for trips.
  docId: string
  kind: 'trip' | 'program' | 'destination'
  category: 'bulgaria' | 'abroad' | 'individual'
  title: string
  destinationName: string
  destinationSlug: string | null
  imageUrl: string | null
  imageAlt: string
  startDate: string
  endDate: string
  spotsAvailable: number
  spotsTotal: number
  status: 'active' | 'soldOut' | 'draft' | 'archived'
  tags: string[]
  href: string
  difficulty: number | null
}

export const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Very easy',
  2: 'Easy',
  3: 'Moderate',
  4: 'Hard',
  5: 'Very hard',
}

export function difficultyToLevel(raw: number | null | undefined): number | null {
  if (raw == null) return null
  const level = Math.round(raw)
  return Math.max(1, Math.min(5, level))
}

type Props = {
  item: CalendarItem
  isWishlisted: boolean
  loggedIn: boolean
  onWishlistToggle: (item: CalendarItem) => void
  isComparing: boolean
  onCompareToggle: (id: string) => void
}

function LoginModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { t } = useTranslations()

  useEffect(() => {
    if (!modalRef.current) return
    const el = modalRef.current
    el.style.opacity = '0'
    el.style.transform = 'scale(0.95)'
    import('gsap').then(({ gsap }) => {
      gsap.to(el, { opacity: 1, scale: 1, duration: 0.25, ease: 'power2.out' })
    })
  }, [])

  function handleBackdropClick(e: React.MouseEvent) {
    if (e.target === e.currentTarget) onClose()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const result = await signIn.email({ email, password })
    setLoading(false)
    if (result.error) {
      setError(t.destination_page.login_invalid)
    } else {
      onSuccess()
    }
  }

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm print:hidden"
    >
      <div
        ref={modalRef}
        className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 w-full max-w-sm mx-4 relative shadow-xl"
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-700 transition-colors text-sm leading-none"
        >
          ✕
        </button>
        <p className="text-[10px] tracking-[0.3em] text-zinc-400 uppercase mb-1">{t.destination_page.brand_name}</p>
        <h2 className="text-lg font-semibold text-zinc-900 mb-6">{t.destination_page.sign_in}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[10px] tracking-widest text-zinc-400 uppercase mb-1.5">{t.destination_page.email_label}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2.5 text-sm text-zinc-800 placeholder-zinc-300 focus:outline-none focus:border-zinc-400 transition-colors"
              placeholder="email@example.com"
            />
          </div>
          <div>
            <label className="block text-[10px] tracking-widest text-zinc-400 uppercase mb-1.5">{t.destination_page.password_label}</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-white border border-zinc-200 rounded-lg px-3 py-2.5 text-sm text-zinc-800 placeholder-zinc-300 focus:outline-none focus:border-zinc-400 transition-colors"
              placeholder="••••••••"
            />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg text-sm font-semibold text-white transition-opacity disabled:opacity-50"
            style={{ backgroundColor: '#F45B26' }}
          >
            {loading ? t.destination_page.signing_in : t.destination_page.sign_in}
          </button>
        </form>
        <p className="text-xs text-zinc-400 text-center mt-4">
          {t.destination_page.no_account}{' '}
          <a href="/register" className="text-zinc-600 hover:text-zinc-900 underline underline-offset-2 transition-colors">
            {t.destination_page.sign_up}
          </a>
        </p>
      </div>
    </div>
  )
}

export function CalendarTripCard({ item, isWishlisted, loggedIn, onWishlistToggle, isComparing, onCompareToggle }: Props) {
  const cardRef = useRef<HTMLDivElement>(null)
  const wishlistBtnRef = useRef<HTMLButtonElement>(null)
  const spotsRef = useRef<HTMLSpanElement>(null)
  const router = useRouter()
  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const [waitlistEmail, setWaitlistEmail] = useState('')
  const [waitlistSent, setWaitlistSent] = useState(false)

  const [spotsCount, setSpotsCount] = useState(0)
  const [showLoginModal, setShowLoginModal] = useState(false)
  const soldOut = item.status === 'soldOut' || item.spotsAvailable === 0
  const firstTag = item.tags[0] ?? null
  const { t, language } = useTranslations()
  const locale = language === 'EN' ? 'en-US' : 'bg-BG'

  // GSAP counter for spots badge on scroll enter
  useEffect(() => {
    if (item.spotsAvailable <= 0 || item.spotsAvailable > 3) return
    if (!spotsRef.current) return
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) { setSpotsCount(item.spotsAvailable); return }

    import('gsap').then(({ gsap }) => {
      import('gsap/ScrollTrigger').then(({ ScrollTrigger }) => {
        gsap.registerPlugin(ScrollTrigger)
        if (!spotsRef.current) return
        const obj = { n: 0 }
        gsap.to(obj, {
          n: item.spotsAvailable,
          duration: 0.8,
          ease: 'power2.out',
          onUpdate: () => setSpotsCount(Math.round(obj.n)),
          scrollTrigger: { trigger: spotsRef.current, start: 'top 90%', once: true },
        })
      })
    })
  }, [item.spotsAvailable])

  function handleMouseEnter() {
    if (typeof window === 'undefined') return
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!prefersReduced && cardRef.current) {
      cardRef.current.style.transform = 'translateY(-2px)'
    }
    router.prefetch(item.href)
  }

  function handleMouseLeave() {
    if (cardRef.current) cardRef.current.style.transform = ''
  }

  async function doWishlistToggle() {
    onWishlistToggle(item)
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!prefersReduced && wishlistBtnRef.current) {
      import('gsap').then(({ gsap }) => {
        gsap.fromTo(wishlistBtnRef.current!, { scale: 1.15 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' })
      })
    }
    const method = isWishlisted ? 'DELETE' : 'POST'
    await fetch('/api/wishlist', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemType: item.kind, id: item.docId }),
    })
  }

  function handleWishlistClick(e: React.MouseEvent) {
    e.preventDefault()
    if (loggedIn) {
      doWishlistToggle()
    } else {
      setShowLoginModal(true)
    }
  }

  async function handleLoginSuccess() {
    setShowLoginModal(false)
    // After login, mark as wishlisted
    onWishlistToggle(item)
    await fetch('/api/wishlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemType: item.kind, id: item.docId }),
    })
    // Reload session state without full navigation
    router.refresh()
  }

  async function handleWaitlist(e: React.FormEvent) {
    e.preventDefault()
    await fetch('/api/waitlist/join', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: waitlistEmail, itemType: item.kind, itemId: item.docId }),
    })
    setWaitlistSent(true)
  }

  function handleShare(e: React.MouseEvent) {
    e.preventDefault()
    const url = `${window.location.origin}/calendar#trip-${item.id}`
    navigator.clipboard.writeText(url).then(() => {
      toast.success(t.destination_page.link_copied)
    })
  }

  const archived = item.status === 'archived'
  const badgeBase = 'text-[10px] tracking-widest px-2 py-0.5 rounded-full font-semibold'
  let spotsBadge: React.ReactNode = null
  if (archived) {
    spotsBadge = <span className={`${badgeBase} text-zinc-400 bg-zinc-100`}>{t.destination_page.past}</span>
  } else if (soldOut) {
    spotsBadge = <span className={`${badgeBase} text-white`} style={{ background: '#F45B26' }}>{t.destination_page.no_spots}</span>
  } else if (item.spotsAvailable <= 3) {
    const count = spotsCount > 0 ? spotsCount : item.spotsAvailable
    spotsBadge = (
      <span ref={spotsRef} className={`${badgeBase} text-white`} style={{ background: '#F45B26' }}>
        {count} {count === 1 ? (t.destination_page.spot ?? 'МЯСТО') : t.destination_page.spots}
      </span>
    )
  } else if (item.spotsAvailable <= 8) {
    spotsBadge = <span className={`${badgeBase} text-white`} style={{ background: '#F45B26' }}>{item.spotsAvailable} {item.spotsAvailable === 1 ? (t.destination_page.spot ?? 'МЯСТО') : t.destination_page.spots}</span>
  } else {
    spotsBadge = <span className={`${badgeBase}`} style={{ background: '#F45B2625', color: '#F45B26' }}>{item.spotsAvailable} {item.spotsAvailable === 1 ? (t.destination_page.spot ?? 'МЯСТО') : t.destination_page.spots}</span>
  }

  return (
    <>
      {showLoginModal && (
        <LoginModal
          onClose={() => setShowLoginModal(false)}
          onSuccess={handleLoginSuccess}
        />
      )}

      <div
        id={`trip-${item.id}`}
        ref={cardRef}
        data-card
        style={{ transition: 'transform 0.2s ease' }}
        className={`group${archived ? ' opacity-50' : ''}`}
      >
        {/* Card row + wishlist button */}
        <div className="flex items-stretch gap-0">
          {/* Main card */}
          <div className="flex-1 min-w-0 border border-zinc-200 rounded-lg hover:border-zinc-400 transition-colors overflow-hidden">
            <Link
              href={item.href}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              className="flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-3"
            >
              {mediaUrl(item.imageUrl) && (
                <div className="flex-shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-md overflow-hidden bg-zinc-100">
                  <Image src={mediaUrl(item.imageUrl)!} alt={item.imageAlt} width={56} height={56} className="object-cover w-full h-full" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                {firstTag && (
                  <span className="text-[9px] tracking-widest text-zinc-400 uppercase">{firstTag}</span>
                )}
                <p className="font-medium text-sm leading-snug truncate group-hover:text-zinc-900 transition-colors text-zinc-700">
                  {item.title}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {new Date(item.startDate).toLocaleDateString(locale)} — {new Date(item.endDate).toLocaleDateString(locale)}
                </p>
                <div className="mt-1.5">{spotsBadge}</div>
              </div>
            </Link>
          </div>

          {/* Wishlist button — outside card, vertical rotated text */}
          <button
            ref={wishlistBtnRef}
            onClick={handleWishlistClick}
            aria-label={isWishlisted ? t.destination_page.remove_wishlist : t.destination_page.add_wishlist}
            className={[
              'flex items-center justify-center ml-1.5 rounded-lg border transition-all duration-200 flex-shrink-0 print:hidden',
              isWishlisted
                ? 'border-[#F45B26]/50 bg-[#F45B26]/10 text-[#F45B26]'
                : 'border-zinc-200 bg-transparent text-zinc-300 hover:text-[#F45B26] hover:bg-[#F45B26]/5 hover:border-[#F45B26]/25',
            ].join(' ')}
            style={{ width: '22px', minHeight: '44px' }}
          >
            <span
              className="text-[8px] tracking-[0.2em] uppercase font-semibold leading-none"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              {isWishlisted ? `♥ ${t.destination_page.saved}` : `♡ ${t.destination_page.wish}`}
            </span>
          </button>
        </div>

        {/* Compare + Share row */}
        <div className="px-1 pt-1 print:hidden flex items-center justify-between opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200">
          <label className="flex items-center gap-1.5 cursor-pointer text-[9px] text-zinc-300 hover:text-zinc-500 transition-colors">
            <input
              type="checkbox"
              checked={isComparing}
              onChange={() => onCompareToggle(item.id)}
              className="accent-white w-3 h-3"
            />
            {t.destination_page.compare_action}
          </label>
          <button
            onClick={handleShare}
            aria-label={t.destination_page.share_action}
            className="text-[9px] text-zinc-300 hover:text-zinc-600 transition-colors"
          >
            ↗ {t.destination_page.share_action}
          </button>
        </div>

        {soldOut && (
          <div className="px-1 pb-2 print:hidden">
            {!waitlistOpen && !waitlistSent && (
              <button
                onClick={() => setWaitlistOpen(true)}
                className="text-xs text-zinc-400 hover:text-zinc-700 transition-colors mt-1"
              >
                {t.destination_page.notify_when_free}
              </button>
            )}
            {waitlistOpen && !waitlistSent && (
              <form onSubmit={handleWaitlist} className="flex gap-2 mt-2">
                <input
                  type="email"
                  required
                  placeholder={t.destination_page.email_placeholder_short}
                  value={waitlistEmail}
                  onChange={(e) => setWaitlistEmail(e.target.value)}
                  className="flex-1 min-w-0 text-xs bg-white border border-zinc-200 rounded px-2 py-2 text-zinc-800 placeholder-zinc-300 focus:outline-none focus:border-zinc-400"
                />
                <button type="submit" className="text-xs text-zinc-500 hover:text-zinc-900 transition-colors px-2 py-2">
                  {t.destination_page.ok}
                </button>
              </form>
            )}
            {waitlistSent && <p className="text-xs text-zinc-400 mt-1">{t.destination_page.will_notify}</p>}
          </div>
        )}


      </div>
    </>
  )
}
