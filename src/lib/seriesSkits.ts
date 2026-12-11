// 12-11: a run of skits for one series, from ONE template Mandi wrote (saved in Notes).
//   Cap proposes scenarios  → they sit on her Home board as his ideas (agent_ideas, with `skit`).
//   She says yes to one     → series_script (Cap → Ed): Ed writes it to the template → a real card.
//   Scenarios SHE named     → no yes needed, straight to series_script.
// `skip_approval` (her order, per request) makes the card approved as it lands, so it goes straight to
// Content Day. Without it the card waits in the account's To review list like any other post.
// The runner is runSeriesScript (agentRun.ts). Scripts are written one at a time.
import { readDb, writeDb, createContent, getAllNotes, logActivity, type AgentIdea, type Handoff } from './db'
import { openHandoff, startAttempt, completeHandoff, failHandoff } from './handoffs'
import { fableText } from './fable'
import { craftFor } from './craft'
import { ROLE_LINES } from './roles'
import { setSeries } from './cardOps'
import { cut, extractJsonObject } from './jsonkit'

export type SkitJob = { scenario: string; series: string; account_id: string; template_note_id: number; skip_approval: boolean; hers: boolean }
const nowIso = () => new Date().toISOString()
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const newId = () => `idea_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const run = (id: string) => { setTimeout(() => { void import('./agentRun').then(m => m.runHandoff(id)).catch(() => null) }, 50) }

/** Cap's scenarios → Mandi's board, each one its own yes or no. Scenarios already proposed for the series are skipped. */
export function proposeSkits(o: Omit<SkitJob, 'scenario' | 'hers'>, scenarios: { text: string; why?: string }[]): { added: AgentIdea[]; skipped: number } | { error: string } {
  if (!getAllNotes().some(n => n.id === o.template_note_id)) return { error: `No note #${o.template_note_id}: save the template to Notes first.` }
  const db = readDb()
  db.agent_ideas ??= []
  const seen = new Set(db.agent_ideas.filter(i => i.skit && key(i.skit.series) === key(o.series)).map(i => key(i.skit!.scenario)))
  const added: AgentIdea[] = []
  let skipped = 0
  for (const s of scenarios.slice(0, 30)) {
    const text = cut(s.text.trim(), 300)
    if (!text || seen.has(key(text))) { skipped++; continue }
    seen.add(key(text))
    const now = nowIso()
    const idea: AgentIdea = { id: newId(), from: 'cap', lane: 'campaigns and series', text, why: cut(s.why?.trim() ?? '', 300) || undefined, source: `Scenarios for “${o.series}”`,
      status: 'with_her', skit: { ...o, scenario: text, hers: false }, created_at: now, updated_at: now }
    db.agent_ideas.push(idea); added.push(idea)
  }
  if (added.length) {
    writeDb(db)
    logActivity({ type: 'plan', icon: '💡', source: 'cap', account_id: o.account_id, content_id: null, title: `Cap put ${added.length} “${cut(o.series, 40)}” scenario${added.length === 1 ? '' : 's'} on your board`, detail: 'Yes on one sends it to Ed to script.' })
  }
  return { added, skipped }
}

/** One scenario → Ed. The job itself rides on the handoff, so a retry needs nothing else. */
export function openSeriesScript(job: SkitJob): Handoff {
  const h = openHandoff({ kind: 'series_script', from: 'cap', to: 'ed', account_id: job.account_id,
    what: `Script for “${job.series}”: ${job.scenario}`, ref: { type: 'note', id: job.template_note_id, label: 'The template' }, skit: job })
  run(h.id)
  return h
}

/** Scenarios Mandi named herself: no yes needed. One she already has being written or written is skipped. */
export function writeHerSkits(o: Omit<SkitJob, 'scenario' | 'hers'>, scenarios: string[]): { opened: Handoff[]; skipped: number } | { error: string } {
  if (!getAllNotes().some(n => n.id === o.template_note_id)) return { error: `No note #${o.template_note_id}: save the template to Notes first.` }
  const have = new Set((readDb().handoffs ?? []).filter(h => h.kind === 'series_script').map(h => { const j = jobOf(h); return j ? `${key(j.series)}|${key(j.scenario)}` : '' }))
  const opened: Handoff[] = []
  let skipped = 0
  for (const raw of scenarios.slice(0, 30)) {
    const scenario = cut(raw.trim(), 300)
    const k = `${key(o.series)}|${key(scenario)}`
    if (!scenario || have.has(k)) { skipped++; continue }
    have.add(k)
    opened.push(openSeriesScript({ ...o, scenario, hers: true }))
  }
  return { opened, skipped }
}

const jobOf = (h: Handoff): SkitJob | null => h.skit?.scenario && h.skit.series && h.skit.account_id && h.skit.template_note_id ? h.skit : null

// The older cards are titled "Day 9/30 — …" and Ed copies that with a number he made up. The order is hers.
const noDay = (s?: string) => (s ?? '').replace(/\bday\s*\d+\s*(\/|of)\s*\d+\s*[—–:·-]*\s*/gi, '').trim()

let chain: Promise<unknown> = Promise.resolve()
export function runSeriesScript(h: Handoff): Promise<void> {
  const next = chain.then(() => writeOne(h))
  chain = next.catch(() => undefined)
  return next
}

async function writeOne(h: Handoff) {
  const job = jobOf(h)
  startAttempt(h.id)
  if (!job) { failHandoff(h.id, 'The scenario is missing from this handoff.'); return }
  const tpl = getAllNotes().find(n => n.id === job.template_note_id)
  if (!tpl) { failHandoff(h.id, `The template (Note #${job.template_note_id}) isn’t in Notes any more.`); return }
  const others = readDb().content.filter(c => c.series && key(c.series.name) === key(job.series) && c.status !== 'archived' && (c.script ?? '').trim()).sort((a, b) => b.id - a.id)
  let out: { title?: string; hook?: string; onscreen_text?: string; script?: string }
  try {
    out = JSON.parse(extractJsonObject(await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 5000,
      instructions: `You are Ed, Mandi's short-form writer. ${ROLE_LINES.ed} Cap is handing you ONE scenario for a series she films herself, playing both parts. Write the script to HER TEMPLATE.

THE TEMPLATE IS THE STRUCTURE. Hit every beat in it, in its order. Don't add beats, don't skip any, don't name them in the script.
- One line per turn, as "Woman: …" and "Inner Child: …" (or the labels the template names). Short lines that are easy to say out loud. Stage directions only where they help her act it, in (parentheses).
- The memory is ONE specific thing that commonly happens to children: a place, an object, what was said. Different from every memory in THE OTHER SKITS.
- The belief is said out loud early, in the child's words, and the grown woman answers it with a reasonable perspective, never a lecture and never therapy talk.
- The ending is the template's ending, tied to the present-day scenario, with a little lightness in it.
- If the scenario names a family member doing something hurtful, keep the truth of the moment and leave out who: "someone at the table", "the grown-ups".
- No medical advice: never say to take, skip or change a medication.
- No hashtags, captions or calls to action. This is a script to film.
"title" = the belief or moment in plain words, under 60 characters. "hook" = the first spoken line. "onscreen_text" = one headline a stranger understands in a second. Never leave it empty. Never write a day or part number anywhere ("Day 9/30"): Mandi decides the order she posts them in.

${craftFor(job.account_id)}

Reply ONLY with JSON: {"title":"","hook":"","onscreen_text":"","script":""}`,
      input: `THE SERIES: ${job.series}\n\nHER TEMPLATE (Note #${tpl.id}):\n${cut(tpl.body, 6000)}\n\nTHE SCENARIO${job.hers ? ' (her words)' : ' (Cap’s idea, she said yes)'}: ${job.scenario}\n\nTHE OTHER SKITS IN THE SERIES (match how they sound; don't reuse their memories, beliefs or jokes):\n${others.slice(0, 8).map((c, i) => `--- ${c.title}\n${cut(c.script ?? '', i < 3 ? 1600 : 350)}`).join('\n') || '(none yet)'}` })))
  } catch (e) { failHandoff(h.id, `Ed couldn’t write it: ${e instanceof Error ? e.message : 'no answer'}`); return }
  const script = (out.script ?? '').trim()
  if (script.length < 120) { failHandoff(h.id, 'Ed’s script came back empty or too short. Retry.'); return }

  const title = cut(noDay(out.title) || job.scenario, 120)
  const card = createContent({ title, script, onscreen_text: cut(noDay(out.onscreen_text) || title, 200), status: job.skip_approval ? 'approved' : 'ready', type: 'video',
    account_id: job.account_id, tags: ['skit', 'series-script'], mandi_requested: true, river_source: 'series-script', note_id: tpl.id,
    notes: `${job.series} · scenario${job.hers ? ' from Mandi' : ' from Cap, Mandi said yes'}: ${job.scenario}${job.skip_approval ? '\nStraight to Content Day on Mandi’s order (no separate approval).' : ''}` })
  const d = readDb()
  const c = d.content.find(x => x.id === card.id)
  if (c && out.hook?.trim()) { c.hook = cut(out.hook.trim(), 300); writeDb(d) }
  const s = setSeries([card.id], job.series)
  const part = 'error' in s ? null : s.cards[0]?.part
  completeHandoff(h.id, 'ed', `Scripted “${card.title}” (card #${card.id}${part ? `, part ${part}` : ''}). ${job.skip_approval ? 'In Content Day, ready to film.' : 'Waiting in its account for your approval.'}`, [{ type: 'card', id: card.id, label: card.title }])
}
