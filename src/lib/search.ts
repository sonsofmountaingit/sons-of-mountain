import { getPayload } from 'payload'
import config from '@payload-config'
import { mediaUrl } from '@/lib/media-url'

export interface SearchResults {
  destinations: any[]
  trips: any[]
  posts: any[]
}

// One AND-group of ORs per word — every word must match somewhere in the doc's fields.
const buildWhere = (fields: string[], q: string) => ({
  AND: q
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((term) => ({ OR: fields.map((field) => ({ [field]: { like: term } })) })),
})

export async function searchSite(q: string): Promise<SearchResults> {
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

/** Flat, lean result list for the navbar typeahead — best name/title matches first. */
export interface SearchHit {
  kind: 'destination' | 'trip' | 'post'
  title: string
  href: string
  imageUrl?: string
  imageAlt?: string
  /** Navigation section for the kind's label — mapped to translated text on the client. */
  section?: 'bulgaria' | 'abroad' | 'individual'
}

export async function searchSuggestions(q: string): Promise<SearchHit[]> {
  const { destinations, trips, posts } = await searchSite(q)
  const hits: SearchHit[] = [
    ...destinations.map((d: any) => ({
      kind: 'destination' as const,
      title: d.name,
      href: `/destinations/${d.slug}`,
      imageUrl: mediaUrl(d.heroImage?.url) ?? undefined,
      imageAlt: d.heroImage?.alt ?? '',
      section: d.type === 'abroad' ? ('abroad' as const) : ('bulgaria' as const),
    })),
    ...trips.map((tr: any) => ({
      kind: 'trip' as const,
      title: tr.title,
      href: `/trips/${tr.slug}`,
      imageUrl: mediaUrl(tr.heroImage?.url) ?? undefined,
      imageAlt: tr.heroImage?.alt ?? '',
      section: tr.navSection === 'individual' ? ('individual' as const) : tr.navSection === 'abroad' ? ('abroad' as const) : ('bulgaria' as const),
    })),
    ...posts.map((p: any) => ({
      kind: 'post' as const,
      title: p.title,
      href: `/blog/${p.slug}`,
      imageUrl: mediaUrl(p.heroImage?.url) ?? undefined,
      imageAlt: p.heroImage?.alt ?? '',
    })),
  ]
  // Name/title matches rank above description-only matches.
  const needle = q.toLowerCase()
  const score = (h: SearchHit) => (h.title.toLowerCase().includes(needle) ? 0 : 1)
  return hits.sort((a, b) => score(a) - score(b)).slice(0, 6)
}
