// Her: CEO, Chief of Chiefs (rewired 12-09, RISE_Autonomy_Plan_2026-12-08.md).
//
// Mandi brings Her an idea, a request or a decision. Her gives ONE verdict against the big plan,
// the goals and Mandi's real capacity: yes, not now, or no (off plan), with the one reason.
// Nothing goes anywhere on its own. On a yes she names the one chief who owns it (Man, Cap or Biz)
// and hands it over only when Mandi says go. Notes get decisions only: what Mandi decided, what she
// said go to, and what Her parked or turned down (with the reason). Private stays private.
// Kept from before: "film it NOW" protection (film_now), the build log, answers to Man's questions.
// Her never writes or edits a piece, never places anything on the map, never sends.

import { readDb, writeDb, createNote, addBuildLogEntry, branchOfAccount, type HerThread, type HerTurn, type Handoff, type HandoffRef } from './db'
import { fableText } from './fable'
import { openHandoff, startAttempt, completeHandoff, failHandoff, listHandoffs, AGENT_LABEL } from './handoffs'
import { skillPrompt, noSkill } from './skills'
import { addIdeas, ideaAsk } from './ideas'
import { ROLE_LINES } from './roles'
import { estimateWeek } from './capacity'
import { cut } from './jsonkit'

const nowIso = () => new Date().toISOString()
const newId = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function getThreads(limit = 20) {
  const db = readDb()
  return (db.her_threads ?? []).slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, limit)
    .map(t => ({ ...t, outcome: threadOutcome(t.id) }))
}
export function getThread(id: string) {
  const t = (readDb().her_threads ?? []).find(x => x.id === id)
  return t ? { ...t, outcome: threadOutcome(t.id) } : null
}

// What happened to everything handed off in this thread, newest last.
export function threadOutcome(threadId: string) {
  const hs = listHandoffs({ thread_id: threadId }).slice().reverse()
  return hs.map(h => ({ id: h.id, kind: h.kind, from: h.from, to: h.to, what: h.what ?? '', state: h.state, receipt: h.receipt ?? null, error: h.error ?? null, can_retry: h.can_retry, content_id: h.content_id, created_at: h.created_at, updated_at: h.updated_at, attempts: h.attempts ?? 0 }))
}

const STATE_WORDS: Record<string, string> = {
  open: 'WORKING on it right now', waiting: 'WAITING in that agent’s queue until the next plan (nobody is working on it yet)',
  stuck: 'STUCK (stopped partway; needs a retry)', done: 'DONE', failed: 'FAILED',
}
function outcomeText(threadId: string): string {
  const o = threadOutcome(threadId)
  if (!o.length) return '(nothing handed off yet)'
  return o.map(h => `- ${AGENT_LABEL[h.from]} → ${AGENT_LABEL[h.to]}: ${h.what} · ${STATE_WORDS[h.state] ?? h.state}${h.receipt ? ` · receipt: ${h.receipt}` : ''}${h.error ? ` · failed: ${h.error}` : ''}`).join('\n')
}

type HerRead = {
  reply: string
  kind: 'proposal' | 'go' | 'decision' | 'status' | 'question' | 'rise_change' | 'private' | 'answer' | 'film_now'
  verdict?: 'yes' | 'not_now' | 'no' | null
  owner?: 'commander' | 'cap' | 'biz' | null
  reason?: string | null
  film_now?: 'push_back' | 'let_pass' | null
  account?: string | null
  what: string
  title?: string
  answers_question_id?: string | null
}

const HER_RULES = `You are Her. ${ROLE_LINES.her} You are not a brainstorm partner (that is Dar) and not a router. Your one job is the verdict: does this serve Mandi's big plan, right now, with the hours she really has? You never write, edit or rewrite a piece, never put anything on the map or change a date, never send or publish.

Read what she just said, against THE BIG PLAN, the goals, this week's load and the thread so far. Decide:
- kind:
  "proposal" (an idea or a request to act on: something she wants to do, start, make or change),
  "decision" (she is telling you she has decided something),
  "go" (she says go / do it / yes, hand it over, to a proposal you said yes to earlier in THIS thread),
  "status" (she asks what happened or where things stand),
  "question" (she asks YOU something: who does what, how RISE works, what you think; answer it yourself),
  "rise_change" (an idea for changing the RISE app itself),
  "private" (a personal reflection or what she is going through; not for anyone else),
  "answer" (she is answering one of the open questions listed),
  "film_now" (she wants to film something right now instead of what is planned).
- verdict (proposal and decision only): "yes" when it serves the big plan and fits her capacity; "not_now" when it could serve the plan but not this week or this month (stick to the plan); "no" when it is off plan or off mission. Judge against THE BIG PLAN and the goals; when the big plan is not written yet, say so in one short clause and judge against the goals. For a decision she already made, a "yes" means you back it; if it is off plan, say so plainly once (verdict "no" or "not_now") and respect that it is her call.
- reason: one plain sentence, the reason for the verdict.
- owner (verdict "yes", and kind "go"): the ONE chief who owns it. "cap" = content, campaigns, the calendar, growth. "commander" = running RISE: operations, setup, anything that touches several parts of the station. "biz" = money and income streams. null when nothing needs doing.
- film_now (only for kind film_now): protect the schedule. "push_back" when posts due in the next 3 days are still unfilmed (listed below): say once, plainly, what is due and that filming those first keeps the week on track. "let_pass" when nothing due is waiting, or she insists after a push-back in this thread: say it's going on Content Day now and Cap will fit the plan around it.
- account: for film_now, the handle it is for, if she said or it is obvious from the accounts listed; else null.
- what: one plain line naming the thing, in her words. For "go", name the proposal she is saying go to (from the thread). Never claim it is done.
- reply: 1 to 3 short sentences, direct and firm. Lead with the verdict ("Yes." / "Not now." / "No, that's off plan."), then the reason. On a yes with an owner, end with: "Say go and I'll hand it to <Cap|Man|Biz>." Never hand anything over yourself and never say you did. On "go", say who it went to in one line. For a question, answer it directly from WHO DOES WHAT and what you know. For status, answer ONLY from the receipts listed; if something failed or is stuck, say so plainly. Never pretend something happened that the receipts don't show. Never ask her something the thread already answers. For private: listen, one or two warm, plain sentences, nothing more.
- title: 3 to 6 words naming this thread (only if it is new).
- answers_question_id: the id of the open question she answered, if any.
Private context (her cycle, what she is going through) is never passed down the line.
WHO DOES WHAT:
${Object.values(ROLE_LINES).map(l => '- ' + l).join('\n')}
- Biz is the CFO: tracks progress across all her income streams. Fin is his assistant (the numbers). Owl researches, Ten reads trends, for whoever asks.
- Scripts: short videos, skits and role plays on cards are Ed's (short-form); podcast, teleprompter, Medium, Substack and meditation scripts are Pod's (long-form).
Reply ONLY with JSON: {"reply":"","kind":"","verdict":null,"reason":null,"owner":null,"what":"","title":"","answers_question_id":null,"film_now":null,"account":null}`

// THE BIG PLAN: the note Mandi and Her write together (tag "big_plan"), pinned one first.
// Until it exists Her says so and judges against the goals.
function bigPlan(): string {
  const ns = (readDb().notes ?? []).filter(n => !n.archived && (n.tags ?? []).includes('big_plan'))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
  return ns.length ? `${ns[0].title}\n${cut(ns[0].body, 4000)}` : '(not written yet)'
}

// Phase 8 A4: this week's load against Mandi's stated hours, so Her can say plainly what fits.
function weekLoadLine(): string {
  try {
    const e = estimateWeek()
    if (!e.answer) return `${e.question} (She hasn't answered yet; the Brief asks.)`
    return `Needs ${e.hours.total} h (filming ${e.hours.film}, approvals ${e.hours.approvals}, admin ${e.hours.admin}); she gave ${e.answer.hours} h.${e.answer.short_by_minutes > 0 ? ` Short by about ${Math.round(e.answer.short_by_minutes / 30) / 2} h; Cap moves the overflow.` : ' It fits.'}`
  } catch { return '(couldn\'t read it)' }
}

// What is due soon and still has to be filmed: Her's reason to push back on "film it now".
function dueUnfilmed(days = 3): string {
  const db = readDb()
  const today = new Date().toISOString().slice(0, 10)
  const until = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
  const isVid = (u?: string | null) => !!u && /\.(mp4|mov|m4v|webm)(\?|$)/i.test(u)
  const out: string[] = []
  for (const i of db.calendar_items ?? []) {
    if (i.date < today || i.date > until) continue
    const c = db.content.find(x => x.id === i.content_id)
    if (!c || ['published', 'archived'].includes(c.status) || !(c.script ?? '').trim() || c.filmed_at) continue
    if (isVid(c.media_url) || (c.media_urls ?? []).some(isVid)) continue
    out.push(`- ${i.date}: ${c.title}${c.characters?.length ? ` (${c.characters.join(' + ')})` : ''}`)
  }
  return out.slice(0, 10).join('\n')
}

export async function herSay(input: { text: string; thread_id?: string | null; spoken?: boolean }): Promise<{ thread: ReturnType<typeof getThread>; handoff?: Handoff | null; note_id?: number | null } | { error: string }> {
  const text = (input.text ?? '').trim().slice(0, 6000)
  if (!text) return { error: 'Say or type something first.' }
  let db = readDb()
  db.her_threads ??= []
  let t: HerThread | undefined = input.thread_id ? db.her_threads.find(x => x.id === input.thread_id) : undefined
  if (input.thread_id && !t) return { error: 'That conversation isn’t in RISE any more.' }
  const now = nowIso()
  if (!t) { t = { id: newId('her'), title: text.slice(0, 50), turns: [], questions: [], status: 'open', created_at: now, updated_at: now }; db.her_threads.push(t) }
  const turn: HerTurn = { role: 'mandi', text, at: now, ...(input.spoken ? { spoken: true } : {}) }
  t.turns.push(turn); t.updated_at = now
  writeDb(db)
  const threadId = t.id

  const goals = (db.goals ?? []).filter(g => g.active).slice(0, 8).map(g => `- ${g.title}`).join('\n')
  const history = t.turns.slice(-12, -1).map(x => `${x.role === 'mandi' ? 'MANDI' : 'HER'}: ${x.text.slice(0, 700)}`).join('\n')
  const openQs = t.questions.filter(isOpenQuestion).map(q => `- [${q.id}] from ${AGENT_LABEL[q.from]}: ${q.text}`).join('\n')
  const accts = db.brand_accounts.filter(a => a.status === 'active').map(a => `${a.handle} (${a.id})`).join(', ')
  const ctx = `THE BIG PLAN:\n${bigPlan()}\n\nACTIVE GOALS:\n${goals || '(none)'}\n\nACCOUNTS: ${accts}\n\nDUE IN THE NEXT 3 DAYS AND NOT FILMED YET:\n${dueUnfilmed() || '(nothing)'}\n\nTHIS WEEK'S LOAD (your capacity estimate):\n${weekLoadLine()}\n\nTHE THREAD SO FAR:\n${history || '(new conversation)'}\n\nWHAT HAPPENED TO WHAT SHE HANDED OVER (live receipts):\n${outcomeText(threadId)}\n\nOPEN QUESTIONS FOR HER:\n${openQs || '(none)'}\n\nWHAT SHE JUST SAID${input.spoken ? ' (spoken, transcribed)' : ''}:\n${text}`

  let read: HerRead
  try {
    read = JSON.parse(await fableText({ job: 'read_route', instructions: HER_RULES, input: ctx, json: true, maxTokens: 600 })) as HerRead
  } catch (e) {
    // Her's words are already saved on the thread; say plainly that routing didn't happen.
    db = readDb(); const tt = db.her_threads!.find(x => x.id === threadId)!
    tt.turns.push({ role: 'her', text: `I saved what you said, but I couldn’t think it through just now (${e instanceof Error ? e.message : 'no answer'}). Nothing was handed on. Send it again when you’re ready.`, at: nowIso() })
    writeDb(db)
    return { thread: getThread(threadId) }
  }
  const kinds = ['proposal', 'go', 'decision', 'status', 'question', 'rise_change', 'private', 'answer', 'film_now'] as const
  const kind = (kinds as readonly string[]).includes(read.kind) ? read.kind : 'question'   // unclear = nothing moves
  const owner = read.owner === 'cap' || read.owner === 'commander' || read.owner === 'biz' ? read.owner : null
  const what = (read.what || text).trim().slice(0, 200)
  const reason = (read.reason ?? '').trim().slice(0, 400)

  // Notes get decisions only (12-09): what she decided, what she said go to, what Her parked or turned down.
  let noteId: number | null = null
  const note = (title: string, body: string, cat: 'decision' | 'idea', tags: string[]) =>
    createNote({ title: title.slice(0, 120), body, category: cat, source: 'mine', tags: ['her', ...tags, ...(input.spoken ? ['spoken'] : [])], pinned: false }).id
  if (kind === 'decision') noteId = note(`Decision · ${what}`, `${text}${reason ? `\n\nHer: ${read.verdict ?? 'noted'}. ${reason}` : ''}`, 'decision', ['decision'])
  else if (kind === 'go') noteId = note(`Go · ${what}`, `${text}\n\nHanded to ${owner ? AGENT_LABEL[owner] : 'nobody yet'}.`, 'decision', ['decision', 'go'])
  else if (kind === 'proposal' && (read.verdict === 'not_now' || read.verdict === 'no'))
    noteId = note(`${read.verdict === 'no' ? 'Off plan' : 'Parked'} · ${what}`, `${text}\n\nHer: ${read.verdict === 'no' ? 'no, off plan' : 'not now'}. ${reason}`, 'idea', [read.verdict === 'no' ? 'off_plan' : 'parked'])

  // Nothing moves unless Mandi said go (or it's film-now Her let through, a RISE change, or an answer Man asked for).
  let handoff: Handoff | null = null
  let extra = ''
  const ref: HandoffRef | null = noteId ? { type: 'note', id: noteId } : null
  if (kind === 'go' && owner === 'cap') {
    handoff = openHandoff({ kind: 'piece', from: 'her', to: 'cap', what, ref, thread_id: threadId, note: `Mandi said go. Her words: “${cut(text, 600)}”` })
  } else if (kind === 'go' && owner === 'commander') {
    handoff = openHandoff({ kind: 'her_note', from: 'her', to: 'commander', what, ref, thread_id: threadId, note: text })
  } else if (kind === 'go' && owner === 'biz') {
    extra = ' Biz isn’t built yet, so I saved it to Notes for him.'
  } else if (kind === 'answer') {
    handoff = openHandoff({ kind: 'her_note', from: 'her', to: 'commander', what, ref, thread_id: threadId, note: text })
  } else if (kind === 'film_now' && read.film_now === 'let_pass') {
    const want = String(read.account ?? '').replace(/^@/, '').toLowerCase()
    const acct = want ? db.brand_accounts.find(a => a.id.toLowerCase() === want || a.handle.replace(/^@/, '').toLowerCase() === want) : undefined
    handoff = openHandoff({ kind: 'film_now', from: 'her', to: 'cap', what: `Film now: ${what}`, ref, thread_id: threadId, note: text, account_id: acct?.id ?? null })
  } else if (kind === 'rise_change') {
    handoff = openHandoff({ kind: 'piece', from: 'her', to: 'build_log', what, ref, thread_id: threadId, note: text })
    const e = addBuildLogEntry({ title: what, detail: text.slice(0, 1000), status: 'todo', source: 'rise' })
    handoff = completeHandoff(handoff.id, 'her', `Logged as a to-do for the next build session: “${e.title}”.`, [{ type: 'build_log', id: e.id }], 'her-build-log')
  }
  if (kind === 'go' && !owner) extra = ' Tell me who it’s for: Cap, Man or Biz.'

  db = readDb()
  const tt = db.her_threads!.find(x => x.id === threadId)!
  if (read.title && tt.turns.length <= 2) tt.title = read.title.slice(0, 60)
  if (read.answers_question_id) { const q = tt.questions.find(x => x.id === read.answers_question_id); if (q) q.answered = true }
  const last = tt.turns[tt.turns.length - 1]; if (last.role === 'mandi') last.note_id = noteId
  tt.turns.push({ role: 'her', text: `${(read.reply || 'Got it.').slice(0, 1500)}${extra}`, at: nowIso(), handoff_ids: handoff ? [handoff.id] : [] })
  tt.updated_at = nowIso()
  writeDb(db)
  return { thread: getThread(threadId), handoff, note_id: noteId }
}

// ── Questions for Mandi: open, snoozed ("ask me next week"), retired, or handed to Cap ──
export const isOpenQuestion = (q: HerThread['questions'][number]) => !q.answered && !q.retired && !(q.snooze_until && q.snooze_until > nowIso())
// Strategy and craft calls (hooks, angles, messaging fit, formats, scheduling) belong to Cap, never to her.
export const isCapsCall = (q: string) => /\b(hooks?|messaging|strategy|strategic|align(s|ed|ment)?|captions?|angles?|headlines?|ctas?|best fits?|fits best|on[- ]brand|which (post|account|format|version|draft|script)|format|schedul\w*|calendar|post(ing)? time)\b/i.test(q)

export function setQuestion(id: string, action: 'retire' | 'snooze' | 'to_cap'): { ok: true; handoff_id?: string } | { error: string } {
  const db = readDb()
  for (const t of db.her_threads ?? []) {
    const q = t.questions.find(x => x.id === id)
    if (!q) continue
    if (q.answered || q.retired) return { error: 'That question is already closed.' }
    if (action === 'retire') q.retired = true
    else if (action === 'snooze') q.snooze_until = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString()
    t.updated_at = nowIso()
    if (action !== 'to_cap') { writeDb(db); return { ok: true } }
    q.answered = true; q.to_cap = true
    writeDb(db)
    const h = openHandoff({ kind: 'piece', from: 'commander', to: 'cap', what: cut(`Your call, not Mandi's: ${q.text}`, 280), parent_id: q.handoff_id ?? null, thread_id: t.id, note: `Man asked Mandi this; she says it's Cap's call. Decide it from the map and the messaging strategy and carry on. Ask her only for a fact only she has.` })
    return { ok: true, handoff_id: h.id }
  }
  return { error: 'No such question.' }
}

// ── Commander 1 · Read a note three ways, shred it, hand each piece on ──
type Piece = { to: 'cap' | 'biz' | 'notes' | 'her'; text: string; why: string; from_line: string; reading: 'said' | 'between_lines' | 'meta' }

const COMMANDER_RULES = `You are Commander (Man). ${ROLE_LINES.commander} Her handed you something Mandi said, as it is. Read it three ways: what it says outright; what is between the lines; and what it means against her goals, her accounts and the map. Then shred it into every usable piece (often 1 to 4) and decide where each goes:
- "cap": anything about content, posts, captions, the plan, the calendar or an account.
- "biz": business priorities, offers, prices, launches, money.
- "notes": not worth acting on now; it is stored with the reason (never deleted).
- "her": something only Mandi can answer, meaning a fact only she has (what happened, how she feels, her kids, her schedule, her own preference) or a yes/no on spending money. Write it as one short question to her. Strategy and craft are NEVER hers to answer: which hook, angle, caption, format, account, CTA or post fits best; what aligns with the messaging strategy or the map; when something runs. Those go to "cap" (or "biz" for offers, prices, launches) as a piece for them to decide. Never hand her own question back to her: if what she said is itself a question, answer it as a piece (for Cap, Biz or notes), and ask her only for what's truly missing.
For each piece give: text (what the piece IS, in one line), why (one line), from_line (the exact words of hers it came from), reading ("said", "between_lines" or "meta"; anything not said outright is YOUR reading, never presented as her words).
You never write the piece and never decide if or when it runs; that is Cap's or Biz's call. Keep the branches separate: Joyful Media (mindfulness: the Reset, @mandijoybeck) and WFH (the AI Mom podcast; AI services are paused). Never invent a fact.
Reply ONLY with JSON: {"pieces":[{"to":"","text":"","why":"","from_line":"","reading":""}],"summary":"one line: what the note became","ideas":[{"text":"","why":""}]}`

export async function runCommanderPickup(h: Handoff) {
  startAttempt(h.id)
  const db = readDb()
  const words = h.note ?? (h.ref?.type === 'note' ? db.notes.find(n => n.id === Number(h.ref!.id))?.body : '') ?? ''
  if (!words.trim()) return failHandoff(h.id, 'The note Her handed over is empty or missing.')
  const accounts = db.brand_accounts.filter(a => a.status === 'active').map(a => `- ${a.handle} (${branchOfAccount(a) ?? 'no branch'})`).join('\n')
  const goals = (db.goals ?? []).filter(g => g.active).slice(0, 8).map(g => `- ${g.title}`).join('\n')
  const products = (db.products ?? []).slice(0, 12).map(p => `- ${p.name} (${p.status})`).join('\n')
  let out: { pieces?: Piece[]; summary?: string; ideas?: { text?: string; why?: string }[] }
  try {
    out = JSON.parse(await fableText({ job: 'read_route', instructions: `${COMMANDER_RULES}\n\n${skillPrompt('commander-read-three-ways')}\n\n${ideaAsk('commander')}`, input: `GOALS:\n${goals}\n\nACCOUNTS:\n${accounts}\n\nPRODUCTS:\n${products}\n\nWHAT MANDI SAID (via Her):\n${Array.from(words).slice(0, 5000).join('')}`, json: true, maxTokens: 1200 }))
  } catch (e) {
    return failHandoff(h.id, `Commander couldn’t read it: ${e instanceof Error ? e.message : 'no answer'}`)
  }
  // A "question for her" that just repeats what she asked is dropped (it came back to her as an echo).
  const wordsOf = (x: string) => new Set(x.toLowerCase().match(/[a-z0-9']{3,}/g) ?? [])
  const said = wordsOf(words)
  const echo = (q: string) => { const w = [...wordsOf(q)]; return w.length > 0 && w.filter(x => said.has(x)).length / w.length >= 0.7 }
  const pieces = (out.pieces ?? []).filter(p => p && p.text && ['cap', 'biz', 'notes', 'her'].includes(p.to) && !(p.to === 'her' && echo(p.text))).slice(0, 8)
  // A strategy/craft question is Cap's call, not hers: send it to Cap instead of asking her.
  for (const p of pieces) if (p.to === 'her' && isCapsCall(p.text)) { p.to = 'cap'; p.why = `${p.why} (Strategy question: Cap decides it, Mandi isn't asked.)` }
  if (!pieces.length && (out.pieces ?? []).some(p => p?.to === 'her')) return completeHandoff(h.id, 'commander', 'That was a question from Mandi, not a task. Her answers questions herself; nothing to hand on.', [])
  if (!pieces.length) return failHandoff(h.id, 'Commander came back with no pieces. Retry, or say it another way.')

  const refs: HandoffRef[] = []
  const counts: Record<string, number> = {}
  for (const p of pieces) {
    counts[p.to] = (counts[p.to] ?? 0) + 1
    const label = p.reading === 'said' ? '' : ' (Commander’s reading)'
    if (p.to === 'cap' || p.to === 'biz') {
      const child = openHandoff({ kind: 'piece', from: 'commander', to: p.to, what: `${p.text}${label}`, parent_id: h.id, thread_id: h.thread_id, ref: h.ref, note: `Her words: “${p.from_line}”\nWhy: ${p.why}` })
      refs.push({ type: 'note', id: child.id, label: child.what })
      // Loop 10: an agent with no wired skill for this can't pick it up → the build log says so.
      if (p.to === 'biz') noSkill('biz', p.text)
    } else if (p.to === 'notes') {
      const n = createNote({ title: `Parked: ${p.text}`.slice(0, 120), body: `Her words: “${p.from_line}”\nWhy parked: ${p.why}\n(Commander, from a note Her handed over.)`, category: 'idea', source: 'rise', tags: ['parked', 'commander'], pinned: false })
      refs.push({ type: 'note', id: n.id, label: n.title })
    } else if (p.to === 'her' && h.thread_id) {
      const d = readDb(); const t = d.her_threads?.find(x => x.id === h.thread_id)
      if (t) { t.questions.push({ id: newId('q'), text: p.text, from: 'commander', handoff_id: h.id }); t.updated_at = nowIso(); writeDb(d) }
    }
  }
  const ideas = addIdeas('commander', out.ideas, `Commander’s read of: ${h.what ?? 'a note from Her'}`)
  const parts = [counts.cap && `${counts.cap} for Cap`, counts.biz && `${counts.biz} for Biz`, counts.notes && `${counts.notes} parked in Notes`, counts.her && `${counts.her} question${counts.her > 1 ? 's' : ''} for you`, ideas.length && `${ideas.length} idea${ideas.length > 1 ? 's' : ''} of his own for Her`].filter(Boolean)
  return completeHandoff(h.id, 'commander', `Became ${pieces.length} piece${pieces.length > 1 ? 's' : ''}: ${parts.join(', ')}. ${out.summary ?? ''}`.trim(), refs)
}
