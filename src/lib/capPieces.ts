// Cap 5 · Work Man's pieces. Man shreds what Mandi said and hands pieces to Cap (kind 'piece').
// Before this, nothing ran them: the health check said "Cap picks it up at the next plan fill" and
// no code ever did. Now Cap reads each one and does ONE thing, with a receipt:
//   place     — a card (her script) goes onto that account's calendar (into an empty planned slot when there is one)
//   direction — a standing or dated instruction goes into Cap's direction book; the writers read it on every card
//   done      — it is already true (the plan already does it, or the book already has it)
//   outdated  — its moment passed, or it no longer fits; closed with the reason
//   ask       — only a fact only Mandi has; it goes to her as one short question
// Pieces run one at a time (a queue), so two never write the database over each other.

import { readDb, writeDb, branchOfAccount, logActivity, createContent, type Handoff, type CapDirection, type BranchId } from './db'
import { startAttempt, completeHandoff, failHandoff, isCapPiece } from './handoffs'
import { fableText } from './fable'
import { cut, extractJsonObject } from './jsonkit'
import { isBlankCapSlot } from './herPosts'
import { lessonsText } from './capLessons'

const today = () => new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)

export function activeDirections(accountId: string | null | undefined, on = today()): CapDirection[] {
  const db = readDb()
  const acct = accountId ? db.brand_accounts.find(a => a.id === accountId) : null
  const branch = acct ? branchOfAccount(acct) : null
  return (db.cap_directions ?? []).filter(d => d.active && (!d.until || d.until >= on)
    && (d.account_id ? d.account_id === accountId : d.branch ? d.branch === branch : true))
}
/** One block for a writer's prompt; '' when there is nothing. */
export function directionsText(accountId: string | null | undefined, on?: string, opts: { lessons?: boolean } = {}): string {
  const ds = activeDirections(accountId, on)
  const standing = ds.length ? `CAP'S STANDING DIRECTION (from Mandi, via Man; follow it where it fits this post):\n${ds.map(d => `- ${d.text}${d.until ? ` (through ${d.until})` : ''}`).join('\n')}` : ''
  return [standing, opts.lessons === false ? '' : lessonsText(accountId)].filter(Boolean).join('\n\n')   // 12-11: plus what she declined or changed in Approve (Improve leaves it out: there her new note is the brief)
}

export { isCapPiece } from './handoffs'

let chain: Promise<unknown> = Promise.resolve()
/** Queue one piece; resolves when it has run. */
export function queueCapPiece(h: Handoff): Promise<void> {
  const next = chain.then(() => runCapPiece(h)).catch(() => undefined)
  chain = next
  return next as Promise<void>
}

type Out = { action?: string; reason?: string; account_id?: string; date?: string; direction?: { text?: string; account_id?: string | null; branch?: string | null; until?: string | null }; question?: string }

export async function runCapPiece(h0: Handoff) {
  const h = readDb().handoffs?.find(x => x.id === h0.id)
  if (!h || h.status === 'done') return   // open, or failed and retried
  startAttempt(h.id)
  const db = readDb()
  const t = today()
  const accounts = db.brand_accounts.filter(a => a.status === 'active' && !a.mirrors_account_id)
  const weekly = (db.plans ?? []).filter(p => p.level === 'weekly' && p.status === 'approved' && p.weekly)
  const card = h.content_id ? db.content.find(c => c.id === h.content_id) : null
  const onCal = card ? (db.calendar_items ?? []).find(i => i.content_id === card.id) : null
  const book = (db.cap_directions ?? []).filter(d => d.active && (!d.until || d.until >= t))
  const monthly = (db.plans ?? []).filter(p => p.level === 'monthly' && p.status === 'approved' && p.monthly)
  const dates = monthly.flatMap(p => p.monthly!.dates.filter(d => d.date >= t).map(d => `${d.date}: ${d.label}`)).slice(0, 8)

  let out: Out
  try {
    out = JSON.parse(extractJsonObject(await fableText({ job: 'plan_judge', json: true, maxTokens: 700,
      instructions: `You are Cap, who owns Mandi's content map, plan and calendar. Man handed you ONE piece of something Mandi said. Decide it yourself and do exactly one thing:
- "place": the piece is a card (a script or post she made) that should go on the calendar. Give account_id (from ACCOUNTS) and the earliest sensible date (YYYY-MM-DD, today or later).
- "direction": an instruction about what posts should do (a CTA, a theme, a promotion, a cadence, a rule). Write it as one plain line Cap's writers can follow. Set account_id or branch ("joyful_media" or "wfh") when it is for one, and "until" (YYYY-MM-DD) when it is about a week or an event ("this week" = 7 days from when Man handed it over); null for a standing rule.
- "done": it is already true. The weekly plan already has that cadence, or the direction book already says it. Say where.
- "outdated": its moment has passed (a "this week" piece from weeks ago, an event already over) or it contradicts what Mandi decided since. Say why in one line.
- "ask": ONLY when a fact only Mandi has is missing (what happened, her schedule, a yes on spending money). Strategy, hooks, angles, formats, cadence and timing are YOUR call, never hers.
Keep the branches apart: Joyful Media (mindfulness, @mandijoybeck, the Reset) never promotes the AI Mom podcast, and WFH (the AI Mom podcast) never promotes the Reset.
Reply ONLY with JSON: {"action":"place|direction|done|outdated|ask","reason":"one plain line","account_id":"","date":"","direction":{"text":"","account_id":null,"branch":null,"until":null},"question":""}`,
      input: `TODAY: ${t}
THE PIECE (handed over ${h.created_at.slice(0, 10)}, from ${h.from}${h.to === 'biz' ? '; meant for Biz, the business agent, who isn’t built yet, so it’s yours to decide' : ''}): ${h.what ?? ''}
${h.note ? `MAN'S NOTE: ${cut(h.note, 800)}\n` : ''}${card ? `THE CARD #${card.id}: "${card.title}" · status ${card.status} · account ${card.account_id || '(none yet)'}${onCal ? ` · already on the calendar for ${onCal.date}` : ' · not on the calendar'}\n${cut(card.script || card.notes || '', 1200)}\n` : ''}
ACCOUNTS:\n${accounts.map(a => `- ${a.id} = ${a.handle} (${branchOfAccount(a) ?? 'no branch'})`).join('\n')}
WEEKLY PLAN NOW:\n${weekly.map(p => `- ${p.weekly!.handle}: ${p.weekly!.posts_per_week}/week (${p.weekly!.channels.map(c => `${c.per_week} ${c.format}`).join(', ')})`).join('\n') || '(none approved)'}
COMING DATES:\n${dates.join('\n') || '(none)'}
DIRECTION BOOK NOW:\n${book.map(d => `- ${d.text}${d.until ? ` (through ${d.until})` : ''}`).join('\n') || '(empty)'}` })))
  } catch (e) { return failHandoff(h.id, `Cap couldn’t decide it: ${e instanceof Error ? e.message : 'no answer'}`) }

  const reason = cut(out.reason || '', 300)
  const act = out.action
  const validAcct = (id?: string | null) => id && accounts.some(a => a.id === id) ? id : null

  if (act === 'place') {
    const acctId = validAcct(out.account_id) ?? card?.account_id ?? null
    if (!acctId) return failHandoff(h.id, 'Cap wanted to place it but named no account. Retry.')
    // A post idea with no card yet: Cap makes the idea card first (her words ride on it), then places it.
    if (!card) {
      const made = createContent({ title: cut((h.what ?? 'Post idea').replace(/\s*\(Commander’s reading\)\s*$/, ''), 120), status: 'idea', type: 'post', account_id: acctId, river_source: 'cap-piece',
        notes: `From Man, via Cap (${h.created_at.slice(0, 10)}). ${reason}`, ...(h.note ? { source_context: cut(h.note, 1500) } : {}) })
      return placeCard(h, made.id, acctId, out.date, reason, accounts, t)
    }
    return placeCard(h, card.id, acctId, out.date, reason, accounts, t)
  }
  if (act === 'direction' && out.direction?.text?.trim()) {
    const dr = out.direction
    const branch: BranchId | null = dr.branch === 'wfh' || dr.branch === 'joyful_media' ? dr.branch : null
    const until = dr.until && /^\d{4}-\d{2}-\d{2}$/.test(dr.until) ? dr.until : null
    if (until && until < t) return completeHandoff(h.id, 'cap', `Outdated: it ran through ${until}. ${reason}`.trim())
    const d = readDb(); d.cap_directions ??= []
    const item: CapDirection = { id: `dir_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text: cut((dr.text ?? "").trim(), 300), account_id: validAcct(dr.account_id), branch, until, from_handoff: h.id, created_at: new Date().toISOString(), active: true }
    d.cap_directions.push(item); writeDb(d)
    const scope = item.account_id ? accounts.find(a => a.id === item.account_id)?.handle : item.branch === 'wfh' ? 'WFH' : item.branch === 'joyful_media' ? 'Joyful Media' : 'every account'
    return completeHandoff(h.id, 'cap', `In Cap’s direction book for ${scope}${until ? ` through ${until}` : ' (standing)'}: “${item.text}”. The writers follow it on every card.`)
  }

  if (act === 'ask' && out.question?.trim()) {
    const d = readDb()
    const thread = (h.thread_id && d.her_threads?.find(x => x.id === h.thread_id)) || (d.her_threads ?? []).slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
    if (thread) {
      thread.questions.push({ id: `q_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text: cut(out.question.trim(), 300), from: 'cap', handoff_id: h.id })
      thread.updated_at = new Date().toISOString(); writeDb(d)
      return completeHandoff(h.id, 'cap', `Needs a fact only Mandi has; asked her: “${cut(out.question.trim(), 200)}”`)
    }
  }

  if (act === 'done') return completeHandoff(h.id, 'cap', `Already covered. ${reason}`.trim())
  if (act === 'outdated') return completeHandoff(h.id, 'cap', `Closed as outdated. ${reason}`.trim())
  return failHandoff(h.id, `Cap’s answer didn’t fit (${act || 'no action'}${act === 'place' && !card ? ', and there is no card to place' : ''}). Retry.`)
}

function placeCard(h: Handoff, cardId: number, acctId: string, date: string | undefined, reason: string, accounts: { id: string; handle: string }[], t: string) {
  const onCal = (readDb().calendar_items ?? []).find(i => i.content_id === cardId)
  const card = readDb().content.find(x => x.id === cardId)!
  if (onCal) return completeHandoff(h.id, 'cap', `Already on the calendar for ${onCal.date}. ${reason}`.trim(), [{ type: 'card', id: card.id, label: card.title }])
  const d = readDb()
  const c = d.content.find(x => x.id === cardId)!
  c.account_id = acctId
  // Dec 8 · Decision 3: her own script/post (Script Studio, or what Man heard her SAY) stays on the schedule.
  if (h.from === 'mandi' || !/\(Commander’s reading\)\s*$/.test(h.what ?? '')) c.mandi_requested = true
  if (c.status === 'archived' || c.status === 'held') c.status = 'idea'
  const from = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= t ? date : t
  // Take an empty planned slot for that account (Cap's placeholder: no script, no footage), earliest from that date.
  const byId = new Map(d.content.map(x => [x.id, x]))
  const slot = (d.calendar_items ?? []).filter(i => i.account_id === acctId && i.slot === 'post' && i.date >= from && i.date <= addDays(from, 21))
    .sort((a, b) => a.date.localeCompare(b.date))
    .find(i => isBlankCapSlot(byId.get(i.content_id)))
  let where: string
  if (slot) {
    const blank = byId.get(slot.content_id)!
    blank.status = 'archived'; blank.notes = `${blank.notes ?? ''}\nCap gave this slot to Mandi's card #${c.id} (“${c.title}”).`.trim()
    slot.content_id = c.id
    c.scheduled_at = null
    where = `on ${slot.date}, in place of an empty planned slot`
  } else where = `the next open ${accounts.find(a => a.id === acctId)?.handle ?? acctId} slot (the next calendar fill uses it first)`
  writeDb(d)
  logActivity({ type: 'plan', title: `Cap placed “${cut(c.title, 60)}”`, detail: `${where}. ${reason}`, icon: '🗓️', source: 'cap', account_id: acctId, content_id: c.id })
  return completeHandoff(h.id, 'cap', `Placed “${cut(c.title, 60)}” for ${accounts.find(a => a.id === acctId)?.handle ?? acctId}: ${where}. ${reason}`.trim(), [{ type: 'card', id: c.id, label: c.title }])
}

/** Every open piece for Cap, oldest first (the daily safety net and the backlog run). */
export async function runOpenCapPieces(limit = 60): Promise<{ ran: number; done: number; failed: number }> {
  const open = (readDb().handoffs ?? []).filter(h => isCapPiece(h) && h.status === 'open').sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, limit)
  for (const h of open) await queueCapPiece(h)
  const after = new Map((readDb().handoffs ?? []).map(h => [h.id, h.status]))
  return { ran: open.length, done: open.filter(h => after.get(h.id) === 'done').length, failed: open.filter(h => after.get(h.id) === 'failed').length }
}
