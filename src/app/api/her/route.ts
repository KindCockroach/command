import { NextRequest, NextResponse, after } from 'next/server'
import { herSay, getThreads, getThread, setQuestion } from '@/lib/her'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Her, the front door. GET → recent threads (with what happened to each).  GET ?id= → one.
// POST { text, thread_id?, spoken? } → Her gives her verdict; she hands it on only when Mandi says go.
export async function GET(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('id')
  if (id) { const t = getThread(id); return t ? NextResponse.json({ thread: t }) : NextResponse.json({ error: 'No such conversation.' }, { status: 404 }) }
  return NextResponse.json({ threads: getThreads() })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const r = await herSay({ text: String(b.text ?? ''), thread_id: b.thread_id ? String(b.thread_id) : null, spoken: !!b.spoken })
  if ('error' in r) return NextResponse.json(r, { status: 400 })
  // Commander reads the note after Her answers, so she isn't kept waiting.
  if (r.handoff && (r.handoff.kind === 'her_note' || r.handoff.kind === 'film_now')) { const id = r.handoff.id; after(async () => { await runHandoff(id) }) }
  return NextResponse.json(r)
}

// PATCH { question_id, action: 'retire' | 'snooze' | 'to_cap' } → close a question, ask again in a week, or hand it to Cap.
export async function PATCH(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const action = b.action === 'retire' || b.action === 'snooze' || b.action === 'to_cap' ? b.action : null
  if (!b.question_id || !action) return NextResponse.json({ error: 'question_id and action (retire, snooze, to_cap) required' }, { status: 400 })
  const r = setQuestion(String(b.question_id), action)
  return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
}
