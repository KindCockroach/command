import { NextRequest, NextResponse } from 'next/server'
import { getCampaignReport, answerAsk, setTarget, steerNow, overrideWeek, todayCT } from '@/lib/capCampaign'
import { readDb } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Dec 8 · Cap the campaign manager. GET → the weekly report (goals, pace, what Cap did and why, Her's asks).
// POST { action: 'answer', goal_id, key, value|null } · { action: 'target', goal_id, target } ·
//      { action: 'steer' } · { action: 'override', plan_id }
export async function GET() {
  return NextResponse.json(getCampaignReport())
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  switch (b?.action) {
    case 'answer': {
      const v = b.value === null || b.value === undefined || b.value === '' ? null : Number(b.value)
      const r = answerAsk(Number(b.goal_id), String(b.key ?? ''), v)
      if ('error' in r) return NextResponse.json(r, { status: 400 })
      if (r.steer || r.closed) await steerNow(r.closed ? 'a result came in' : 'a goal fell behind').catch(() => null)
      return NextResponse.json({ ...r, report: getCampaignReport() })
    }
    case 'target': {
      const g = setTarget(Number(b.goal_id), Number(b.target))
      return g ? NextResponse.json({ ok: true, report: getCampaignReport() }) : NextResponse.json({ error: 'A target is a number above zero.' }, { status: 400 })
    }
    case 'steer': {
      const h = await steerNow('Mandi asked')
      const done = (readDb().handoffs ?? []).find(x => x.id === h.id)
      return NextResponse.json({ ok: done?.status === 'done', receipt: done?.receipt ?? done?.error ?? null, report: getCampaignReport() })
    }
    case 'override': {
      const p = await overrideWeek(String(b.plan_id ?? ''))
      return p ? NextResponse.json({ ok: true, report: getCampaignReport() }) : NextResponse.json({ error: 'That plan isn’t in RISE.' }, { status: 404 })
    }
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
