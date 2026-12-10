import { NextRequest, NextResponse } from 'next/server'
import { listTrendPicks, addTrendPick, removeTrendPick } from '@/lib/trendPicks'

export const dynamic = 'force-dynamic'

// Mandi's picks from the Trends tab cards → Cap's list (lib/trendPicks.ts).
// GET → { picks }   POST { kind, text, watch_id } → the pick   DELETE ?id= → { ok }
export function GET() {
  return NextResponse.json({ picks: listTrendPicks() })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const r = addTrendPick(b)
  if ('error' in r) return NextResponse.json(r, { status: 400 })
  return NextResponse.json(r)
}

export function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  return NextResponse.json({ ok: removeTrendPick(id) })
}
