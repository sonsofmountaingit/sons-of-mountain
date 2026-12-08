import { getPayload } from 'payload'
import config from '@payload-config'
import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { mediaUrl } from '@/lib/media-url'
import { isBookingDeadlinePassed } from '@/lib/booking-deadline'
import { buildMetadata } from '@/lib/metadata'
import { fetchWeather } from '@/lib/weather'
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

async function getPageData(slug: string) {
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'destinations',
      where: { slug: { equals: slug }, _status: { equals: 'published' } },
      limit: 1,
      depth: 2,
      overrideAccess: true,
    })
    const destination = docs[0] ?? null
    if (!destination) return null

    const [siblingsResult, settings, ratingsResult, registeredCustomersResult] = await Promise.all([
      payload.find({
        collection: 'destinations',
        where: { and: [{ slug: { not_equals: slug } }, { type: { equals: destination.type } }, { _status: { equals: 'published' } }] },
        limit: 3,
        depth: 1,
        overrideAccess: true,
      }),
      payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }),
      payload.find({
        collection: 'customer-ratings',
        where: { destination: { equals: destination.id } },
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      }).catch(() => ({ docs: [] })),
      payload.count({
        collection: 'customers',
        where: { and: [{ status: { equals: 'active' } }, { _verified: { equals: true } }] },
        overrideAccess: true,
      }),
    ])

    const ratings = ratingsResult.docs as { rating?: number | null }[]
    const avgRating = ratings.length
      ? Math.round((ratings.reduce((s, r) => s + (r.rating ?? 0), 0) / ratings.length) * 10) / 10
      : null

    const lat = (destination as Record<string, unknown>).latitude as number | null
    const lon = (destination as Record<string, unknown>).longitude as number | null
    const weather = lat && lon ? await fetchWeather(lat, lon) : null

    return { destination, siblings: siblingsResult.docs, settings, avgRating, reviewCount: ratings.length, registeredCustomerCount: registeredCustomersResult.totalDocs, weather }
  } catch {
    return null
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const data = await getPageData(slug)
  if (!data) {
    const cookieStore = await cookies()
    const language = (cookieStore.get('language')?.value ?? 'BG') as Language
    const t = translations[language]
    return { title: `${t.destination_page.destination_singular} — ${t.destination_page.brand_name}` }
  }
  const heroImage = (data.destination as any).heroImage as { url?: string | null } | null
  const meta = (data.destination as any).meta as { title?: string; description?: string; image?: { url?: string | null }; keywords?: string } | null
  return buildMetadata({
    title: meta?.title ?? `${data.destination.name} — Sons of Mountains`,
    description: meta?.description ?? (data.destination as any).introText ?? undefined,
    slug: `destinations/${slug}`,
    image: meta?.image?.url ?? undefined,
    autoOgImage: heroImage?.url ?? undefined,
    keywords: meta?.keywords ?? undefined,
  })
}

async function DestinationContent({ params }: Props) {
  const { slug } = await params
  const data = await getPageData(slug)
  if (!data) notFound()

  const { destination, siblings, settings, avgRating, reviewCount, registeredCustomerCount, weather } = data
  const d = destination as Record<string, unknown>

  const heroImage = destination.heroImage as { url?: string | null; alt?: string } | null
  const heroImagePosition = d.heroImagePosition as { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } } | null
  const heroVideo = destination.heroVideo as { url?: string | null } | null
  const heroGalleryRaw = destination.heroGallery as { image: { url?: string | null; alt?: string } | null; alt?: string; position?: { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } } }[] | null
  const whyImage = destination.whyImage as { url?: string | null; alt?: string } | null
  const whyImagesRaw = destination.whyImages as { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null
  const whyVideosRaw = destination.whyVideos as { video: { url?: string | null } | null; thumbnail: { url?: string | null; alt?: string } | null; thumbnailAlt?: string | null; label?: string | null }[] | null
  const travelImage = destination.travelImage as { url?: string | null; alt?: string } | null
  const transportImage = destination.transportImage as { url?: string | null; alt?: string } | null
  const whyVisit = destination.whyVisit as { heading?: string; content?: Record<string, unknown> } | null
  const fitnessRatings = destination.fitnessRatings as { label?: string; value?: number }[] | null
  const itinerary = destination.itinerary as { day: number; title: string; content?: Record<string, unknown> | null; image?: { url?: string | null; alt?: string } | null; stats?: { transferStart?: string | null; ascent?: string | null; descent?: string | null; distance?: string | null; duration?: string | null; accommodation?: string | null; meals?: string | null; transferEnd?: string | null } | null }[] | null
  const accommodations = destination.accommodations as { locationLabel?: string | null; name?: string | null; description?: Record<string, unknown> | null; learnMoreUrl?: string | null; gallery?: { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null }[] | null
  const accommodationsSectionEyebrow = destination.accommodationsSectionEyebrow as string | null ?? null
  const accommodationsSectionHeadline = destination.accommodationsSectionHeadline as string | null ?? null
  const accommodationsSectionSubtext = destination.accommodationsSectionSubtext as string | null ?? null
  const communityPhotos = destination.communityPhotos as { photo?: { url?: string | null; alt?: string } | null }[] | null
  const faq = destination.faq as { question?: string | null; answer?: Record<string, unknown> | null }[] | null
  const included = destination.included as { item?: string | null }[] | null
  const notIncluded = destination.notIncluded as { item?: string | null }[] | null
  const equipmentList = destination.equipmentList as { item: string }[] | null
  const readinessChecklist = destination.readinessChecklist as { category: string; items: { item: string }[] }[] | null
  const guides = destination.guides as { id: string; name: string; photo?: { url?: string | null; alt?: string } | null; bio?: Record<string, unknown> | null; instagram?: string | null; specializations?: { item: string }[] | null; yearsExperience?: number | null }[] | null

  const durationDays = (d.startDate && d.endDate)
    ? Math.round((new Date(d.endDate as string).getTime() - new Date(d.startDate as string).getTime()) / 86400000) + 1
    : (d.durationDays as number | null) ?? null

  const thisItem = {
    id: String(destination.id),
    title: destination.name,
    startDate: d.startDate as string,
    endDate: d.endDate as string,
    spotsAvailable: (d.spotsAvailable as number | null) ?? 0,
    spotsTotal: (d.spotsTotal as number | null) ?? 0,
    price: (d.price as number | null) ?? 0,
    currency: 'EUR',
    status: (d.bookingStatus as string | null) ?? 'active',
    bookingDeadline: (d.bookingDeadline as string | null) ?? null,
    depositAmount: (d.depositAmount as number | null) ?? null,
  }

  const bookingClosed = isBookingDeadlinePassed(d.bookingDeadline as string | null)

  const siblingCards = siblings.map((s) => ({
    name: s.name,
    slug: s.slug,
    heroImage: s.heroImage as { url?: string | null; alt?: string } | null,
    month: (s as Record<string, unknown>).month as string | null ?? null,
  }))

  const whyImages = (() => {
    const pool: { url: string; alt?: string | undefined }[] = []
    const galleryImgs = (heroGalleryRaw ?? [])
      .filter((g) => g.image?.url)
      .map((g) => ({ url: mediaUrl(g.image!.url)!, alt: (g.alt ?? g.image?.alt) ?? undefined }))
    pool.push(...galleryImgs)
    const itineraryImgs = (itinerary ?? [])
      .filter((i) => i.image?.url)
      .map((i) => ({ url: mediaUrl(i.image!.url)!, alt: i.image?.alt ?? undefined }))
    pool.push(...itineraryImgs)
    if (heroImage?.url) pool.push({ url: mediaUrl(heroImage.url)!, alt: heroImage.alt ?? undefined })
    const explicit = (whyImagesRaw ?? [])
      .filter((w) => w.image?.url)
      .map((w) => ({ url: mediaUrl(w.image!.url)!, alt: (w.alt ?? w.image?.alt) ?? undefined }))
    pool.push(...explicit)
    // deduplicate by url
    const seen = new Set<string>()
    return pool.filter((img) => { if (seen.has(img.url)) return false; seen.add(img.url); return true }).slice(0, 2)
  })()

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TouristDestination',
    name: destination.name,
    description: destination.introText,
    image: mediaUrl(heroImage?.url) ?? undefined,
    location: (d.location as string | null) || undefined,
  }

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <DestinationPageAnimator />
      <TrackRecentlyViewed id={String(destination.id)} />
      <ViewItemTracker id={String(destination.id)} name={destination.name as string} price={(d.price as number | null) ?? 0} category="destination" currency="EUR" />
      <DestinationBookingController
        month={(d.month as string | null) ?? (d.startDate ? new Date(d.startDate as string).toLocaleDateString('bg-BG', { month: 'long' }) : null)}
        startDate={d.startDate as string | null}
        endDate={d.endDate as string | null}
        departureDates={(d.departureDates as { startDate: string; endDate?: string | null }[] | null) ?? null}
        maxParticipants={(d.maxParticipantsPerRegistration as number | null) ?? (d.maxParticipants as number | null)}
        durationDays={durationDays}
        price={(d.price as number | null) ?? 0}
        currency="EUR"
        tripId={String(destination.id)}
        tripTitle={destination.name}
        itemType="destination"
        spotsAvailable={(d.spotsAvailable as number | null)}
        spotsTotal={(d.spotsTotal as number | null)}
        depositAmount={(d.depositAmount as number | null)}
        earlyBirdPrice={(d.earlyBirdPrice as number | null)}
        earlyBirdUntil={(d.earlyBirdUntil as string | null)}
        earlyBirdSpots={((d.earlyBirdSpotsRemaining ?? d.earlyBirdSpots) as number | null)}
        archived={(d.bookingStatus as string | null) === 'archived' || bookingClosed}
        included={included ?? []}
        notIncluded={notIncluded ?? []}
      />

      <HeroSection
        earlyBirdPrice={(d.earlyBirdPrice as number | null)}
        earlyBirdUntil={(d.earlyBirdUntil as string | null)}
        earlyBirdSpots={((d.earlyBirdSpotsRemaining ?? d.earlyBirdSpots) as number | null)}
        tags={(d.tags as { label: string }[] | null ?? []).map(t => t.label).filter(Boolean)}
        title={destination.name}
        subtitle={destination.introText}
        heroImage={mediaUrl(heroImage?.url)!}
        heroImageAlt={heroImage?.alt ?? destination.name}
        heroImagePosition={heroImagePosition}
        heroVideo={heroVideo?.url ? mediaUrl(heroVideo.url) : null}
        heroGallery={(heroGalleryRaw ?? [])
          .filter(g => g.image?.url)
          .map(g => ({ url: mediaUrl(g.image!.url)!, alt: g.alt ?? g.image?.alt, position: g.position }))}
        location={d.location as string | null}
        departureCity={d.departureCity as string | null}
        difficulty={fitnessRatings?.find(r => r.label?.toLowerCase().includes('трудност'))?.value ?? fitnessRatings?.[0]?.value ?? null}
        spotsAvailable={(d.spotsAvailable as number | null)}
        spotsTotal={(d.spotsTotal as number | null)}
        avgRating={avgRating}
        reviewCount={reviewCount}
        weather={weather}
        startDate={d.startDate as string | null}
        endDate={d.endDate as string | null}
        departureDates={(d.departureDates as { startDate: string; endDate?: string | null }[] | null) ?? null}
        tripId={String(destination.id)}
        tripTitle={destination.name}
        itemType="destination"
        price={(d.price as number | null) ?? 0}
        currency="EUR"
        depositAmount={(d.depositAmount as number | null)}
        durationDays={durationDays}
        month={(d.month as string | null) ?? null}
        archived={(d.bookingStatus as string | null) === 'archived' || bookingClosed}
      />

      <WhySection
        name={destination.name}
        whyImages={whyImages}
        whyVideos={(whyVideosRaw ?? [])
          .filter(v => v.video?.url)
          .map(v => ({
            videoUrl: mediaUrl(v.video!.url)!,
            thumbnailUrl: v.thumbnail?.url ? mediaUrl(v.thumbnail.url) : null,
            thumbnailAlt: v.thumbnailAlt ?? v.thumbnail?.alt,
            label: v.label ?? undefined,
          }))}
        heading={whyVisit?.heading}
        content={whyVisit?.content}
        tripId={String(destination.id)}
        tripTitle={destination.name}
        price={(d.price as number | null) ?? 0}
        spotsAvailable={(d.spotsAvailable as number | null) ?? null}
        spotsTotal={(d.spotsTotal as number | null) ?? null}
        difficulty={(fitnessRatings?.find(r => r.label?.toLowerCase().includes('трудност'))?.value ?? fitnessRatings?.[0]?.value) ?? null}
        startDate={d.startDate as string | null}
        endDate={d.endDate as string | null}
      />

      <IsThisForYouSection
        fitnessRatings={fitnessRatings}
        summaryHeading={d.fitnessSummaryHeading as string | null}
        summaryText={d.fitnessSummaryText as Record<string, unknown> | null}
        upcomingTrips={[thisItem]}
        departureDates={(d.departureDates as { startDate: string; endDate?: string | null }[] | null) ?? null}
        thumbnailImage={mediaUrl(heroImage?.url)}
        thumbnailImageAlt={heroImage?.alt}
      />

      <TravelTransportSection
        variant="travel"
        travelTitle={d.travelTitle as string | null}
        travelDescription={d.travelDescription as Record<string, unknown> | null}
        travelImage={mediaUrl(travelImage?.url)}
        travelImageAlt={travelImage?.alt}
      />

      <ItinerarySection itinerary={itinerary ?? []} minParticipants={(d.minParticipants as number | null)} cancellationNoticeDays={(d.cancellationNoticeDays as number | null)} />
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
        transportTitle={d.transportTitle as string | null}
        transportDescription={d.transportDescription as Record<string, unknown> | null}
        transportMapLink={d.transportMapLink as string | null}
        transportImage={mediaUrl(transportImage?.url)}
        transportImageAlt={transportImage?.alt}
      />

      <AdventureCtaSection
        durationDays={durationDays}
        maxParticipants={(d.maxParticipants as number | null)}
        price={(d.price as number | null) ?? 0}
        currency="EUR"
        priceIncludes={d.priceIncludes as string | null}
        communityPhotos={communityPhotos}
        registeredCustomerCount={registeredCustomerCount}
        minParticipants={(d.minParticipants as number | null)}
        earlyBirdPrice={d.earlyBirdPrice as number | null}
        earlyBirdUntil={d.earlyBirdUntil as string | null}
        earlyBirdSpots={(d.earlyBirdSpotsRemaining ?? d.earlyBirdSpots) as number | null}
        spotsAvailable={d.spotsAvailable as number | null}
        itemType="destination"
        itemId={String(destination.id)}
        itemTitle={destination.name}
      />

      <FreeTransferSection freeTransfer={(destination as any).freeTransfer} />

      <BookingCtaSection
        name={destination.name}
        trips={[thisItem]}
        included={included ?? []}
        notIncluded={notIncluded ?? []}
        bgImage={mediaUrl(heroImage?.url)}
        bgImageAlt={heroImage?.alt}
        itemType="destination"
        itemId={String(destination.id)}
        bookingStep1={d.bookingStep1 as string | null}
        bookingStep2={d.bookingStep2 as string | null}
        bookingStep3={d.bookingStep3 as string | null}
      />

      <FaqSection
        faq={faq}
        email={(settings as Record<string, unknown>).contactEmail as string | null}
        phone={(settings as Record<string, unknown>).contactPhone as string | null}
      />

      <OtherDestinationsSection
        continent={d.continent as string | null}
        destinations={siblingCards}
      />

      <WhyTravelWithUsSection
        images={(() => {
          const raw = d.whyTravelImages as { image: { url?: string | null; alt?: string } | null; alt?: string; focalPoint?: string; focalX?: number | null; focalY?: number | null }[] | null
          const explicit = (raw ?? []).filter(w => w.image?.url).map(w => ({ url: mediaUrl(w.image!.url!)!, alt: w.alt ?? w.image?.alt, focalPoint: w.focalPoint, focalX: w.focalX, focalY: w.focalY }))
          if (explicit.length) return explicit
          return whyImages.length ? whyImages : heroImage?.url ? [{ url: mediaUrl(heroImage.url)!, alt: heroImage.alt }] : []
        })()}
        heading={d.whyTravelHeading as string | null}
        subtext={d.whyTravelSubtext as string | null}
        ctaLabel={d.whyTravelCtaLabel as string | null}
        ctaHref={d.whyTravelCtaHref as string | null}
      />
    </article>
  )
}

export default function DestinationPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <DestinationContent params={params} />
    </Suspense>
  )
}
