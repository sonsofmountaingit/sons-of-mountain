import { getPayload } from 'payload'
import config from '@payload-config'
import { DestinationCard } from '@/components/ui/DestinationCard'
import type { Metadata } from 'next'
import { unstable_cache } from 'next/cache'
import { Suspense } from 'react'
import { buildStaticMetadata } from '@/lib/metadata'
import { docEarlyBirdSpotsRemaining } from '@/lib/early-bird'
import { ViewItemListTracker } from '@/components/analytics/ViewItemListTracker'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticMetadata('/destinations', {
    title: 'Дестинации — Sons of Mountains',
    description: 'Открий всички наши дестинации — от Балканите до Хималаите, от Средиземно море до Индонезия. Приключения за всеки вкус.',
  })
}

const getDestinations = unstable_cache(
  async () => {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'destinations',
      where: { bookingStatus: { not_equals: 'archived' }, _status: { equals: 'published' } },
      limit: 200,
      sort: 'startDate',
    })
    return docs
  },
  ['destinations-list'],
  { tags: ['destinations'], revalidate: false },
)

const getTrips = unstable_cache(
  async () => {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'trips',
      where: { status: { in: ['active', 'soldOut'] } },
      limit: 200,
      sort: 'startDate',
      overrideAccess: true,
    })
    return docs
  },
  ['destinations-all-trips'],
  { tags: ['trips'], revalidate: false },
)

const DESTINATION_TYPE_LABELS: Record<string, string> = {
  bulgaria: 'В България',
  abroad: 'В чужбина',
}

const TRIP_NAV_SECTION_LABELS: Record<string, string> = {
  bulgaria: 'В България',
  abroad: 'В чужбина',
  individual: 'Индивидуална програма',
}

async function DestinationsContent({ type }: { type?: string }) {
  let destinations: any[] = []
  let trips: any[] = []
  try {
    destinations = await getDestinations()
  } catch {}
  try {
    trips = await getTrips()
  } catch {}

  if (type === 'bulgaria' || type === 'abroad') {
    destinations = destinations.filter((d: any) => d.type === type)
    trips = trips.filter((t: any) => t.navSection === type)
  } else if (type === 'trips') {
    destinations = []
    trips = trips.filter((t: any) => t.navSection === 'individual')
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Дестинации — Sons of Mountains',
    url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com'}/destinations`,
    itemListElement: [
      ...(destinations as any[]).map((d: any) => ({
        name: d.name,
        url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com'}/destinations/${d.slug}`,
      })),
      ...(trips as any[]).map((t: any) => ({
        name: t.title,
        url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sonsofmountains.com'}/trips/${t.slug}`,
      })),
    ].slice(0, 50).map((entry, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: { '@type': 'Place', name: entry.name, url: entry.url },
    })),
  }

  let archived: any[] = []
  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'destinations',
      where: { bookingStatus: { equals: 'archived' }, _status: { equals: 'published' } },
      sort: '-startDate',
      limit: 100,
      overrideAccess: true,
    })
    archived = docs
  } catch {}

  if (type === 'bulgaria' || type === 'abroad') {
    archived = archived.filter((d: any) => d.type === type)
  } else if (type === 'trips') {
    archived = []
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {destinations.length === 0 && trips.length === 0 && archived.length === 0 && (
        <p className="text-white/30 text-center py-20">Скоро ще добавим дестинации.</p>
      )}
      <ViewItemListTracker
        listId="destinations"
        listName="Destinations"
        items={[
          ...destinations.map((d: any) => ({ item_id: String(d.id), item_name: d.name, price: d.price ?? 0, item_category: 'destination' })),
          ...trips.map((t: any) => ({ item_id: String(t.id), item_name: t.title, price: t.price ?? 0, item_category: 'trip' })),
        ]}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {destinations.map((dest: any) => (
          <DestinationCard
            key={dest.id}
            id={String(dest.id)}
            name={dest.name}
            slug={dest.slug}
            heroImage={dest.heroImage as { url?: string | null; alt: string } | null}
            spotsAvailable={dest.spotsAvailable ?? undefined}
            spotsTotal={dest.spotsTotal ?? undefined}
            earlyBirdPrice={dest.earlyBirdPrice ?? null}
            earlyBirdUntil={dest.earlyBirdUntil ?? null}
            earlyBirdSpots={docEarlyBirdSpotsRemaining(dest) as number | null}
            label={DESTINATION_TYPE_LABELS[dest.type] ?? undefined}
            price={dest.price ?? null}
            itemCategory="destination"
            listId="destinations"
            listName="Destinations"
          />
        ))}
        {trips.map((trip: any) => (
          <DestinationCard
            key={trip.id}
            id={String(trip.id)}
            name={trip.title}
            slug={trip.slug}
            href={`/trips/${trip.slug}`}
            heroImage={trip.heroImage as { url?: string | null; alt: string } | null}
            spotsAvailable={trip.spotsAvailable ?? undefined}
            spotsTotal={trip.spotsTotal ?? undefined}
            earlyBirdPrice={trip.earlyBirdPrice ?? null}
            earlyBirdUntil={trip.earlyBirdUntil ?? null}
            earlyBirdSpots={docEarlyBirdSpotsRemaining(trip) as number | null}
            label={TRIP_NAV_SECTION_LABELS[trip.navSection] ?? undefined}
            price={trip.price ?? null}
            itemCategory="trip"
            listId="destinations"
            listName="Destinations"
          />
        ))}
      </div>
      {archived.length > 0 && (
        <details className="mt-16 group">
          <summary className="cursor-pointer text-white/40 hover:text-white/70 transition-colors text-sm font-semibold uppercase tracking-widest mb-8 list-none flex items-center gap-2">
            <span className="border border-white/20 rounded px-3 py-1.5 group-open:border-white/40">
              Виж предходни дестинации ({archived.length})
            </span>
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 mt-8 opacity-60">
            {archived.map((dest: any) => (
              <DestinationCard
                key={dest.id}
                name={dest.name}
                slug={dest.slug}
                heroImage={dest.heroImage as { url?: string | null; alt: string } | null}
                label={DESTINATION_TYPE_LABELS[dest.type] ?? undefined}
              />
            ))}
          </div>
        </details>
      )}
    </>
  )
}

export default async function DestinationsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>
}) {
  const { type } = await searchParams
  return (
    <div className="pt-24 pb-20 px-6 min-h-screen">
      <div className="max-w-[1440px] mx-auto">
        <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold mb-4">Дестинации</h1>
        <p className="text-white/50 mb-12 text-sm sm:text-base md:text-lg">Избери своето следващо приключение</p>
        <Suspense>
          <DestinationsContent type={type} />
        </Suspense>
      </div>
    </div>
  )
}
