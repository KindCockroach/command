import { NextRequest, NextResponse } from 'next/server'
import { listTrendPicks, writtenHooks, noteTrendPick, addTrendPick, removeTrendPick } from '@/lib/trendPicks'

export const dynamic = 'force-dynamic'

// Mandi's picks from the Trends tab cards → Cap's list (lib/trendPicks.ts).
// GET → { picks, written } (written = favorited hooks with a post built on them, and those posts)   POST { kind, text, watch_id } → the pick   PATCH { id, note } → the pick   DELETE ?id= → { ok }
export function GET() {
  return NextResponse.json({ picks: listTrendPicks(), written: writtenHooks() })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const r = addTrendPick(b)
  if ('error' in r) return NextResponse.json(r, { status: 400 })
  return NextResponse.json(r)
}

export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const p = noteTrendPick(String(b.id ?? ''), String(b.note ?? ''))
  return p ? NextResponse.json(p) : NextResponse.json({ error: 'That pick isn’t on the list any more.' }, { status: 404 })
}

export function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  return NextResponse.json({ ok: removeTrendPick(id) })
}
