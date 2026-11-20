'use client'

import Image from 'next/image'
import { useState, useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { BookingDrawer } from './BookingDrawer'
import { docEarlyBirdSpotsRemaining, docSpotsRemaining } from '@/lib/early-bird'
import { useTranslations } from '@/lib/use-translations'
import type { Translations } from '@/lib/translations'

gsap.registerPlugin(ScrollTrigger)

interface ImagePosition { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } }
interface GalleryItem { url: string; alt?: string; position?: ImagePosition }
interface WeatherData { temp: number; icon: string; description: string }

interface Props {
  title: string
  subtitle?: string | null
  heroImage: string
  heroImageAlt?: string
  heroImagePosition?: ImagePosition | null
  heroVideo?: string | null
  heroGallery?: GalleryItem[]
  departureCity?: string | null
  difficulty?: number | null
  spotsAvailable?: number | null
  spotsTotal?: number | null
  avgRating?: number | null
  reviewCount?: number | null
  weather?: WeatherData | null
  location?: string | null
  startDate?: string | null
  endDate?: string | null
  departureDates?: { startDate: string; endDate?: string | null; earlyBirdSpotsRemaining?: number | null }[] | null
  tripId?: string
  tripTitle?: string
  price?: number
  currency?: string
  depositAmount?: number | null
  durationDays?: number | null
  month?: string | null
  itemType?: 'trip' | 'program' | 'destination'
  archived?: boolean
  earlyBirdPrice?: number | null
  earlyBirdUntil?: string | null
  earlyBirdSpots?: number | null
  tags?: string[]
}

function getDifficultyLabels(t: Translations): Record<number, string> {
  return {
    1: t.destination_page.very_easy,
    2: t.destination_page.easy,
    3: t.destination_page.moderate,
    4: t.destination_page.hard,
    5: t.destination_page.very_hard,
  }
}

function difficultyLabel(t: Translations, d: number) {
  const level = Math.max(1, Math.min(5, Math.round(d)))
  return getDifficultyLabels(t)[level]
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(i => (
        <svg key={i} width="13" height="13" viewBox="0 0 24 24"
          fill={rating >= i || rating >= i - 0.5 ? '#f59e0b' : 'none'}
          stroke="#f59e0b" strokeWidth="1.5">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </span>
  )
}

function Countdown({ target }: { target: string }) {
  const [parts, setParts] = useState<{ months: number; days: number; hours: number } | null>(null)
  const { t } = useTranslations()
  useEffect(() => {
    function calc() {
      const diffMs = new Date(target).getTime() - Date.now()
      if (diffMs <= 0) { setParts(null); return }
      const totalDays = Math.floor(diffMs / 86400000)
      setParts({ months: Math.floor(totalDays / 30), days: totalDays % 30, hours: Math.floor((diffMs % 86400000) / 3600000) })
    }
    calc()
    const id = setInterval(calc, 60000)
    return () => clearInterval(id)
  }, [target])
  if (!parts) return null
  return (
    <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-white/70">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
      </svg>
      <span className="hidden sm:inline">{t.destination_page.until_departure}&nbsp;</span>
      {parts.months > 0 && <><strong className="text-white text-xs">{parts.months}</strong><span className="text-xs">{t.destination_page.months_short}&nbsp;</span></>}
      <strong className="text-white text-xs">{parts.days}</strong><span className="text-xs">{t.destination_page.days_short}&nbsp;</span>
      <strong className="text-white text-xs">{parts.hours}</strong><span className="text-xs">{t.destination_page.hours_short}</span>
    </span>
  )
}

export function HeroSection({
  title, subtitle, heroImage, heroImageAlt, heroImagePosition, heroVideo, heroGallery,
  departureCity, difficulty, spotsAvailable,
  avgRating, reviewCount, weather, location, startDate, endDate,
  tripId, tripTitle, price = 0, currency = 'EUR',
  depositAmount, durationDays, month, itemType = 'trip', archived = false,
  earlyBirdPrice, earlyBirdUntil, earlyBirdSpots, tags, departureDates,
}: Props) {
  const thumbs = heroGallery?.filter(g => g.url).slice(0, 5) ?? []
  const [activeImage, setActiveImage] = useState<string | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { t } = useTranslations()

  useEffect(() => {
    const handler = () => setDrawerOpen(true)
    window.addEventListener('open-booking-drawer', handler)
    return () => window.removeEventListener('open-booking-drawer', handler)
  }, [])

  const sectionRef = useRef<HTMLElement>(null)
  const bgRef = useRef<HTMLDivElement>(null)
  const breadcrumbRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const subtitleRef = useRef<HTMLParagraphElement>(null)
  const metaRef = useRef<HTMLDivElement>(null)
  const ctaRef = useRef<HTMLDivElement>(null)
  const scrollIndicatorRef = useRef<HTMLDivElement>(null)
  const urgencyRef = useRef<HTMLDivElement>(null)

  // Entrance GSAP timeline on mount
  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

      // Background Ken Burns
      if (bgRef.current) {
        gsap.fromTo(bgRef.current,
          { scale: 1.08, x: '1%', y: '1%' },
          { scale: 1, x: '0%', y: '0%', duration: 14, ease: 'power1.out' }
        )
      }

      // Staggered content entrance
      tl.fromTo(breadcrumbRef.current, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5 }, 0.1)
        .fromTo(titleRef.current,      { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.8 }, 0.25)
        .fromTo(subtitleRef.current,   { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7 }, 0.42)
        .fromTo(metaRef.current,       { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.6 }, 0.55)
        .fromTo(ctaRef.current,        { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.6 }, 0.68)

      // Parallax background on scroll
      if (bgRef.current) {
        gsap.to(bgRef.current, {
          yPercent: 25,
          ease: 'none',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        })
      }

      // Scroll indicator bouncing entrance then loop
      if (scrollIndicatorRef.current) {
        gsap.fromTo(scrollIndicatorRef.current,
          { opacity: 0, y: 10 },
          { opacity: 0.5, y: 0, duration: 0.6, delay: 1.8,
            onComplete: () => {
              gsap.to(scrollIndicatorRef.current, {
                y: 7, repeat: -1, yoyo: true, duration: 0.9, ease: 'sine.inOut'
              })
            }
          }
        )
      }
    }, sectionRef)

    return () => ctx.revert()
  }, [])

  // Hide scroll indicator on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 80)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const showVideo = !activeImage && !!heroVideo
  const activeGalleryItem = activeImage ? thumbs.find(t => t.url === activeImage) : null
  const showImage = !activeImage ? heroImage : activeImage
  const showImageAlt = !activeImage ? (heroImageAlt ?? title) : (activeGalleryItem?.alt ?? title)
  const showPosition = activeGalleryItem?.position ?? heroImagePosition ?? undefined
  const position = (mode: 'desktop' | 'mobile') => `${showPosition?.[mode]?.x ?? 50}% ${showPosition?.[mode]?.y ?? 50}%`
  // Hero badges show the best remaining allocation across all dates; the drawer
  // resolves availability per selected date.
  const displaySpots = docSpotsRemaining({ spotsAvailable, departureDates, startDate })
  const urgentSpots = displaySpots != null && displaySpots > 0 && displaySpots <= 3
  const soldOut = displaySpots === 0
  const isEarlyBirdActive = !!(earlyBirdPrice && earlyBirdUntil && new Date(earlyBirdUntil) > new Date())
  // Badge advertises the best remaining early-bird allocation across all dates;
  // the drawer below resolves per selected date.
  const earlyBirdSpotsLeft = isEarlyBirdActive && docEarlyBirdSpotsRemaining({ earlyBirdSpotsRemaining: earlyBirdSpots, departureDates, startDate }) != null
    ? docEarlyBirdSpotsRemaining({ earlyBirdSpotsRemaining: earlyBirdSpots, departureDates, startDate })
    : null

  return (
    <>
      <section ref={sectionRef} className="relative h-[100dvh] min-h-[600px] flex items-end overflow-hidden">

        {/* Background */}
        <div ref={bgRef} className="absolute inset-0 will-change-transform">
          {!showVideo ? (
            <>
              <Image key={`${showImage}-desktop`} src={showImage} alt={showImageAlt} fill priority loading="eager"
                quality={90} className="hidden sm:block object-cover" style={{ objectPosition: position('desktop') }} sizes="100vw" />
              <Image key={`${showImage}-mobile`} src={showImage} alt={showImageAlt} fill priority loading="eager"
                quality={90} className="sm:hidden object-cover" style={{ objectPosition: position('mobile') }} sizes="100vw" />
            </>
          ) : (
            <video key="video" src={heroVideo!} autoPlay muted loop playsInline
              className="w-full h-full object-cover" />
          )}
        </div>

        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/10 to-black/80" />

        {/* Bottom content */}
        <div className="relative z-10 w-full px-4 sm:px-6 md:px-12 pb-6 sm:pb-10 md:pb-16 flex flex-col gap-1.5 sm:gap-3">

          <div ref={breadcrumbRef} className="flex flex-wrap items-center gap-2 sm:gap-3 opacity-0">
            <a href="/destinations" className="inline-flex items-center gap-1 sm:gap-1.5 text-white/60 hover:text-white text-xs sm:text-sm transition-colors">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M12 5l-7 7 7 7"/>
              </svg>
              <span className="hidden sm:inline">{t.destination_page.all_destinations}</span>
              <span className="sm:hidden">{t.destination_page.back}</span>
            </a>

            {(soldOut || urgentSpots || earlyBirdSpotsLeft != null) && (
              <div ref={urgencyRef} className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {soldOut ? (
                  <span className="bg-red-600 text-white text-xs font-bold uppercase tracking-widest px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs">
                    {t.destination_page.sold_out_badge}
                  </span>
                ) : urgentSpots ? (
                  <span className="flex items-center gap-1.5 sm:gap-2 bg-orange-600/90 backdrop-blur-sm text-white text-xs font-bold uppercase tracking-widest px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs">
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    <span className="hidden sm:inline">{t.destination_page.only_spots} {displaySpots} {displaySpots === 1 ? (t.destination_page.spot_word_lower ?? 'място') : t.destination_page.spots_word_lower}</span>
                    <span className="sm:hidden">{displaySpots} {displaySpots === 1 ? (t.destination_page.spot_word_lower ?? 'място') : t.destination_page.spots_word_lower}</span>
                  </span>
                ) : null}
                {earlyBirdSpotsLeft != null && (
                  <span className="flex items-center gap-1.5 sm:gap-2 bg-amber-400/95 backdrop-blur-sm text-black text-xs font-bold uppercase tracking-widest px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs">
                    <span className="w-2 h-2 rounded-full bg-black/40 animate-pulse" />
                    <span className="hidden sm:inline">{earlyBirdSpotsLeft} {earlyBirdSpotsLeft === 1 ? t.destination_page.early_bird_spot_for : t.destination_page.early_bird_spots_for}</span>
                    <span className="sm:hidden">{earlyBirdSpotsLeft} {earlyBirdSpotsLeft === 1 ? t.destination_page.early_bird_spot_for : t.destination_page.early_bird_spots_for}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <h1 ref={titleRef} className="text-2xl sm:text-4xl md:text-5xl lg:text-7xl xl:text-8xl font-black text-white uppercase tracking-tight leading-[0.9] opacity-0">
            {title}
          </h1>

          {subtitle && (
            <p ref={subtitleRef} className="text-sm sm:text-base md:text-lg text-white/75 max-w-lg leading-relaxed opacity-0 line-clamp-3 sm:line-clamp-none">
              {subtitle}
            </p>
          )}

          {tags && tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag, i) => (
                <span key={i} className="text-white/60 text-xs border border-white/20 px-2 py-0.5 rounded-full">
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Meta grid 2×2 */}
          <div ref={metaRef} className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 sm:gap-x-6 gap-y-1.5 sm:gap-y-2 w-fit opacity-0">
            {departureCity && (
              <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-white/70">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>
                </svg>
                {t.destination_page.depart_from} {departureCity}
              </span>
            )}
            {difficulty != null && (
              <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-white/70">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 17l4-8 4 4 4-6 4 5"/>
                </svg>
                {difficultyLabel(t, difficulty)}
              </span>
            )}
            {startDate && <Countdown target={startDate} />}
            {location && (
              <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-white/70">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
                  <circle cx="12" cy="9" r="2.5"/>
                </svg>
                <span className="text-white/80 truncate">{location}</span>
              </span>
            )}
            {weather && (
              <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-white/70">
                <span>{weather.icon}</span>
                <span className="font-semibold text-white text-xs">{weather.temp}°C</span>
                <span className="text-white/50 text-xs hidden sm:inline">{weather.description}</span>
              </span>
            )}
            {avgRating != null && avgRating > 0 && (
              <span className="inline-flex items-center gap-1 text-xs sm:text-sm text-white/80 col-span-1 sm:col-span-2">
                <Stars rating={avgRating} />
                <span className="font-semibold text-white">{avgRating.toFixed(1)}</span>
                {reviewCount != null && reviewCount > 0 && (
                  <span className="text-white/50">({reviewCount} {t.destination_page.reviews_count})</span>
                )}
              </span>
            )}
          </div>

          {/* CTA + thumbnails */}
          <div ref={ctaRef} className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 sm:gap-3 mt-2 sm:mt-1 opacity-0">
            {!archived && (
              <button
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center justify-center sm:justify-start gap-2 bg-white text-black text-xs sm:text-sm font-semibold px-4 sm:px-5 py-2 sm:py-2.5 md:px-6 md:py-3 rounded-sm hover:bg-white/90 transition-colors min-h-[44px] sm:min-h-auto"
              >
                {t.destination_page.book_a_spot_arrow}
              </button>
            )}

            {thumbs.length > 0 && (
              <div className="flex gap-1 sm:gap-1.5 overflow-x-auto pb-1">
                {heroVideo && (
                  <button onClick={() => setActiveImage(null)}
                    className={`relative w-14 h-20 sm:w-16 sm:h-24 md:w-24 md:h-36 rounded-sm overflow-hidden flex-shrink-0 ring-2 transition-all ${!activeImage ? 'ring-white' : 'ring-transparent hover:ring-white/60'}`}>
                    <Image src={heroImage} alt={heroImageAlt ?? title} fill className="object-cover" style={{ objectPosition: `${heroImagePosition?.mobile?.x ?? 50}% ${heroImagePosition?.mobile?.y ?? 50}%` }} sizes="56px" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                      <svg className="w-4 sm:w-5 h-4 sm:h-5 text-white" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                    </div>
                  </button>
                )}
                {thumbs.map((g, i) => (
                  <button key={i} onClick={() => setActiveImage(g.url)}
                    className={`relative w-14 h-20 sm:w-16 sm:h-24 md:w-24 md:h-36 rounded-sm overflow-hidden flex-shrink-0 ring-2 transition-all ${activeImage === g.url ? 'ring-white' : 'ring-transparent hover:ring-white/60'}`}>
                    <Image src={g.url} alt={g.alt ?? ''} fill className="object-cover" style={{ objectPosition: `${g.position?.mobile?.x ?? 50}% ${g.position?.mobile?.y ?? 50}%` }} sizes="56px" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Scroll indicator */}
        <div
          ref={scrollIndicatorRef}
          className={`absolute bottom-6 left-1/2 -translate-x-1/2 z-10 pointer-events-none opacity-0 transition-opacity duration-500 ${scrolled ? '!opacity-0' : ''}`}
          aria-hidden="true"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M5 12l7 7 7-7"/>
          </svg>
        </div>

        <style>{`
          @keyframes kenBurns {
            from { transform: scale(1.08) translate(1%, 1%); }
            to   { transform: scale(1) translate(0%, 0%); }
          }
        `}</style>
      </section>

      <BookingDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        tripId={tripId ?? ''}
        tripTitle={tripTitle ?? title}
        price={price}
        currency={currency}
        spotsAvailable={spotsAvailable}
        depositAmount={depositAmount}
        startDate={startDate}
        endDate={endDate}
        departureDates={departureDates}
        durationDays={durationDays}
        month={month}
        itemType={itemType}
        earlyBirdPrice={earlyBirdPrice}
        earlyBirdUntil={earlyBirdUntil}
        earlyBirdSpots={earlyBirdSpots}
      />
    </>
  )
}
