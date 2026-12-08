import { getPayload } from 'payload'
import config from '@payload-config'
import type { Metadata } from 'next'
import { mediaUrl } from '@/lib/media-url'
import { CalendarGrid, type MonthGroup } from '@/components/ui/CalendarGrid'
import type { CalendarItem } from '@/components/ui/CalendarTripCard'

function pickDifficulty(ratings: { label?: string; value?: number }[] | undefined): number | null {
  if (!ratings?.length) return null
  const match = ratings.find((r) => r.label?.toLowerCase().includes('трудност'))
  const raw = match?.value ?? ratings[0]?.value ?? null
  if (raw == null) return null
  return Math.max(1, Math.min(5, Math.round(raw)))
}

import Script from 'next/script'
import { Suspense } from 'react'
import { unstable_cache } from 'next/cache'
import { CalendarHeroBlock } from '@/components/blocks/calendar/CalendarHeroBlock'
import { buildStaticMetadata } from '@/lib/metadata'
import { hasTravelEnded } from '@/lib/travel-status'
import { departureRowForDate, spotsForDate } from '@/lib/early-bird'
import { getSeasonForDate } from '@/lib/seasons'

export const dynamic = 'force-dynamic'

const getCalendarPage = unstable_cache(
  async () => {
    try {
      const payload = await getPayload({ config })
      return await payload.findGlobal({ slug: 'calendar-page', depth: 0, overrideAccess: true })
    } catch { return null }
  },
  ['calendar-page-global'],
  { tags: ['calendar-page'], revalidate: false },
)

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticMetadata('/calendar', {
    title: 'Календар с пътувания 2026 | Sons of Mountains',
    description: 'Всички предстоящи пътувания и програми по месец. Открий своето следващо приключение.',
  })
}

const MONTHS_BG = ['Януари', 'Февруари', 'Март', 'Април', 'Май', 'Юни', 'Юли', 'Август', 'Септември', 'Октомври', 'Ноември', 'Декември']

// One calendar row per departure. The main start/end date is the initial
// departure; departureDates rows are additional ones (duplicates of the main
// date skipped). Past rows are skipped.
type DepartureRow = { startDate?: string; endDate?: string | null; spotsRemaining?: number | null; earlyBirdSpotsRemaining?: number | null } | null | undefined

function calendarRows(
  dates: DepartureRow[] | null | undefined,
  startDate?: string,
  endDate?: string,
): { startDate: string; endDate: string | null; row: DepartureRow }[] {
  const extra = (dates ?? [])
    .filter((d): d is DepartureRow & { startDate: string } => !!d?.startDate)
    .map((d) => ({ startDate: d.startDate, endDate: d.endDate ?? null, row: d as DepartureRow }))
    .filter((r) => !hasTravelEnded(r.endDate ?? r.startDate))
  if (!startDate || hasTravelEnded(endDate ?? startDate)) return extra
  const main = { startDate, endDate: endDate ?? null, row: undefined as DepartureRow }
  // A departure row on the main date carries its own spot counter — prefer it
  // over the bare doc-level row so the row counter is what the calendar shows.
  const sameDate = extra.find((r) => r.startDate === main.startDate)
  return [sameDate ?? main, ...extra.filter((r) => r.startDate !== main.startDate)]
}

type TripDoc = {
  id: string
  title?: string
  slug?: string
  startDate?: string
  endDate?: string
  spotsAvailable?: number
  spotsTotal?: number
  price?: number
  currency?: string
  status?: string
  navSection?: string
  location?: string
  departureDates?: DepartureRow[] | null
  tags?: { tag?: string }[]
  heroImage?: { url?: string; alt?: string } | string
  fitnessRatings?: { label?: string; value?: number }[]
}

type ProgramDoc = {
  id: string
  title?: string
  startDate?: string
  endDate?: string
  spotsAvailable?: number
  spotsTotal?: number
  price?: number
  currency?: string
  status?: string
  type?: string
  location?: string
  tags?: { tag?: string }[]
  slug?: string
  heroImage?: { url?: string; alt?: string } | string
  latitude?: number
  longitude?: number
  fitnessRatings?: { label?: string; value?: number }[]
}

type DestinationDoc = {
  id: string
  name?: string
  slug?: string
  startDate?: string
  endDate?: string
  spotsAvailable?: number
  spotsTotal?: number
  bookingStatus?: string
  type?: string
  departureDates?: DepartureRow[] | null
  tags?: { tag?: string }[]
  heroImage?: { url?: string; alt?: string } | string
  latitude?: number
  longitude?: number
  fitnessRatings?: { label?: string; value?: number }[]
}


const fetchCalendarData = unstable_cache(
  async () => {
  let tripsRes = { docs: [] as any[] }
  let programsRes = { docs: [] as any[] }
  let destinationsRes = { docs: [] as any[] }
  try {
    const payload = await getPayload({ config })

    const [t, p, d] = await Promise.allSettled([
      payload.find({ collection: 'trips', where: { status: { not_equals: 'draft' } }, sort: 'startDate', limit: 500, depth: 2, overrideAccess: true }),
      payload.find({ collection: 'programs', where: { status: { not_equals: 'draft' } }, sort: 'startDate', limit: 500, depth: 2, overrideAccess: true }),
      payload.find({ collection: 'destinations', where: { startDate: { exists: true }, _status: { equals: 'published' } }, sort: 'startDate', limit: 500, depth: 1, overrideAccess: true }),
    ])
    if (t.status === 'fulfilled') tripsRes = t.value
    if (p.status === 'fulfilled') programsRes = p.value
    if (d.status === 'fulfilled') destinationsRes = d.value
  } catch {}

  const items: CalendarItem[] = []
  const itemCoords: Record<string, { lat: number; lng: number }> = {}

  for (const trip of tripsRes.docs as TripDoc[]) {
    const rows = calendarRows(trip.departureDates, trip.startDate, trip.endDate)
    const heroImg = trip.heroImage && typeof trip.heroImage === 'object' ? trip.heroImage : null
    rows.forEach((row, i) => {
      // Availability is per departure date: a non-main-date row's own counter
      // governs it; the main date and dates without a row fall back to the
      // doc-level counter. Never trust raw row counters for the main date —
      // they are not decremented for it (see applyDateDecrement in spots.ts).
      const governingRow = departureRowForDate(trip.departureDates, row.startDate, trip.startDate)
      const rowSpots = spotsForDate(trip.departureDates, row.startDate, trip.spotsAvailable ?? 0, trip.startDate) ?? 0
      items.push({
        id: i === 0 ? trip.id : `${trip.id}-${i}`,
        docId: trip.id,
        kind: 'trip',
        category: trip.navSection === 'bulgaria' ? 'bulgaria' : 'abroad',
        title: trip.title ?? '',
        destinationName: trip.location ?? '',
        destinationSlug: null,
        imageUrl: mediaUrl(heroImg?.url) ?? null,
        imageAlt: heroImg?.alt ?? trip.title ?? '',
        startDate: row.startDate,
        endDate: row.endDate ?? row.startDate,
        spotsAvailable: rowSpots,
        spotsTotal: trip.spotsTotal ?? 0,
        status: hasTravelEnded(row.endDate ?? row.startDate) ? 'archived' : rowSpots <= 0 ? 'soldOut' : (governingRow?.spotsRemaining != null ? 'active' : ((trip.status as CalendarItem['status']) ?? 'active')),
        tags: (trip.tags ?? []).map((t) => t.tag ?? '').filter(Boolean),
        href: trip.slug ? `/trips/${trip.slug}` : '#',
        difficulty: pickDifficulty(trip.fitnessRatings),
      })
    })
  }

  for (const prog of programsRes.docs as ProgramDoc[]) {
    if (!prog.startDate) continue
    // Past programs are hidden from the calendar, like past trips/destinations.
    if (hasTravelEnded(prog.endDate ?? prog.startDate)) continue
    const heroImg = prog.heroImage && typeof prog.heroImage === 'object' ? prog.heroImage : null
    items.push({
      id: prog.id,
      docId: prog.id,
      kind: 'program',
      category: 'individual',
      title: prog.title ?? '',
      destinationName: prog.location ?? '',
      destinationSlug: null,
      imageUrl: mediaUrl(heroImg?.url) ?? null,
      imageAlt: heroImg?.alt ?? prog.title ?? '',
      startDate: prog.startDate,
      endDate: prog.endDate ?? prog.startDate,
      spotsAvailable: prog.spotsAvailable ?? 0,
      spotsTotal: prog.spotsTotal ?? 0,
      status: (prog.status as CalendarItem['status']) ?? 'active',
      tags: (prog.tags ?? []).map((t) => t.tag ?? '').filter(Boolean),
      href: prog.slug ? `/programs/${prog.slug}` : '#',
      difficulty: pickDifficulty(prog.fitnessRatings),
    })
    if (prog.latitude && prog.longitude) itemCoords[prog.id] = { lat: prog.latitude, lng: prog.longitude }
  }

  for (const dest of destinationsRes.docs as DestinationDoc[]) {
    const rows = calendarRows(dest.departureDates, dest.startDate, dest.endDate)
    const heroImg = dest.heroImage && typeof dest.heroImage === 'object' ? dest.heroImage : null
    const type = dest.type ?? 'abroad'
    rows.forEach((row, i) => {
      // Availability is per departure date: a non-main-date row's own counter
      // governs it; the main date and dates without a row fall back to the
      // doc-level counter. Never trust raw row counters for the main date —
      // they are not decremented for it (see applyDateDecrement in spots.ts).
      const governingRow = departureRowForDate(dest.departureDates, row.startDate, dest.startDate)
      const rowSpots = spotsForDate(dest.departureDates, row.startDate, dest.spotsAvailable ?? 0, dest.startDate) ?? 0
      items.push({
        id: i === 0 ? `dest-${dest.id}` : `dest-${dest.id}-${i}`,
        docId: dest.id,
        kind: 'destination',
        category: type === 'bulgaria' ? 'bulgaria' : 'abroad',
        title: dest.name ?? '',
        destinationName: dest.name ?? '',
        destinationSlug: dest.slug ?? null,
        imageUrl: mediaUrl(heroImg?.url) ?? null,
        imageAlt: heroImg?.alt ?? dest.name ?? '',
        startDate: row.startDate,
        endDate: row.endDate ?? row.startDate,
        spotsAvailable: rowSpots,
        spotsTotal: dest.spotsTotal ?? 0,
        status: (dest.bookingStatus === 'archived' ? 'archived' : rowSpots <= 0 ? 'soldOut' : (governingRow?.spotsRemaining != null ? 'active' : dest.bookingStatus === 'soldOut' ? 'soldOut' : 'active')) as CalendarItem['status'],
        tags: (dest.tags ?? []).map((t) => (t as unknown as { label?: string }).label ?? '').filter(Boolean),
        href: dest.slug ? `/destinations/${dest.slug}` : '#',
        difficulty: pickDifficulty(dest.fitnessRatings),
      })
    })
    if (dest.latitude && dest.longitude) {
      itemCoords[`dest-${dest.id}`] = { lat: dest.latitude, lng: dest.longitude }
    }
  }

  items.sort((a, b) => a.startDate.localeCompare(b.startDate))

  // A month can span a season boundary (e.g. March 1–19 is winter, March 20+
  // is spring), so the group key includes the season derived from each item's
  // exact start date.
  const byMonth = new Map<string, CalendarItem[]>()
  for (const item of items) {
    const d = new Date(item.startDate)
    const key = `${d.getFullYear()}-${d.getMonth()}-${getSeasonForDate(item.startDate)}`
    if (!byMonth.has(key)) byMonth.set(key, [])
    byMonth.get(key)!.push(item)
  }

  const groups: MonthGroup[] = []
  for (const [key, monthItems] of byMonth) {
    const [yr, mo] = key.split('-').map(Number)
    groups.push({ year: yr, month: mo, seasonKey: getSeasonForDate(monthItems[0].startDate), label: `${MONTHS_BG[mo]} ${yr}`, items: monthItems })
  }

  const firstImage = items[0]?.imageUrl ?? null

  return { groups, firstImage, events: items, itemCoords }
  },
  ['calendar-data'],
  { tags: ['trips', 'programs', 'destinations'], revalidate: false },
)

async function CalendarContent() {
  const { groups, events, itemCoords } = await fetchCalendarData()

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: events.slice(0, 50).map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Event',
        name: item.title,
        startDate: item.startDate,
        endDate: item.endDate,
        url: `${process.env.NEXT_PUBLIC_SERVER_URL ?? 'https://sons-of-mountains.com'}${item.href}`,
      },
    })),
  }

  return (
    <>
      <Script id="calendar-jsonld" type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <CalendarGrid groups={groups} initialWishlist={[]} loggedIn={false} allItems={events} itemCoords={itemCoords} />
    </>
  )
}

export default async function CalendarPage() {
  const d = (await getCalendarPage()) as any

  return (
    <div className="min-h-screen bg-white">
      <CalendarHeroBlock heading={d?.heading} subheading={d?.subheading} />
      <div className="pb-14 px-4 sm:pb-20 sm:px-6 lg:px-10 w-full">
        <div className="w-full">
          <Suspense fallback={<div className="text-white/30 text-sm">Зареждане...</div>}>
            <CalendarContent />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
