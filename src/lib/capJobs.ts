// Dec 7: Cap decides what each post is FOR, from Mandi's real results.
//
// Before: Cap's weekly plan made empty slots, and Ed tagged each card's job afterwards from its
// title and hook alone (no results, no view of the week). Now Cap decides per account, for a
// whole batch at once:
//   • the job (reach = a follow post / authority / dms), judged against what ACTUALLY earned
//     follows and non-follower views on that account (post_results.json via scoreResults),
//     with a one-line reason she can read (job_why), and a sane mix across the batch;
//   • series: posts that genuinely belong together get grouped (or join a series that already
//     exists), each with a one-line purpose that Ed writes every caption to.
// Her choices win: a job she set (job_by 'mandi'), a series she set, a purpose she wrote are kept.
import { readDb, updateContent, getBrandAccount, type ContentPiece } from './db'
import { scoreResults, type ScoredResult } from './results'
import { capPlanFor } from './quickCaption'
import { setSeries, setSeriesPurpose, seriesPurpose, listSeries } from './cardOps'
import { fableText } from './fable'
import { cut, parseReply } from './jsonkit'
import { ROLE_LINES } from './roles'
import { bankForSlot, markIdeaUsed } from './noteIdeas'
import { readLine } from './ideaRead'
import { lessonsText } from './capLessons'

const JOBS = ['reach', 'authority', 'dms'] as const
type JobId = typeof JOBS[number]
const DONE = new Set(['published', 'archived', 'declined', 'trash', 'deleted'])
const EVENT = new Set(['workshop', 'podcast'])
const line = (r: ScoredResult) => `"${cut(r.onscreen_text || '(no text)', 110)}"${r.visual ? ` [${cut(r.visual, 60)}]` : ''} · ${r.ig_views} views (${r.views_vs_median.toFixed(1)}× typical) · ${r.follows} follow${r.follows === 1 ? '' : 's'} · ${r.saves} saves · ${r.shares} shares${r.pct_from_followers !== null ? ` · ${Math.round(r.pct_from_followers * 100)}% shown to followers` : ''}`

/** What her results say grows THIS account. Plain text for Cap, plus how much data there is. */
export function growthProfile(accountId: string): { text: string; n: number; follows: number } {
  const rows = scoreResults(accountId).filter(r => r.verdict !== 'reupload')
  const follows = rows.reduce((s, r) => s + (r.follows || 0), 0)
  if (rows.length < 5) return { n: rows.length, follows, text: `RESULTS: only ${rows.length} imported post${rows.length === 1 ? '' : 's'} for this account, not enough to learn from. Judge from the definitions and the campaign, and say "not enough results yet" in each reason.` }
  const byFollows = rows.filter(r => r.follows > 0).sort((a, b) => b.follows - a.follows || b.ig_views - a.ig_views).slice(0, 8)
  const byReach = rows.filter(r => r.follows === 0 && r.views_vs_median >= 1.5).sort((a, b) => b.views_vs_median - a.views_vs_median).slice(0, 5)
  const flops = rows.filter(r => r.verdict === 'retire').sort((a, b) => a.views_vs_median - b.views_vs_median).slice(0, 4)
  return { n: rows.length, follows, text: [
    `RESULTS (her real numbers, ${rows.length} posts, ${follows} follows earned in all). A FOLLOW POST ("reach") is one shaped like the posts that EARNED FOLLOWS here: same kind of claim, feeling, format and visual. Big views with no follows is reach that didn't convert; weigh follows first.`,
    byFollows.length ? `Earned follows:\n${byFollows.map(r => `- ${line(r)}`).join('\n')}` : 'No post has earned a follow yet: lean on the ones that reached furthest beyond typical.',
    byReach.length ? `Travelled far, no follows:\n${byReach.map(r => `- ${line(r)}`).join('\n')}` : '',
    flops.length ? `Fell flat (don't call this shape a follow post):\n${flops.map(r => `- ${line(r)}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n') }
}

type Decision = { cards?: { id: number | string; job?: string; why?: string; idea_id?: string }[]; series?: { name?: string; purpose?: string; ids?: (number | string)[] }[] }

/** Cap decides job (+reason) and series (+purpose) for these cards. Returns what changed. */
export async function capDecideCards(ids: number[], opts: { series?: boolean; rejob?: boolean } = {}): Promise<{ jobs: number; grouped: number; purposes: number; errors: string[] }> {
  const db = readDb()
  const want = new Set(ids)
  const cards = db.content.filter(c => want.has(c.id) && !DONE.has(c.status) && !EVENT.has(c.type) && c.account_id)
  const byAcct = new Map<string, ContentPiece[]>()
  for (const c of cards) byAcct.set(c.account_id!, [...(byAcct.get(c.account_id!) ?? []), c])
  const dateOf = new Map((db.calendar_items ?? []).map(i => [i.content_id, i.date]))
  const res = { jobs: 0, grouped: 0, purposes: 0, errors: [] as string[] }

  for (const [acctId, list] of byAcct) {
    const acct = getBrandAccount(acctId)
    const prof = growthProfile(acctId)
    let plan = ''
    try { plan = capPlanFor(acctId) } catch { /* no plan */ }
    // 12-09: Cap's bank. Formats and topics from her Notes; Cap picks which empty slot each one becomes.
    const empty = (c: ContentPiece) => ![c.script, c.description, c.transcript, c.onscreen_text, c.source_context].some(x => (x ?? '').trim())
    const bank = list.some(empty) ? bankForSlot(acctId, 10).filter(i => !i.careful) : []
    const usedIdeas = new Set<string>()
    const existing = listSeries(acctId).map(s => `- "${s.name}" (${s.count} posts)${s.purpose ? `: ${s.purpose}` : ' (no purpose yet)'}`).join('\n')
    // 15 at a time (30 overran the answer and cards were silently skipped); a card Cap leaves
    // out of his answer goes into one more round with the other skipped ones.
    const queue: ContentPiece[][] = []
    for (let i = 0; i < list.length; i += 15) queue.push(list.slice(i, i + 15))
    let retries = 0
    while (queue.length) {
      const batch = queue.shift()!
      let out: Decision
      try {
        const raw = await fableText({ job: 'plan_judge', json: true, maxTokens: 8000,
          instructions: `You are Cap. ${ROLE_LINES.cap}
Decide what each of these ${acct?.handle ?? acctId} posts is FOR. Mandi's results decide what a follow post is, not your taste.
ACCOUNT: ${acct?.handle ?? acctId}: ${acct?.topic ?? ''}${acct?.mission ? ` Mission: ${acct.mission}` : ''}

${prof.text}

CAP'S PLAN FOR THIS ACCOUNT:
${plan || '(none)'}
${lessonsText(acctId) ? `\n${lessonsText(acctId)}\n` : ''}
JOBS (exactly one per post):
- "reach": a FOLLOW post. Only when the post matches the shape of what earned follows above (or, with no results, a bold relatable truth that travels to women who don't follow her yet).
- "authority": the one to learn from, not a peer (a belief or hot take only she would say; teaching).
- "dms": turns the ones already watching into messages, saves, sign-ups (the campaign's offer or the Reset).
MIX: across the batch, follow the campaign's needs; if it doesn't say, keep roughly 40–50% reach, and in any 3+ posts use each job at least once. A post that clearly serves the campaign's offer is "dms".
WHY: one plain line per post, naming the result it matches (e.g. "same shape as 'You didn't fall down the rabbit hole alone' — 3 follows") or the campaign need. Never vague.
${opts.series === false ? '' : `SERIES: group posts that genuinely belong together (same thread, same recurring format, a story told in parts). 2+ posts per series. A post can join an existing series. Don't force it: most posts stay alone. Each new series gets a short name and a one-line PURPOSE (what the run is for, who it's for, what it moves them to do). Only list posts marked "no series".
EXISTING SERIES ON THIS ACCOUNT:
${existing || '(none)'}`}
${bank.length ? `FROM YOUR BANK (formats and topics from her Notes, her words; listed in the order to consider them: the ones you held for this window first). For a post marked EMPTY, if one of these fits it and its job, set "idea_id" to that id; Ed then writes the post from it. Use each idea once; leave "idea_id" empty when none fits:
${bank.filter(i => !usedIdeas.has(i.id)).map(i => `[${i.id}] ${i.kind.toUpperCase()} (Note #${i.note_id}): ${cut(i.text, 300)}${i.cap_read ? `\n    ${readLine(i)}` : ''}`).join('\n')}
` : ''}Reply ONLY with JSON: {"cards":[{"id":123,"job":"reach","why":"...","idea_id":""}],"series":[{"name":"...","purpose":"...","ids":[123,124]}]}`,
          input: batch.map(c => `#${c.id} [${c.type}${c.quote_format ? `/${c.quote_format}` : ''}]${dateOf.get(c.id) ? ` ${dateOf.get(c.id)}` : ''} ${cut(c.title, 80)}
  hook: ${cut(c.onscreen_text || '(none)', 160)}${c.description ? `\n  caption: ${cut(c.description, 160)}` : ''}${c.script ? `\n  script: ${cut(c.script, 160)}` : ''}
  ${empty(c) ? 'EMPTY · ' : ''}${c.job_by === 'mandi' ? `job: ${c.post_job} (HERS, keep)` : 'job: decide'} · ${c.series?.name ? `series: ${c.series.name} (keep)` : 'no series'}`).join('\n') })
        out = await parseReply<Decision>(raw)
      } catch (e) { res.errors.push(`${acctId}: ${e instanceof Error ? e.message : 'no answer'}`); continue }

      const inBatch = new Map(batch.map(c => [c.id, c]))
      const answered = new Set<number>()
      for (const d of out.cards ?? []) {
        const id = Number(String(d.id ?? '').replace(/\D/g, ''))
        const c = inBatch.get(id)
        const said = String(d.job ?? '').toLowerCase().trim()
        // Cap sometimes answers in plain words ("follow", "dm", "convert"): map them to the three jobs.
        const job = (/follow|reach|grow|discover/.test(said) ? 'reach' : /dm|convert|sell|offer|message/.test(said) ? 'dms' : /authority|teach|peer|expert/.test(said) ? 'authority' : said) as JobId
        // Cap's brief from the bank: the idea becomes this slot's starting point, and Ed writes from it.
        const idea = c && empty(c) ? bank.find(i => i.id === String(d.idea_id ?? '').trim() && !usedIdeas.has(i.id)) : undefined
        if (c && idea) {
          usedIdeas.add(idea.id)
          updateContent(c.id, { note_id: idea.note_id, source_context: `Cap's brief: build this post from Mandi's Note #${idea.note_id} (${idea.kind}), her words: ${cut(idea.text, 1200)}`,
            notes: `${(c.notes ?? '').trim()}\nCap built this slot from your Note #${idea.note_id} (${idea.kind}).`.trim() })
          markIdeaUsed(idea.id, c.id)
        }
        if (!c || !JOBS.includes(job)) continue
        answered.add(id)
        if (c.job_by === 'mandi') continue
        if (c.post_job && !opts.rejob && c.job_why) continue
        updateContent(id, { post_job: job, job_why: cut(String(d.why ?? '').trim(), 240), job_by: 'cap' }); res.jobs++
      }
      const skipped = batch.filter(c => !answered.has(c.id) && c.job_by !== 'mandi')
      // First retry: the skipped ones together. After that, one card at a time.
      if (skipped.length && retries < 3) { retries++; if (retries === 1) queue.push(skipped); else for (const c of skipped) queue.push([c]) }
      if (opts.series === false) continue
      for (const s of out.series ?? []) {
        const name = cut(String(s.name ?? '').trim(), 80)
        const sIds = (s.ids ?? []).map(x => Number(String(x).replace(/\D/g, ''))).filter(x => inBatch.has(x) && !readDb().content.find(c => c.id === x)?.series?.name)
        const joinsExisting = listSeries(acctId).some(x => x.name.toLowerCase() === name.toLowerCase())
        if (!name || !sIds.length || (!joinsExisting && sIds.length < 2)) continue
        const r = setSeries(sIds, name)
        if ('error' in r) continue
        res.grouped += sIds.length
        const p = String(s.purpose ?? '').trim()
        if (p && !seriesPurpose(name)) { const pr = setSeriesPurpose(name, p); if (!('error' in pr)) res.purposes++ }
      }
    }
  }
  return res
}

/** Planned posts whose day has passed and that were never made: hers to reschedule or decline. */
export function missedDayCards(): { id: number; title: string; account_id: string | null; date: string }[] {
  const db = readDb()
  const today = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
  const latest = new Map<number, string>()
  for (const i of db.calendar_items ?? []) if (!latest.has(i.content_id) || i.date > latest.get(i.content_id)!) latest.set(i.content_id, i.date)
  return db.content.filter(c => ['idea', 'in_progress'].includes(c.status) && !EVENT.has(c.type) && !c.media_url && !(c.media_urls?.length)
    && (latest.get(c.id) ?? '9999') < today)
    .map(c => ({ id: c.id, title: c.title, account_id: c.account_id ?? null, date: latest.get(c.id)! }))
}
