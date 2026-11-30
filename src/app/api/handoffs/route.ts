import { NextRequest, NextResponse } from 'next/server'
import { listHandoffs, getHandoff, closeByHand, dismissHandoff } from '@/lib/handoffs'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Handoff receipts between agents (Phase 4). Every one: from, to, what, the card or record,
// status (open → done, or failed with the reason) and a receipt of what was produced.
// GET ?to=&from=&status=open|waiting|stuck|done|failed&content_id=&thread_id=&kind=&limit=&dismissed=1
//   (dismissed ones are left out unless dismissed=1)
// POST { action:'retry', id }                     run it again (failed or stuck ones)
//      { action:'done', id, receipt, by? }        close a waiting one by hand, saying what happened
//      { action:'dismiss', id }                   set it aside: out of view, kept (a retry brings it back)
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams
  const num = (k: string) => (q.get(k) ? Number(q.get(k)) : undefined)
  return NextResponse.json({ handoffs: listHandoffs({
    to: q.get('to') ?? undefined, from: q.get('from') ?? undefined, status: q.get('status') ?? undefined, kind: q.get('kind') ?? undefined,
    content_id: num('content_id'), thread_id: q.get('thread_id') ?? undefined, limit: num('limit'), hideDismissed: q.get('dismissed') !== '1',
  }) })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const id = String(b.id ?? '')
  if (!id || !getHandoff(id)) return NextResponse.json({ error: 'No such handoff.' }, { status: 404 })
  if (b.action === 'retry') {
    const r = await runHandoff(id)
    const h = listHandoffs().find(x => x.id === id)
    return r.ok ? NextResponse.json({ handoff: h }) : NextResponse.json({ error: r.error, handoff: h }, { status: 422 })
  }
  if (b.action === 'done') {
    const receipt = String(b.receipt ?? '').trim()
    if (!receipt) return NextResponse.json({ error: 'Say what happened (a receipt) to close it.' }, { status: 400 })
    return NextResponse.json({ handoff: closeByHand(id, String(b.by || 'mandi'), receipt) })
  }
  if (b.action === 'dismiss') {
    const h = dismissHandoff(id)
    // Also take it off Man's report now (the saved health check), not at the next run.
    const { resolveFinding } = await import('@/lib/health')
    resolveFinding(`stuck:failed:${id}`); resolveFinding(`stuck:open:${id}`)
    return NextResponse.json({ handoff: h })
  }
  return NextResponse.json({ error: 'Send { action:"retry"|"done"|"dismiss", id }' }, { status: 400 })
}
