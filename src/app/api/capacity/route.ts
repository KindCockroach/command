import { NextRequest, NextResponse, after } from 'next/server'
import { estimateWeek, saveCapacity } from '@/lib/capacity'
import { runHandoff } from '@/lib/agentRun'
import { parseWeekFrame, steerNow } from '@/lib/capCampaign'

export const dynamic = 'force-dynamic'

// Phase 8 · A4: Her's capacity estimate for the Brief. No model call.
// GET → this week's estimate (+ her saved answer). POST { hours } → store it; if short, Cap moves the overflow.
export async function GET() {
  return NextResponse.json(estimateWeek())
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  // Dec 8 Part B: one answer in her words ("6 hours, out Thursday, light week"), or the fields themselves.
  const ws = estimateWeek().week_start
  const parsed = typeof body?.answer === 'string' ? parseWeekFrame(body.answer, ws) : null
  const hours = Number(parsed ? parsed.hours : body?.hours)
  if (!Number.isFinite(hours) || hours < 0 || hours > 100) return NextResponse.json({ error: 'Tell me a number of hours (0–100), and any days you’re out.' }, { status: 400 })
  const frame = parsed ?? { out_days: Array.isArray(body?.out_days) ? body.out_days.map(String) : [], light_week: !!body?.light_week, note: body?.note ? String(body.note).slice(0, 300) : null }
  const { estimate, handoff } = saveCapacity(Math.round(hours * 2) / 2, frame)
  if (handoff) { const id = handoff.id; after(async () => { await runHandoff(id) }) }
  // A new frame (out days, a light week) re-steers the week on its own (Cap 6).
  if (frame.out_days?.length || frame.light_week) after(async () => { await steerNow('Her set this week’s frame').catch(() => null) })
  return NextResponse.json({ ...estimate, handed_to_cap: !!handoff, frame })
}
