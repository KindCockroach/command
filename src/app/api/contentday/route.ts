import { NextRequest, NextResponse, after } from 'next/server'
import { declineFromDeck, rewriteFromDeck, markPostedFromDeck, retireAccount } from '@/lib/contentDayActions'
import { notReadyYet, undoNotReady } from '@/lib/notReady'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Phase 8 · B4: Content Day actions. Skip is client-only.
// POST {action:'decline', id, reason?} → off the deck (archived, kept) + Cap fills the gap
// POST {action:'rewrite', id, note?}   → off the deck until Ed's new script comes back (via Cap)
// POST {action:'later', id, after?}    → not ready: bottom of the list + a later date (after = last date in her list)
// POST {action:'later_undo', id}       → back to its old place and date
// POST {action:'posted', id, url?}     → she posted it herself: every platform Posted, card published (no handoff)
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  // Dec 4: {action:'retire_account', account} → a dead account's open cards are archived (kept), slots freed.
  if (b?.action === 'retire_account') {
    const r = retireAccount(String(b?.account ?? ''))
    return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
  }
  const id = Number(b?.id)
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  if (b?.action === 'later' || b?.action === 'later_undo') {
    const l = b.action === 'later' ? notReadyYet(id, b?.after) : undoNotReady(id)
    return 'error' in l ? NextResponse.json(l, { status: 400 }) : NextResponse.json(l)
  }
  if (b?.action === 'posted') {
    const p = markPostedFromDeck(id, b?.url)
    return 'error' in p ? NextResponse.json(p, { status: 400 }) : NextResponse.json(p)
  }
  const r = b?.action === 'decline' ? declineFromDeck(id, b?.reason) : b?.action === 'rewrite' ? rewriteFromDeck(id, b?.note) : { error: 'Unknown action.' }
  if ('error' in r) return NextResponse.json(r, { status: 400 })
  after(async () => { await runHandoff(r.handoff_id).catch(() => null) })
  return NextResponse.json(r)
}
