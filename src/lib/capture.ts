// QUICK CAPTURE (12-11): the one box on Home. It isn't an agent and nobody chats back in it.
// Mandi drops anything; a cheap sorter reads it and hands it to the ONE agent whose job it is,
// on the model that job runs on (lib/router.ts). Conversations with agents live in Agents › Talk.
//
// One agent, one job:
//   idea      → Cap's bank (a Note tagged cap-bank, her exact words)
//   post      → the River writes a card for the right account
//   task      → Man files a task
//   event     → Man puts it on the calendar
//   thought   → Dar's bank (a Note tagged dar-bank, her exact words)
//   story     → Cora opens a Story Room
//   decision  → Her gives her verdict against the plan
//   question  → Man answers where/how in RISE
//   research  → Owl digs on the live web (lands in Research + Notes)
//   money     → Biz (saved to Notes until he's built)

import { readDb, writeDb, createNote, createTask, createEvent, deleteNote, logActivity, getAllBrandAccounts } from './db'
import type { EventKind } from './db'
import { fableText } from './fable'
import { route, JOB_TABLE, TIER_LABEL, type Job } from './router'
import { herSay } from './her'
import { createRoom } from './storyRoom'
import { RISE_MAP } from './riseMap'

export type CaptureDest = 'idea' | 'post' | 'task' | 'event' | 'thought' | 'story' | 'decision' | 'question' | 'research' | 'money'

export const DESTS: Record<CaptureDest, { agent: string; label: string; job: Job | null; view: string }> = {
  idea:     { agent: 'Cap',  label: 'Content idea → Cap’s bank',      job: null,          view: 'notes' },
  post:     { agent: 'Cap',  label: 'A post → the River writes a card', job: 'write_short', view: 'accounts' },
  task:     { agent: 'Man',  label: 'To-do → Man files a task',         job: null,          view: 'projects' },
  event:    { agent: 'Man',  label: 'Date → Man puts it on the calendar', job: null,        view: 'plan' },
  thought:  { agent: 'Dar',  label: 'A thought → Dar’s bank',           job: null,          view: 'notes' },
  story:    { agent: 'Cora', label: 'A story → Cora’s Story Room',      job: null,          view: 'story' },
  decision: { agent: 'Her',  label: 'Should I? → Her’s verdict',        job: 'read_route',  view: 'agents/talk' },
  question: { agent: 'Man',  label: 'Where/how in RISE → Man answers',  job: 'read_route',  view: 'agents/talk' },
  research: { agent: 'Owl',  label: 'Look it up → Owl digs',            job: 'scout',       view: 'research' },
  money:    { agent: 'Biz',  label: 'Money → Biz (in Notes)',           job: null,          view: 'notes' },
}
export const isDest = (s: unknown): s is CaptureDest => typeof s === 'string' && s in DESTS

export type Capture = {
  id: string
  text: string
  dest: CaptureDest
  agent: string
  why: string
  sorted_by: string        // the model that sorted it
  model: string | null     // the model the agent's job runs on (null = no AI after sorting)
  status: 'done' | 'working' | 'failed'
  receipt: string          // what happened, in plain words
  reply?: string           // Her's verdict or Man's answer, when there is one
  view: string             // where it lives now
  note_id?: number | null
  task_id?: number | null
  event_id?: number | null
  room_id?: string | null
  thread_id?: string | null
  rerouted_from?: CaptureDest
  at: string
}

const KEEP = 150
const now = () => new Date().toISOString()
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)

// Which model a job runs on right now, honestly: the table's tier when the router switch has
// it on, otherwise what it ran on before (the router's `was` column).
export function modelFor(job: Job | null): string | null {
  if (!job) return null
  const r = route(job)
  if (r.on && r.tier !== 'legacy') return TIER_LABEL[r.tier]
  return JOB_TABLE.find(j => j.job === job)?.was ?? r.model
}

export function listCaptures(limit = 30): Capture[] {
  return (readDb().captures ?? []).slice(-limit).reverse()
}

function saveCapture(c: Capture) {
  const db = readDb()
  db.captures ??= []
  const i = db.captures.findIndex(x => x.id === c.id)
  if (i >= 0) db.captures[i] = c
  else db.captures.push(c)
  if (db.captures.length > KEEP) db.captures = db.captures.slice(-KEEP)
  writeDb(db)
}

type Sort = {
  dest: CaptureDest; why: string
  title?: string; kind?: string; account?: string | null
  due?: string | null; priority?: 'urgent' | 'high' | 'medium' | 'low'
  date?: string | null; time?: string | null
}

const SORT_RULES = `You sort ONE thing Mandi dropped into RISE's Quick Capture box. You do not answer it. Pick where it goes.

Destinations (one agent, one job):
- idea: a content idea: a hook, a format, a topic, a skit premise, a quote she wants to use. Short. Cap banks it.
- post: she wants a finished post/caption/card written now for an account ("write a post about…", "caption for…", a full draft to turn into a card).
- task: a to-do for her or the business ("call…", "remember to…", "fix…", "buy…").
- event: something with a date or time to put on the calendar (a launch, a call, an appointment, a deadline day).
- thought: knowledge from her own head or lived experience, a belief, a realization, a reflection she wants banked in her words. Not a content idea, not a story with a beginning and end.
- story: a personal story with a beginning, middle and end (a few sentences or more) that could become long-form writing.
- decision: she is asking whether she SHOULD do something, or weighing a new offer, project, account, spend or direction against her plan.
- question: she is asking where something lives in RISE or how to do something in the app.
- research: she wants facts looked up on the web ("find out…", "what does the research say…", "look up…").
- money: income, spending, prices, revenue, whether a spend is worth it, numbers about the business.

When unsure between idea and thought: about making content → idea; about her own inner life → thought.
When unsure between decision and anything else: only pick decision when she is actually asking "should I".
Today is {TODAY}.

Return ONLY JSON:
{"dest":"<one of the destinations>","why":"<8-14 words, plain>","title":"<short title, her words>",
 "kind":"hook|format|topic|skit|quote|other (idea only)","account":"<handle or id ONLY if she named one, else null>",
 "due":"YYYY-MM-DD or null (task)","priority":"urgent|high|medium|low (task)",
 "date":"YYYY-MM-DD or null (event)","time":"HH:MM or null (event)"}`

async function sort(text: string): Promise<{ s: Sort; by: string }> {
  const raw = await fableText({
    instructions: SORT_RULES.replace('{TODAY}', new Date().toISOString().slice(0, 10)),
    input: text.slice(0, 6000), maxTokens: 400, json: true, cheap: true, job: 'sort',
  })
  const by = modelFor('sort') ?? 'gpt-4o-mini'
  try {
    const j = JSON.parse(raw.replace(/^```(json)?|```$/g, '').trim()) as Partial<Sort>
    const day = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
    const hm = (v: unknown) => typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, '0') : null
    const acct = typeof j.account === 'string' && j.account.trim() && j.account.trim().toLowerCase() !== 'null' ? j.account.trim() : null
    const pr = ['urgent', 'high', 'medium', 'low'].includes(String(j.priority)) ? j.priority : undefined
    if (isDest(j.dest)) return { s: { ...j, dest: j.dest, why: String(j.why ?? ''), due: day(j.due), date: day(j.date), time: hm(j.time), account: acct, priority: pr } as Sort, by }
  } catch { /* fall through */ }
  return { s: { dest: 'thought', why: 'Couldn’t tell, so it’s banked in your words.' }, by }
}

function findAccount(name?: string | null) {
  if (!name) return null
  const n = name.toLowerCase().replace(/^@/, '').trim()
  return getAllBrandAccounts().find(a => a.id.toLowerCase() === n || a.handle.toLowerCase().replace(/^@/, '') === n) ?? null
}

const BASE = () => `http://127.0.0.1:${process.env.PORT || 3000}`
const short8 = (t: string) => t.replace(/\s+/g, ' ').split(' ').slice(0, 8).join(' ')

// Hand the capture to its agent. Fast jobs finish here; slow ones (River, Owl) run in the
// background and update the capture when they land.
async function dispatch(c: Capture, s: Sort, cookie: string | null): Promise<Capture> {
  const text = c.text
  const title = cut(String(s.title || short8(text)), 110)
  switch (c.dest) {
    case 'idea': {
      const kind = ['hook', 'format', 'topic', 'skit', 'quote'].includes(String(s.kind)) ? String(s.kind) : 'idea'
      const acct = findAccount(s.account)
      const n = createNote({ title: cut(`${kind[0].toUpperCase()}${kind.slice(1)} idea · ${short8(text)}`, 120), body: `${text}${acct ? `\n\nFor ${acct.handle}.` : ''}`,
        category: 'idea', source: 'mine', tags: ['cap-bank', kind, 'quick-capture', ...(acct ? [acct.id] : [])], pinned: false })
      return { ...c, note_id: n.id, receipt: `Banked for Cap as Note #${n.id}. His next notes sweep picks the account and the day.` }
    }
    case 'thought': {
      const n = createNote({ title: cut(`Thought · ${title}`, 120), body: text, category: 'reflection', source: 'mine', tags: ['dar-bank', 'quick-capture'], pinned: false })
      return { ...c, note_id: n.id, receipt: `Banked in your words as Note #${n.id} (Dar’s bank). Take it to Dar in Agents › Talk to go deeper.` }
    }
    case 'money': {
      const n = createNote({ title: cut(`Money · ${title}`, 120), body: text, category: 'business', source: 'mine', tags: ['biz', 'quick-capture'], pinned: false })
      return { ...c, note_id: n.id, receipt: `Saved for Biz as Note #${n.id}. Biz isn’t built yet, so it waits in Notes.` }
    }
    case 'task': {
      const t = createTask({ title, notes: text === title ? '' : text, priority: s.priority ?? 'medium', due_date: s.due || null })
      return { ...c, task_id: t.id, receipt: `Man filed task #${t.id}${t.due_date ? `, due ${t.due_date}` : ''}. It’s in Business › Projects.` }
    }
    case 'event': {
      if (!s.date) {
        const t = createTask({ title: `Put on the calendar: ${title}`, notes: text, priority: 'medium' })
        return { ...c, dest: 'task', task_id: t.id, view: 'projects', receipt: `No date in it, so Man filed it as task #${t.id} instead. Add the date and drop it again.` }
      }
      const acct = findAccount(s.account)
      const e = createEvent({ title, date: s.date, time: s.time || '', kind: 'other' as EventKind, notes: text, account_id: acct?.id ?? null })
      return { ...c, event_id: e.id, receipt: `Man put it on the calendar: ${e.date}${e.time ? ` at ${e.time}` : ''}.` }
    }
    case 'story': {
      const r = createRoom({ text, title: s.title || undefined })
      if ('error' in r) {
        const n = createNote({ title: cut(`Story start · ${title}`, 120), body: text, category: 'reflection', source: 'mine', tags: ['story', 'quick-capture'], pinned: false })
        return { ...c, note_id: n.id, view: 'notes', receipt: `Too short for a Story Room yet, so it’s Note #${n.id}. Add more and send it to Cora.` }
      }
      return { ...c, room_id: r.id, receipt: `Cora opened a Story Room: “${r.title}”. It’s in Create › Story.` }
    }
    case 'decision': {
      const r = await herSay({ text })
      if ('error' in r) throw new Error(r.error)
      const last = [...(r.thread?.turns ?? [])].reverse().find(t => t.role === 'her')
      return { ...c, thread_id: r.thread?.id ?? null, note_id: r.note_id ?? null, reply: last?.text ?? '',
        receipt: `Her weighed it against your plan. Keep talking with her in Agents › Talk.` }
    }
    case 'question': {
      const answer = await fableText({ job: 'read_route', maxTokens: 700,
        instructions: `You are Man, RISE's COO. Mandi asked where something lives in RISE or how to do something there. Answer in 1-4 short plain sentences, naming the exact tab › sub-tab. Never invent a tab. If the map doesn't cover it, say so plainly.\n\n${RISE_MAP}`,
        input: text })
      return { ...c, reply: answer.trim(), receipt: 'Man answered. Keep talking with him in Agents › Talk.' }
    }
    case 'post': {
      const acct = findAccount(s.account)
      void fetch(`${BASE()}/api/river`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify({ input: text, source: 'quick-capture', ...(acct ? { accountId: acct.id } : {}) }) })
        .then(async res => {
          const d = await res.json().catch(() => ({})) as { piece?: { id?: number }; account?: { handle?: string } | null; complete?: boolean; open_questions?: string[]; error?: string; kind?: string }
          const id = d?.piece?.id
          const ok = res.ok && !d.error
          const asks = d.open_questions?.length ? ` It needs you: ${d.open_questions.slice(0, 2).join(' / ')}` : ''
          finish(c.id, ok, !ok ? `The River couldn’t write it: ${d.error ?? res.status}.`
            : d.kind && d.kind !== 'content' ? `The River read it as a ${d.kind} and filed it.`
            : `The River wrote ${id ? `card #${id}` : 'the card'}${d.account?.handle ? ` for ${d.account.handle}` : ''}. Review it in Plan › Accounts.${asks}`)
        }).catch(e => finish(c.id, false, `The River couldn’t write it: ${String(e).slice(0, 120)}`))
      return { ...c, status: 'working', receipt: 'The River is writing the card for the right account…' }
    }
    case 'research': {
      void fetch(`${BASE()}/api/research`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: JSON.stringify({ action: 'dig', topic: text.slice(0, 500), save: true }) })
        .then(async res => {
          const d = await res.json().catch(() => ({})) as { brief?: { id?: number }; error?: string }
          finish(c.id, res.ok && !!d.brief, res.ok && d.brief ? 'Owl’s dig is in. Read it in Library › Research (also saved to Notes).' : `Owl came back empty: ${d.error ?? res.status}.`)
        }).catch(e => finish(c.id, false, `Owl couldn’t dig: ${String(e).slice(0, 120)}`))
      return { ...c, status: 'working', receipt: 'Owl is digging on the live web. This takes a few minutes…' }
    }
  }
}

function finish(id: string, ok: boolean, receipt: string) {
  const c = (readDb().captures ?? []).find(x => x.id === id)
  if (!c) return
  saveCapture({ ...c, status: ok ? 'done' : 'failed', receipt })
}

export async function capture(text: string, opts: { to?: CaptureDest; cookie?: string | null } = {}): Promise<Capture> {
  const clean = String(text ?? '').trim()
  if (!clean) throw new Error('Type or say something first.')
  const sorted = opts.to ? { s: { dest: opts.to, why: 'You sent it here.' } as Sort, by: 'you' } : await sort(clean)
  if (opts.to && !['decision', 'question', 'idea', 'thought', 'money'].includes(opts.to)) {
    // Picking by hand still needs the fields (dates, titles): sort it, keep her choice.
    const auto = await sort(clean).catch(() => null)
    if (auto) sorted.s = { ...auto.s, dest: opts.to, why: 'You sent it here.' }
  }
  const d = DESTS[sorted.s.dest]
  const base: Capture = {
    id: `cap_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    text: clean, dest: sorted.s.dest, agent: d.agent, why: sorted.s.why, sorted_by: sorted.by,
    model: modelFor(d.job), status: 'done', receipt: '', view: d.view, at: now(),
  }
  let out: Capture
  try { out = await dispatch(base, sorted.s, opts.cookie ?? null) }
  catch (e) { out = { ...base, status: 'failed', receipt: `${d.agent} couldn’t take it: ${String((e as Error)?.message ?? e).slice(0, 160)}` } }
  out.agent = DESTS[out.dest].agent
  saveCapture(out)
  logActivity({ type: 'capture', icon: '⚡', source: 'quick-capture', title: cut(`Quick Capture → ${out.agent}: ${short8(clean)}`, 140), detail: out.receipt })
  return out
}

// Wrong agent: undo what the first one filed (notes, tasks it made) and send it to the right one.
export async function reroute(id: string, to: CaptureDest, cookie: string | null): Promise<Capture> {
  const old = (readDb().captures ?? []).find(c => c.id === id)
  if (!old) throw new Error('That capture isn’t in RISE any more.')
  if (old.note_id && ['idea', 'thought', 'money', 'story'].includes(old.dest)) deleteNote(old.note_id)
  if (old.task_id) {
    const db = readDb()
    db.tasks = (db.tasks ?? []).filter(t => t.id !== old.task_id)
    writeDb(db)
  }
  if (old.event_id) {
    const db = readDb()
    db.events = (db.events ?? []).filter(e => e.id !== old.event_id)
    writeDb(db)
  }
  const db = readDb()
  db.captures = (db.captures ?? []).filter(c => c.id !== id)
  writeDb(db)
  const next = await capture(old.text, { to, cookie })
  next.rerouted_from = old.dest
  saveCapture(next)
  return next
}
