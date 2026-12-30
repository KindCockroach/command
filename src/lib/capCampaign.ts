// Dec 8 · CAP, THE CAMPAIGN MANAGER (RISE_Cap_Campaign_Manager_Plan_2026-12-02.md, Parts A–F).
// Cap plans toward Mandi's goals, measures against them, and steers each week inside the frame Her sets.
//   A  goals with real numbers: one per Reset date (paying seats) and per episode (listeners), made from the
//      approved monthly plans' dates, each with a stepping-stone target and its north star (100 / 500k)
//   B  the week frame: hours, days she's out, light week, her note (Her asks in one breath; parsed here)
//   C  Cap 6 · steer the week (handoff 'cap_steer', Cap → Cap; runner runCapSteer): counts inside her hours,
//      the invite share, the lean days and ONE plain why per account. Goes live, no approval (Decision 3).
//   D  each calendar post gets a job: invite (the one campaign CTA) or value (no hard sell)
//   E  the weekly report: one card per branch (getCampaignReport)
//   F  after each event: the result, the mix that ran and ONE lesson line in Cap's direction book
// No model calls: every step is rules over her own numbers, so it costs nothing and runs the same every time.

import {
  readDb, writeDb, logActivity, branchOfAccount, DEFAULT_PLAN_CONFIG,
  type Db, type Goal, type GoalMetric, type GoalPace, type GoalResult, type BranchId, type Handoff, type Plan, type CapDirection, type ContentPiece,
} from './db'
import { startAttempt, completeHandoff, failHandoff, openHandoff } from './handoffs'
import { guardHers, isHers } from './herPosts'

// ── dates ──────────────────────────────────────────────────────────────────────
const DAY = 86400000
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY)
export const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
export function mondayOf(d: string): string { const dow = new Date(toMs(d)).getUTCDay(); return addDays(d, -((dow + 6) % 7)) }
const fmt = (d: string) => new Date(toMs(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const wd = (d: string) => new Date(toMs(d)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
const nowIso = () => new Date().toISOString()

// ── Part A · the scoreboard ───────────────────────────────────────────────────
export const NORTH_STAR: Record<'reset_seats' | 'podcast_listeners', number> = { reset_seats: 100, podcast_listeners: 500000 }
export const RESET_FIRST_TARGET = 4          // Decision 1: 4 PAYING guests was the Dec 6 win
export const PODCAST_BASELINE = 40           // about 40 an episode as of Oct 22
export const PODCAST_GROWTH = 0.15           // the stepping stone: +15% an episode
const SALES_WINDOW: Record<string, number> = { reset_seats: 14, podcast_listeners: 3, list_signups: 7 }

const isEventGoal = (g: Goal) => (g.metric === 'reset_seats' || g.metric === 'podcast_listeners') && !!g.event_date
const branchOfMetric = (m: GoalMetric | null | undefined): BranchId | null => m === 'reset_seats' ? 'joyful_media' : m === 'podcast_listeners' ? 'wfh' : null
const unit = (m: GoalMetric | null | undefined, n = 2) => m === 'reset_seats' ? (n === 1 ? 'paying seat' : 'paying seats') : m === 'podcast_listeners' ? (n === 1 ? 'listener' : 'listeners') : m === 'list_signups' ? 'signups' : 'posts'
const eventLabel = (metric: GoalMetric | null | undefined, date: string) => metric === 'reset_seats' ? `Reset ${fmt(date)}` : `Episode ${fmt(date)}`
const eventName = (g: Goal) => eventLabel(g.metric, g.event_date!)

function resetsPaused(db: Db, date: string): boolean {
  const until = { ...DEFAULT_PLAN_CONFIG, ...(db.plan_config ?? {}) }.resets_paused_until
  return !!until && date <= until
}

/** Cap's stepping stone for the next event of this metric, from the results so far. */
export function steppingStone(db: Db, metric: 'reset_seats' | 'podcast_listeners', before: string): number {
  const past = (db.goals ?? []).filter(g => g.metric === metric && g.event_date && g.event_date < before && g.result).sort((a, b) => a.event_date!.localeCompare(b.event_date!))
  const last = past[past.length - 1]
  if (metric === 'reset_seats') {
    if (!last?.result) return RESET_FIRST_TARGET
    const r = last.result
    // Hit: raise it (half again, at least one more). Missed: hold it until she gets there.
    return Math.min(NORTH_STAR.reset_seats, r.hit ? Math.max(r.target + 1, Math.ceil(r.value * 1.5)) : Math.max(RESET_FIRST_TARGET, r.target))
  }
  const base = last?.result ? last.result.value : PODCAST_BASELINE
  const prev = last?.result ? last.result.target : PODCAST_BASELINE
  return Math.min(NORTH_STAR.podcast_listeners, last?.result && !last.result.hit ? prev : Math.ceil(Math.max(base, prev) * (1 + PODCAST_GROWTH)))
}

/** The podcast growth curve in one line: how many episodes from here to 500k at the stepping-stone rate. */
export function growthCurveLine(current: number): string {
  const c = Math.max(1, current)
  const eps = Math.ceil(Math.log(NORTH_STAR.podcast_listeners / c) / Math.log(1 + PODCAST_GROWTH))
  return `At +${Math.round(PODCAST_GROWTH * 100)}% an episode, ${c.toLocaleString()} → 500,000 takes about ${eps} episodes (about ${Math.round(eps * 14 / 365 * 10) / 10} years every other week).`
}

/** The coming event dates per branch, from the approved monthly plans. */
export function eventDates(db: Db, from: string, to: string): { date: string; branch: BranchId; metric: 'reset_seats' | 'podcast_listeners'; label: string }[] {
  const out: { date: string; branch: BranchId; metric: 'reset_seats' | 'podcast_listeners'; label: string }[] = []
  const seen = new Set<string>()
  for (const p of (db.plans ?? []).filter(x => x.level === 'monthly' && x.status === 'approved' && x.monthly)) {
    for (const d of p.monthly!.dates) {
      if (d.date < from || d.date > to) continue
      const metric = p.branch_id === 'joyful_media' ? 'reset_seats' as const : 'podcast_listeners' as const
      if (metric === 'reset_seats' && resetsPaused(db, d.date)) continue
      const k = `${metric}|${d.date}`; if (seen.has(k)) continue; seen.add(k)
      out.push({ date: d.date, branch: p.branch_id, metric, label: d.label })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/** One goal per Reset and per episode (next 5 weeks), made from the approved monthly plans. Also keeps the
 *  monthly plans' goal lines truthful (her real targets instead of "Mandi to set"). Mutates db. */
export function syncEventGoals(db: Db, today = todayCT()): string[] {
  const made: string[] = []
  db.goals ??= []
  let maxId = db.goals.reduce((m, g) => Math.max(m, g.id), 0)
  const now = nowIso()
  for (const e of eventDates(db, today, addDays(today, 35))) {
    if (db.goals.some(g => g.metric === e.metric && g.event_date === e.date)) continue
    const target = steppingStone(db, e.metric, e.date)
    const g: Goal = {
      id: ++maxId, title: e.metric === 'reset_seats' ? `The Reset ${fmt(e.date)}: paying seats` : `AI Mom episode ${fmt(e.date)}: listeners`,
      account_id: null, target_per_week: 0, deadline: e.date, notes: `[campaign] Cap's stepping stone toward ${NORTH_STAR[e.metric].toLocaleString()} ${unit(e.metric)}. Change the target any time.`,
      active: true, branch_id: e.branch, metric: e.metric, per: 'event', target, target_by: 'cap', north_star: NORTH_STAR[e.metric], event_date: e.date,
      count: null, count_source: null, count_at: null, last_pace: null, result: null, created_at: now, updated_at: now,
    }
    db.goals.push(g); made.push(g.title)
  }
  db.next_goal_id = Math.max(db.next_goal_id ?? 1, maxId + 1)
  // E: the monthly plans carry her real targets and the live count.
  for (const p of (db.plans ?? []).filter(x => x.level === 'monthly' && x.monthly && x.status !== 'superseded')) {
    const lines = scoreboardLines(db, p.branch_id, today, p.period_start, p.period_end)
    if (!lines.length) continue
    const keep = p.monthly!.goals.filter(l => !l.startsWith('Target · ') && !/Mandi to set/.test(l))
    const fixed = p.monthly!.goals.filter(l => /Mandi to set/.test(l)).map(l => l.replace(/\s*(Seat and invite targets|Listener and sponsor goals): Mandi to set[^.]*\.?\)?\.?/, '').trim()).filter(Boolean)
    p.monthly!.goals = [...fixed, ...keep.filter(l => !fixed.includes(l)), ...lines.map(l => `Target · ${l}`)]
  }
  return made
}

export type GoalScore = {
  id: number; title: string; metric: GoalMetric; branch: BranchId | null; event_date: string | null; target: number; north_star: number | null
  count: number | null; count_source: string | null; days_left: number | null; expected_by_now: number | null; pace: GoalPace; line: string
  result: GoalResult | null; active: boolean; target_by: 'cap' | 'mandi' | null
}

/** Where a goal stands against its pace (the getGoalProgress signups math: target × the share of the window gone). */
export function scoreGoal(db: Db, g: Goal, today = todayCT()): GoalScore {
  const metric = (g.metric ?? 'posts') as GoalMetric
  const target = Number(g.target ?? g.signup_target ?? 0) || 0
  let count = g.count ?? null, source = g.count_source ?? null
  if (metric === 'list_signups') { count = countSignups(db, g); source = 'counted from People' }
  if (metric === 'reset_seats' && count == null && g.event_date && g.event_date < today) {
    const ev = (db.reset_events ?? []).find(x => x.date === g.event_date)
    if (ev?.counts) { count = ev.counts.attended; source = 'Luma import (joined; undercounts)' }
  }
  const ev = g.event_date ?? g.deadline ?? null
  const daysLeft = ev ? daysBetween(today, ev) : null
  let expected: number | null = null, pace: GoalPace = 'unknown'
  if (ev && target) {
    const win = SALES_WINDOW[metric] ?? 7
    const start = metric === 'podcast_listeners' ? ev : addDays(ev, -win)
    const end = metric === 'podcast_listeners' ? addDays(ev, win) : ev
    const frac = Math.min(1, Math.max(0, daysBetween(start, today) / Math.max(1, daysBetween(start, end))))
    expected = Math.floor(target * frac)
    if (count != null) pace = count >= target ? 'ahead' : count < expected ? 'behind' : count > expected * 1.25 && expected > 0 ? 'ahead' : 'on_track'
  }
  const paceWord = pace === 'on_track' ? 'on track' : pace === 'unknown' ? (count == null ? 'no count yet' : 'on track') : pace
  const name = isEventGoal(g) ? eventName(g) : g.title
  const star = g.north_star ? ` · on the way to ${g.north_star.toLocaleString()}` : ''
  const line = g.result
    ? `${name}: ${g.result.value} of ${g.result.target} ${unit(metric, g.result.target)} · ${g.result.hit ? 'hit' : 'missed'}${star}`
    : `${name}: ${count ?? '?'} / ${target} ${unit(metric, target)}${daysLeft != null && daysLeft >= 0 ? ` · ${daysLeft === 0 ? 'today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}` : ''} · ${paceWord}${star}${source ? ` (${source})` : ''}`
  return { id: g.id, title: g.title, metric, branch: g.branch_id ?? branchOfMetric(metric), event_date: g.event_date ?? null, target, north_star: g.north_star ?? null,
    count, count_source: source, days_left: daysLeft, expected_by_now: expected, pace, line, result: g.result ?? null, active: g.active, target_by: g.target_by ?? null }
}

function countSignups(db: Db, g: Goal): number {
  const since = g.created_at.slice(0, 10), until = g.deadline ?? '9999-12-31'
  return (db.contacts ?? []).filter(c => { const at = String((c as { created_at?: string }).created_at ?? '').slice(0, 10); return at >= since && at <= until }).length
}

export function liveGoals(db: Db, today = todayCT()): GoalScore[] {
  return (db.goals ?? []).filter(g => g.active && g.metric && g.metric !== 'posts').map(g => scoreGoal(db, g, today))
    .sort((a, b) => (a.event_date ?? '9').localeCompare(b.event_date ?? '9'))
}

function scoreboardLines(db: Db, branch: BranchId, today: string, from: string, to: string): string[] {
  return (db.goals ?? []).filter(g => g.branch_id === branch && g.event_date && g.event_date >= from && g.event_date <= to && (g.metric === 'reset_seats' || g.metric === 'podcast_listeners'))
    .map(g => scoreGoal(db, g, today).line)
}

// ── Part A · the count (Her asks; Mandi answers in one number) ───────────────
export type HerAsk = { key: string; goal_id: number; question: string; kind: 'seats_so_far' | 'seats_result' | 'listeners_result' }

export function herAsks(db: Db, today = todayCT()): HerAsk[] {
  const asks: HerAsk[] = []
  for (const g of db.goals ?? []) {
    if (!g.active || !g.event_date || g.result) continue
    const skip = new Set(g.skipped_asks ?? [])
    if (g.metric === 'reset_seats') {
      const wed = addDays(g.event_date, -4)   // the Wednesday before a Sunday Reset
      if (today >= wed && today < g.event_date && !(g.count_at && g.count_at.slice(0, 10) >= wed) && !skip.has(`so_far:${wed}`))
        asks.push({ key: `so_far:${wed}`, goal_id: g.id, kind: 'seats_so_far', question: `How many seats on Luma so far for the ${fmt(g.event_date)} Reset? (Paying guests; one number.)` })
      if (today > g.event_date && !skip.has('result'))
        asks.push({ key: 'result', goal_id: g.id, kind: 'seats_result', question: `How many PAYING guests came to the ${fmt(g.event_date)} Reset? Your number wins over Luma's.` })
    }
    if (g.metric === 'podcast_listeners' && today >= addDays(g.event_date, 3) && !skip.has('result'))
      asks.push({ key: 'result', goal_id: g.id, kind: 'listeners_result', question: `How many listens did the ${fmt(g.event_date)} episode get so far? (One number from your podcast host.)` })
  }
  return asks
}

/** Mandi's answer to one of Her's asks (or a skip). Returns what changed, for the receipt. */
export function answerAsk(goalId: number, key: string, value: number | null, today = todayCT()): { ok: true; line: string; steer: boolean; closed?: string | null } | { error: string } {
  const db = readDb()
  const g = (db.goals ?? []).find(x => x.id === goalId)
  if (!g) return { error: 'That goal isn’t in RISE any more.' }
  if (value == null) { g.skipped_asks = [...new Set([...(g.skipped_asks ?? []), key])]; g.updated_at = nowIso(); writeDb(db); return { ok: true, line: 'Skipped. Her won’t ask that one again.', steer: false } }
  if (!Number.isFinite(value) || value < 0) return { error: 'One number, please.' }
  const before = scoreGoal(db, g, today).pace
  g.count = Math.round(value); g.count_source = `you told Her, ${fmt(today)}`; g.count_at = nowIso(); g.updated_at = g.count_at
  writeDb(db)
  let closed: string | null = null
  if (key === 'result') closed = closeEvent(goalId, today)
  const d2 = readDb(); const g2 = d2.goals.find(x => x.id === goalId)!
  const s = scoreGoal(d2, g2, today)
  // A flip to behind with a week or less left re-steers the week now.
  const steer = key !== 'result' && s.pace === 'behind' && before !== 'behind' && (s.days_left ?? 99) <= 7
  return { ok: true, line: s.line, steer, closed }
}

/** Mandi changes a target by hand. It sticks (Cap won't raise it over hers). */
export function setTarget(goalId: number, target: number): Goal | null {
  const db = readDb(); const g = (db.goals ?? []).find(x => x.id === goalId)
  if (!g || !Number.isFinite(target) || target <= 0) return null
  g.target = Math.round(target); g.target_by = 'mandi'; g.updated_at = nowIso(); writeDb(db); return g
}

// ── Part B · the frame Her sets for the week ──────────────────────────────────
export type WeekFrame = { hours: number | null; out_days: string[]; light_week: boolean; note: string | null }
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Her's one-breath answer ("6 hours, I'm out Thursday and Friday, light week") → the frame. No model call. */
export function parseWeekFrame(text: string, weekStart: string): WeekFrame {
  const t = ` ${text.toLowerCase()} `
  const hm = t.match(/(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b)/) ?? t.match(/(?:^|\s)(\d+(?:\.\d+)?)(?=[\s,.;]|$)/)
  const hours = hm ? Math.min(100, Math.round(Number(hm[1]) * 2) / 2) : null
  const out = new Set<string>()
  const outish = /\b(out|off|away|gone|travel|can'?t|cannot|no filming|busy|sick)\b/.test(t)
  if (outish) {
    WEEKDAYS.forEach((w, i) => { if (new RegExp(`\\b${w}[a-z]*\\b`).test(t)) out.add(addDays(weekStart, i)) })
    for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})\b/g)) { const d = `${weekStart.slice(0, 4)}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; if (d >= weekStart && d <= addDays(weekStart, 6)) out.add(d) }
    for (const m of t.matchAll(/\b([a-z]{3})[a-z]*\.?\s+(\d{1,2})\b/g)) { const mi = MONTHS.indexOf(m[1]); if (mi < 0) continue; const d = `${weekStart.slice(0, 4)}-${String(mi + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`; if (d >= weekStart && d <= addDays(weekStart, 6)) out.add(d) }
  }
  const light = /\b(light|heavy|slammed|crazy|sick|kids?|family|rough|swamped|survival)\b/.test(t) && !/\bnot (a )?light\b|\bnormal week\b|\bfull week\b/.test(t)
  return { hours, out_days: [...out].sort(), light_week: light, note: text.trim().slice(0, 300) || null }
}

export function weekFrame(db: Db, today = todayCT()): (WeekFrame & { week_start: string }) | null {
  const ws = mondayOf(today), wc = db.week_capacity
  if (!wc || wc.week_start !== ws) return null
  return { week_start: ws, hours: wc.hours, out_days: wc.out_days ?? [], light_week: !!wc.light_week, note: wc.note ?? null }
}

export function frameLine(f: ReturnType<typeof weekFrame>): string {
  if (!f) return 'Her hasn’t asked about this week yet.'
  return [`${f.hours ?? '?'} h this week`, f.out_days.length ? `out ${f.out_days.map(wd).join(', ')}` : '', f.light_week ? 'a light week (Cap plans lighter and uses footage you have first)' : ''].filter(Boolean).join(' · ')
}

// ── Part D · each post's job (invite or value) ───────────────────────────────
const LATE_DAYS = 3   // "more in the last 3 days before a Reset"

/** The next event for a branch within `within` days on or after `d`. */
function eventFor(db: Db, branch: BranchId, d: string, within = 7): string | null {
  const e = eventDates(db, d, addDays(d, within)).find(x => x.branch === branch)
  return e?.date ?? null
}

/** Tag every post slot in the window as invite or value, from each account's invite_share. Invites go to the
 *  slots closest before the event (the last 3 days first). Her own cards (mandi_requested) stay value: their CTA
 *  is hers. Mutates db; returns the cards whose job changed. */
export function assignJobs(db: Db, from: string, to: string): number[] {
  const changed: number[] = []
  const content = new Map(db.content.map(c => [c.id, c]))
  const plans = (db.plans ?? []).filter(p => p.level === 'weekly' && p.status === 'approved' && p.weekly)
  const shareOf = (acct: string | null) => {
    const p = plans.filter(x => x.weekly!.account_id === acct).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
    return p?.weekly?.invite_share ?? null
  }
  const groups = new Map<string, typeof db.calendar_items>()
  for (const i of db.calendar_items ?? []) {
    if (i.slot !== 'post' || i.date < from || i.date > to) continue
    const c = content.get(i.content_id); if (!c || c.status === 'published' || c.status === 'archived') continue
    const k = `${i.account_id}|${mondayOf(i.date)}`
    if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(i)
  }
  // Dec 8 · her daily push (plan_config.reset_push_from): from that day through the next Reset, EVERY day
  // gets one Joyful Media invite. Her own Reset-promo card counts as that day's invite; else Cap picks one,
  // @mandijoybeck first, long-form last. Never one of her other cards (their CTA is hers).
  const forced = new Map<string, string>()
  // The Reset it points at comes from her settings (the rhythm + pause), not the monthly plans: her call stands
  // even before January's plan is approved.
  const cfg = { ...DEFAULT_PLAN_CONFIG, ...(db.plan_config ?? {}) }
  const pushFrom = cfg.reset_push_from ?? null
  let pushEv: string | null = null
  if (pushFrom && cfg.reset_anchor) {
    for (let d = addDays(cfg.reset_anchor, Math.ceil(daysBetween(cfg.reset_anchor, pushFrom) / 14) * 14), n = 0; n < 8; d = addDays(d, 14), n++)
      if (!resetsPaused(db, d)) { pushEv = d; break }
  }
  if (pushFrom && pushEv) {
    const rank = (a: string | null) => a === 'mandijoybeck' ? 0 : a === 'medium' || a === 'substack' ? 2 : 1
    const byDay = new Map<string, typeof db.calendar_items>()
    for (const i of db.calendar_items ?? []) {
      if (i.slot !== 'post' || i.branch_id !== 'joyful_media' || i.date < from || i.date > to || i.date < pushFrom || i.date > pushEv) continue
      const c = content.get(i.content_id); if (!c || c.status === 'published' || c.status === 'archived' || c.status === 'held') continue
      if (!byDay.has(i.date)) byDay.set(i.date, []); byDay.get(i.date)!.push(i)
    }
    for (const [, day] of byDay) {
      if (day!.some(i => isHers(content.get(i.content_id)) && (content.get(i.content_id)!.tags ?? []).includes('reset-promo'))) continue
      const pick = day!.filter(i => !isHers(content.get(i.content_id))).sort((a, b) => rank(a.account_id) - rank(b.account_id) || a.id.localeCompare(b.id))[0]
      if (pick) forced.set(pick.id, pushEv)
    }
  }
  for (const [k, items] of groups) {
    const acct = k.split('|')[0] || null
    const branch = items![0].branch_id
    const share = shareOf(acct) ?? (branch === 'joyful_media' ? 1 / 3 : 0)
    // The event this week's invites point at: the first one from the week's Monday through 7 days past its Sunday.
    const ws = mondayOf(items![0].date)
    const ev = eventFor(db, branch, ws, 13)
    const eligible = ev ? items!.filter(i => i.date <= ev && daysBetween(i.date, ev) <= 7 && !isHers(content.get(i.content_id))) : []
    const n = Math.min(eligible.length, Math.round(share * items!.length))
    const pick = new Set(eligible.slice().sort((a, b) => daysBetween(a.date, ev!) - daysBetween(b.date, ev!) || a.id.localeCompare(b.id)).slice(0, n).map(i => i.id))
    for (const i of items!) {
      const job = forced.has(i.id) || pick.has(i.id) ? 'invite' as const : 'value' as const
      const jev = job === 'invite' ? forced.get(i.id) ?? ev : null
      if (i.job !== job || (i.job_event ?? null) !== jev) { i.job = job; i.job_event = jev; changed.push(i.content_id) }
    }
  }
  return changed
}

/** The slot's job for a writer's prompt; '' when the card has no tagged slot. */
export function slotJobText(contentId: number): string {
  const db = readDb()
  const i = (db.calendar_items ?? []).filter(x => x.content_id === contentId && x.slot === 'post' && x.job).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (!i) return ''
  if (i.job === 'invite' && i.job_event) {
    if (i.branch_id === 'joyful_media') return `THIS SLOT'S JOB: INVITE. It is one of Cap's invite posts for The Reset on ${fmt(i.job_event)} at 8 PM Central. Write the strongest hook on the calendar and the most compelling copy: the promise is The Reset's why, in her words: a guided experience to quiet the noise, reconnect with yourself, and remember who you are beneath who you've learned to be. Her words from the Well first. The ONE call to action: register for The Reset on Luma (link in bio). Name no price.`
    return `THIS SLOT'S JOB: INVITE. It points at the AI Mom episode landing ${fmt(i.job_event)}. Strongest hook you have; the ONE call to action: listen to the new episode. Podcast only, never the Reset.`
  }
  return `THIS SLOT'S JOB: VALUE (story, teaching or humor). No hard sell: do not invite to the Reset or ask for a purchase here. Keep the one call to action soft (save, share, follow, comment).`
}

export const RESET_CTA = (date: string) => `Save your seat for The Reset, ${fmt(date)} at 8 PM Central: a guided experience to quiet the noise, reconnect with yourself, and remember who you are beneath who you've learned to be. Register on Luma (link in bio).`
export const EPISODE_CTA = (date: string) => `New AI Mom episode out ${fmt(date)}. Listen wherever you get your podcasts.`
const RESET_LINE = /\bluma\b|save your seat|register for the reset|join (me|us) (at|for) the reset/i

/** The backstop for Part D: an invite slot's captions carry the campaign CTA; a value slot's don't.
 *  Captions Mandi wrote, posted ones and her own cards are never touched. Returns true when it changed one. */
export function enforceSlotCta(contentId: number): boolean {
  const db = readDb()
  const c = db.content.find(x => x.id === contentId); if (!c || isHers(c)) return false
  const i = (db.calendar_items ?? []).filter(x => x.content_id === contentId && x.slot === 'post' && x.job).sort((a, b) => a.date.localeCompare(b.date))[0]
  if (!i) return false
  let changed = false
  for (const pp of c.platform_posts ?? []) {
    if (pp.status === 'posted' || pp.written_by === 'mandi' || !pp.caption.trim()) continue
    let cap = pp.caption
    if (i.job === 'invite' && i.job_event) {
      if (i.branch_id === 'joyful_media' && !/\bluma\b/i.test(cap)) cap = `${cap.trimEnd()}\n\n${RESET_CTA(i.job_event)}`
      if (i.branch_id === 'wfh' && !/episode/i.test(cap)) cap = `${cap.trimEnd()}\n\n${EPISODE_CTA(i.job_event)}`
    } else if (i.job === 'value' && i.branch_id === 'joyful_media') {
      cap = cap.split('\n').filter(l => !RESET_LINE.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    }
    if (cap !== pp.caption) { pp.caption = cap; pp.updated_at = nowIso(); changed = true }
  }
  if (changed) { c.updated_at = nowIso(); writeDb(db) }
  return changed
}

// ── Part C · Cap 6: steer the week ─────────────────────────────────────────────
export type SteerAccount = { account_id: string; handle: string; branch: BranchId; before: number; after: number; invite_share: number; lean_days: string[]; why: string; skipped?: string }

function lessonFor(db: Db, branch: BranchId): CapDirection | null {
  return (db.cap_directions ?? []).filter(d => d.active && d.branch === branch && d.from_handoff.startsWith('lesson:')).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
}

/** Cap's read of the week for every account, and the plan changes that follow. Mutates db. */
export async function steerWeek(db: Db, today = todayCT()): Promise<{ accounts: SteerAccount[]; trimmed: string[]; retagged: number; summary: string }> {
  const { baseChannels, sizeChannels, capacityFactor, applyChannels } = await import('./plan')
  const { formatMinutes } = await import('./capacity')
  syncEventGoals(db, today)
  const ws = mondayOf(today), we = addDays(ws, 6)
  const frame = weekFrame(db, today)
  const outDays = new Set(frame?.out_days ?? [])
  const openDays = Array.from({ length: 7 }, (_, k) => addDays(ws, k)).filter(d => d >= today && !outDays.has(d))
  const dayShare = Math.max(1, openDays.length) / Math.max(1, daysBetween(today, we) + 1)
  const goals = liveGoals(db, today)
  const accts = (db.brand_accounts ?? []).filter(a => a.status === 'active' && !a.mirrors_account_id)
  const { factor } = capacityFactor(accts.map(a => ({ id: a.id, handle: a.handle })))
  const lightF = frame?.light_week ? 0.6 : 1
  const out: SteerAccount[] = []

  for (const branch of ['joyful_media', 'wfh'] as BranchId[]) {
    const metric = branch === 'joyful_media' ? 'reset_seats' : 'podcast_listeners'
    // The goal that matters this week: the next event within 14 days (or the one just passed for a podcast episode).
    const g = goals.find(x => x.metric === metric && x.event_date && x.event_date >= today && daysBetween(today, x.event_date) <= 14 && !x.result)
    const lesson = lessonFor(db, branch)
    for (const p of (db.plans ?? []).filter(x => x.level === 'weekly' && x.status === 'approved' && x.weekly && x.branch_id === branch)) {
      const w = p.weekly!
      const a = accts.find(x => x.id === w.account_id); if (!a) continue
      if (out.some(x => x.account_id === a.id)) continue   // one plan per account (newest first below)
      const newest = (db.plans ?? []).filter(x => x.level === 'weekly' && x.status === 'approved' && x.weekly?.account_id === a.id).sort((x, y) => y.updated_at.localeCompare(x.updated_at))[0]
      if (newest.id !== p.id) continue
      if (w.mandi_override_week === ws) { out.push({ account_id: a.id, handle: w.handle, branch, before: w.posts_per_week, after: w.posts_per_week, invite_share: w.invite_share ?? 0, lean_days: w.lean_days ?? [], why: w.why ?? '', skipped: 'You changed this week by hand, so Cap leaves it as you set it.' }); continue }
      const before = w.posts_per_week
      // Counts: her hours (A4 factor), a light week, days she's out. Never more filming than the old counts.
      const f = Math.min(1, (factor ?? 1) * lightF * dayShare)
      let channels = sizeChannels(a.id, baseChannels(a), f < 0.999 ? f : (factor ?? null))
      // A light week leans on what's on hand: unfilmed formats (carousels, quotes) keep their count; filmed ones shrink further.
      if (frame?.light_week) channels = channels.map(c => formatMinutes(c.format) ? { ...c, per_week: Math.max(1, Math.floor(c.per_week * 0.8)) } : c)
      // The invite share: where the goal stands decides it.
      let share = 0
      const daysLeft = g ? daysBetween(today, g.event_date!) : null
      if (g && daysLeft != null && daysLeft <= 7) share = g.pace === 'behind' ? 0.6 : g.pace === 'ahead' ? 0.25 : 1 / 3
      else if (g) share = g.pace === 'behind' ? 0.4 : 0.2
      const lateLean = lesson && /last 48|last two days|late|closer/i.test(lesson.text) ? 2 : LATE_DAYS
      const lean = g ? openDays.filter(d => d <= g.event_date! && daysBetween(d, g.event_date!) <= lateLean).slice(-lateLean) : []
      const total = channels.reduce((n, c) => n + c.per_week, 0)
      const invites = Math.round(share * total)
      const goalBit = g
        ? `${eventLabel(metric, g.event_date!)}: ${g.count ?? '?'} of ${g.target} ${unit(metric, g.target)}, ${daysLeft} day${daysLeft === 1 ? '' : 's'} left, ${g.pace === 'unknown' ? 'no count yet' : g.pace === 'on_track' ? 'on track' : g.pace}${g.pace === 'behind' && g.expected_by_now != null ? ` (about ${g.expected_by_now} by now, short ${Math.max(0, g.expected_by_now - (g.count ?? 0))})` : ''}.`
        : branch === 'joyful_media' ? 'No Reset in the next two weeks.' : 'No episode in the next two weeks.'
      const mixBit = invites ? `So ${invites} of ${total} ${w.handle} posts invite${lean.length ? `, mostly ${lean.map(wd).join('–')}` : ''}.` : `${total} posts, all value (story, teaching, humor); no invites this week.`
      const frameBit = [frame?.light_week ? 'Light week: fewer filmed posts, footage you have goes first.' : '', outDays.size ? `Nothing on ${[...outDays].map(wd).join(', ')} (you're out).` : '', total < before ? `Down from ${before} to fit your ${frame?.hours ?? '?'} h.` : ''].filter(Boolean).join(' ')
      const lessonBit = lesson ? ` Last time: ${lesson.text}` : ''
      const why = `${goalBit} ${mixBit} ${frameBit}${lessonBit}`.replace(/\s+/g, ' ').trim()
      applyChannels(p, channels)
      w.invite_share = Math.round(share * 100) / 100; w.lean_days = lean; w.why = why; w.steered_at = nowIso(); w.steer_week = ws
      w.campaign_balance = branch === 'wfh'
        ? `${invites} of ${total} posts point to the episode; the rest is value. Podcast only. No Reset invites, no Joyful Media offers, no WFH services.`
        : `${invites} of ${total} posts invite to the Reset; the rest is value and story. Never the podcast.`
      p.updated_at = nowIso()
      out.push({ account_id: a.id, handle: w.handle, branch, before, after: total, invite_share: w.invite_share, lean_days: lean, why })
    }
  }

  // Lighter week: Cap takes his own EMPTY slots off this week beyond the new counts. Her posts never (guardHers).
  const trimmed: string[] = []
  const content = new Map(db.content.map(c => [c.id, c]))
  for (const s of out.filter(x => !x.skipped)) {
    const items = (db.calendar_items ?? []).filter(i => i.account_id === s.account_id && i.slot === 'post' && i.date >= today && i.date <= we)
    let over = items.length - Math.ceil(s.after * dayShare)
    const blanks = items.filter(i => { const c = content.get(i.content_id); return c && c.river_source === 'cap-plan' && !c.script && !c.media_url && !(c.media_urls ?? []).length && (c.status === 'idea' || c.status === 'in_progress') })
      .sort((a, b) => (outDays.has(b.date) ? 1 : 0) - (outDays.has(a.date) ? 1 : 0) || b.date.localeCompare(a.date))
    for (const i of blanks) {
      if (over <= 0 && !outDays.has(i.date)) break
      if (!guardHers(i.content_id, 'drop', 'cap', db).ok) continue
      db.calendar_items = db.calendar_items!.filter(x => x.id !== i.id)
      const c = content.get(i.content_id)!; c.status = 'archived'; c.notes = `${c.notes ?? ''}\nCap took this empty slot off ${i.date} (${outDays.has(i.date) ? 'you’re out that day' : 'a lighter week'}).`.trim()
      trimmed.push(`${s.handle} ${i.date}`); over--
    }
  }
  // Her posts on a day she's out move to the next open day (never dropped).
  const { nextOpenDay } = await import('./herPosts')
  for (const i of (db.calendar_items ?? []).filter(x => outDays.has(x.date) && x.slot === 'post')) {
    const d = nextOpenDay(db, addDays(i.date, 1)); if (d === i.date) continue
    i.bumped_from ??= i.date; i.date = d; trimmed.push(`moved ${i.content_id} → ${d}`)
  }
  const retagged = assignJobs(db, today, addDays(today, 13))
  const summary = campaignSummary(db, out, today)
  return { accounts: out, trimmed, retagged: retagged.length, summary }
}

function campaignSummary(db: Db, accounts: SteerAccount[], today: string): string {
  return (['joyful_media', 'wfh'] as BranchId[]).map(b => {
    const mine = accounts.filter(a => a.branch === b && !a.skipped)
    if (!mine.length) return ''
    const lead = mine.slice().sort((x, y) => y.after - x.after)[0]
    return `${b === 'wfh' ? 'WFH' : 'Joyful Media'}: ${lead.why}`
  }).filter(Boolean).join(' · ')
}

/** The cap_steer runner (agentRun.ts). Output consumers: the weekly plans (generateCalendar reads the counts
 *  and invite_share), the calendar jobs (Ed, the writers and enforceSlotCta read them) and the report card. */
export async function runCapSteer(h: Handoff): Promise<void> {
  startAttempt(h.id)
  const db = readDb()
  const today = todayCT()
  let r: Awaited<ReturnType<typeof steerWeek>>
  try { r = await steerWeek(db, today) } catch (e) { failHandoff(h.id, `Cap couldn’t steer the week: ${e instanceof Error ? e.message : String(e)}`); return }
  writeDb(db)
  // Captions already written follow their slot's new job (no model call).
  const ids = [...new Set((readDb().calendar_items ?? []).filter(i => i.date >= today && i.date <= addDays(today, 13)).map(i => i.content_id))]
  let fixed = 0
  for (const id of ids) if (enforceSlotCta(id)) fixed++
  for (const a of r.accounts.filter(x => !x.skipped)) logActivity({ type: 'plan', icon: '🧭', source: 'cap', account_id: a.account_id, title: `Cap steered ${a.handle}'s week: ${a.after} posts, ${Math.round(a.invite_share * 100)}% invite`, detail: `${a.why} Live now; change it in Plan and it sticks for this week.` })
  if (!r.accounts.length) { completeHandoff(h.id, 'cap', 'No approved weekly plans to steer yet (approve the monthly direction first).', [], null); return }
  completeHandoff(h.id, 'cap', `Steered ${r.accounts.filter(a => !a.skipped).length} account${r.accounts.length === 1 ? '' : 's'}. ${r.summary}${r.trimmed.length ? ` Took ${r.trimmed.length} empty slot${r.trimmed.length === 1 ? '' : 's'} off or moved them.` : ''} ${r.retagged} post${r.retagged === 1 ? '' : 's'} got a new job${fixed ? `, ${fixed} caption${fixed === 1 ? '' : 's'} matched to it` : ''}.`.trim(), [], null)
}

/** Open (and run) a steer. reason = why now ("Monday", "a goal flipped to behind", "Mandi asked"). */
export async function steerNow(reason: string): Promise<Handoff> {
  const h = openHandoff({ kind: 'cap_steer', from: 'cap', to: 'cap', what: `Steer the week toward the goals (${reason}).`, note: JSON.stringify({ reason }) })
  const { runHandoff } = await import('./agentRun')
  await runHandoff(h.id)
  return h
}

// ── Part F · close the loop ────────────────────────────────────────────────────
/** The day after an event, once its number is in: record the result, the mix that ran, and ONE lesson line in
 *  Cap's direction book (the next steer reads it). Retires the goal and raises the next stepping stone. */
export function closeEvent(goalId: number, today = todayCT()): string | null {
  const db = readDb()
  const g = (db.goals ?? []).find(x => x.id === goalId)
  if (!g || !g.event_date || g.result || g.event_date >= today) return null
  const s = scoreGoal(db, g, today)
  if (s.count == null) return null
  const branch = (g.branch_id ?? branchOfMetric(g.metric)) as BranchId
  // The mix: the week before the event (the week after, for an episode).
  const [from, to] = g.metric === 'podcast_listeners' ? [g.event_date, addDays(g.event_date, 3)] : [addDays(g.event_date, -7), addDays(g.event_date, -1)]
  const items = (db.calendar_items ?? []).filter(i => i.slot === 'post' && i.branch_id === branch && i.date >= from && i.date <= to)
  const invites = items.filter(i => i.job === 'invite')
  const late = invites.filter(i => daysBetween(i.date, g.event_date!) <= LATE_DAYS)
  const byAcct: Record<string, number> = {}
  for (const i of items) byAcct[i.account_id ?? '-'] = (byAcct[i.account_id ?? '-'] ?? 0) + 1
  const plans = (db.plans ?? []).filter(p => p.level === 'weekly' && p.branch_id === branch && p.weekly?.steer_week === mondayOf(addDays(g.event_date!, -1)))
  const share = plans.length ? Math.round(plans.reduce((n, p) => n + (p.weekly!.invite_share ?? 0), 0) / plans.length * 100) / 100 : null
  const target = s.target, hit = s.count >= target
  const name = eventName(g)
  const lateShare = invites.length ? Math.round(late.length / invites.length * 100) : 0
  const lesson = hit
    ? `${name}: ${s.count} of ${target} ${unit(g.metric, target)}, hit, with ${invites.length} invite posts (${lateShare}% in the last ${LATE_DAYS} days). Keep that timing and raise the bar.`
    : invites.length === 0
      ? `${name}: ${s.count} of ${target}, missed by ${target - s.count}, and no post on the calendar invited. Next time invite earlier and more often.`
      : `${name}: ${s.count} of ${target}, missed by ${target - s.count}, with ${invites.length} invite posts (${lateShare}% in the last ${LATE_DAYS} days). Next time start invites earlier in the week and give them the strongest hooks.`
  g.result = { value: s.count, target, hit, source: s.count_source ?? 'her number', at: nowIso(), mix: { invite_share: share, posts: items.length, invites: invites.length, late_invites: late.length, by_account: byAcct }, lesson }
  g.active = false; g.updated_at = nowIso()
  // One lesson line per event in Cap's book; the older lesson for this branch steps aside.
  db.cap_directions ??= []
  for (const d of db.cap_directions) if (d.active && d.branch === branch && d.from_handoff.startsWith('lesson:')) d.active = false
  db.cap_directions.push({ id: `dir_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text: lesson, account_id: null, branch, until: null, from_handoff: `lesson:${g.id}`, created_at: nowIso(), active: true })
  // The next event's stepping stone moves with the result (unless she set it herself).
  const next = (db.goals ?? []).filter(x => x.metric === g.metric && x.event_date && x.event_date > g.event_date! && x.active && x.target_by !== 'mandi').sort((a, b) => a.event_date!.localeCompare(b.event_date!))[0]
  if (next) { next.target = steppingStone(db, g.metric as 'reset_seats' | 'podcast_listeners', next.event_date!); next.updated_at = nowIso() }
  writeDb(db)
  logActivity({ type: 'plan', icon: hit ? '🎯' : '📉', source: 'cap', title: `${name}: ${s.count} of ${target} ${unit(g.metric, target)} (${hit ? 'hit' : 'missed'})`, detail: `Cap’s lesson: ${lesson}${next ? ` Next target: ${next.target}.` : ''}` })
  return lesson
}

/** The daily check (cron): goals from the plan dates, close finished events, and re-steer on Monday or
 *  when a goal flips to behind with a week or less left. */
export async function dailyCampaignCheck(today = todayCT(), opts: { forceWeekly?: boolean } = {}): Promise<{ made: string[]; closed: string[]; steered: string | null }> {
  const db = readDb()
  const made = syncEventGoals(db, today)
  const flips: string[] = []
  for (const g of db.goals ?? []) {
    if (!g.active || !g.event_date || g.result) continue
    const s = scoreGoal(db, g, today)
    if (s.pace === 'behind' && g.last_pace !== 'behind' && (s.days_left ?? 99) >= 0 && (s.days_left ?? 99) <= 7) flips.push(s.line)
    g.last_pace = s.pace
  }
  writeDb(db)
  const closed: string[] = []
  for (const g of readDb().goals ?? []) if (g.active && g.event_date && g.event_date < today && !g.result) { const l = closeEvent(g.id, today); if (l) closed.push(l) }
  const monday = new Date(toMs(today)).getUTCDay() === 1
  let steered: string | null = null
  if (monday || opts.forceWeekly) steered = (await steerNow('Monday: the weekly read')).id
  else if (flips.length) steered = (await steerNow(`a goal fell behind: ${flips[0]}`)).id
  else if (closed.length) steered = (await steerNow('a result came in')).id
  return { made, closed, steered }
}

// ── Part E · the weekly report (one card per branch) ──────────────────────────
export type CampaignReport = {
  frame: ReturnType<typeof weekFrame>; frame_line: string
  branches: { branch: BranchId; name: string; lines: string[]; accounts: { account_id: string; handle: string; posts: number; invite_share: number; lean_days: string[]; why: string | null; overridden: boolean; plan_id: string }[]; lesson: string | null; plan_note: string | null }[]
  goals: GoalScore[]; asks: HerAsk[]; growth: string; resets_paused_until: string | null; reset_push_from: string | null
}

/** Dec 29: why a branch shows no goal. A draft waiting for her, or a month that ended, is not "no event". */
function planNote(db: Db, b: BranchId, today: string): string | null {
  const all = (db.plans ?? []).filter(p => p.level === 'monthly' && p.branch_id === b && p.monthly)
  const draft = all.filter(p => p.status === 'proposed' && p.period_end >= today).pop()
  if (draft) {
    const next = draft.monthly!.dates.find(d => d.date >= today)
    return `${next ? `Next: ${eventLabel(b === 'wfh' ? 'podcast_listeners' : 'reset_seats', next.date)}. ` : ''}Cap’s plan for ${fmt(draft.period_start)} to ${fmt(draft.period_end)} is waiting for your yes in Approve.`
  }
  const approved = all.filter(p => p.status === 'approved')
  if (approved.some(p => p.period_end >= today)) return null
  const end = approved.map(p => p.period_end).sort().pop()
  return end ? `Cap’s plan ended ${fmt(end)}. Ask him for the next one in Plan.` : null
}

export function getCampaignReport(today = todayCT()): CampaignReport {
  const db = readDb()
  syncEventGoals(db, today)   // read-side: never written here
  const ws = mondayOf(today)
  const goals = liveGoals(db, today)
  const recent = (db.goals ?? []).filter(g => g.result && g.event_date && g.event_date >= addDays(today, -21)).map(g => scoreGoal(db, g, today))
  const branches = (['joyful_media', 'wfh'] as BranchId[]).map(b => {
    const plans = (db.plans ?? []).filter(p => p.level === 'weekly' && p.status === 'approved' && p.weekly && p.branch_id === b)
    const latest = new Map<string, Plan>()
    for (const p of plans.sort((x, y) => x.updated_at.localeCompare(y.updated_at))) latest.set(p.weekly!.account_id, p)
    const accounts = [...latest.values()].map(p => ({ account_id: p.weekly!.account_id, handle: p.weekly!.handle, posts: p.weekly!.posts_per_week, invite_share: p.weekly!.invite_share ?? 0, lean_days: p.weekly!.lean_days ?? [], why: p.weekly!.steer_week === ws ? p.weekly!.why ?? null : null, overridden: p.weekly!.mandi_override_week === ws, plan_id: p.id }))
    const g = goals.filter(x => x.branch === b)
    const lead = accounts.filter(a => a.invite_share > 0).sort((x, y) => y.posts - x.posts)[0]
    const lines = [
      ...g.map(x => x.line),
      ...recent.filter(x => x.branch === b).map(x => x.line),
      lead ? `This week ${Math.round(lead.invite_share * lead.posts)} of ${lead.posts} ${lead.handle} posts invite${lead.lean_days.length ? `, mostly ${lead.lean_days.map(wd).join('–')}` : ''}.` : (g.length ? 'No invites this week; Cap steers on Monday or when a goal falls behind.' : ''),
    ].filter(Boolean)
    const l = lessonFor(db, b)
    return { branch: b, name: b === 'wfh' ? 'WFH · AI Mom podcast' : 'Joyful Media · The Reset', lines, accounts, lesson: l?.text ?? null, plan_note: g.length ? null : planNote(db, b, today) }
  })
  const lastPod = (db.goals ?? []).filter(g => g.metric === 'podcast_listeners' && g.result).sort((a, b) => b.event_date!.localeCompare(a.event_date!))[0]
  const frame = weekFrame(db, today)
  return { frame, frame_line: frameLine(frame), branches, goals, asks: herAsks(db, today), growth: growthCurveLine(lastPod?.result?.value ?? PODCAST_BASELINE),
    resets_paused_until: { ...DEFAULT_PLAN_CONFIG, ...(db.plan_config ?? {}) }.resets_paused_until ?? null, reset_push_from: { ...DEFAULT_PLAN_CONFIG, ...(db.plan_config ?? {}) }.reset_push_from ?? null }
}

/** Mandi's one click: use the starting counts this week and keep Cap's hands off it until next Monday. */
export async function overrideWeek(planId: string, today = todayCT()): Promise<Plan | null> {
  const { baseChannels, sizeChannels, applyChannels } = await import('./plan')
  const db = readDb()
  const p = (db.plans ?? []).find(x => x.id === planId && x.weekly); if (!p) return null
  const a = (db.brand_accounts ?? []).find(x => x.id === p.weekly!.account_id); if (!a) return null
  applyChannels(p, sizeChannels(a.id, baseChannels(a), null))
  p.weekly!.mandi_override_week = mondayOf(today); p.weekly!.invite_share = branchOfAccount(a) === 'wfh' ? 0 : 1 / 3
  p.weekly!.why = 'You set this week back to the starting counts. Cap leaves it alone until next Monday.'
  p.updated_at = nowIso()
  assignJobs(db, today, addDays(today, 13))
  writeDb(db); return p
}

export type { ContentPiece }
