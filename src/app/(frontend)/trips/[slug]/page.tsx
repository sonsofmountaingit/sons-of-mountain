import { getPayload } from 'payload'
import config from '@payload-config'
import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { mediaUrl } from '@/lib/media-url'
import { isBookingDeadlinePassed } from '@/lib/booking-deadline'
import { buildMetadata } from '@/lib/metadata'
import { translations, type Language } from '@/lib/translations'
import { TrackRecentlyViewed } from '@/components/ui/TrackRecentlyViewed'
import { ViewItemTracker } from '@/components/analytics/ViewItemTracker'
import { HeroSection } from '@/components/ui/destination-page/HeroSection'
import { WhySection } from '@/components/ui/destination-page/WhySection'
import { IsThisForYouSection } from '@/components/ui/destination-page/IsThisForYouSection'
import { TravelTransportSection } from '@/components/ui/destination-page/TravelTransportSection'
import { ItinerarySection } from '@/components/ui/destination-page/ItinerarySection'
import EquipmentSection from '@/components/ui/destination-page/EquipmentSection'
import ReadinessChecklistSection from '@/components/ui/destination-page/ReadinessChecklistSection'
import GuidesSection from '@/components/ui/destination-page/GuidesSection'
import { AccommodationsSection } from '@/components/ui/destination-page/AccommodationsSection'
import { AdventureCtaSection } from '@/components/ui/destination-page/AdventureCtaSection'
import { BookingCtaSection } from '@/components/ui/destination-page/BookingCtaSection'
import { FreeTransferSection } from '@/components/ui/destination-page/FreeTransferSection'
import { FaqSection } from '@/components/ui/destination-page/FaqSection'
import { OtherDestinationsSection } from '@/components/ui/destination-page/OtherDestinationsSection'
import { WhyTravelWithUsSection } from '@/components/ui/destination-page/WhyTravelWithUsSection'
import { DestinationPageAnimator } from '@/components/ui/destination-page/DestinationPageAnimator'
import { DestinationBookingController } from '@/components/ui/destination-page/DestinationBookingController'

export const dynamic = 'force-dynamic'

interface Props { params: Promise<{ slug: string }> }

async function getTripData(slug: string) {
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'trips',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 2,
      overrideAccess: true,
    })
    const trip = docs[0] ?? null
    if (!trip) return null

    const [otherTrips, settings, registeredCustomersResult] = await Promise.all([
      payload.find({
        collection: 'trips',
        where: { and: [{ slug: { not_equals: slug } }, { status: { equals: 'active' } }] },
        limit: 3,
        depth: 1,
        overrideAccess: true,
      }),
      payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }),
      payload.count({
        collection: 'customers',
        where: { and: [{ status: { equals: 'active' } }, { _verified: { equals: true } }] },
        overrideAccess: true,
      }),
    ])

    return { trip, otherTrips: otherTrips.docs, settings, registeredCustomerCount: registeredCustomersResult.totalDocs }
  } catch {
    return null
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const data = await getTripData(slug)
  if (!data) {
    const cookieStore = await cookies()
    const language = (cookieStore.get('language')?.value ?? 'BG') as Language
    const t = translations[language]
    return { title: `${t.destination_page.trip_singular} — ${t.destination_page.brand_name}` }
  }
  const t = data.trip as Record<string, unknown>
  const heroImage = t.heroImage as { url?: string | null } | null
  const meta = t.meta as { title?: string; description?: string; image?: { url?: string | null }; keywords?: string } | null
  return buildMetadata({
    title: meta?.title ?? `${data.trip.title} — Sons of Mountains`,
    description: meta?.description ?? (t.shortDescription as string) ?? undefined,
    slug: `trips/${slug}`,
    image: meta?.image?.url ?? undefined,
    autoOgImage: heroImage?.url ?? undefined,
    keywords: meta?.keywords ?? undefined,
  })
}

async function TripContent({ params }: Props) {
  const { slug } = await params
  const data = await getTripData(slug)
  if (!data) notFound()

  const { trip, otherTrips, settings, registeredCustomerCount } = data
  const t = trip as Record<string, unknown>

  const heroImage = t.heroImage as { url?: string | null; alt?: string } | null
  const heroImagePosition = t.heroImagePosition as { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } } | null
  const heroGalleryRaw = t.heroGallery as { image: { url?: string | null; alt?: string } | null; alt?: string; position?: { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } } }[] | null
  const galleryRaw = t.gallery as { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null
  const whyVideosRaw = t.whyVideos as { video: { url?: string | null } | null; thumbnail: { url?: string | null; alt?: string } | null; thumbnailAlt?: string | null; label?: string | null }[] | null
  const whyImagesRaw = t.whyImages as { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null
  const travelImage = t.travelImage as { url?: string | null; alt?: string } | null
  const transportImage = t.transportImage as { url?: string | null; alt?: string } | null
  const whyVisit = t.whyVisit as { heading?: string; content?: Record<string, unknown> } | null
  const fitnessRatings = t.fitnessRatings as { label?: string; value?: number }[] | null
  const difficulty = fitnessRatings?.find(r => r.label?.toLowerCase().includes('трудност'))?.value ?? fitnessRatings?.[0]?.value ?? null
  const itinerary = (t.itinerary as { day: number; title: string; content?: Record<string, unknown> | null; image?: { url?: string | null; alt?: string } | null; stats?: { transferStart?: string | null; ascent?: string | null; descent?: string | null; distance?: string | null; duration?: string | null; accommodation?: string | null; meals?: string | null; transferEnd?: string | null } | null }[] | null) ?? []
  const accommodations = t.accommodations as { locationLabel?: string | null; name?: string | null; description?: Record<string, unknown> | null; learnMoreUrl?: string | null; gallery?: { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null }[] | null
  const accommodationsSectionEyebrow = t.accommodationsSectionEyebrow as string | null ?? null
  const accommodationsSectionHeadline = t.accommodationsSectionHeadline as string | null ?? null
  const accommodationsSectionSubtext = t.accommodationsSectionSubtext as string | null ?? null
  const communityPhotos = t.communityPhotos as { photo?: { url?: string | null; alt?: string } | null }[] | null
  const faq = t.faq as { question?: string | null; answer?: Record<string, unknown> | null }[] | null
  const included = t.included as { item?: string | null }[] | null
  const notIncluded = t.notIncluded as { item?: string | null }[] | null
  const equipmentList = t.equipmentList as { item: string }[] | null
  const readinessChecklist = t.readinessChecklist as { category: string; items: { item: string }[] }[] | null
  const guides = t.guides as { id: string; name: string; photo?: { url?: string | null; alt?: string } | null; bio?: Record<string, unknown> | null; instagram?: string | null; specializations?: { item: string }[] | null; yearsExperience?: number | null }[] | null

  const title = trip.title as string
  const subtitle = t.shortDescription as string | null

  const whyVideos = (whyVideosRaw ?? [])
    .filter((v) => v.video?.url)
    .map((v) => ({
      videoUrl: mediaUrl(v.video!.url)!,
      thumbnailUrl: v.thumbnail?.url ? mediaUrl(v.thumbnail.url) : null,
      thumbnailAlt: v.thumbnailAlt ?? v.thumbnail?.alt ?? undefined,
      label: v.label ?? undefined,
    }))

  const whyImages = (() => {
    const explicit = (whyImagesRaw ?? [])
      .filter((w) => w.image?.url)
      .map((w) => ({ url: mediaUrl(w.image!.url)!, alt: w.alt ?? w.image?.alt ?? undefined }))
    if (explicit.length >= 2) return explicit
    const pool: { url: string; alt?: string }[] = [...explicit]
    const itineraryImgs = (itinerary ?? [])
      .filter((i) => i.image?.url)
      .map((i) => ({ url: mediaUrl(i.image!.url)!, alt: i.image?.alt ?? undefined }))
    pool.push(...itineraryImgs)
    if (heroImage?.url) pool.push({ url: mediaUrl(heroImage.url)!, alt: heroImage.alt ?? undefined })
    return pool.slice(0, 2)
  })()

  const durationDays = trip.startDate && trip.endDate
    ? Math.round((new Date(trip.endDate as string).getTime() - new Date(trip.startDate as string).getTime()) / 86400000) + 1
    : null

  const thisTrip = {
    id: String(trip.id),
    title,
    startDate: trip.startDate as string,
    endDate: trip.endDate as string,
    spotsAvailable: trip.spotsAvailable ?? 0,
    spotsTotal: trip.spotsTotal ?? 0,
    price: trip.price ?? 0,
    currency: (trip.currency ?? 'EUR') as string,
    status: trip.status as string,
    bookingDeadline: (trip.bookingDeadline as string | null) ?? null,
    depositAmount: (t.depositAmount as number | null) ?? null,
  }

  const bookingClosed = isBookingDeadlinePassed(trip.bookingDeadline as string | null)

  const siblingCards = otherTrips.map((s) => {
    const st = s as Record<string, unknown>
    return {
      name: s.title as string,
      slug: s.slug as string,
      heroImage: st.heroImage as { url?: string | null; alt?: string } | null,
      month: s.startDate ? new Date(s.startDate as string).toLocaleDateString('bg-BG', { month: 'long' }) : null,
    }
  })

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: title,
    description: subtitle ?? undefined,
    startDate: trip.startDate,
    endDate: trip.endDate,
    location: (t.location as string | null) || undefined,
    image: mediaUrl(heroImage?.url) ?? undefined,
    offers: {
      '@type': 'Offer',
      price: trip.price,
      priceCurrency: trip.currency ?? 'EUR',
      availability: trip.spotsAvailable ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
    },
  }

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <DestinationPageAnimator />
      <TrackRecentlyViewed id={String(trip.id)} />
      <ViewItemTracker id={String(trip.id)} name={title} price={trip.price ?? 0} category="trip" currency={(trip.currency ?? 'EUR') as string} />
      <DestinationBookingController
        month={trip.startDate ? new Date(trip.startDate as string).toLocaleDateString('bg-BG', { month: 'long' }) : null}
        startDate={trip.startDate as string | null}
        endDate={trip.endDate as string | null}
        departureDates={(t.departureDates as { startDate: string; endDate?: string | null }[] | null) ?? null}
        maxParticipants={t.maxParticipantsPerRegistration as number | null}
        durationDays={durationDays}
        price={trip.price ?? 0}
        currency={(trip.currency ?? 'EUR') as string}
        tripId={String(trip.id)}
        tripTitle={title}
        itemType="trip"
        spotsAvailable={trip.spotsAvailable as number | null}
        spotsTotal={trip.spotsTotal as number | null}
        depositAmount={t.depositAmount as number | null}
        earlyBirdPrice={t.earlyBirdPrice as number | null}
        earlyBirdUntil={t.earlyBirdUntil as string | null}
        earlyBirdSpots={(t.earlyBirdSpotsRemaining ?? t.earlyBirdSpots) as number | null}
        archived={(trip.status as string) === 'archived' || bookingClosed}
        included={included ?? []}
        notIncluded={notIncluded ?? []}
      />

      <HeroSection
        title={title}
        subtitle={subtitle}
        heroImage={mediaUrl(heroImage?.url)!}
        heroImageAlt={heroImage?.alt ?? title}
        heroImagePosition={heroImagePosition}
        location={t.location as string | null}
        tripId={String(trip.id)}
        tripTitle={title}
        price={trip.price ?? 0}
        currency={(trip.currency ?? 'EUR') as string}
        spotsAvailable={trip.spotsAvailable as number | null}
        depositAmount={t.depositAmount as number | null}
        startDate={trip.startDate as string}
        endDate={trip.endDate as string}
        departureDates={(t.departureDates as { startDate: string; endDate?: string | null }[] | null) ?? null}
        durationDays={durationDays}
        difficulty={difficulty}
        archived={(trip.status as string) === 'archived' || bookingClosed}
        earlyBirdPrice={t.earlyBirdPrice as number | null}
        earlyBirdUntil={t.earlyBirdUntil as string | null}
        earlyBirdSpots={(t.earlyBirdSpotsRemaining ?? t.earlyBirdSpots) as number | null}
        tags={(t.tags as { tag: string }[] | null ?? []).map(tag => tag.tag).filter(Boolean)}
        heroGallery={(() => {
          const fromHeroGallery = (heroGalleryRaw ?? [])
            .filter((g) => g.image?.url)
            .map((g) => ({ url: mediaUrl(g.image!.url)!, alt: g.alt ?? g.image?.alt ?? undefined, position: g.position }))
          if (fromHeroGallery.length) return fromHeroGallery
          return (galleryRaw ?? [])
            .filter((g) => g.image?.url)
            .map((g) => ({ url: mediaUrl(g.image!.url)!, alt: g.alt ?? g.image?.alt ?? undefined }))
        })()}
      />

      <WhySection
        name={title}
        whyVideos={whyVideos}
        whyImages={whyImages}
        heading={whyVisit?.heading}
        content={whyVisit?.content}
        tripId={String(trip.id)}
        tripTitle={title}
        price={trip.price ?? 0}
        spotsAvailable={trip.spotsAvailable as number | null}
        difficulty={difficulty}
        startDate={trip.startDate as string | null}
        endDate={trip.endDate as string | null}
      />

      <IsThisForYouSection
        fitnessRatings={fitnessRatings}
        summaryHeading={t.fitnessSummaryHeading as string | null}
        summaryText={t.fitnessSummaryText as Record<string, unknown> | null}
        upcomingTrips={[thisTrip]}
        departureDates={(t.departureDates as { startDate: string; endDate?: string | null }[] | null) ?? null}
        thumbnailImage={mediaUrl(heroImage?.url)}
        thumbnailImageAlt={heroImage?.alt}
      />

      <TravelTransportSection
        variant="travel"
        travelTitle={t.travelTitle as string | null}
        travelDescription={t.travelDescription as Record<string, unknown> | null}
        travelImage={mediaUrl(travelImage?.url)}
        travelImageAlt={travelImage?.alt}
      />

      <ItinerarySection itinerary={itinerary} minParticipants={(trip.minParticipants as number | null)} cancellationNoticeDays={(trip.cancellationNoticeDays as number | null)} />
      <section className="bg-black text-white py-10 sm:py-20">
        <div className="w-full grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 divide-white/10">
          <EquipmentSection items={(equipmentList ?? []).map(e => e.item)} fullWidth={!(readinessChecklist ?? []).length} />
          <ReadinessChecklistSection categories={readinessChecklist ?? []} fullWidth={!(equipmentList ?? []).length} />
        </div>
      </section>
      <GuidesSection guides={guides ?? []} />

      <AccommodationsSection accommodations={accommodations} eyebrow={accommodationsSectionEyebrow} headline={accommodationsSectionHeadline} subtext={accommodationsSectionSubtext} />
      <TravelTransportSection
        variant="transport"
        transportTitle={t.transportTitle as string | null}
        transportDescription={t.transportDescription as Record<string, unknown> | null}
        transportMapLink={t.transportMapLink as string | null}
        transportImage={mediaUrl(transportImage?.url)}
        transportImageAlt={transportImage?.alt}
      />

      <AdventureCtaSection
        durationDays={durationDays}
        maxParticipants={t.maxParticipantsPerRegistration as number | null}
        price={trip.price ?? 0}
        currency={(trip.currency ?? 'EUR') as string}
        priceIncludes={t.priceIncludes as string | null}
        communityPhotos={communityPhotos}
        registeredCustomerCount={registeredCustomerCount}
        minParticipants={(trip.minParticipants as number | null)}
        earlyBirdPrice={t.earlyBirdPrice as number | null}
        earlyBirdUntil={t.earlyBirdUntil as string | null}
        earlyBirdSpots={(t.earlyBirdSpotsRemaining ?? t.earlyBirdSpots) as number | null}
        spotsAvailable={trip.spotsAvailable as number | null}
        bookingDeadline={trip.bookingDeadline as string | null}
        itemType="trip"
        itemId={String(trip.id)}
        itemTitle={title}
      />

      <FreeTransferSection freeTransfer={(trip as any).freeTransfer} />

      <BookingCtaSection
        name={title}
        trips={[thisTrip]}
        included={included ?? []}
        notIncluded={notIncluded ?? []}
        bgImage={mediaUrl(heroImage?.url)}
        bgImageAlt={heroImage?.alt}
        itemType="trip"
        itemId={String(trip.id)}
        bookingStep1={t.bookingStep1 as string | null}
        bookingStep2={t.bookingStep2 as string | null}
        bookingStep3={t.bookingStep3 as string | null}
      />

      <FaqSection
        faq={faq}
        email={(settings as Record<string, unknown>).contactEmail as string | null}
        phone={(settings as Record<string, unknown>).contactPhone as string | null}
      />

      <OtherDestinationsSection
        continent={t.continent as string | null}
        destinations={siblingCards}
      />

      <WhyTravelWithUsSection
        images={(() => {
          const raw = t.whyTravelImages as { image: { url?: string | null; alt?: string } | null; alt?: string; focalPoint?: string; focalX?: number | null; focalY?: number | null }[] | null
          const explicit = (raw ?? []).filter(w => w.image?.url).map(w => ({ url: mediaUrl(w.image!.url!)!, alt: w.alt ?? w.image?.alt, focalPoint: w.focalPoint, focalX: w.focalX, focalY: w.focalY }))
          if (explicit.length) return explicit
          return whyImages.length ? whyImages : heroImage?.url ? [{ url: mediaUrl(heroImage.url)!, alt: heroImage.alt }] : []
        })()}
        heading={t.whyTravelHeading as string | null}
        subtext={t.whyTravelSubtext as string | null}
        ctaLabel={t.whyTravelCtaLabel as string | null}
        ctaHref={t.whyTravelCtaHref as string | null}
      />
    </article>
  )
}

export default function TripPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <TripContent params={params} />
    </Suspense>
  )
}
