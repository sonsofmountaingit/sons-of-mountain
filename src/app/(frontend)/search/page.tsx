import { getPayload } from 'payload'
import config from '@payload-config'
import { cookies } from 'next/headers'
import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { DestinationCard } from '@/components/ui/DestinationCard'
import { ViewItemListTracker } from '@/components/analytics/ViewItemListTracker'
import { docEarlyBirdSpotsRemaining } from '@/lib/early-bird'
import { mediaUrl } from '@/lib/media-url'
import { translations, type Language } from '@/lib/translations'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Търсене — Sons of Mountains',
  robots: { index: false, follow: false },
}

// One AND-group of ORs per word — every word must match somewhere in the doc's fields.
const buildWhere = (fields: string[], q: string) => ({
  AND: q
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((term) => ({ OR: fields.map((field) => ({ [field]: { like: term } })) })),
})

async function getSearchResults(q: string) {
  const payload = await getPayload({ config })
  const [destinations, trips, posts] = await Promise.all([
    payload.find({
      collection: 'destinations',
      where: {
        AND: [
          { bookingStatus: { not_equals: 'archived' } },
          { _status: { equals: 'published' } },
          buildWhere(['name', 'introText', 'location', 'month'], q) as never,
        ],
      },
      limit: 12,
      sort: 'startDate',
      overrideAccess: true,
    }),
    payload.find({
      collection: 'trips',
      where: {
        AND: [
          { status: { in: ['active', 'soldOut'] } },
          buildWhere(['title', 'location'], q) as never,
        ],
      },
      limit: 12,
      sort: 'startDate',
      overrideAccess: true,
    }),
    payload.find({
      collection: 'blog-posts',
      where: {
        AND: [{ _status: { equals: 'published' } }, buildWhere(['title', 'excerpt', 'meta.keywords'], q) as never],
      },
      limit: 6,
      sort: '-createdAt',
      overrideAccess: true,
    }),
  ])
  return { destinations: destinations.docs, trips: trips.docs, posts: posts.docs }
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: rawQuery } = await searchParams
  const query = (rawQuery ?? '').trim().slice(0, 100)

  const cookieStore = await cookies()
  const language = (cookieStore.get('language')?.value ?? 'BG') as Language
  const t = translations[language]

  let destinations: any[] = []
  let trips: any[] = []
  let posts: any[] = []
  if (query) {
    try {
      ;({ destinations, trips, posts } = await getSearchResults(query))
    } catch (error) {
      console.error('[search] query failed', error)
    }
  }
  const hasResults = destinations.length + trips.length + posts.length > 0

  return (
    <div className="min-h-screen pb-20">
      <div className="pt-28 pb-10 px-6">
        <div className="max-w-[1440px] mx-auto">
          <h1 className="text-3xl font-bold tracking-tight mb-6">{t.search.title}</h1>

          <search>
            <form action="/search" method="GET" className="flex items-center gap-3 max-w-[500px]">
              <label htmlFor="site-search" className="sr-only">
                {t.navbar.search}
              </label>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-white/40 shrink-0" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <line x1="16.5" y1="16.5" x2="22" y2="22" />
              </svg>
              <input
                id="site-search"
                type="search"
                name="q"
                defaultValue={query}
                placeholder={t.search.placeholder}
                enterKeyHint="search"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="flex-1 bg-transparent border-b border-white/20 focus:border-white/50 outline-none text-sm py-2 transition-colors"
              />
              <button type="submit" className="text-sm text-white/70 hover:text-white border border-white/20 hover:border-white/40 rounded-lg px-4 py-2 transition-colors">
                {t.navbar.search}
              </button>
            </form>
          </search>

          <p role="status" className="mt-6 text-sm text-white/40">
            {query
              ? hasResults
                ? `${t.search.results_found}: ${destinations.length + trips.length + posts.length}`
                : `${t.search.no_results} "${query}"`
              : t.search.start_hint}
          </p>
          {query && !hasResults && <p className="mt-2 text-sm text-white/60">{t.search.no_results_hint}</p>}
        </div>
      </div>

      {hasResults && (
        <div className="px-6">
          <div className="max-w-[1440px] mx-auto space-y-14">
            {(destinations.length > 0 || trips.length > 0) && (
              <section aria-labelledby="search-destinations">
                <h2 id="search-destinations" className="text-xl font-semibold mb-5">
                  {t.search.destinations_section}
                </h2>
                <ViewItemListTracker
                  listId="search"
                  listName="Search results"
                  items={[
                    ...destinations.map((d: any) => ({ item_id: String(d.id), item_name: d.name, price: d.price ?? 0, item_category: 'destination' })),
                    ...trips.map((tr: any) => ({ item_id: String(tr.id), item_name: tr.title, price: tr.price ?? 0, item_category: 'trip' })),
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
                      label={dest.type === 'abroad' ? t.programs_menu.abroad : t.programs_menu.bulgaria}
                      price={dest.price ?? null}
                      itemCategory="destination"
                      listId="search"
                      listName="Search results"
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
                      label={trip.navSection === 'individual' ? t.programs_menu.individual : trip.navSection === 'abroad' ? t.programs_menu.abroad : t.programs_menu.bulgaria}
                      price={trip.price ?? null}
                      itemCategory="trip"
                      listId="search"
                      listName="Search results"
                    />
                  ))}
                </div>
              </section>
            )}

            {posts.length > 0 && (
              <section aria-labelledby="search-blog">
                <h2 id="search-blog" className="text-xl font-semibold mb-5">
                  {t.search.blog_section}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {posts.map((post: any) => {
                    const heroImage = post.heroImage as { url?: string | null; alt: string } | null
                    return (
                      <Link key={post.id} href={`/blog/${post.slug}`} className="group block">
                        {mediaUrl(heroImage?.url) && (
                          <div className="relative aspect-video rounded-lg overflow-hidden mb-4">
                            <Image src={mediaUrl(heroImage!.url)!} alt={heroImage!.alt} fill quality={80} className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" />
                          </div>
                        )}
                        <h3 className="text-xl font-semibold mb-2 group-hover:text-white/80 transition-colors">{post.title}</h3>
                        {post.excerpt && <p className="text-sm text-white/50 leading-relaxed">{post.excerpt}</p>}
                      </Link>
                    )
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
