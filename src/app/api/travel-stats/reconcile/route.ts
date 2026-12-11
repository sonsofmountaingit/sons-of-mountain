import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { buildTravelStats, planReconciliation, type StatKind } from '@/lib/travel-stats'

// Writes the stored counters so they match the bookings on record for one item.
// Explicit admin action only — never on read.
const COLLECTION: Record<StatKind, 'trips' | 'programs' | 'destinations'> = {
  trip: 'trips',
  program: 'programs',
  destination: 'destinations',
}

export async function POST(req: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: req.headers })
    const isAdmin = !!(user && user.collection === 'users' && (user as { role?: string }).role === 'admin')
    if (!isAdmin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = (await req.json().catch(() => ({}))) as { kind?: StatKind; id?: string }
    const kind = body.kind
    const id = body.id
    if (!kind || !COLLECTION[kind] || !id) {
      return NextResponse.json({ error: 'kind and id are required' }, { status: 400 })
    }

    const [doc, registrations, orders] = await Promise.all([
      payload.findByID({ collection: COLLECTION[kind], id, depth: 0 }).catch(() => null),
      payload.find({ collection: 'registrations', where: { status: { in: ['paid'] } }, limit: 0, pagination: false, depth: 0 }),
      payload.find({ collection: 'orders', where: { status: { in: ['paid', 'partial'] } }, limit: 0, pagination: false, depth: 0 }),
    ])
    if (!doc) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

    const [row] = buildTravelStats({
      trips: kind === 'trip' ? [doc as never] : [],
      programs: kind === 'program' ? [doc as never] : [],
      destinations: kind === 'destination' ? [doc as never] : [],
      registrations: registrations.docs as never,
      orders: orders.docs as never,
    })
    if (!row) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

    const plan = planReconciliation(row)
    if (
      plan.docSpotsAvailable === null &&
      plan.docEarlyBirdSpotsRemaining === null &&
      plan.rows.length === 0 &&
      plan.rowsEarlyBird.length === 0
    ) {
      return NextResponse.json({ ok: true, changed: false, withheld: plan.withheld, row })
    }

    const data: Record<string, unknown> = {}
    if (plan.docSpotsAvailable !== null) data.spotsAvailable = plan.docSpotsAvailable
    if (plan.docEarlyBirdSpotsRemaining !== null) data.earlyBirdSpotsRemaining = plan.docEarlyBirdSpotsRemaining
    if (plan.rows.length > 0 || plan.rowsEarlyBird.length > 0) {
      const wanted = new Map(plan.rows.map((r) => [new Date(r.startDate).getTime(), r.spotsRemaining]))
      const wantedEb = new Map(plan.rowsEarlyBird.map((r) => [new Date(r.startDate).getTime(), r.earlyBirdSpotsRemaining]))
      const existing = ((doc as { departureDates?: { startDate?: string | null; spotsRemaining?: number | null; earlyBirdSpotsRemaining?: number | null }[] }).departureDates ?? [])
      data.departureDates = existing.map((departure) => {
        const key = departure.startDate ? new Date(departure.startDate).getTime() : null
        const next = key == null ? undefined : wanted.get(key)
        const nextEb = key == null ? undefined : wantedEb.get(key)
        // shared-counter rows keep their nulls so they stay served by the doc
        if (next == null && nextEb == null) return departure
        return {
          ...departure,
          ...(next != null ? { spotsRemaining: next } : {}),
          ...(nextEb != null ? { earlyBirdSpotsRemaining: nextEb } : {}),
        }
      })
    }

    await payload.update({ collection: COLLECTION[kind], id, data: data as never, overrideAccess: true })

    const saved = (await payload.findByID({ collection: COLLECTION[kind], id, depth: 0 })) as never
    const refreshed = buildTravelStats({
      trips: kind === 'trip' ? [saved] : [],
      programs: kind === 'program' ? [saved] : [],
      destinations: kind === 'destination' ? [saved] : [],
      registrations: registrations.docs as never,
      orders: orders.docs as never,
    })[0]

    return NextResponse.json({ ok: true, changed: true, applied: plan, row: refreshed })
  } catch (err) {
    console.error('Failed to reconcile travel stats:', err)
    return NextResponse.json({ error: 'Failed to reconcile' }, { status: 500 })
  }
}
