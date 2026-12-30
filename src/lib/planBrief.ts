// Dec 29 (Mandi: "I don't get what I'm approving"): what a monthly plan actually says. Built fresh from
// live data every time it's read (goals, the calendar, each account's week, her films and approvals), so it
// is never out of date and an already-drafted plan gets it too. No model calls. Gaps are said out loud.
// Mandi reads it on the plan card; Cap reads the same thing through monthFocus() and briefText().
import { readDb, DEFAULT_PLAN_CONFIG, type Db, type Plan, type BranchId } from './db'
import { addDays, resetPaused } from './plan'
import { steppingStone, mondayOf, todayCT, PODCAST_BASELINE, NORTH_STAR } from './capCampaign'
import { filmMinutes } from './capacity'
import { momentsFor } from './seasons'
import { scoreResults } from './results'
import { spendStatus } from './spendCap'
import { calendarMoments, connectedCalendars } from './gcal'
import { stageOf, STAGES, type Stage } from './stage'

export type BriefPost = { id: number; title: string; handle: string; date: string; stage: Stage; invite: boolean }
export type BriefEvent = { date: string; kind: 'reset' | 'podcast'; label: string; target: number; unit: string; days_left: number; on_calendar: boolean }
export type BriefWeek = { from: string; to: string; title: string; focus: string; ask: string; event: BriefEvent | null; stages: Record<Stage, number>; total: number; posts: BriefPost[]; now: boolean }
/** A date worth planning around: hers (a trip, an event), a holiday, or a release she added. */
export type PlanMoment = { id: number | null; date: string; end: string; name: string; kind: 'away' | 'mine' | 'holiday' | 'release'; time?: string | null; end_time?: string | null; minutes?: number; gkey?: string }
export type PlanBrief = {
  moments: PlanMoment[]; small_events: number; backup: string[]; behind: string[]
  plan_id: string; branch: BranchId; name: string; from: string; to: string; status: string
  headline: string; idea: string
  events: BriefEvent[]; weeks: BriefWeek[]
  accounts: { id: string; handle: string; platform: string; per_week: number }[]; per_week: number
  offers: { name: string; price: string; when: string }[]
  you: string[]; cap: string[]; gaps: string[]; not_doing: string[]
}

const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const between = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86400000)
const fmt = (d: string) => new Date(ms(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const wday = (d: string) => new Date(ms(d)).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
const hours = (m: number) => m < 60 ? `${m} minutes` : `${Math.round(m / 30) / 2} hour${Math.round(m / 30) / 2 === 1 ? '' : 's'}`

export function momentsBetween(from: string, to: string, db: Db = readDb()): PlanMoment[] {
  const hers: PlanMoment[] = (db.events ?? []).filter(e => e.date <= to && (e.end_date || e.date) >= from).map(e => ({ id: e.id, date: e.date, end: e.end_date || e.date, name: e.title,
    kind: e.away ? 'away' : e.kind === 'holiday' ? 'holiday' : e.kind === 'personal' || e.kind === 'other' ? 'mine' : 'release' }))
  // Dec 29: plus her connected Google Calendars. The Reset itself, if she keeps it there, is already on the plan.
  const resetDays = new Set((db.plans ?? []).filter(p => p.level === 'monthly' && p.branch_id === 'joyful_media' && p.status !== 'superseded').flatMap(p => (p.monthly?.dates ?? []).map(d => d.date)))
  const holidays = new Set(momentsFor(Number(from.slice(0, 4))).concat(momentsFor(Number(to.slice(0, 4)))).map(m => m.name.toLowerCase().replace(/[’']/g, '')))
  const google: PlanMoment[] = calendarMoments(from, to)
    .filter(o => !(resetDays.has(o.date) && /\breset\b/i.test(o.title)) && !(o.time === null && holidays.has(o.title.toLowerCase().replace(/[’']/g, ''))))
    .map(o => ({ id: null, gkey: o.key, date: o.date, end: o.end, name: o.title, kind: o.kind, time: o.time, end_time: o.end_time, minutes: o.minutes }))
  const y = [...new Set([from.slice(0, 4), to.slice(0, 4)])].map(Number)
  const days: PlanMoment[] = y.flatMap(momentsFor).filter(m => m.kind === 'holiday' && m.date >= from && m.date <= to && !hers.some(h => h.name.toLowerCase() === m.name.toLowerCase()))
    .map(m => ({ id: null, date: m.date, end: m.date, name: m.name, kind: 'holiday' }))
  return [...hers, ...google, ...days].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
}

/** Instagram's export writes 10/22/2026; everything else in RISE writes 2026-10-22. */
export const isoDay = (d?: string | null) => { const m = String(d ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : String(d ?? '').slice(0, 10) }

/** Her best post of the last 90 days on these accounts, against that account's own typical post. */
function bestLately(accountIds: string[], today: string): { words: string; times: number; handle: string } | null {
  const since = addDays(today, -90)
  const words = (r: { onscreen_text: string; her_read?: { onscreen?: string } | null }) => (r.her_read?.onscreen || r.onscreen_text || '').trim().split('\n')[0].replace(/\s+/g, ' ').trim()
  const top = accountIds.flatMap(id => scoreResults(id)).filter(r => r.verdict !== 'reupload' && isoDay(r.posted_at) >= since && words(r) && r.views_vs_median >= 1.5 && r.ig_views >= 100).sort((a, b) => b.views_vs_median - a.views_vs_median)[0]
  return top ? { words: words(top).length > 90 ? `${words(top).slice(0, 88).trim()}…` : words(top), times: Math.round(top.views_vs_median * 10) / 10, handle: top.account_id } : null
}

/** The plan's weeks, Monday to Sunday, clipped to the plan. A one- or two-day tail joins the week before it. */
export function planWeeks(from: string, to: string): [string, string][] {
  const out: [string, string][] = []
  for (let a = from; a <= to;) { const sun = addDays(mondayOf(a), 6); const b = sun < to ? sun : to; out.push([a, b]); a = addDays(b, 1) }
  if (out.length > 1) { const [a, b] = out[out.length - 1]; if (between(a, b) < 2) { out.pop(); out[out.length - 1][1] = b } }
  return out
}

/** What one week is for. Joyful Media walks Recognition → Belonging → Connection → Ritual around each Reset. */
function weekFocus(branch: BranchId, a: string, b: string, dates: string[], pushFrom: string | null): { title: string; focus: string; ask: string } {
  const here = dates.find(d => d >= a && d <= b)
  const next = dates.find(d => d > b)
  const had = [...dates].reverse().find(d => d < a)
  if (branch === 'wfh') {
    if (here) return { title: 'New episode', focus: `The episode lands ${wday(here)}, ${fmt(here)}. Posts pull its strongest lines and moments.`, ask: 'Listen to the new episode' }
    return { title: 'Keep them listening', focus: `Clips and lines from episodes already out${next ? `, while you get the ${fmt(next)} episode recorded` : ''}.`, ask: 'Listen, follow or share' }
  }
  if (here && had) return { title: 'Fill the next Reset', focus: `Invite new women, and bring the ${fmt(had)} guests back. Posts are about belonging: being with people without disappearing.`, ask: `Save a seat for ${fmt(here)}` }
  if (here) return { title: 'Fill the Reset', focus: 'Posts are about belonging: she is surrounded by people and still feels alone. The Reset is where that changes.', ask: `Save a seat for ${fmt(here)}` }
  if (had) return { title: 'Bring them back', focus: `Thank the ${fmt(had)} guests and show what connection looked like. Coming back becomes the ritual.`, ask: next ? `Come back ${fmt(next)} ($25 for returning guests)` : 'Follow, save or share' }
  const push = pushFrom && pushFrom <= b && next ? ` One invite a day starts ${fmt(pushFrom < a ? a : pushFrom)}.` : ''
  return { title: 'Help her recognize herself', focus: `Inner child skits and stories that make her say “that’s me.”${push}`, ask: push ? `Follow or share, then save a seat for ${fmt(next!)}` : 'Follow, save or share' }
}

/** A monthly plan, spelled out. */
export function planBrief(p: Plan, db: Db = readDb(), today = todayCT()): PlanBrief | null {
  if (p.level !== 'monthly' || !p.monthly) return null
  const joyful = p.branch_id === 'joyful_media'
  const cfg = { ...DEFAULT_PLAN_CONFIG, ...(db.plan_config ?? {}) }
  const from = p.period_start, to = p.period_end
  const metric = joyful ? 'reset_seats' as const : 'podcast_listeners' as const
  const dates = p.monthly.dates.map(d => d.date).filter(d => !joyful || !resetPaused(cfg, d)).sort()
  const acct = new Map((db.brand_accounts ?? []).map(a => [a.id, a]))
  const card = new Map(db.content.map(c => [c.id, c]))
  const GONE = new Set(['archived', 'declined', 'trash', 'deleted'])
  const cal = (db.calendar_items ?? []).filter(i => i.branch_id === p.branch_id && i.date >= from && i.date <= to)
  const events: BriefEvent[] = dates.map(d => {
    const g = (db.goals ?? []).find(x => x.metric === metric && x.event_date === d)
    return { date: d, kind: joyful ? 'reset' : 'podcast', label: joyful ? 'The Reset' : 'AI Mom episode', target: Number(g?.target) || steppingStone(db, metric, d), unit: joyful ? 'paying seats' : 'listeners', days_left: between(today, d), on_calendar: cal.some(i => i.slot !== 'post' && i.date === d) }
  })
  const seen = new Set<number>()
  const posts: (BriefPost & { minutes: number })[] = cal.filter(i => i.slot === 'post').sort((a, b) => a.date.localeCompare(b.date)).flatMap(i => {
    const c = card.get(i.content_id); if (!c || GONE.has(c.status) || seen.has(c.id)) return []
    seen.add(c.id)
    const a = acct.get(i.account_id ?? '')
    return [{ id: c.id, title: c.title, handle: a?.handle || i.account_id || '', date: i.date, stage: stageOf(c, a), invite: i.job === 'invite' || (c.tags ?? []).includes('reset-promo'), minutes: filmMinutes(c) }]
  })
  const pushFrom = joyful ? cfg.reset_push_from ?? null : null
  const weeks: BriefWeek[] = planWeeks(from, to).map(([a, b]) => {
    const mine = posts.filter(x => x.date >= a && x.date <= b)
    const stages = Object.fromEntries(STAGES.map(k => [k, mine.filter(x => x.stage === k).length])) as Record<Stage, number>
    return { from: a, to: b, ...weekFocus(p.branch_id, a, b, dates, pushFrom), event: events.find(e => e.date >= a && e.date <= b) ?? null, stages, total: mine.length, now: today >= a && today <= b,
      posts: mine.map(({ id, title, handle, date, stage, invite }) => ({ id, title, handle, date, stage, invite })) }
  })

  // Each account's live week (the newest approved one).
  const latest = new Map<string, Plan>()
  for (const w of (db.plans ?? []).filter(x => x.level === 'weekly' && x.status === 'approved' && x.weekly && x.branch_id === p.branch_id).sort((x, y) => x.updated_at.localeCompare(y.updated_at))) latest.set(w.weekly!.account_id, w)
  const accounts = [...latest.values()].map(w => ({ id: w.weekly!.account_id, handle: w.weekly!.handle, platform: acct.get(w.weekly!.account_id)?.platform ?? '', per_week: w.weekly!.posts_per_week })).sort((x, y) => y.per_week - x.per_week)

  const ahead = posts.filter(x => x.date >= today)
  const film = ahead.filter(x => x.stage === 'film'), yes = ahead.filter(x => x.stage === 'yes'), write = ahead.filter(x => x.stage === 'write')
  const next = events.find(e => e.days_left >= 0)
  const you: string[] = []
  if (events.length) you.push(joyful ? `Host the Reset ${list(events.map(e => fmt(e.date)))}, 8 PM Central` : `Record the episodes for ${list(events.map(e => fmt(e.date)))}`)
  if (film.length) you.push(`Film or make ${s(film.length, 'approved post')} (about ${hours(film.reduce((n, x) => n + x.minutes, 0))})`)
  if (yes.length) you.push(`Say yes or no to ${s(yes.length, 'written post')}`)
  if (joyful && next) you.push(`Tell Her your Luma seat count the week of ${fmt(next.date)}`)

  const cap = [
    joyful ? `Track paying seats against the goal for each Reset` : 'Track listeners against the goal for each episode',
    'Adjust each account’s week every Monday to point at the next date',
    write.length ? `Get ${s(write.length, 'open post')} written with Ed` : 'Keep the calendar’s open slots written with Ed',
    'Draft the next month a week before this one ends',
  ]

  const gaps: string[] = []
  if (joyful && next) {
    const start = [today, pushFrom && pushFrom > addDays(next.date, -7) ? pushFrom : pushFrom ?? addDays(next.date, -7)].sort().pop()!
    const days = Array.from({ length: Math.max(0, between(start, next.date) + 1) }, (_, k) => addDays(start, k))
    const ok = (d: string) => posts.some(x => x.date === d && x.invite && !['write', 'yes'].includes(x.stage))
    const missing = days.filter(d => !ok(d))
    if (missing.length) gaps.push(`${days.length - missing.length} of ${days.length} daily invites for the ${fmt(next.date)} Reset are approved. Still open: ${missing.length > 2 && between(missing[0], missing[missing.length - 1]) === missing.length - 1 ? `${fmt(missing[0])} to ${fmt(missing[missing.length - 1])}` : list(missing.map(fmt))}.`)
  }
  if (!joyful) for (const e of events.filter(x => x.days_left >= 0)) {
    // An episode record within a few days of the date counts as this one.
    const ep = (db.podcast_episodes ?? []).find(x => Math.abs(between(x.date, e.date)) <= 3)
    if (!ep) gaps.push(`No topic or recording saved for the ${fmt(e.date)} episode.`)
    else if (ep.status === 'planned' || ep.status === 'scripted') gaps.push(`The ${fmt(e.date)} episode (“${ep.title}”) isn’t recorded yet.`)
  }
  // The card lists what can change the plan: time away, all-day things, long ones, and anything on an event day.
  const everything = momentsBetween(from, to, db)
  const moments = everything.filter(m => !m.gkey || m.kind === 'away' || !m.time || (m.minutes ?? 0) >= 240 || dates.includes(m.date))
  if (joyful) for (const e of events.filter(x => x.days_left >= 0)) {
    // The Reset is 8 PM Central; leave half an hour before and an hour and a half after. Never say what the event is.
    const hit = everything.find(m => m.time && m.end_time && m.kind !== 'away' && m.date === e.date && m.time < '21:30' && (m.end > m.date || m.end_time > '19:30'))
    if (hit) gaps.push(`Something on your calendar ${fmt(e.date)} runs into the 8 PM Reset.`)
  }
  for (const m of moments.filter(x => x.kind === 'away' && x.end >= today)) {
    const span = m.end > m.date ? `${fmt(m.date)} to ${fmt(m.end)}` : fmt(m.date)
    const clash = events.filter(e => e.date >= m.date && e.date <= m.end)
    if (clash.length) gaps.push(`You’re away ${span}, and that’s when ${list(clash.map(e => `${e.label} on ${fmt(e.date)}`))} ${clash.length === 1 ? 'is' : 'are'} set.`)
    const left = posts.filter(x => x.date >= m.date && x.date <= m.end && ['write', 'yes', 'film'].includes(x.stage)).length
    if (left) gaps.push(`${s(left, 'post')} during your time away (${span}) ${left === 1 ? 'isn’t' : 'aren’t'} made yet. Finish ${left === 1 ? 'it' : 'them'} before ${fmt(m.date)}.`)
  }
  const off = events.filter(e => e.days_left >= 0 && !e.on_calendar)
  if (off.length) gaps.push(`${list(off.map(e => fmt(e.date)))} ${off.length === 1 ? 'isn’t' : 'aren’t'} on the calendar yet. After you approve, press Fill the calendar in Plan.`)
  const empty = weeks.filter(w => !w.total && w.to >= today)
  if (empty.length) gaps.push(`No posts planned yet for ${list(empty.map(w => `${fmt(w.from)} to ${fmt(w.to)}`))}.`)

  // What the plan is measured against, in her real numbers.
  const best = bestLately(accounts.map(a => a.id), today)
  const hrs = db.week_capacity?.hours ?? null
  const sun = addDays(mondayOf(today), 6)
  const weekFilm = film.filter(x => x.date <= sun).reduce((n, x) => n + x.minutes, 0)
  const behind = [
    best ? `Worked best lately: “${best.words}” got ${best.times} times ${acct.get(best.handle)?.handle || best.handle}’s usual views. Make more like it.` : 'No standout post in the last 90 days of results you’ve imported for these accounts.',
    `Your time: ${hrs == null ? 'you haven’t told Her your hours yet' : `${hrs} hours a week, the last number you gave Her`}. Filming for this plan still due this week: ${weekFilm ? hours(weekFilm) : 'none'}.`,
  ]
  if (connectedCalendars().length) {
    const days = Array.from({ length: between(from, to) + 1 }, (_, k) => addDays(from, k))
    const away = days.filter(d => everything.some(m => m.kind === 'away' && m.date <= d && m.end >= d)).length
    const busy = days.filter(d => !everything.some(m => m.kind === 'away' && m.date <= d && m.end >= d) && everything.filter(m => m.kind === 'mine' && m.time && m.date === d).reduce((n, m) => n + (m.minutes ?? 0), 0) >= 240).length
    behind.push(`Your Google Calendar: ${s(away, 'day')} away and ${s(busy, 'busy day')} during this plan.`)
  }
  try { const sp = spendStatus(); behind.push(`AI budget for all of RISE: $${Math.round(sp.spent)} of $${sp.cap} used this month.`) } catch { /* spending unreadable: leave it off */ }
  const backup = next ? [
    joyful ? 'If seats are behind with a week to go, Cap turns more of that week’s posts into invites.' : 'After each episode, Cap writes down one lesson and uses it on the next one.',
    joyful ? 'If a Reset misses its goal, the next goal stays the same instead of going up.' : 'If an episode misses its goal, the next goal stays the same instead of going up.',
  ] : []

  const first = next ?? events[events.length - 1]
  const headline = !first ? (joyful ? 'No Reset in this plan. Grow the audience for the next one.' : 'No episode in this plan. Keep listeners warm.')
    : joyful ? `Get ${first.target} women into the ${fmt(first.date)} Reset${events.length > 1 && events[events.length - 1] !== first ? `, then bring them back ${fmt(events[events.length - 1].date)}` : ''}.`
    : `Release ${s(events.length, 'episode')}. Reach ${first.target} listeners with the ${fmt(first.date)} one.`
  return {
    plan_id: p.id, branch: p.branch_id, name: joyful ? 'Joyful Media' : 'AI Mom podcast', from, to, status: p.status,
    headline,
    idea: joyful ? 'Every post speaks to one problem: feeling like you don’t belong in your own relationships. She recognizes herself, the Reset invites her in, and coming back becomes the ritual.'
      : `The podcast only. Each episode’s goal is a small step up from about ${PODCAST_BASELINE} listeners, on the way to ${NORTH_STAR.podcast_listeners.toLocaleString('en-US')}.`,
    moments, small_events: everything.length - moments.length, backup, behind,
    events, weeks, accounts, per_week: accounts.reduce((n, a) => n + a.per_week, 0),
    offers: joyful ? [{ name: 'The Reset', price: '$33', when: '$25 for returning guests' }, { name: 'Listen To Your Intuition', price: '$9', when: 'offered after the Reset' }, { name: 'Monthly pass', price: '$44', when: 'only after two Resets' }] : [],
    you, cap, gaps, not_doing: p.monthly.paused,
  }
}

/** Briefs for the plans on screen: waiting for her, or approved and not over. */
export function currentBriefs(db: Db = readDb(), today = todayCT()): PlanBrief[] {
  return (db.plans ?? []).filter(p => p.level === 'monthly' && p.monthly && (p.status === 'proposed' || p.status === 'approved') && p.period_end >= today)
    .sort((a, b) => (a.branch_id === 'joyful_media' ? 0 : 1) - (b.branch_id === 'joyful_media' ? 0 : 1) || a.period_start.localeCompare(b.period_start))
    .map(p => planBrief(p, db, today)).filter((b): b is PlanBrief => !!b)
}

/** For Cap: what the APPROVED month says this week is for ('' without one). */
export function monthFocus(branch: BranchId | null, date = todayCT(), db: Db = readDb()): string {
  const p = branch && (db.plans ?? []).filter(x => x.level === 'monthly' && x.monthly && x.status === 'approved' && x.branch_id === branch && x.period_start <= date && x.period_end >= date).pop()
  const w = p ? planBrief(p, db, date)?.weeks.find(x => x.now) : null
  return w ? `This week in the month's approved plan: ${w.title}. ${w.focus} The ask: ${w.ask}.` : ''
}

/** For Cap's chats: the whole brief in plain lines, the same facts Mandi sees on the card. */
export function briefText(b: PlanBrief): string {
  return [`${b.name}, ${fmt(b.from)} to ${fmt(b.to)}: ${b.headline} ${b.idea}`,
    ...b.weeks.map(w => `  ${fmt(w.from)}–${fmt(w.to)} · ${w.title}: ${w.focus} Ask: ${w.ask}. ${w.total} posts (${STAGES.filter(k => w.stages[k]).map(k => `${w.stages[k]} ${k}`).join(', ') || 'none planned'})`),
    b.moments.length ? `  Around it: ${b.moments.map(m => `${fmt(m.date)}${m.end > m.date ? `–${fmt(m.end)}` : ''} ${m.kind === 'away' ? 'Mandi is away (private, never content)' : m.kind === 'mine' ? 'Mandi is busy (private, never content)' : m.name}`).join('; ')}` : '',
    `  Behind it: ${b.behind.join(' ')}`,
    b.gaps.length ? `  Gaps: ${b.gaps.join(' ')}` : ''].filter(Boolean).join('\n')
}
