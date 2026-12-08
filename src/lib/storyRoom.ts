// Cora's Story Room (Dec 2): Mandi's personal journalist and thought partner, and Full Send in one place.
//
// A story is a living record, not a one-time submission. She writes it, then keeps adding chapters
// (a detail, a correction, what happened next). Cora is the only voice in the room:
//   read   → her feedback (does it hold, which campaigns/accounts it serves, what's missing) + 5–10 hooks
//   say    → she talks with Mandi: answers, interviews one question at a time, and folds new details in as chapters
//   hooks  → 5–10 of the catchiest hooks/headlines she can write (not limited to Mandi's own words)
// Full Send writes the whole kit from EVERYTHING in the story and SAVES it. Every piece is editable,
// can go to the calendar through Cap (a card + a piece handoff Cap places), or back to Cora for a rework.
// The story is mirrored to one Note (tag 'story'), so Ed, Pod and Cap's lore lookup can draw on it.
import { readDb, writeDb, createNote, updateNote, createContent, getAllBrandAccounts, getProducts } from '@/lib/db'
import type { ContentType } from '@/lib/db'
import { fableText } from '@/lib/fable'
import { openHandoff } from '@/lib/handoffs'
import { goalContext } from '@/lib/goalProgress'
import { extractJsonObject, cut } from '@/lib/jsonkit'
import { writeStoryKit, type StoryKit } from '@/lib/storyKit'

export type RoomChapter = { id: string; text: string; at: string; kind: 'original' | 'chapter' }
export type RoomTurn = { role: 'cora' | 'mandi'; text: string; at: string }
export type RoomHook = { id: string; text: string; why?: string; kept?: boolean; used?: UseTarget[] }   // used: where Mandi put it in Full Send
export type RoomRead = { holds: boolean; why: string; serves: string[]; missing: string[]; at: string }
// What a caption needs to become a real post: the b-roll reel (on-screen words + what to film)
// or the talking-to-camera script (goes to Content Day once Cap has it).
export type PiecePair = { onscreen?: string; broll?: string; script?: string }
export type PairField = 'onscreen' | 'broll' | 'script'
export const PAIRED: Record<string, PairField[]> = { ig_short: ['onscreen', 'broll'], ig_story: ['script'] }
export type RoomPiece = {
  key: string; label: string; text: string
  pair?: PiecePair
  sendable: boolean                       // false = Cora's notes for Mandi (not a post)
  edited?: boolean                        // Mandi changed the words by hand
  sent?: { content_id: number; handoff_id: string; at: string } | null
}
export type StoryRoom = {
  id: string; title: string; core: boolean; note_id: number | null
  chapters: RoomChapter[]; chat: RoomTurn[]; hooks: RoomHook[]
  read: RoomRead | null; pieces: RoomPiece[]; kit_at: string | null
  created_at: string; updated_at: string
}

const now = () => new Date().toISOString()
const rid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

function all(): StoryRoom[] { return readDb().story_rooms ?? [] }
export function getRooms(): StoryRoom[] {
  return all().slice().sort((a, b) => Number(b.core) - Number(a.core) || b.updated_at.localeCompare(a.updated_at))
}
export function getRoom(id: string): StoryRoom | null { return all().find(r => r.id === id) ?? null }

function save(room: StoryRoom): StoryRoom {
  const db = readDb()
  db.story_rooms ??= []
  room.updated_at = now()
  const i = db.story_rooms.findIndex(r => r.id === room.id)
  if (i === -1) db.story_rooms.unshift(room); else db.story_rooms[i] = room
  writeDb(db)
  return room
}

// The whole story as one text: the original, then every chapter with its date.
export function fullStory(r: StoryRoom): string {
  return r.chapters.map((c, i) => i === 0 ? c.text : `— Later (${c.at.slice(0, 10)}): ${c.text}`).join('\n\n')
}

// Keep the story's Note in step, so the lore lookup (tag 'story') and Notes always have the latest.
function mirror(r: StoryRoom): StoryRoom {
  const body = `${fullStory(r)}\n\n— Cora's Story Room · ${r.chapters.length} part${r.chapters.length === 1 ? '' : 's'}${r.core ? ' · ⭐ core story' : ''}`
  const tags = ['story', 'free-write', 'story-room', ...(r.core ? ['core-story'] : [])]
  try {
    if (r.note_id && updateNote(r.note_id, { body, tags })) return r
    const n = createNote({ title: cut(`✍️ ${r.title}`, 120), body, category: 'idea', source: 'mine', tags, pinned: r.core })
    r.note_id = n.id
  } catch { /* the note is a mirror; the story itself is saved either way */ }
  return r
}

export function createRoom(data: { text: string; title?: string; note_id?: number | null }): StoryRoom | { error: string } {
  const text = String(data.text ?? '').trim()
  if (text.length < 20) return { error: 'Give Cora the story (a few sentences at least).' }
  const t = now()
  const room: StoryRoom = {
    id: rid('room'), title: cut(String(data.title ?? '').trim() || text.split(/[.\n!?]/)[0], 90) || 'Untitled story',
    core: false, note_id: data.note_id ?? null,
    chapters: [{ id: rid('ch'), text, at: t, kind: 'original' }],
    chat: [], hooks: [], read: null, pieces: [], kit_at: null, created_at: t, updated_at: t,
  }
  return save(mirror(room))
}

export function addChapter(id: string, text: string): StoryRoom | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const t = String(text ?? '').trim(); if (!t) return { error: 'Write the new part first.' }
  r.chapters.push({ id: rid('ch'), text: t, at: now(), kind: 'chapter' })
  return save(mirror(r))
}
export function editChapter(id: string, chapterId: string, text: string): StoryRoom | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const c = r.chapters.find(x => x.id === chapterId); if (!c) return { error: 'No such part.' }
  const t = String(text ?? '').trim(); if (!t) return { error: 'A part can’t be empty.' }
  c.text = t
  return save(mirror(r))
}
export function setRoom(id: string, patch: { title?: string; core?: boolean }): StoryRoom | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  if (typeof patch.title === 'string' && patch.title.trim()) r.title = cut(patch.title.trim(), 90)
  if (typeof patch.core === 'boolean') { r.core = patch.core; if (r.note_id) try { updateNote(r.note_id, { pinned: r.core }) } catch { /* ok */ } }
  return save(mirror(r))
}
export function deleteRoom(id: string): { ok: true } {
  const db = readDb(); db.story_rooms = (db.story_rooms ?? []).filter(r => r.id !== id); writeDb(db)
  return { ok: true }   // her words stay in Notes
}

// ── Cora ────────────────────────────────────────────────────────────────────
const CORA = `You are Cora, Mandi's personal journalist and thought partner, and the only voice in her Story Room. Writing is her soul work; these stories are the source of everything she makes. You are warm, direct and honest: you tell her what's strong, what's missing and where a story can go. You never invent facts about her life (no new events, numbers, ages, places or quotes). Never name a real person or a child in anything public. Joyful Media (mindfulness, motherhood, inner life, the Reset, @mandijoybeck, Medium) and AI Mom (AI, the podcast, WFH) are separate businesses and never cross-promote.`

const HOOK_RULES = `HOOKS: the most scroll-stopping hooks and headlines you can write for content made from this story. They do NOT have to be in her words; they DO have to be true to her story (no invented events or numbers). Mix the mechanics: a confession, a contradiction, a strangely specific detail, a bold claim, a "nobody tells you" line, a number she really lived, a question a stranger can't leave unanswered. Each under 14 words. No "journey", "unlock", "embrace", "navigating", "the power of", "lessons I learned", "transform". Never a real person's or a child's name.`

async function mapContext(): Promise<string> {
  const accounts = getAllBrandAccounts().filter(a => a.status === 'active' && !a.mirrors_account_id)
    .map(a => `- ${a.handle} (${a.platform}${a.branch_id ? `, ${a.branch_id}` : ''}): ${cut(a.topic, 140)}`).join('\n')
  const campaigns = getProducts().filter(p => p.status === 'live' || p.status === 'soon')
    .map(p => `- ${p.name}${p.price ? ` (${p.price})` : ''}: ${cut(p.mission, 120)}`).join('\n')
  const goals = await goalContext().catch(() => '')
  return `ACTIVE ACCOUNTS:\n${accounts || 'none'}\n\nCURRENT CAMPAIGNS / PRODUCTS (live or coming soon):\n${campaigns || 'none'}\n\nGOALS:\n${goals || 'none set'}`
}

const hooksFrom = (list: unknown): RoomHook[] => (Array.isArray(list) ? list : [])
  .map(h => typeof h === 'string' ? { text: h } : h as { text?: string; why?: string })
  .filter(h => h?.text?.trim())
  .slice(0, 10)
  .map(h => ({ id: rid('hk'), text: String(h.text).trim(), why: h.why ? String(h.why) : undefined }))

// Cora reads the whole story: feedback, her first interview question, and 5–10 hooks.
export async function coraRead(id: string): Promise<StoryRoom | { error: string }> {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  let out: { holds?: boolean; why?: string; serves?: string[]; missing?: string[]; reply?: string; hooks?: unknown }
  try {
    out = JSON.parse(extractJsonObject(await fableText({ job: 'plan_judge', json: true, useClaude: true, maxTokens: 2500,
      instructions: `${CORA}
Mandi just gave you a story. Read ALL of it and give her your honest read. Write every field TO her (you, your), never about her in the third person:
- holds: does it hold as a story (a turn, a stranger would care, it's hers to tell)?
- why: one or two plain sentences on what makes it matter (or what's keeping it from holding).
- serves: which of her CURRENT campaigns, accounts and goals (from the map below) this story can feed, each as one short line "where — how".
- missing: the details that would make it land harder, only things only she knows (up to 4).
- reply: what you say to her now, in the room: your read in 2–4 warm, direct sentences, then ONE interview question (the most important missing detail).
- hooks: 5 to 10 hooks/headlines. ${HOOK_RULES}
Reply ONLY with JSON: {"holds":true,"why":"","serves":[""],"missing":[""],"reply":"","hooks":[{"text":"","why":"the mechanic, 3 words"}]}`,
      input: `${await mapContext()}\n\nTHE STORY: ${r.title}\n${cut(fullStory(r), 12000)}`,
    })))
  } catch (e) { return { error: `Cora couldn’t finish her read (${e instanceof Error ? e.message : 'no answer'}). Try again.` } }
  const r2 = getRoom(id)!; const t = now()
  r2.read = { holds: out.holds !== false, why: String(out.why ?? ''), serves: (out.serves ?? []).map(String).slice(0, 8), missing: (out.missing ?? []).map(String).slice(0, 4), at: t }
  const fresh = hooksFrom(out.hooks)
  if (fresh.length) r2.hooks = [...r2.hooks.filter(h => h.kept || h.used?.length), ...fresh]
  if (out.reply) r2.chat.push({ role: 'cora', text: String(out.reply), at: t })
  return save(r2)
}

// Mandi says something in the room. Cora answers; new story details become a chapter (her words).
export async function coraSay(id: string, message: string): Promise<StoryRoom | { error: string }> {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const msg = String(message ?? '').trim(); if (!msg) return { error: 'Say something to Cora first.' }
  r.chat.push({ role: 'mandi', text: msg, at: now() }); save(r)
  const convo = r.chat.slice(-14).map(m => `${m.role === 'mandi' ? 'MANDI' : 'CORA'}: ${m.text}`).join('\n')
  let out: { reply?: string; chapter?: string | null; hooks?: unknown }
  try {
    out = JSON.parse(extractJsonObject(await fableText({ job: 'write_short', json: true, useClaude: true, maxTokens: 2000,
      instructions: `${CORA}
You're mid-conversation with Mandi about ONE story (below). Do what a great journalist-partner does:
- If her message ADDS to the story (a new detail, what happened next, a correction, a later chapter), return it as "chapter": HER words, cleaned up only enough to read as a paragraph (fix typos; never add facts). Otherwise chapter = null.
- If she asks what the story is for, how to use it, where it fits, or what you think, answer her straight, using the map below.
- If she asks for hooks/headlines, put 5–10 in "hooks" (${HOOK_RULES}). Otherwise hooks = [].
- reply: 1–4 sentences, warm and direct. When a chapter was added, say what it changes about the story. Usually end with ONE next interview question, unless she's asking you something or wrapping up.
Reply ONLY with JSON: {"reply":"","chapter":null,"hooks":[]}`,
      input: `${await mapContext()}\n\nTHE STORY SO FAR: ${r.title}\n${cut(fullStory(r), 10000)}\n\n${r.read ? `YOUR LAST READ: ${r.read.why}\nMissing: ${r.read.missing.join(' · ')}\n\n` : ''}THE CONVERSATION:\n${convo}`,
    })))
  } catch (e) {
    const r3 = getRoom(id)!; r3.chat.push({ role: 'cora', text: `⚠ I lost my train of thought (${e instanceof Error ? e.message : 'no answer'}). Say that again?`, at: now() }); return save(r3)
  }
  const r2 = getRoom(id)!; const t = now()
  if (out.chapter && String(out.chapter).trim()) r2.chapters.push({ id: rid('ch'), text: String(out.chapter).trim(), at: t, kind: 'chapter' })
  const fresh = hooksFrom(out.hooks)
  if (fresh.length) r2.hooks = [...r2.hooks.filter(h => h.kept || h.used?.length), ...fresh]
  r2.chat.push({ role: 'cora', text: String(out.reply || 'Got it.'), at: t })
  return save(out.chapter ? mirror(r2) : r2)
}

export async function coraHooks(id: string, direction?: string): Promise<StoryRoom | { error: string }> {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  let out: { hooks?: unknown }
  try {
    out = JSON.parse(extractJsonObject(await fableText({ job: 'write_short', json: true, useClaude: true, maxTokens: 1500,
      instructions: `${CORA}\nWrite 8 to 10 NEW hooks/headlines for content made from this story. ${HOOK_RULES}${direction ? `\nMANDI'S DIRECTION (follow it): ${direction}` : ''}\nDon't repeat the ones she already has.\nReply ONLY with JSON: {"hooks":[{"text":"","why":"the mechanic, 3 words"}]}`,
      input: `THE STORY: ${r.title}\n${cut(fullStory(r), 10000)}\n\nHOOKS SHE ALREADY HAS:\n${r.hooks.map(h => `- ${h.text}`).join('\n') || 'none'}`,
    })))
  } catch (e) { return { error: `Cora couldn’t write hooks (${e instanceof Error ? e.message : 'no answer'}).` } }
  const fresh = hooksFrom(out.hooks)
  if (!fresh.length) return { error: 'The hooks came back empty. Try again.' }
  const r2 = getRoom(id)!; r2.hooks = [...r2.hooks.filter(h => h.kept || h.used?.length), ...fresh]
  return save(r2)
}
export function setHook(id: string, hookId: string, patch: { kept?: boolean; text?: string }): StoryRoom | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const h = r.hooks.find(x => x.id === hookId); if (!h) return { error: 'No such hook.' }
  if (typeof patch.kept === 'boolean') h.kept = patch.kept
  if (typeof patch.text === 'string' && patch.text.trim()) h.text = patch.text.trim()
  return save(r)
}

// ── Full Send ───────────────────────────────────────────────────────────────
const PIECES: { key: string; label: string; sendable: boolean; from: (k: StoryKit) => string; pair?: (k: StoryKit) => PiecePair }[] = [
  { key: 'medium', label: 'Medium article', sendable: true, from: k => [k.medium_article?.title, k.medium_article?.subtitle, '', k.medium_article?.body].filter(x => x !== undefined).join('\n').trim() },
  { key: 'ig_short', label: 'Instagram caption (short) · b-roll reel', sendable: true, from: k => k.instagram_caption_1 ?? '',
    pair: k => ({ onscreen: k.instagram_caption_1_onscreen ?? '', broll: k.instagram_caption_1_broll ?? '' }) },
  { key: 'ig_story', label: 'Instagram caption (story) · talking to camera', sendable: true, from: k => k.instagram_caption_2 ?? '',
    pair: k => ({ script: k.instagram_caption_2_script ?? '' }) },
  { key: 'carousel', label: 'Carousel slides', sendable: true, from: k => (k.carousel_slides ?? []).map((s, i) => `Slide ${i + 1}: ${s.replace(/^slide\s*\d+\s*[:.-]\s*/i, '')}`).join('\n') },
  { key: 'tiktok', label: 'Reel / TikTok opening line', sendable: true, from: k => k.tiktok_hook ?? '' },
  { key: 'standup', label: 'Stand-up bit', sendable: true, from: k => k.standup_bit ?? '' },
  { key: 'threads', label: 'Threads post', sendable: true, from: k => k.threads_post ?? '' },
  { key: 'substack', label: 'Substack subject line', sendable: true, from: k => k.substack_subject ?? '' },
  { key: 'truth', label: 'Cora’s notes: the truth of it', sendable: false, from: k => [k.final_summary, '', k.summary, '', `Why it matters to you: ${k.why_meaningful_to_mandi}`, `Why it matters to her: ${k.why_meaningful_to_others}`, `Where the funny is: ${k.funny_angle}`].join('\n').trim() },
  { key: 'reflect', label: 'Cora’s notes: questions to go deeper', sendable: false, from: k => [k.clarifying_reflection, ...(k.reflection_questions ?? [])].filter(Boolean).map(q => `• ${q}`).join('\n') },
]

export async function fullSend(id: string): Promise<StoryRoom | { error: string }> {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const kept = r.hooks.filter(h => h.kept)
  const hooks = (kept.length ? kept : r.hooks).slice(0, 10)
  const talk = r.chat.filter(m => m.role === 'mandi').slice(-10).map(m => `- ${m.text}`).join('\n')
  const extra = [
    r.read ? `CORA'S TAKE: ${r.read.why}${r.read.serves.length ? `\nWhere it fits now: ${r.read.serves.join(' · ')}` : ''}` : '',
    hooks.length ? `HOOKS TO LEAD WITH (Mandi ${kept.length ? 'starred these' : 'has these'}; open the captions, slides and article with the strongest of them, reworded to fit):\n${hooks.map(h => `- ${h.text}`).join('\n')}` : '',
    talk ? `WHAT MANDI TOLD CORA IN THE ROOM (true details, use them):\n${talk}` : '',
  ].filter(Boolean).join('\n\n')
  let kit: StoryKit
  try { kit = await writeStoryKit(fullStory(r), r.title, extra) }
  catch (e) { return { error: `Full Send didn’t finish (${e instanceof Error ? e.message : 'no answer'}). Your story is safe; try again.` } }
  const r2 = getRoom(id)!
  // Pieces already sent to Cap stay as they were; everything else is rewritten.
  const sentKeep = new Map(r2.pieces.filter(p => p.sent).map(p => [p.key, p]))
  r2.pieces = PIECES.map(p => sentKeep.get(p.key) ?? { key: p.key, label: p.label, text: p.from(kit), sendable: p.sendable, sent: null, ...(p.pair ? { pair: p.pair(kit) } : {}) })
    .filter(p => p.text.trim())
  // Lines she already put in place ("Use this") stay where she put them.
  for (const h of r2.hooks) for (const t of h.used ?? []) placeLine(r2, t, h.text)
  r2.kit_at = now()
  r2.chat.push({ role: 'cora', text: `Full Send is done: ${r2.pieces.filter(p => p.sendable).length} pieces below. Edit any of them right in the box. 📅 sends one to Cap for the calendar; ✏️ hands it back to me with a note.`, at: r2.kit_at })
  return save(r2)
}

// ── "Use this": a hook (or any line born of the story) straight into a Full Send piece ──
export type UseTarget = 'medium_title' | 'ig_onscreen' | 'slide1' | 'tiktok' | 'threads' | 'substack'
export const USE_TARGETS: { target: UseTarget; piece: string; label: string }[] = [
  { target: 'medium_title', piece: 'medium', label: 'Medium headline' },
  { target: 'ig_onscreen', piece: 'ig_short', label: 'On-screen text (b-roll reel)' },
  { target: 'slide1', piece: 'carousel', label: 'Carousel slide 1' },
  { target: 'tiktok', piece: 'tiktok', label: 'Reel / TikTok opening line' },
  { target: 'threads', piece: 'threads', label: 'Threads post' },
  { target: 'substack', piece: 'substack', label: 'Substack subject line' },
]
// One-line pieces can be made from the line alone, before Full Send has run.
const STANDALONE: UseTarget[] = ['tiktok', 'threads', 'substack']

// Puts the line in its spot. Returns false when the piece isn't there yet (or is already with Cap).
function placeLine(r: StoryRoom, target: UseTarget, line: string): boolean {
  const spot = USE_TARGETS.find(u => u.target === target); if (!spot) return false
  let p = r.pieces.find(x => x.key === spot.piece)
  if (p?.sent) return false
  if (!p) {
    if (!STANDALONE.includes(target)) return false
    const def = PIECES.find(d => d.key === spot.piece)!
    p = { key: def.key, label: def.label, text: '', sendable: def.sendable, sent: null }
    const order = PIECES.map(d => d.key)
    r.pieces = [...r.pieces, p].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  }
  if (target === 'medium_title') { const lines = p.text.split('\n'); lines[0] = line; p.text = lines.join('\n') }
  else if (target === 'slide1') {
    const lines = p.text ? p.text.split('\n') : []
    const i = lines.findIndex(l => /^slide\s*1\s*[:.-]/i.test(l))
    if (i === -1) lines.unshift(`Slide 1: ${line}`); else lines[i] = `Slide 1: ${line}`
    p.text = lines.join('\n')
  }
  else if (target === 'ig_onscreen') p.pair = { ...(p.pair ?? {}), onscreen: line }
  else p.text = line
  p.edited = true
  return true
}

// hook_id: a hook from Cora's list (it gets starred and remembers where it went, so Full Send keeps it there).
// text: any other line (a piece's line, a "where it can go" line).
export function putLine(id: string, target: string, opts: { hook_id?: string; text?: string }): { room: StoryRoom; note: string } | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const spot = USE_TARGETS.find(u => u.target === target); if (!spot) return { error: 'No such spot.' }
  const hook = opts.hook_id ? r.hooks.find(h => h.id === opts.hook_id) : undefined
  if (opts.hook_id && !hook) return { error: 'No such hook.' }
  const line = (hook?.text ?? String(opts.text ?? '')).trim().replace(/\s*\n+\s*/g, ' ')
  if (!line) return { error: 'Nothing to use.' }
  const piece = r.pieces.find(x => x.key === spot.piece)
  if (piece?.sent) return { error: `The ${piece.label.toLowerCase()} is already with Cap (card #${piece.sent.content_id}). Edit the card itself.` }
  const placed = placeLine(r, target as UseTarget, line)
  if (!placed && !hook) return { error: `Run Full Send first; then this can go into the ${spot.label}.` }
  if (hook) {
    hook.kept = true
    hook.used = [...new Set([...(hook.used ?? []), target as UseTarget])]
    // One line per spot: no other hook claims it anymore.
    for (const h of r.hooks) if (h !== hook && h.used?.includes(target as UseTarget)) h.used = h.used.filter(t => t !== target)
  }
  return { room: save(r), note: placed ? `In the ${spot.label} now.` : `Saved: Full Send will put it in the ${spot.label}.` }
}

export function editPiece(id: string, key: string, text: string, field?: string): StoryRoom | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const p = r.pieces.find(x => x.key === key); if (!p) return { error: 'No such piece.' }
  if (field && field !== 'text') {
    if (!(PAIRED[key] ?? []).includes(field as PairField)) return { error: 'That piece has no such part.' }
    p.pair = { ...(p.pair ?? {}), [field]: String(text ?? '') }
  } else p.text = String(text ?? '')
  p.edited = true
  return save(r)
}

// Write the matching on-screen text + b-roll (short caption) or the to-camera script (story caption)
// for a caption as it reads NOW. Used when a piece has none yet, and after a rework.
async function writePair(r: StoryRoom, p: RoomPiece): Promise<PiecePair> {
  const fields = PAIRED[p.key]; if (!fields) return p.pair ?? {}
  const ask = p.key === 'ig_short'
    ? `"onscreen": the on-screen text for a B-ROLL REEL that carries this caption: 1-3 short lines over the footage, a hook that opens a gap the caption closes. NOT the caption's first line (two different doors).
"broll": the b-roll to film: 1-2 concrete, filmable shots from her life that fit the story (hands, objects, places; never a child's face). Plain, e.g. "Slow shot of your hands unrolling a yoga mat on the bedroom floor at night".`
    : `"script": a 30-45 second TALKING-TO-CAMERA script that goes with this caption: what she says out loud, first person, conversational. Opens on a spoken hook, tells the scene and the turn, lands one line. It does NOT read the caption aloud; it's the spoken layer of the same story. Short stage directions in [brackets] only if needed.`
  const out = JSON.parse(extractJsonObject(await fableText({ job: 'write_short', json: true, useClaude: true, maxTokens: 1500,
    instructions: `${CORA}
This Instagram caption needs its match so it can be made.
${ask}
Reply ONLY with JSON: {${fields.map(f => `"${f}":""`).join(',')}}`,
    input: `THE STORY: ${r.title}
${cut(fullStory(r), 6000)}

THE CAPTION:
${p.text}`,
  }))) as PiecePair
  return Object.fromEntries(fields.map(f => [f, String(out[f] ?? '').trim()])) as PiecePair
}

export async function pairPiece(id: string, key: string): Promise<StoryRoom | { error: string }> {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const p = r.pieces.find(x => x.key === key); if (!p) return { error: 'No such piece.' }
  if (!PAIRED[key]) return { error: 'That piece doesn’t need a match.' }
  let pair: PiecePair
  try { pair = await writePair(r, p) } catch (e) { return { error: `Cora couldn’t write it (${e instanceof Error ? e.message : 'no answer'}).` } }
  const r2 = getRoom(id)!; const p2 = r2.pieces.find(x => x.key === key)!
  p2.pair = { ...(p2.pair ?? {}), ...pair }
  return save(r2)
}

export async function reworkPiece(id: string, key: string, note: string): Promise<StoryRoom | { error: string }> {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const p = r.pieces.find(x => x.key === key); if (!p) return { error: 'No such piece.' }
  let text: string
  try {
    text = (await fableText({ job: key === 'medium' ? 'write_long' : 'write_short', useClaude: true, maxTokens: key === 'medium' ? 5000 : 1500,
      instructions: `${CORA}\nRework ONE piece of the Full Send for Mandi. Follow her note exactly. Keep it the same kind of piece (${p.label}), keep what's working, use only true details from the story. Reply with ONLY the new piece, no preamble.${key === 'carousel' ? ' Keep the "Slide N:" lines.' : ''}`,
      input: `THE STORY: ${r.title}\n${cut(fullStory(r), 8000)}\n\nTHE PIECE NOW (${p.label}):\n${p.text}\n\nMANDI'S NOTE: ${String(note ?? '').trim() || 'Make it land harder.'}`,
    })).trim()
  } catch (e) { return { error: `Cora couldn’t rework it (${e instanceof Error ? e.message : 'no answer'}).` } }
  if (!text) return { error: 'The rework came back empty. Try again.' }
  let pair: PiecePair | null = null
  if (PAIRED[key]) { try { pair = await writePair({ ...r }, { ...p, text }) } catch { /* keep the old match */ } }
  const r2 = getRoom(id)!; const p2 = r2.pieces.find(x => x.key === key)!
  p2.text = text; p2.edited = false
  if (pair) p2.pair = { ...(p2.pair ?? {}), ...pair }
  r2.chat.push({ role: 'cora', text: `Reworked the ${p2.label.toLowerCase()}${note?.trim() ? `: “${cut(note.trim(), 80)}”` : ''}.`, at: now() })
  return save(r2)
}

// 📅 One piece → a card, handed to Cap, who picks the account and the date and puts it on the calendar.
export function sendPiece(id: string, key: string): { room: StoryRoom; handoff_id: string } | { error: string } {
  const r = getRoom(id); if (!r) return { error: 'No such story.' }
  const p = r.pieces.find(x => x.key === key); if (!p) return { error: 'No such piece.' }
  if (!p.sendable) return { error: 'This one is Cora’s notes for you, not a post.' }
  if (p.sent) return { error: `Already with Cap (card #${p.sent.content_id}).` }
  if (key === 'ig_story' && !p.pair?.script?.trim()) return { error: 'Write its script first (the ✨ button), so it can go to Content Day.' }
  const text = p.text.trim(); if (!text) return { error: 'The piece is empty.' }
  const kept = r.hooks.find(h => h.kept)?.text ?? r.hooks[0]?.text ?? ''
  const base = { status: 'idea' as const, tags: ['story-room', `room-${r.id}`, `piece-${key}`], river_source: 'story-room', source_context: cut(fullStory(r), 4000),
    notes: `From Cora’s Story Room: “${r.title}” · ${p.label}. Mandi sent it to Cap for the calendar.`, note_id: r.note_id ?? undefined }
  const lines = text.split('\n')
  const card = key === 'medium' ? createContent({ ...base, title: cut(lines[0], 120), description: lines.slice(1).join('\n').trim(), type: 'post' as ContentType, platforms: ['medium'] })
    : key === 'substack' ? createContent({ ...base, title: cut(text, 120), description: '', type: 'post' as ContentType, platforms: ['substack'] })
    : key === 'threads' ? createContent({ ...base, title: cut(`${r.title} · Threads`, 120), description: text, type: 'post' as ContentType, platforms: ['threads'] })
    : key === 'carousel' ? createContent({ ...base, title: cut(`${r.title} · carousel`, 120), onscreen_text: text, description: '', type: 'carousel' as ContentType, platforms: [] })
    : key === 'tiktok' ? createContent({ ...base, title: cut(`${r.title} · reel`, 120), onscreen_text: text, script: text, description: '', type: 'video' as ContentType, platforms: [] })
    : key === 'standup' ? createContent({ ...base, title: cut(`${r.title} · stand-up bit`, 120), script: text, description: '', type: 'video' as ContentType, platforms: [] })
    : key === 'ig_short' ? createContent({ ...base, title: cut(`${r.title} · b-roll reel`, 120), onscreen_text: p.pair?.onscreen?.trim() || kept, description: text,
        type: 'video' as ContentType, platforms: ['instagram'], image_prompt: p.pair?.broll ?? '',
        notes: `${base.notes}\nFormat: b-roll reel (no talking).${p.pair?.broll?.trim() ? `\nWhat to film: ${p.pair.broll.trim().replace(/\n+/g, ' ')}` : ''}` })
    : key === 'ig_story' ? createContent({ ...base, title: cut(`${r.title} · to camera`, 120), onscreen_text: kept, description: text, script: p.pair?.script ?? '',
        type: 'video' as ContentType, platforms: ['instagram'], shoot_format: 'talking_head',
        notes: `${base.notes}\nFormat: talking head.${p.pair?.script?.trim() ? ' The script is on the card: it shows up on Content Day to film, in the order of its calendar date.' : ''}` })
    : createContent({ ...base, title: cut(`${r.title} · ${p.label}`, 120), onscreen_text: kept, description: text, type: 'post' as ContentType, platforms: [] })
  const h = openHandoff({ kind: 'piece', from: 'mandi', to: 'cap', content_id: card.id,
    what: cut(`Cora’s Story Room, “${r.title}”: the ${p.label.toLowerCase()}. Mandi wants it on the calendar. Pick the account and the date.`, 300),
    ref: { type: 'card', id: card.id, label: card.title } })
  p.sent = { content_id: card.id, handoff_id: h.id, at: now() }
  return { room: save(r), handoff_id: h.id }
}
