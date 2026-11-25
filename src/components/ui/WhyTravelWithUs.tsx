import { docEarlyBirdSpotsRemaining } from '@/lib/early-bird'
import { getPayload } from 'payload'
import config from '@payload-config'
import { unstable_cache } from 'next/cache'
import { cookies } from 'next/headers'
import { WhyTravelWithUsBlock } from '@/components/blocks/why-travel-with-us/WhyTravelWithUsBlock'
import { WhyTravelWithUsEditButton } from './WhyTravelWithUsEditButton'
import { mediaUrl } from '@/lib/media-url'
import { translations, type Language } from '@/lib/translations'

interface WhyItem {
  icon?: 'camera' | 'globe' | 'city'
  title?: string
  body?: string
}

interface WhyVideoCard {
  id?: string
  tripId?: string
  itemType?: 'trip' | 'destination' | 'program'
  title?: string
  video?: { url?: string | null }
  poster?: { url?: string | null }
  price?: number
  currency?: string
  spotsAvailable?: number | null
  difficulty?: number | null
  depositAmount?: number | null
  startDate?: string | null
  endDate?: string | null
  durationDays?: number | null
  month?: string | null
}

interface WhyGlobal {
  heading?: string
  ctaLabel?: string
  ctaHref?: string
  items?: WhyItem[]
  videoCards?: WhyVideoCard[]
}

export type VideoCard = {
  id: string
  itemType: 'trip' | 'destination' | 'program'
  title: string
  price: number
  currency: string
  spotsAvailable: number | null
  difficulty: number | null
  depositAmount: number | null
  startDate: string | null
  endDate: string | null
  durationDays: number | null
  month: string | null
  videoUrl: string | null
  posterUrl: string | null
  earlyBirdPrice: number | null
  earlyBirdUntil: string | null
  earlyBirdSpotsRemaining: number | null
}

interface TripPriceData {
  price: number
  currency: string
  spotsAvailable: number | null
  depositAmount: number | null
  startDate: string | null
  endDate: string | null
  earlyBirdPrice: number | null
  earlyBirdUntil: string | null
  earlyBirdSpotsRemaining: number | null
}

const getData = unstable_cache(
  async () => {
    try {
      const payload = await getPayload({ config })
      const global = await payload.findGlobal({ slug: 'why-travel-with-us', depth: 1, overrideAccess: true })
      const g = global as unknown as WhyGlobal

      const tripMap: Record<string, TripPriceData> = {}
      await Promise.all((g?.videoCards ?? []).filter((card) => card.tripId).map(async (card) => {
        const collection = card.itemType === 'destination' ? 'destinations' : card.itemType === 'program' ? 'programs' : 'trips'
        const reference = card.tripId!
        const isNumericId = /^\d+$/.test(reference)
        const result = await payload.find({
          collection,
          where: isNumericId ? { id: { equals: Number(reference) } } : { slug: { equals: reference } },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        }).catch(() => ({ docs: [] }))
        const item = result.docs[0]
        if (!item) return
        const record = item as Record<string, unknown>
        tripMap[reference] = {
          price: (record.price as number) ?? 0,
          currency: (record.currency as string) ?? 'EUR',
          spotsAvailable: (record.spotsAvailable as number | null) ?? null,
          depositAmount: (record.depositAmount as number | null) ?? null,
          startDate: (record.startDate as string | null) ?? null,
          endDate: (record.endDate as string | null) ?? null,
          earlyBirdPrice: (record.earlyBirdPrice as number | null) ?? null,
          earlyBirdUntil: (record.earlyBirdUntil as string | null) ?? null,
          earlyBirdSpotsRemaining: docEarlyBirdSpotsRemaining(record as any) ?? null,
        }
      }))

      return { global: g, tripMap }
    } catch {
      return { global: null as WhyGlobal | null, tripMap: {} as Record<string, TripPriceData> }
    }
  },
  ['why-travel-with-us'],
  { tags: ['why-travel-with-us', 'trips'], revalidate: false },
)

export async function WhyTravelWithUs() {
  const { global: g, tripMap } = await getData()
  const cookieStore = await cookies()
  const stored = cookieStore.get('language')?.value as Language | undefined
  const language: Language = stored === 'BG' || stored === 'EN' ? stored : 'BG'
  const t = translations[language]

  const heading = g?.heading ?? t.why_travel.heading
  const ctaLabel = g?.ctaLabel ?? t.common.learn_more
  const ctaHref = g?.ctaHref ?? '/about'
  const VALID_ICONS = new Set<string>(['camera', 'globe', 'city'])
  const defaultItems = [
    { icon: 'camera' as const, title: t.destination_page.authenticity, body: t.destination_page.authenticity_body },
    { icon: 'globe' as const, title: t.destination_page.community_title, body: t.destination_page.community_body },
    { icon: 'city' as const, title: t.destination_page.meaning_title, body: t.destination_page.meaning_body },
  ]
  const items = (g?.items ?? defaultItems).map((item) => ({
    icon: (VALID_ICONS.has(item.icon ?? '') ? item.icon : 'camera') as 'camera' | 'globe' | 'city',
    title: item.title ?? '',
    body: item.body ?? '',
  }))

  const videoCards: VideoCard[] = (g?.videoCards ?? [])
    .filter((c) => c.video?.url)
    .map((c) => {
      const trip = c.tripId ? (tripMap[c.tripId] ?? null) : null
      return {
        id: c.tripId ?? String(c.id),
        itemType: (c.itemType ?? 'trip') as VideoCard['itemType'],
        title: c.title ?? '',
        price: trip?.price ?? c.price ?? 0,
        currency: trip?.currency ?? c.currency ?? 'EUR',
        spotsAvailable: trip?.spotsAvailable ?? c.spotsAvailable ?? null,
        difficulty: c.difficulty ?? null,
        depositAmount: trip?.depositAmount ?? c.depositAmount ?? null,
        startDate: trip?.startDate ?? c.startDate ?? null,
        endDate: trip?.endDate ?? c.endDate ?? null,
        durationDays: c.durationDays ?? null,
        month: c.month ?? null,
        videoUrl: mediaUrl(c.video!.url!),
        posterUrl: c.poster?.url ? mediaUrl(c.poster.url) : null,
        earlyBirdPrice: trip?.earlyBirdPrice ?? null,
        earlyBirdUntil: trip?.earlyBirdUntil ?? null,
        earlyBirdSpotsRemaining: trip?.earlyBirdSpotsRemaining ?? null,
      }
    })

  return (
    <>
      <WhyTravelWithUsBlock
        heading={heading}
        items={items}
        ctaLabel={ctaLabel}
        ctaHref={ctaHref}
        videoCards={videoCards}
      />
      <WhyTravelWithUsEditButton />
    </>
  )
}
