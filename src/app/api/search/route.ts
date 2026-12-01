import { NextRequest, NextResponse } from 'next/server'
import { searchSuggestions } from '@/lib/search'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 100)
  if (q.length < 2) return NextResponse.json({ hits: [] })
  try {
    const hits = await searchSuggestions(q)
    return NextResponse.json({ hits })
  } catch (error) {
    console.error('[api/search] query failed', error)
    return NextResponse.json({ hits: [] }, { status: 500 })
  }
}
