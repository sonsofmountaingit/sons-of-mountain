import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { buildTravelStats } from '@/lib/travel-stats'

// Statistics reflects the event-driven availability model: a paid order or a
// manually confirmed paid registration occupies spots. Pending records do not.
const ACTIVE_REG_STATUSES = ['paid']
const ACTIVE_ORDER_STATUSES = ['paid', 'partial']

export async function GET(req: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: req.headers })
    const isAdmin = !!(user && user.collection === 'users' && (user as { role?: string }).role === 'admin')
    if (!isAdmin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const [trips, programs, destinations, registrations, orders] = await Promise.all([
      payload.find({ collection: 'trips', limit: 0, pagination: false, depth: 0 }),
      payload.find({ collection: 'programs', limit: 0, pagination: false, depth: 0 }),
      payload.find({ collection: 'destinations', limit: 0, pagination: false, depth: 0 }),
      payload.find({
        collection: 'registrations',
        where: { status: { in: ACTIVE_REG_STATUSES } },
        limit: 0,
        pagination: false,
        depth: 0,
      }),
      payload.find({
        collection: 'orders',
        where: { status: { in: ACTIVE_ORDER_STATUSES } },
        limit: 0,
        pagination: false,
        depth: 0,
      }),
    ])

    const rows = buildTravelStats({
      trips: trips.docs as never,
      programs: programs.docs as never,
      destinations: destinations.docs as never,
      registrations: registrations.docs as never,
      orders: orders.docs as never,
    })

    return NextResponse.json({ rows })
  } catch (err) {
    console.error('Failed to build travel stats:', err)
    return NextResponse.json({ error: 'Failed to load statistics' }, { status: 500 })
  }
}
