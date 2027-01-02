// One window for everything waiting on Mandi's yes. Read-only: it gathers from where each thing
// lives (Plan, Campaigns, Story, Notes sweep, agents' ideas, Her's questions, the health check)
// and every action calls that thing's own route. Nothing moves; it all still lives in its tab.
// A new kind of approval belongs here too: add a source below so nothing hides in a tab again.

import { planBrief, type PlanBrief } from './planBrief'
import { brainAuditPending, brainAuditSummary, brainAuditDetail } from './brainAudit'
import { readDb, getAllBrandAccounts } from './db'
import { AGENT_LABEL } from './handoffs'
import { isOpenQuestion, isCapsCall } from './her'
import { cut } from './jsonkit'
import { healthActions } from './healthActions'
import { reviewBody, kindsText } from './noteIdeas'
import { needsFilming, hasVideo } from './shootList'

export type ApprovalAction =
  | { label: string; kind: 'post'; url: string; method?: 'POST' | 'PATCH'; body: Record<string, unknown>; reason?: string; reasonField?: string; primary?: boolean; resolve?: string }
  | { label: string; kind: 'open'; view: string }

// Dec 4: where Her (or any agent) wants her to go: one exact post, or one account.
export type GoLink = { label: string; account: string; card?: number }

export type Approval = {
  brief?: PlanBrief | null // Dec 29: a monthly plan, spelled out (components/PlanBriefCard.tsx)
  chat?: number           // turns in the Talk-to-Cap thread
  id: string
  source: 'plan' | 'email' | 'story' | 'substack' | 'send' | 'idea' | 'question' | 'health' | 'brain' | 'notes' | 'ask'
  links?: GoLink[]        // Dec 4: buttons to the exact post (in its account) or the account itself
  from: string            // who it's from ("Cap", "Ed", "Cora"...)
  title: string
  detail?: string
  body?: string           // the draft itself, to read without leaving
  at: string
  view: string            // the tab it lives in
  moves?: string          // B2: what moves it (every waiting label says who it waits on and what moves it)
  actions: ApprovalAction[]
}

const SOURCE_LABEL: Record<Approval['source'], string> = { plan: 'Plans', email: 'Campaign emails', story: 'Story desk', substack: 'Substack', send: 'Ready to send', idea: 'Agents’ ideas', question: 'Questions for you', ask: 'Asks from Her and the agents', health: 'Needs you (health check)', brain: 'Brain audit', notes: 'Ideas from your notes' }
export { SOURCE_LABEL }

// B2: everything here waits on Mandi; this says what moves each kind along.
const MOVES: Record<Approval['source'], string> = {
  ask: 'Go where it points (the button), do the thing, then tap Done.',
  plan: 'Your Approve or Decline. Then Cap places the posts on the calendar.',
  notes: 'Pick the ones worth writing. Then Ed writes them.',
  email: 'Your approval. Sending stays off until you turn the sequence on.',
  story: 'Your yes (or pass). Then Pod writes or finishes it.',
  substack: 'Your approval. Then the issue is ready to publish.',
  send: 'Your OK to send it.',
  idea: 'Your yes or no. Yes hands it to that agent.',
  question: 'Your answer in Her’s chat. Then the agent carries on.',
  brain: 'Your approval. Then Man tags and merges the Brain.',
  health: 'The fix it names (or tell Man it’s fine).',
}

export type Owed = { kind: 'filming' | 'uploads'; count: number; label: string; moves: string; view: string; cards: { id: number; title: string; date?: string }[]; ids: number[] }
export type GapItem = { label: string; who: string; moves: string; view: string }

const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

/** B2: work only Mandi can do that isn't a yes: filming owed this week, and footage owed for filmed cards. */
export function owedWork(today = todayCT()): Owed[] {
  const db = readDb()
  const dow = new Date(today + 'T00:00:00Z').getUTCDay()
  const end = addDays(today, 6 - ((dow + 6) % 7))   // through Sunday
  // A paused (dead) account owes nothing.
  const paused = new Set((db.brand_accounts ?? []).filter(a => a.status === 'paused').map(a => a.id))
  const byId = new Map(db.content.filter(c => !c.account_id || !paused.has(c.account_id)).map(c => [c.id, c]))
  const film = new Map<number, { id: number; title: string; date?: string }>()
  for (const i of (db.calendar_items ?? []).filter(x => x.date <= end).sort((a, b) => a.date.localeCompare(b.date))) {
    const c = byId.get(i.content_id)
    if (c && !film.has(c.id) && needsFilming(c)) film.set(c.id, { id: c.id, title: c.title, date: i.date })
  }
  const due = new Map<number, string>()   // earliest calendar date per card, so footage owed lists in due order
  for (const i of (db.calendar_items ?? [])) { const d = due.get(i.content_id); if (!d || i.date < d) due.set(i.content_id, i.date) }
  const uploads = db.content.filter(c => !(c.account_id && paused.has(c.account_id)) && !!c.filmed_at && !hasVideo(c) && !['published', 'archived'].includes(c.status))
    .map(c => ({ id: c.id, title: c.title, date: due.get(c.id) ?? c.scheduled_at?.slice(0, 10) ?? undefined }))
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.id - b.id)
  return [
    { kind: 'filming', count: film.size, label: `${film.size} card${film.size === 1 ? '' : 's'} to film this week`, moves: 'Film it on Content Day, then drop the footage on the card.', view: 'contentday', cards: [...film.values()].slice(0, 20), ids: [...film.keys()] },
    { kind: 'uploads', count: uploads.length, label: `${uploads.length} filmed card${uploads.length === 1 ? '' : 's'} waiting for the footage`, moves: 'Drop the video on the card (Content Day › Post). Then Cap writes and schedules it.', view: 'contentday', cards: uploads.slice(0, 20), ids: uploads.map(u => u.id) },
  ]
}

// Dec 4: posts waiting on her yes, per account. Approve sends her to that account to approve them there.
export type PostsToApprove = { account_id: string; handle: string; count: number; questions: number; posts: { id: number; title: string; question: boolean }[] }
// Jan 2 (Mandi): ONE queue, most urgent first: on the calendar, soonest first (overdue at the top) →
// Cap is waiting on her, or the post has a question → posts RISE wrote from its scheduled sweeps of
// her notes → everything else that isn't on the calendar. Newest first inside the last three.
const SWEEP_SOURCES = new Set(['notes-sweep', 'notes-ideas', 'daily-notes', 'notes'])
/** Written by a scheduled sweep of her notes? Before Jan 2 the morning sweep saved its cards as plain
 *  'commander', the same as ones she made by hand, so those are told apart by the sweep's own 11:30 UTC run. */
export const fromNoteSweep = (c: { river_source?: string; created_at?: string }) =>
  SWEEP_SOURCES.has(c.river_source ?? '') || (c.river_source === 'commander' && /T11:(3\d|4[0-4]):/.test(c.created_at ?? ''))
export type ApproveRow = { id: number; title: string; account_id: string; handle: string; date: string | null; waiting: boolean; question: boolean; sweep: boolean; why: string }
export function approveQueue(): ApproveRow[] {
  const db = readDb()
  const live = new Map((db.brand_accounts ?? []).filter(a => (a.status === 'active' || a.status === 'restricted') && !a.mirrors_account_id && a.id !== 'aimomatwork').map(a => [a.id, a.handle]))
  const due = new Map<number, string>()
  for (const i of db.calendar_items ?? []) { const d = due.get(i.content_id); if (!d || i.date < d) due.set(i.content_id, i.date) }
  const waitingOn = new Set((db.handoffs ?? []).filter(h => h.status === 'open' && (h.to === 'mandi' || h.from === 'cap') && h.content_id).map(h => h.content_id!))
  const today = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
  const rows = db.content.filter(c => c.account_id && live.has(c.account_id) && (c.status === 'ready' || c.status === 'held')).map(c => {
    const date = due.get(c.id) ?? (c.scheduled_at ? c.scheduled_at.slice(0, 10) : null)
    const waiting = waitingOn.has(c.id)
    const question = (c.open_questions?.length ?? 0) > 0
    const sweep = fromNoteSweep(c)
    const nd = (x: string) => new Date(x + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    const why = date ? (date < today ? `Overdue (was due ${nd(date)})` : date === today ? 'Due today' : `Due ${nd(date)}`) : waiting ? 'Cap is waiting on you' : question ? 'Has a question for you' : sweep ? 'From your notes · not on the calendar yet' : 'Not on the calendar yet'
    return { id: c.id, title: c.title || 'Untitled', account_id: c.account_id!, handle: live.get(c.account_id!)!, date, waiting, question, sweep, why }
  })
  const rank = (r: ApproveRow) => r.date ? 0 : r.waiting ? 1 : r.question ? 2 : r.sweep ? 3 : 4
  return rows.sort((a, b) => rank(a) - rank(b) || (a.date ?? '').localeCompare(b.date ?? '') || b.id - a.id)
}
export function postsToApprove(): PostsToApprove[] {
  const db = readDb()
  const live = (db.brand_accounts ?? []).filter(a => (a.status === 'active' || a.status === 'restricted') && !a.mirrors_account_id && a.id !== 'aimomatwork')
  return live.map(a => {
    const q = db.content.filter(c => c.account_id === a.id && (c.status === 'ready' || c.status === 'held'))
    return { account_id: a.id, handle: a.handle, count: q.length, questions: q.filter(c => (c.open_questions?.length ?? 0) > 0).length,
      posts: q.sort((x, y) => x.id - y.id).map(c => ({ id: c.id, title: c.title || 'Untitled', question: (c.open_questions?.length ?? 0) > 0 })) }
  }).filter(x => x.count > 0).sort((a, b) => b.count - a.count)
}

export function getApprovals(): { items: Approval[]; counts: Record<string, number>; total: number; owed: Owed[]; gap: GapItem[]; posts: PostsToApprove[]; queue: ApproveRow[] } {
  const db = readDb()
  const items: Approval[] = []
  const handle = new Map(getAllBrandAccounts().map(a => [a.id, a.handle]))

  // Cap's plans waiting for approval.
  for (const p of (db.plans ?? []).filter(p => p.status === 'proposed').sort((a, b) => (a.branch_id === 'wfh' ? 1 : 0) - (b.branch_id === 'wfh' ? 1 : 0))) {
    const brief = planBrief(p, db)   // Dec 29: the plan spelled out (null for a weekly one)
    items.push({ id: `plan:${p.id}`, source: 'plan', from: 'Cap', view: 'plan', at: p.updated_at,
      brief,
      title: brief ? `${brief.name}: ${brief.headline}` : `Weekly plan · ${p.weekly?.handle ?? handle.get(p.weekly?.account_id ?? '') ?? ''}`,
      detail: brief ? brief.weeks.map(w => w.title).join(' → ') : cut(p.summary, 300) + (p.weekly?.experiments?.length ? ` · Experiment: ${cut(p.weekly.experiments[0].text, 160)}` : ''),
      actions: [{ label: 'Approve', kind: 'post', url: '/api/plan', body: { action: 'approve', id: p.id }, primary: true }, { label: 'Decline…', kind: 'post', url: '/api/plan', body: { action: 'decline', id: p.id }, reason: 'Why not? (goes onto Cap’s next draft)' }, { label: 'Open in Plan', kind: 'open', view: 'plan' }] })
  }

  // Campaign emails Cap confirmed (the Reset sequence today).
  for (const e of (db.reset_sequence?.emails ?? []).filter(e => e.status === 'confirmed')) {
    items.push({ id: `email:${e.key}`, source: 'email', from: e.written_by === 'mandi' ? 'You' : 'Ed (Cap checked)', view: 'campaigns', at: e.updated_at,
      title: `Reset email · ${e.title}`, detail: `Subject: ${e.subject}${e.cap_notes?.length ? ` · Cap noticed: ${e.cap_notes.join('; ')}` : ''}`,
      body: [e.preheader && `INBOX PREVIEW LINE (the grey text next to the subject in Gmail; not in the email itself): ${e.preheader}`, '— THE EMAIL —', e.body, e.cta_label && `[ Button: ${e.cta_label} ]`, e.ps && `P.S. ${e.ps}`].filter(Boolean).join('\n\n'),
      actions: [{ label: 'Approve', kind: 'post', url: '/api/reset-sequence', body: { action: 'approve', key: e.key, on: true }, primary: true }, { label: 'Edit in Campaigns', kind: 'open', view: 'campaigns' }] })
  }

  // Story desk drafts.
  for (const s of (db.stories ?? []).filter(s => s.status === 'ready')) {
    items.push({ id: `story:${s.id}`, source: 'story', from: 'Pod (Ed checked, Cora outlined)', view: 'story', at: s.updated_at,
      title: s.draft?.title ?? s.title, detail: `${s.outline?.form === 'medium' ? 'Medium article' : 'Teleprompter script'} · ${s.branch === 'wfh' ? 'WFH' : 'Joyful Media'} · for: ${s.goal}${s.date ? ` · Cap’s date ${s.date}` : ''}${s.ed?.notes.length ? ` · Ed noticed: ${s.ed.notes.join('; ')}` : ''}`,
      body: s.draft ? `${s.draft.subtitle ? s.draft.subtitle + '\n\n' : ''}${s.draft.body}` : undefined,
      actions: [{ label: 'Approve', kind: 'post', url: '/api/stories', method: 'PATCH', body: { id: s.id, action: 'approve' }, primary: true }, { label: 'Park it…', kind: 'post', url: '/api/stories', method: 'PATCH', body: { id: s.id, action: 'kill' }, reason: 'Why park it? (goes to Notes with it)' }] })
  }

  // Substack: the proposed series, then issues ready.
  const sub = db.substack
  if (sub?.series_status === 'proposed' && sub.issues.length) {
    items.push({ id: 'substack:series', source: 'substack', from: 'Cap', view: 'story', at: sub.updated_at,
      title: `Substack backlog series · ${sub.issues.length} issues`, detail: cut(sub.series_summary ?? '', 300),
      body: sub.issues.map(i => `${i.n}. ${i.title}\n   Turn: ${i.turn}\n   Lesson: ${i.lesson}\n   Parenting: ${i.parenting ?? '(yours to add)'}`).join('\n\n'),
      actions: [{ label: 'Approve the series', kind: 'post', url: '/api/substack', body: { action: 'approve_series' }, primary: true }, { label: 'Edit / add parenting moments', kind: 'open', view: 'story' }] })
  }
  for (const i of (sub?.issues ?? []).filter(i => i.status === 'ready')) {
    items.push({ id: `substack:${i.n}`, source: 'substack', from: 'Pod (Ed checked, Biz + Cap outlined)', view: 'story', at: sub!.updated_at,
      title: `Substack issue ${i.n} · ${i.draft?.title ?? i.title}`, detail: `${i.outline?.date_note ?? ''}${i.ed?.notes.length ? ` · Ed noticed: ${i.ed.notes.join('; ')}` : ''}`,
      body: i.draft ? `${i.draft.subtitle ? i.draft.subtitle + '\n\n' : ''}${i.draft.body}` : undefined,
      actions: [{ label: 'Approve', kind: 'post', url: '/api/substack', body: { action: 'approve_issue', n: i.n }, primary: true }] })
  }

  // Finished work Cap found that's ready for her to send.
  for (const r of (db.reuse ?? []).filter(r => r.status === 'ready')) {
    const note = db.notes.find(n => n.id === r.note_id)
    items.push({ id: `send:${r.id}`, source: 'send', from: 'Cap (Ed checked)', view: 'story', at: r.updated_at,
      title: r.note_title, detail: `For: ${r.goal} · To: ${r.who_for}${r.by_when ? ` · By ${r.by_when}` : ''}${r.ed?.notes.length ? ` · Ed noticed: ${r.ed.notes.join('; ')}` : ''}`,
      body: note?.body,
      actions: [{ label: 'I sent it', kind: 'post', url: '/api/sweep', method: 'PATCH', body: { id: r.id, action: 'sent' }, primary: true }, { label: 'Not now', kind: 'post', url: '/api/sweep', method: 'PATCH', body: { id: r.id, action: 'dismiss' } }] })
  }

  // The agents' ideas (labeled as theirs).
  for (const i of (db.agent_ideas ?? []).filter(i => i.status === 'with_her' || i.status === 'with_commander')) {
    const who = AGENT_LABEL[i.from as keyof typeof AGENT_LABEL] ?? i.from
    items.push({ id: `idea:${i.id}`, source: 'idea', from: `${who} (its idea, not yours)`, view: 'command', at: i.created_at,
      title: i.text, detail: [i.skit && `For “${i.skit.series}”. Yes = Ed scripts it${i.skit.skip_approval ? ' and it goes straight to Content Day' : ''}.`, i.why && `Why: ${i.why}`].filter(Boolean).join(' ') || undefined,
      actions: [{ label: i.skit ? 'Yes, script it' : 'Yes, hand it on', kind: 'post', url: '/api/ideas', method: 'PATCH', body: { id: i.id, answer: 'yes' }, primary: true }, { label: 'No…', kind: 'post', url: '/api/ideas', method: 'PATCH', body: { id: i.id, answer: 'no' }, reason: 'Why not? (goes to Notes with it)' }] })
  }

  // Questions Man sent back that only she can answer.
  for (const t of db.her_threads ?? []) for (const q of t.questions.filter(isOpenQuestion)) {
    const caps = isCapsCall(q.text)
    const q_ = (action: string) => ({ url: '/api/her', method: 'PATCH' as const, body: { question_id: q.id, action } })
    items.push({ id: `question:${q.id}`, source: 'question', from: AGENT_LABEL[q.from] ?? q.from, view: 'command', at: t.updated_at,
      title: q.text, detail: `From the conversation “${t.title}”. Answer it in Her.${caps ? ' This looks like a strategy call: Cap can decide it.' : ''}`,
      actions: [
        { label: 'Answer in Her', kind: 'open', view: 'command' },
        { label: 'Cap’s call', kind: 'post', ...q_('to_cap'), primary: caps },
        { label: 'Ask me next week', kind: 'post', ...q_('snooze') },
        { label: 'Retire', kind: 'post', ...q_('retire') },
      ] })
  }

  // Phase 8 A2: the Brain audit, one item until Mandi approves or declines it.
  if (brainAuditPending()) {
    items.push({ id: 'brain:audit', source: 'brain', from: 'Man', view: 'agents', at: '2026-11-26T00:00:00.000Z',
      title: 'Brain audit: clean up what the agents remember', detail: brainAuditSummary(), body: brainAuditDetail(),
      actions: [{ label: 'Approve', kind: 'post', url: '/api/brain-audit', body: { action: 'approve' }, primary: true }, { label: 'Not now…', kind: 'post', url: '/api/brain-audit', body: { action: 'decline' }, reason: 'What should change? (goes to Man)', reasonField: 'reason' }] })
  }

  // Phase 8 A7: what Cap found in her Notes, one item with his top picks.
  const ni = db.note_ideas?.review
  if (ni?.status === 'proposed') {
    items.push({ id: 'notes:picks', source: 'notes', from: 'Cap (your own words, from your notes)', view: 'story', at: ni.at,
      title: `Found ${kindsText(ni.counts)} in your notes`, detail: ni.summary, body: reviewBody(db),
      actions: [{ label: 'Make these cards', kind: 'post', url: '/api/notes-ideas', body: { action: 'approve' }, primary: true }, { label: 'Not these…', kind: 'post', url: '/api/notes-ideas', body: { action: 'decline' }, reason: 'What should Cap pick instead? (he uses it next time)', reasonField: 'reason' }] })
  }

  // What the last health check says needs her (not approvals, but hers to do).
  const h = db.health?.last_quick ?? db.health?.last_full
  for (const f of (h?.findings ?? []).filter(f => f.level === 'needs_you' && !['reset:approve'].includes(f.key))) {
    items.push({ id: `health:${f.key}`, source: 'health', from: 'Man (health check)', view: 'activity', at: h!.ran_at,
      title: f.title, detail: `${f.detail ? f.detail + ' · ' : ''}Next: ${f.fix}`, actions: [...healthActions(f.key).map(a => ({ label: a.label, kind: 'post' as const, url: a.url, method: a.method, body: a.body, reason: a.ask, reasonField: a.askField, primary: a.primary, resolve: f.key })), { label: 'It’s fine', kind: 'post' as const, url: '/api/health', body: { action: 'ok', key: f.key } }, { label: 'See it in Activity', kind: 'open', view: 'activity' }] })
  }

  // Cora's story ideas from the Well (pick one → the Story desk; pass → Notes with the reason).
  for (const p of (db.story_pitches ?? []).filter(p => p.status === 'proposed')) {
    items.push({ id: `pitch:${p.id}`, source: 'story', from: 'Cora (from your captions)', view: 'story', at: p.created_at,
      title: p.headlines[0] ?? p.title, detail: `${p.take} · ${p.form === 'medium' ? 'Medium' : 'Teleprompter'} · ${p.branch === 'wfh' ? 'WFH' : 'Joyful Media'}${p.risks.length ? ` · Careful: ${p.risks.join('; ')}` : ''}`,
      body: `HEADLINE OPTIONS\n${p.headlines.map((h, k) => `${k + 1}. ${h}`).join('\n')}\n\nTHE STORY: ${p.take}\nWHY NOW: ${p.why_now}\nIT HOLDS BECAUSE: ${p.holds_because}\n\nYOUR OWN WORDS IT'S BUILT FROM\n${p.her_lines.map(l => `“${l.line}” (${l.date})`).join('\n')}`,
      actions: [{ label: 'Write this one', kind: 'post', url: '/api/stories', method: 'PATCH', body: { id: p.id, action: 'pick' }, primary: true }, { label: 'Pass…', kind: 'post', url: '/api/stories', method: 'PATCH', body: { id: p.id, action: 'pass' }, reason: 'Why not this one? (goes to Notes with it)' }] })
  }

  // Dec 4: what Her and the agents handed to Mandi (open handoffs to her), with a button to the spot.
  for (const h of (db.handoffs ?? []).filter(x => x.to === 'mandi' && x.status === 'open')) {
    const c = h.content_id ? db.content.find(x => x.id === h.content_id) : null
    const acctId = c?.account_id ?? h.account_id ?? null
    const links: GoLink[] = []
    if (c && acctId) links.push({ label: `Open post #${c.id}`, account: acctId, card: c.id })
    else if (acctId) links.push({ label: `Open ${handle.get(acctId) ?? acctId}`, account: acctId })
    items.push({ id: `ask:${h.id}`, source: 'ask', from: AGENT_LABEL[h.from as keyof typeof AGENT_LABEL] ?? h.from, view: 'command', at: h.updated_at ?? h.created_at,
      title: h.what || 'Something for you', detail: h.note ? cut(h.note, 300) : undefined, links,
      actions: [{ label: 'Done', kind: 'post', url: '/api/handoffs', body: { action: 'done', id: h.id, receipt: 'Mandi did it (from Approve).' }, primary: true }, { label: 'Not now', kind: 'post', url: '/api/handoffs', body: { action: 'dismiss', id: h.id } }] })
  }

  // Dec 4: every ask that names a post (#123) or an account (@handle) gets a button straight there.
  const accts = getAllBrandAccounts()
  const byCard = new Map(db.content.map(c => [c.id, c]))
  for (const i of items) {
    if (i.source === 'health') continue
    const text = `${i.title} ${i.detail ?? ''}`
    const links = [...(i.links ?? [])]
    for (const m of text.matchAll(/(?:card\s*|post\s*)?#(\d{1,6})\b/gi)) {
      const c = byCard.get(Number(m[1]))
      if (c?.account_id && !links.some(l => l.card === c.id)) links.push({ label: `Open post #${c.id}`, account: c.account_id, card: c.id })
    }
    for (const a of accts) if (a.handle && text.toLowerCase().includes(a.handle.toLowerCase()) && !links.some(l => l.account === a.id)) links.push({ label: `Open ${a.handle}`, account: a.id })
    if (links.length) i.links = links.slice(0, 4)
  }

  const chats = db.approval_chats ?? {}
  for (const i of items) if (chats[i.id]?.length) i.chat = chats[i.id].length

  for (const i of items) i.moves ??= MOVES[i.source]

  const counts: Record<string, number> = {}
  for (const i of items) counts[i.source] = (counts[i.source] ?? 0) + 1
  const total = items.filter(i => i.source !== 'health').length
  const owed = owedWork()
  // Her's Brief shows the top 3 of this; Approve shows everything.
  const gap: GapItem[] = [
    ...owed.filter(o => o.count).map(o => ({ label: o.label, who: 'You', moves: o.moves, view: o.view })),
    ...items.filter(i => i.source !== 'health').sort((a, b) => String(a.at).localeCompare(String(b.at))).map(i => ({ label: i.title, who: `You (from ${i.from})`, moves: i.moves ?? '', view: i.view })),
  ]
  const posts = postsToApprove()
  return { items, counts, total: total + posts.reduce((n, p) => n + p.count, 0), owed, gap, posts, queue: approveQueue() }
}
