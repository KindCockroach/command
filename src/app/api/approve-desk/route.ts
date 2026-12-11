import { NextRequest, NextResponse, after } from 'next/server'
import { deskPost, declinePost, assessDecline, improvePost } from '@/lib/approveDesk'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// 12-11 · Approve's dropdown on one post.
// GET  ?id=                           → its hook, caption, visual and the last change Ed made
// POST {action:'decline', id, note?}  → to Cap: off the queue (archived, kept), he keeps the lesson and refills the date
// POST {action:'improve', id, note}   → to Ed: the card comes back changed in this same reply
export async function GET(req: NextRequest) {
  const r = deskPost(Number(req.nextUrl.searchParams.get('id')))
  return NextResponse.json(r, { status: 'error' in r ? 404 : 200 })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const id = Number(b?.id), note = typeof b?.note === 'string' ? b.note : ''
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  if (b?.action === 'decline') {
    const r = declinePost(id, note)
    if ('error' in r) return NextResponse.json(r, { status: 400 })
    after(async () => {
      if (r.assessment_id) await assessDecline(id, r.assessment_id, note.trim()).catch(() => null)   // her words are already saved
      await runHandoff(r.handoff_id).catch(() => null)
    })
    return NextResponse.json({ ok: true })
  }
  if (b?.action === 'improve') {
    try {
      const r = await improvePost(id, note)
      return NextResponse.json(r, { status: 'error' in r ? 400 : 200 })
    } catch (e) {
      // The message goes back as it is: the budget "Go?" question (BudgetConfirm) reads it.
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Ed couldn’t finish. Try again.' }, { status: 502 })
    }
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
