import { NextRequest, NextResponse } from 'next/server'
import { readDb, writeDb, getAllBrandAccounts } from '@/lib/db'
import type { Belief, ScriptDraft, ScriptChatTurn, Db } from '@/lib/db'
import { ensureRoster, mintCharacter } from '@/lib/characters'
import { fableText } from '@/lib/fable'
import { CRAFT_RULES } from '@/lib/craft'
import { extractJsonObject, cut } from '@/lib/jsonkit'
import { SHELVES, tidyBelief, guessShelf, findTwin, type Shelf } from '@/lib/beliefs'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Create › Script. Mandi writes skits line by line (character | line) under ONE belief.
//   GET                       → her scripts, her beliefs (with how many skits each), the character roster
//   POST save   {script}      → upsert a draft (and its belief; a new character name joins the roster)
//   POST delete {id}
//   POST belief {name, shelf} → move a belief to another shelf
//   POST chat   {id, to: 'ed'|'dar', text, script} → Ed (script doctor) or Dar (brainstorm partner) answers. 'man' still maps to Dar.
//   POST past   → one read of her past skit cards: names the beliefs they were about (SOP), once
// "Hand to Ed" reuses /api/story/script (Ed's writer's room) and its Send to Cap (existing Cap runner).

const SOP = `BELIEF NAMING SOP: a belief is a sentence she'd say out loud (not a label), 3–8 words, present tense, sentence case, no period, never "I believe". Name the TRUTH the skit lands on, not the lie it pokes at. One belief = one argument: if a skit fits an existing belief, use that one. Shelves are fixed: ${SHELVES.map(s => `${s.id} (${s.what})`).join(', ')}.`

const asText = (s: Pick<ScriptDraft, 'lines'>) => s.lines.filter(l => l.line.trim()).map(l => l.who.trim() ? `${l.who.trim()}: ${l.line.trim()}` : l.line.trim()).join('\n')

function upsertBelief(db: Db, name: string, script = '', from: Belief['from'] = 'mandi'): Belief | null {
  const n = tidyBelief(name)
  if (!n) return null
  db.beliefs ??= []
  const have = db.beliefs.find(b => b.name.toLowerCase() === n.toLowerCase())
  if (have) return have
  const b: Belief = { name: n, shelf: guessShelf(n, script), from, created_at: new Date().toISOString() }
  db.beliefs.push(b)
  return b
}

function view(db: Db) {
  const scripts = (db.scripts ?? []).slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const beliefs = (db.beliefs ?? []).map(b => {
    const mine = scripts.filter(s => s.belief.toLowerCase() === b.name.toLowerCase())
    return { ...b, count: mine.length + (b.card_ids?.length ?? 0), last: mine[0]?.updated_at ?? b.created_at }
  }).sort((a, b) => b.last.localeCompare(a.last))
  return { scripts, beliefs, characters: ensureRoster(db).filter(c => c.status === 'active').map(c => c.name), shelves: SHELVES.map(({ id, label, emoji, what }) => ({ id, label, emoji, what })) }
}

// The Skit Library (?library=1): her Script-tab drafts + the skits already on cards, one list, newest first.
// A card a draft already sent to Cap is shown on that draft (not twice). Archived cards are included;
// the library only shows them under its Archived chip.
export type LibraryItem = {
  key: string; kind: 'draft' | 'card'; id: string | number; belief: string; shelf: Shelf | null
  title: string; text: string; cast: string[]; status: string; account: string | null; at: string; cards?: number[]
}
function library(db: Db): LibraryItem[] {
  const beliefOf = new Map<number, string>()
  for (const b of db.beliefs ?? []) for (const id of b.card_ids ?? []) beliefOf.set(id, b.name)
  const shelfOf = (name: string) => (db.beliefs ?? []).find(b => b.name.toLowerCase() === name.toLowerCase())?.shelf ?? (name ? guessShelf(name) : null)
  const handle = new Map(getAllBrandAccounts().map(a => [a.id, a.handle]))
  const fromDrafts = new Set((db.scripts ?? []).flatMap(s => s.content_ids ?? []))
  const items: LibraryItem[] = []
  for (const s of db.scripts ?? []) {
    const text = asText(s)
    if (!text && !s.belief) continue
    items.push({ key: `d:${s.id}`, kind: 'draft', id: s.id, belief: s.belief, shelf: shelfOf(s.belief), title: s.lines.find(l => l.line.trim())?.line.slice(0, 90) ?? 'Empty draft',
      text, cast: Array.from(new Set(s.lines.filter(l => l.line.trim()).map(l => l.who.trim()).filter(Boolean))), status: s.status, account: null, at: s.updated_at, cards: s.content_ids ?? [] })
  }
  for (const c of db.content) {
    const script = (c.script ?? '').trim()
    if (!script || fromDrafts.has(c.id)) continue   // archived skits come too: the library hides them behind their own chip
    const isSkit = (c.characters ?? []).length >= 2 || (c.tags ?? []).some(t => t === 'skit' || t === 'script-studio')
    if (!isSkit) continue
    const belief = beliefOf.get(c.id) ?? (c.notes ?? '').match(/Belief: “([^”]+)”/)?.[1] ?? ''
    items.push({ key: `c:${c.id}`, kind: 'card', id: c.id, belief, shelf: belief ? shelfOf(belief) : null, title: c.title || script.slice(0, 90),
      text: cut(script, 6000), cast: c.characters ?? [], status: c.status, account: c.account_id ? handle.get(c.account_id) ?? null : null, at: c.published_at || c.updated_at || c.created_at })
  }
  return items.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
}

export async function GET(req: NextRequest) {
  const db = readDb()
  if (req.nextUrl.searchParams.get('library')) return NextResponse.json({ items: library(db) })
  return NextResponse.json(view(db))
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const db = readDb()
  db.scripts ??= []

  if (body.action === 'save') {
    const s = body.script as Partial<ScriptDraft> | undefined
    if (!s) return NextResponse.json({ error: 'Nothing to save.' }, { status: 400 })
    const now = new Date().toISOString()
    const lines = (Array.isArray(s.lines) ? s.lines : []).slice(0, 60).map(l => ({ who: cut(String(l?.who ?? ''), 40), line: cut(String(l?.line ?? ''), 2000) }))
    const belief = tidyBelief(String(s.belief ?? ''))
    let row = s.id ? db.scripts.find(x => x.id === s.id) : undefined
    if (!row) {
      row = { id: s.id || `scr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, belief, lines, status: 'draft', chat: [], created_at: now, updated_at: now }
      db.scripts.push(row)
    }
    row.belief = belief; row.lines = lines; row.dial = s.dial ?? row.dial ?? null; row.updated_at = now
    if (s.status && ['draft', 'with_ed', 'sent'].includes(s.status)) row.status = s.status
    if (Array.isArray(s.content_ids)) row.content_ids = Array.from(new Set([...(row.content_ids ?? []), ...s.content_ids.map(Number).filter(Boolean)]))
    if (belief) upsertBelief(db, belief, asText(row))
    // A character name she typed that RISE doesn't know yet joins the roster (Content Day's rail uses it too),
    // only when she's done (mint: Hand to Ed), never on autosave, so half-typed names never land there.
    ensureRoster(db)
    if (body.mint) {
    const known = new Set((db.characters ?? []).flatMap(c => [c.name, ...(c.aliases ?? [])]).map(n => n.toLowerCase()))
    for (const who of new Set(lines.filter(l => l.line.trim()).map(l => l.who.trim()).filter(Boolean))) if (!known.has(who.toLowerCase())) mintCharacter(db, who, 'mandi')
    }
    writeDb(db)
    return NextResponse.json({ ok: true, script: row, ...view(db) })
  }

  if (body.action === 'delete') {
    db.scripts = db.scripts.filter(x => x.id !== body.id)
    writeDb(db)
    return NextResponse.json({ ok: true, ...view(db) })
  }

  if (body.action === 'belief') {
    const b = (db.beliefs ?? []).find(x => x.name === body.name)
    if (!b) return NextResponse.json({ error: 'No belief by that name.' }, { status: 404 })
    if (SHELVES.some(s => s.id === body.shelf)) b.shelf = body.shelf as Shelf
    writeDb(db)
    return NextResponse.json({ ok: true, ...view(db) })
  }

  if (body.action === 'chat') {
    const to: 'ed' | 'dar' = body.to === 'dar' || body.to === 'man' ? 'dar' : 'ed'   // 12-09: Dar replaced Man as the brainstorm partner
    const text = String(body.text ?? '').trim()
    if (!text) return NextResponse.json({ error: 'Say something first.' }, { status: 400 })
    const draft = body.script as Partial<ScriptDraft> | undefined
    const belief = tidyBelief(String(draft?.belief ?? ''))
    const lines = asText({ lines: Array.isArray(draft?.lines) ? draft!.lines as ScriptDraft['lines'] : [] })
    const row = draft?.id ? db.scripts.find(x => x.id === draft.id) : undefined
    const history = (row?.chat ?? []).filter(t => t.to === to || (to === 'dar' && t.to === 'man')).slice(-12).map(t => `${t.who === 'mandi' ? 'MANDI' : to.toUpperCase()}: ${t.text}`).join('\n')
    const sameBelief = belief ? db.scripts.filter(s => s.id !== draft?.id && s.belief.toLowerCase() === belief.toLowerCase()).slice(0, 3).map(s => `---\n${cut(asText(s), 700)}`).join('\n') : ''
    const otherBeliefs = (db.beliefs ?? []).slice(0, 40).map(b => b.name).join(' · ')
    const who = to === 'ed'
      ? `You are Ed, Mandi's short-form writer and script doctor. She is writing a skit line by line (character: line). Help her make it land: tighter lines that are easy to say out loud, a clear turn, escalation, a better button at the end, and funnier through surprise and strangely specific detail. Keep HER voice and HER characters. When you suggest lines, write them as "Character: line" so she can paste them straight into a row. Be brief: a few sentences or a few lines, never an essay. Never name a real person or a child; use the role.`
      : `You are Dar (said "Dare": Download Awareness Ready), Mandi's brainstorm partner and thought partner. She's writing skits. Your job is to pull the skit out of HER: her lived experience, what really happened, what she said or wished she'd said. Ask ONE question at a time and follow the thread ("when did you first notice it?", "what did it cost you?", "what would you tell her?"). Warm, direct and brave: dare to say what needs said and name what she's circling around. Don't preach. When she asks for ideas, offer 3–5 premises, twists or new skits on the same belief built from what SHE has told you, turning ONE dial (who's in it, where it happens, what's at stake), then ask which one has heat. Short beats long. Keep her belief names tidy: if the belief she typed duplicates one she already has, say so and suggest the old name. Never name a real person or a child.`
    try {
      const reply = await fableText({ job: to === 'ed' ? 'write_short' : 'read_route', maxTokens: 1200,
        instructions: `${who}\n\n${SOP}\n\n${to === 'ed' ? CRAFT_RULES : ''}`,
        input: `BELIEF: ${belief || '(not picked yet)'}\nHER SCRIPT SO FAR:\n${lines || '(empty)'}\n${sameBelief ? `\nOTHER SKITS SHE WROTE ON THIS BELIEF:\n${sameBelief}\n` : ''}${otherBeliefs ? `\nHER BELIEFS: ${otherBeliefs}\n` : ''}${history ? `\nTHIS CHAT SO FAR:\n${history}\n` : ''}\nMANDI: ${cut(text, 3000)}` })
      const now = new Date().toISOString()
      const turns: ScriptChatTurn[] = [{ who: 'mandi', to, text, at: now }, { who: to, to, text: reply.trim(), at: now }]
      if (row) { row.chat = [...(row.chat ?? []), ...turns].slice(-80); writeDb(db) }
      return NextResponse.json({ reply: reply.trim(), turns })
    } catch (e) {
      return NextResponse.json({ error: `${to === 'ed' ? 'Ed' : 'Dar'} couldn’t answer (${e instanceof Error ? e.message : 'no reply'}). Try again.` }, { status: 502 })
    }
  }

  if (body.action === 'past') {
    // Her past skits: cards with 2+ characters and a script. One read names their beliefs per the SOP.
    const done = new Set((db.beliefs ?? []).flatMap(b => b.card_ids ?? []))
    const skits = db.content.filter(c => (c.characters ?? []).length >= 2 && (c.script ?? '').trim() && !done.has(c.id)).slice(-80)
    if (!skits.length) return NextResponse.json({ ok: true, found: 0, note: 'No past skits left to read.', ...view(db) })
    let out: { beliefs?: { name: string; shelf: string; card_ids: number[] }[] }
    try {
      out = JSON.parse(extractJsonObject(await fableText({ job: 'extract', json: true, maxTokens: 3000,
        instructions: `You sort Mandi's past skits by the belief each one lands. ${SOP}\nGroup skits that make the SAME argument under ONE belief. Prefer FEWER beliefs. If one already exists in EXISTING, reuse its exact name.\nReply ONLY with JSON: {"beliefs":[{"name":"","shelf":"","card_ids":[0]}]}`,
        input: `EXISTING: ${(db.beliefs ?? []).map(b => b.name).join(' · ') || '(none)'}\n\nSKITS:\n${skits.map(c => `#${c.id} ${cut(c.title ?? '', 80)}\n${cut(c.script ?? '', 400)}`).join('\n\n')}` })))
    } catch (e) {
      return NextResponse.json({ error: `Couldn’t read your past skits (${e instanceof Error ? e.message : 'no answer'}).` }, { status: 502 })
    }
    const ids = new Set(skits.map(c => c.id))
    let found = 0
    for (const g of out.beliefs ?? []) {
      const cards = (g.card_ids ?? []).map(Number).filter(id => ids.has(id))
      if (!cards.length) continue
      const twin = findTwin(g.name, db.beliefs ?? [])
      const b = twin ?? upsertBelief(db, g.name, '', 'past_skits')
      if (!b) continue
      if (!twin && SHELVES.some(s => s.id === g.shelf) && b.from === 'past_skits') b.shelf = g.shelf as Shelf
      b.card_ids = Array.from(new Set([...(b.card_ids ?? []), ...cards]))
      found++
    }
    writeDb(db)
    return NextResponse.json({ ok: true, found, ...view(db) })
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
