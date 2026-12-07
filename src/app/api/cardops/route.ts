import { NextRequest, NextResponse, after } from 'next/server'
import { rescheduleCard, setSeries, listSeries, openRealign, moveCardToAccount, setSeriesPurpose } from '@/lib/cardOps'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Dec 4: a card's moves from inside an account (lib/cardOps.ts).
// GET ?series=1[&account=id]                    → the series that exist (names, parts)
// POST {action:'reschedule', id, date, time?}   → move it on the calendar
// POST {action:'account', id, account}       → move it to another account, word for word (calendar slot follows)
// POST {action:'series', ids:[…], name}         → group into a series (empty name = take out)
// POST {action:'series_purpose', name, purpose} → what the series is for (Ed writes to it; empty clears)
// POST {action:'realign', id, note?}            → Cap hears the final, Ed matches on-screen text + captions (runs now)
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams
  return NextResponse.json({ series: listSeries(q.get('account')) })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  switch (b?.action) {
    case 'reschedule': {
      const r = rescheduleCard(Number(b.id), String(b.date ?? ''), b.time ? String(b.time) : null)
      return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
    }
    case 'account': {
      const r = moveCardToAccount(Number(b.id), String(b.account ?? ''))
      return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
    }
    case 'series': {
      const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(Number).filter(Boolean)
      if (!ids.length) return NextResponse.json({ error: 'Which cards?' }, { status: 400 })
      const r = setSeries(ids, String(b.name ?? ''))
      return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
    }
    case 'series_purpose': {
      const r = setSeriesPurpose(String(b.name ?? ''), String(b.purpose ?? ''))
      return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
    }
    case 'realign': {
      const r = openRealign(Number(b.id), typeof b.note === 'string' ? b.note : '')
      if ('error' in r) return NextResponse.json(r, { status: 400 })
      after(async () => { await runHandoff(r.handoff_id).catch(() => null) })
      return NextResponse.json(r)
    }
    default: return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }
}
