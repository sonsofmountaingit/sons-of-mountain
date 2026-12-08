import { getPayload } from 'payload'
import config from '@payload-config'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import type { Metadata } from 'next'
import { mediaUrl } from '@/lib/media-url'
import { isBookingDeadlinePassed } from '@/lib/booking-deadline'
import { buildMetadata } from '@/lib/metadata'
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
import { TrackRecentlyViewed } from '@/components/ui/TrackRecentlyViewed'

export const dynamic = 'force-dynamic'

interface Props { params: Promise<{ slug: string }> }

async function getProgramData(slug: string) {
  try {
    const payload = await getPayload({ config })

    const { docs } = await payload.find({
      collection: 'programs',
      where: { slug: { equals: slug }, status: { not_equals: 'draft' } },
      limit: 1,
      depth: 2,
      overrideAccess: true,
    })
    const program = docs[0] ?? null
    if (!program) return null

    const [siblingsResult, settings] = await Promise.all([
      payload.find({
        collection: 'programs',
        where: { slug: { not_equals: slug }, status: { not_equals: 'draft' } },
        limit: 3,
        depth: 1,
        overrideAccess: true,
      }),
      payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }),
    ])

    return { program, siblings: siblingsResult.docs, settings }
  } catch {
    return null
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const data = await getProgramData(slug)
  if (!data) return { title: 'Програма — Sons of Mountains' }
  const { program } = data
  const meta = (program as Record<string, unknown>).meta as { title?: string; description?: string; image?: { url?: string | null }; keywords?: string } | null
  const heroImage = (program as Record<string, unknown>).heroImage as { url?: string | null } | null
  return buildMetadata({
    title: meta?.title ?? `${program.title} — Sons of Mountains`,
    description: meta?.description ?? (program as any).shortDescription ?? undefined,
    slug: `programs/${slug}`,
    image: meta?.image?.url ?? undefined,
    autoOgImage: heroImage?.url ?? undefined,
    keywords: meta?.keywords ?? undefined,
  })
}

async function ProgramContent({ params }: Props) {
  const { slug } = await params
  const data = await getProgramData(slug)
  if (!data) notFound()

  const { program, siblings, settings } = data
  const p = program as Record<string, unknown>

  const heroImage = program.heroImage as { url?: string | null; alt?: string } | null
  const heroImagePosition = p.heroImagePosition as { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } } | null
  const heroGalleryRaw = p.heroGallery as { image: { url?: string | null; alt?: string } | null; alt?: string; position?: { desktop?: { x?: number; y?: number }; mobile?: { x?: number; y?: number } } }[] | null
  const whyImage = p.whyImage as { url?: string | null; alt?: string } | null
  const whyVisit = p.whyVisit as { heading?: string; content?: Record<string, unknown> | null } | null
  const whyVideosRaw = p.whyVideos as { video: { url?: string | null } | null; thumbnail: { url?: string | null; alt?: string } | null; thumbnailAlt?: string | null; label?: string | null }[] | null
  const whyImagesRaw = p.whyImages as { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null
  const travelImage = p.travelImage as { url?: string | null; alt?: string } | null
  const transportImage = p.transportImage as { url?: string | null; alt?: string } | null
  const fitnessRatings = p.fitnessRatings as { label?: string; value?: number }[] | null
  const difficulty = fitnessRatings?.find(r => r.label?.toLowerCase().includes('трудност'))?.value ?? fitnessRatings?.[0]?.value ?? null
  const itinerary = program.itinerary as { day: number; title: string; content?: Record<string, unknown> | null; image?: { url?: string | null; alt?: string } | null; stats?: { transferStart?: string | null; ascent?: string | null; descent?: string | null; distance?: string | null; duration?: string | null; accommodation?: string | null; meals?: string | null; transferEnd?: string | null } | null }[] | null
  const accommodations = p.accommodations as { locationLabel?: string | null; name?: string | null; description?: Record<string, unknown> | null; learnMoreUrl?: string | null; gallery?: { image: { url?: string | null; alt?: string } | null; alt?: string }[] | null }[] | null
  const accommodationsSectionEyebrow = p.accommodationsSectionEyebrow as string | null ?? null
  const accommodationsSectionHeadline = p.accommodationsSectionHeadline as string | null ?? null
  const accommodationsSectionSubtext = p.accommodationsSectionSubtext as string | null ?? null
  const communityPhotos = p.communityPhotos as { photo?: { url?: string | null; alt?: string } | null }[] | null
  const faq = p.faq as { question?: string | null; answer?: Record<string, unknown> | null }[] | null
  const included = program.included as { item?: string | null }[] | null
  const notIncluded = program.notIncluded as { item?: string | null }[] | null
  const equipmentList = program.equipmentList as { item: string }[] | null
  const readinessChecklist = program.readinessChecklist as { category: string; items: { item: string }[] }[] | null
  const guides = program.guides as { id: string; name: string; photo?: { url?: string | null; alt?: string } | null; bio?: Record<string, unknown> | null; instagram?: string | null; specializations?: { item: string }[] | null; yearsExperience?: number | null }[] | null

  const programAsTripSummary = [{
    id: String(program.id),
    slug: program.slug as string | null,
    startDate: program.startDate as string,
    endDate: program.endDate as string,
    spotsAvailable: program.spotsAvailable ?? 0,
    spotsTotal: program.spotsTotal ?? 0,
    price: program.price ?? 0,
    currency: (program.currency ?? 'EUR') as string,
    status: (p.status ?? 'active') as string,
    bookingDeadline: (p.bookingDeadline as string | null) ?? null,
    depositAmount: (p.depositAmount as number | null) ?? null,
  }]

  const bookingClosed = isBookingDeadlinePassed(p.bookingDeadline as string | null)
  const soldOut = (program.status as string) === 'soldOut'

  const siblingCards = siblings.map((s) => ({
    name: s.title,
    slug: s.slug ?? String(s.id),
    heroImage: s.heroImage as { url?: string | null; alt?: string } | null,
    month: null,
  }))

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: program.title,
    description: program.shortDescription ?? undefined,
    startDate: program.startDate,
    endDate: program.endDate,
    image: mediaUrl(heroImage?.url) ?? undefined,
    offers: {
      '@type': 'Offer',
      price: program.price,
      priceCurrency: program.currency ?? 'EUR',
      availability: program.spotsAvailable ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
    },
  }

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
    if (whyImage?.url && !pool.length) pool.push({ url: mediaUrl(whyImage.url)!, alt: whyImage.alt ?? undefined })
    const itineraryImgs = (itinerary ?? [])
      .filter((i) => i.image?.url)
      .map((i) => ({ url: mediaUrl(i.image!.url)!, alt: i.image?.alt ?? undefined }))
    pool.push(...itineraryImgs)
    if (heroImage?.url) pool.push({ url: mediaUrl(heroImage.url)!, alt: heroImage.alt ?? undefined })
    return pool.slice(0, 2)
  })()

  return (
    <article>
      <ViewItemTracker id={String(program.id)} name={program.title as string} price={program.price ?? 0} category="program" currency={(program.currency ?? 'EUR') as string} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <DestinationPageAnimator />
      <TrackRecentlyViewed id={String(program.id)} />
      <DestinationBookingController
        month={program.startDate ? new Date(program.startDate as string).toLocaleDateString('bg-BG', { month: 'long' }) : null}
        startDate={program.startDate as string | null}
        endDate={program.endDate as string | null}
        maxParticipants={p.maxParticipants as number | null}
        durationDays={p.durationDays as number | null}
        price={program.price ?? 0}
        currency={(program.currency ?? 'EUR') as string}
        tripId={String(program.id)}
        tripTitle={program.title as string}
        itemType="program"
        spotsAvailable={program.spotsAvailable as number | null}
        spotsTotal={program.spotsTotal as number | null}
        depositAmount={p.depositAmount as number | null}
        earlyBirdPrice={p.earlyBirdPrice as number | null}
        earlyBirdUntil={p.earlyBirdUntil as string | null}
        earlyBirdSpots={(p.earlyBirdSpotsRemaining ?? p.earlyBirdSpots) as number | null}
        archived={(program.status as string) === 'archived' || bookingClosed || soldOut}
        included={included ?? []}
        notIncluded={notIncluded ?? []}
      />

      <HeroSection
        title={program.title ?? ''}
        subtitle={(p.introText as string | null) ?? program.shortDescription}
        heroImage={mediaUrl(heroImage?.url)!}
        heroImageAlt={heroImage?.alt ?? program.title}
        heroImagePosition={heroImagePosition}
        heroGallery={(heroGalleryRaw ?? [])
          .filter(g => g.image?.url)
          .map(g => ({ url: mediaUrl(g.image!.url)!, alt: g.alt ?? g.image?.alt, position: g.position }))}
        location={p.location as string | null}
        tags={(p.tags as { tag: string }[] | null ?? []).map(tag => tag.tag).filter(Boolean)}
        earlyBirdPrice={p.earlyBirdPrice as number | null}
        earlyBirdUntil={p.earlyBirdUntil as string | null}
        earlyBirdSpots={(p.earlyBirdSpotsRemaining ?? p.earlyBirdSpots) as number | null}
        spotsAvailable={program.spotsAvailable as number | null}
        spotsTotal={program.spotsTotal as number | null}
        difficulty={difficulty}
        startDate={program.startDate as string | null}
        endDate={program.endDate as string | null}
        tripId={String(program.id)}
        tripTitle={program.title as string}
        itemType="program"
        price={program.price ?? 0}
        currency={(program.currency ?? 'EUR') as string}
        depositAmount={p.depositAmount as number | null}
        durationDays={p.durationDays as number | null}
        archived={(program.status as string) === 'archived' || bookingClosed || soldOut}
      />

      <WhySection
        name={program.title ?? ''}
        whyVideos={whyVideos}
        whyImages={whyImages}
        heading={whyVisit?.heading}
        content={whyVisit?.content}
        tripId={String(program.id)}
        tripTitle={program.title as string}
        price={program.price ?? 0}
        spotsAvailable={program.spotsAvailable as number | null}
        difficulty={difficulty}
        startDate={program.startDate as string | null}
        endDate={program.endDate as string | null}
      />

      <IsThisForYouSection
        fitnessRatings={fitnessRatings}
        summaryHeading={p.fitnessSummaryHeading as string | null}
        summaryText={p.fitnessSummaryText as Record<string, unknown> | null}
        upcomingTrips={programAsTripSummary}
        thumbnailImage={mediaUrl(heroImage?.url)}
        thumbnailImageAlt={heroImage?.alt}
      />

      <TravelTransportSection
        variant="travel"
        travelTitle={p.travelTitle as string | null}
        travelDescription={p.travelDescription as Record<string, unknown> | null}
        travelImage={mediaUrl(travelImage?.url)}
        travelImageAlt={travelImage?.alt}
      />

      <ItinerarySection itinerary={itinerary ?? []} />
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
        transportTitle={p.transportTitle as string | null}
        transportDescription={p.transportDescription as Record<string, unknown> | null}
        transportMapLink={p.transportMapLink as string | null}
        transportImage={mediaUrl(transportImage?.url)}
        transportImageAlt={transportImage?.alt}
      />

      <AdventureCtaSection
        durationDays={p.durationDays as number | null}
        maxParticipants={p.maxParticipants as number | null}
        price={program.price ?? 0}
        currency={(program.currency ?? 'EUR') as string}
        priceIncludes={p.priceIncludes as string | null}
        communityPhotos={communityPhotos}
        earlyBirdPrice={p.earlyBirdPrice as number | null}
        earlyBirdUntil={p.earlyBirdUntil as string | null}
        earlyBirdSpots={(p.earlyBirdSpotsRemaining ?? p.earlyBirdSpots) as number | null}
        spotsAvailable={program.spotsAvailable as number | null}
        itemType="program"
        itemId={String(program.id)}
        itemTitle={program.title ?? ''}
      />

      <FreeTransferSection freeTransfer={p.freeTransfer as Record<string, unknown> | null} />

      <BookingCtaSection
        name={program.title ?? ''}
        trips={programAsTripSummary}
        included={included ?? []}
        notIncluded={notIncluded ?? []}
        bgImage={mediaUrl(heroImage?.url)}
        bgImageAlt={heroImage?.alt}
        bookingHref={`/programs/${program.slug ?? String(program.id)}#booking`}
        itemType="program"
        itemId={String(program.id)}
        bookingStep1={p.bookingStep1 as string | null}
        bookingStep2={p.bookingStep2 as string | null}
        bookingStep3={p.bookingStep3 as string | null}
      />

      <FaqSection
        faq={faq}
        email={(settings as Record<string, unknown>).contactEmail as string | null}
        phone={(settings as Record<string, unknown>).contactPhone as string | null}
      />

      <OtherDestinationsSection
        continent={p.continent as string | null}
        destinations={siblingCards}
      />

      <WhyTravelWithUsSection
        images={(() => {
          const raw = p.whyTravelImages as { image: { url?: string | null; alt?: string } | null; alt?: string; focalPoint?: string; focalX?: number | null; focalY?: number | null }[] | null
          const explicit = (raw ?? []).filter(w => w.image?.url).map(w => ({ url: mediaUrl(w.image!.url!)!, alt: w.alt ?? w.image?.alt, focalPoint: w.focalPoint, focalX: w.focalX, focalY: w.focalY }))
          if (explicit.length) return explicit
          return whyImages.length ? whyImages : heroImage?.url ? [{ url: mediaUrl(heroImage.url)!, alt: heroImage.alt }] : []
        })()}
        heading={p.whyTravelHeading as string | null}
        subtext={p.whyTravelSubtext as string | null}
        ctaLabel={p.whyTravelCtaLabel as string | null}
        ctaHref={p.whyTravelCtaHref as string | null}
      />
    </article>
  )
}

export default function ProgramPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <ProgramContent params={params} />
    </Suspense>
  )
}
