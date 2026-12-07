import { NextRequest, NextResponse, after } from 'next/server'
import { readDb, updateContent, logActivity } from '@/lib/db'
import { capDecideCards, missedDayCards } from '@/lib/capJobs'
import { BUDGET_TAG, BUDGET_OK_HEADER } from '@/lib/spendCap'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Dec 7 — Cap's backlog sweep, after the audit of how jobs were picked:
//   1. Cap re-decides every open card's job from her results (with a reason) and groups series
//      (with a purpose). Her own picks are kept.
//   2. Cards with no caption anywhere get one (Ed/Pod, via prewriteCard: hook first if missing).
//   3. Planned posts whose day passed without being made are tagged "missed-day" and listed in
//      Activity for her to reschedule or decline. Cap doesn't write captions for those.
// GET → counts · POST → asks "Go?" with the cost, then runs in the background.
const DONE = new Set(['published', 'archived', 'declined', 'trash', 'deleted'])
const EVENT = new Set(['workshop', 'podcast'])
let running = false

function scope() {
  const missed = missedDayCards()
  const skip = new Set(missed.map(m => m.id))
  const open = readDb().content.filter(c => !DONE.has(c.status) && !EVENT.has(c.type) && c.account_id && !skip.has(c.id))
  const decide = open.filter(c => c.job_by !== 'mandi' && !c.job_why).map(c => c.id)
  const noCaption = open.filter(c => !(c.description ?? '').trim() && !(c.platform_posts ?? []).some(p => p.caption.trim())).map(c => c.id)
  return { decide, noCaption, missed }
}

export async function GET() {
  const s = scope()
  return NextResponse.json({ decide: s.decide.length, no_caption: s.noCaption.length, missed_day: s.missed.length, running })
}

export async function POST(req: NextRequest) {
  if (running) return NextResponse.json({ error: 'Cap is already sweeping. Give it a few minutes.' }, { status: 409 })
  const s = scope()
  const cost = Math.ceil(s.decide.length / 30) * 0.12 + s.noCaption.length * 0.04
  if (req.headers.get(BUDGET_OK_HEADER) !== '1') {
    return NextResponse.json({ error: `${BUDGET_TAG} Cap decides the job (from your results) and series on ${s.decide.length} cards, Ed writes captions on ${s.noCaption.length}, and ${s.missed.length} missed-day posts get flagged for you. About $${cost.toFixed(2)}. Go?` }, { status: 402 })
  }
  running = true
  after(async () => {
    let decided = { jobs: 0, grouped: 0, purposes: 0, errors: [] as string[] }, wrote = 0, failed = 0
    try {
      decided = await capDecideCards(s.decide)
      const { fillCardBasics } = await import('@/lib/cardAudit')
      const { prewriteCard } = await import('@/lib/cap')
      for (const id of s.noCaption) {
        const c = readDb().content.find(x => x.id === id)
        if (c && !(c.onscreen_text ?? '').trim()) await fillCardBasics(id).catch(() => null)
        const r = await prewriteCard(id).catch(e => ({ error: e instanceof Error ? e.message : 'failed' }))
        if ('error' in r) failed++; else if (r.written.length) wrote++
      }
      for (const m of s.missed) {
        const c = readDb().content.find(x => x.id === m.id)
        if (c && !(c.tags ?? []).includes('missed-day')) updateContent(m.id, { tags: [...(c.tags ?? []), 'missed-day'] })
      }
    } finally {
      running = false
      logActivity({ type: 'plan', icon: '🧭', source: 'cap', title: `Cap's sweep: ${decided.jobs} jobs decided from your results, ${decided.grouped} posts put in series, ${wrote} captions written`,
        detail: [`${decided.purposes} new series purposes.`, failed ? `${failed} captions couldn’t be written (those cards stay as they were).` : '', decided.errors.length ? `Couldn’t decide: ${decided.errors.slice(0, 3).join(' · ')}` : '',
          s.missed.length ? `${s.missed.length} planned posts passed their day without being made (tagged missed-day; reschedule or decline): ${s.missed.slice(0, 25).map(m => `#${m.id} ${m.date}`).join(', ')}${s.missed.length > 25 ? '…' : ''}` : ''].filter(Boolean).join('\n') })
    }
  })
  return NextResponse.json({ started: true, decide: s.decide.length, no_caption: s.noCaption.length, missed_day: s.missed.length })
}
