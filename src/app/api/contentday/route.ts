import { NextRequest, NextResponse, after } from 'next/server'
import { declineFromDeck, rewriteFromDeck } from '@/lib/contentDayActions'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Phase 8 · B4: Content Day actions. Skip is client-only.
// POST {action:'decline', id, reason?} → off the deck (archived, kept) + Cap fills the gap
// POST {action:'rewrite', id, note?}   → off the deck until Ed's new script comes back (via Cap)
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const id = Number(b?.id)
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  const r = b?.action === 'decline' ? declineFromDeck(id, b?.reason) : b?.action === 'rewrite' ? rewriteFromDeck(id, b?.note) : { error: 'Unknown action.' }
  if ('error' in r) return NextResponse.json(r, { status: 400 })
  after(async () => { await runHandoff(r.handoff_id).catch(() => null) })
  return NextResponse.json(r)
}
