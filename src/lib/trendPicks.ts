// Mandi's picks from the Trends tab (12-09). She clicks the hooks, formats, buzzwords and keywords
// she likes on the cards of the accounts she watches; they go on Cap's list. Ed reads that list
// every time he writes a card or captions (lib/cap.ts writeCaptions, lib/cardAudit.ts fillCardBasics),
// next to Cap's direction, and borrows one only where it fits the account, the reader and the post's job.
// No AI call here and no timer: it costs nothing. Ten's weekly trend note is switched off (tabled).
import { readDb, writeDb, type TrendPick, type ContentPiece } from './db'
import { FILL_LAW, nicheFor } from './hookFill'

export const PICK_KINDS: TrendPick['kind'][] = ['hook', 'format', 'buzzword', 'keyword']
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function listTrendPicks(): TrendPick[] {
  return [...(readDb().trend_picks ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/** Adds a pick (or returns the one already there: same kind + same text). */
export function addTrendPick(p: { kind: string; text: string; watch_id: number }): TrendPick | { error: string } {
  const kind = p.kind as TrendPick['kind']
  const text = String(p.text ?? '').trim().slice(0, 400)
  if (!PICK_KINDS.includes(kind)) return { error: 'kind must be hook, format, buzzword or keyword' }
  if (!text) return { error: 'text required' }
  const db = readDb()
  db.trend_picks ??= []
  const have = db.trend_picks.find(x => x.kind === kind && norm(x.text) === norm(text))
  if (have) return have
  const w = (db.watch_accounts ?? []).find(x => x.id === Number(p.watch_id))
  const pick: TrendPick = {
    id: `tp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kind, text, watch_id: Number(p.watch_id) || 0, from_handle: w?.handle ?? '', created_at: new Date().toISOString(),
  }
  db.trend_picks.push(pick)
  writeDb(db)
  return pick
}

/** Her note on a pick ('' clears it). */
export function noteTrendPick(id: string, note: string): TrendPick | null {
  const db = readDb()
  const p = (db.trend_picks ?? []).find(x => x.id === id)
  if (!p) return null
  if (note.trim()) p.note = note.trim(); else delete p.note
  writeDb(db)
  return p
}

export function removeTrendPick(id: string): boolean {
  const db = readDb()
  const before = (db.trend_picks ?? []).length
  db.trend_picks = (db.trend_picks ?? []).filter(x => x.id !== id)
  if (db.trend_picks.length === before) return false
  writeDb(db)
  return true
}

const LABEL: Record<TrendPick['kind'], string> = { hook: 'Hook templates', format: 'Formats', buzzword: 'Buzzwords', keyword: 'Keywords' }
const CAP: Record<TrendPick['kind'], number> = { hook: 15, format: 10, buzzword: 25, keyword: 25 }

/** One block for a writer's prompt ('' when she hasn't picked anything), plus hookFor: the writer answers with
 *  the tag of the hook it used ("H2") and hookFor turns that back into her favorited template, so the card
 *  remembers where its hook came from (trend_hooks → the Trends tab's "Hooks that became posts"). */
export function trendPicksForWriter(accountId?: string | null): { text: string; ask: string; hookFor: (tag: unknown, ...lines: (string | undefined)[]) => string | undefined } {
  const picks = listTrendPicks()
  const hooks = picks.filter(p => p.kind === 'hook').slice(0, CAP.hook)
  // The tag only counts when a line he wrote still carries the template's own words (he sometimes claims one he didn't use).
  const hookFor = (tag: unknown, ...lines: (string | undefined)[]) => {
    const m = String(tag ?? '').trim().match(/^\[?H(\d+)\]?\b/i)
    const text = m ? hooks[Number(m[1]) - 1]?.text : undefined
    return text && lines.some(l => l && sharesTemplate(text, l)) ? text : undefined
  }
  const ask = hooks.length ? `trend_hook: if you built this on one of Mandi's picked hook templates (H1, H2…), its tag, like "H2". If you didn't, "". Be honest: this is how she sees which hooks became posts.` : ''
  if (!picks.length) return { text: '', ask, hookFor }
  const her = (p: TrendPick) => p.note ? ` (Mandi's note: ${p.note.replace(/\s+/g, ' ')})` : ''
  const lines = PICK_KINDS.map(k => {
    const xs = picks.filter(p => p.kind === k).slice(0, CAP[k])
    if (!xs.length) return ''
    const sep = k === 'hook' || k === 'format' ? '\n' : ', '
    const body = xs.map((p, i) => k === 'hook' || k === 'format' ? `- ${k === 'hook' ? `H${i + 1}: ` : ''}${p.text}${p.from_handle ? ` (${p.from_handle})` : ''}${her(p)}` : `${p.text}${her(p)}`).join(sep)
    return `${LABEL[k]}:${k === 'hook' || k === 'format' ? '\n' : ' '}${body}`
  }).filter(Boolean)
  const text = `MANDI'S PICKS FROM HER TRENDS TAB (hooks, formats and words she chose from accounts she watches). Use them where they fit THIS account, its reader and this post's job: borrow one hook structure and fill in every gap yourself, or work in a buzzword or keyword naturally. Where a pick has Mandi's note, follow the note: it says how she wants it used. Never copy another creator's content, never force one in, and skip them all if none fit.\n${lines.join('\n')}${hooks.length ? `\n${FILL_LAW}\n${nicheFor(accountId)}` : ''}`
  return { text, ask, hookFor }
}

// ── Hooks that became posts (12-11) ──
// A favorited hook counts as written when a post was built on it: either Ed said so (trend_hooks), or the
// post's opening words follow the template. The word match also catches posts written elsewhere (Quick Post,
// Mandi herself) and is strict on purpose: a template with too few fixed words never matches by words.
const words = (s: string) => ` ${s.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
export function sharesTemplate(template: string, line: string): boolean {
  const own = [...new Set(words(template.replace(/\[[^\]]*\]/g, ' ')).trim().split(' ').filter(Boolean))]
  const said = new Set(words(line.split('\n').slice(0, 3).join(' ')).trim().split(' '))
  return own.length > 0 && own.filter(w => said.has(w)).length / own.length >= 0.4
}
export function followsTemplate(template: string, line: string): boolean {
  const open = /^\s*["“'(]?\s*\[/.test(template)
  const parts = template.split(/\[[^\]]*\]/).map(words).filter(p => p.trim())
  const sizes = parts.map(p => p.trim().split(' ').length)
  const total = sizes.reduce((a, b) => a + b, 0)
  if (!(Math.max(0, ...sizes) >= 3 || (total >= 4 && sizes.some(n => n >= 2)))) return false
  const text = words(line)
  let at = 0
  for (const [i, p] of parts.entries()) {
    const found = text.indexOf(p, at)
    if (found < 0 || (i === 0 && !open && found !== 0)) return false
    at = found + p.length - 1
  }
  return true
}

export type HookPost = { id: number; title: string; line: string; account_id: string; handle: string; state: 'waiting' | 'answers' | 'approved' | 'posted' }
export type WrittenHook = { id: string; text: string; from_handle: string; posts: HookPost[] }

const GONE = new Set(['declined', 'trash', 'deleted'])
const stateOf = (c: ContentPiece): HookPost['state'] =>
  ['published', 'archived'].includes(c.status) ? 'posted' : ['approved', 'scheduled'].includes(c.status) ? 'approved' : c.open_questions?.length ? 'answers' : 'waiting'

/** Her favorited hooks that have a post written from them, hooks with posts waiting for her first. */
export function writtenHooks(): WrittenHook[] {
  const hooks = listTrendPicks().filter(p => p.kind === 'hook')
  if (!hooks.length) return []
  const db = readDb()
  const handles = new Map(db.brand_accounts.map(a => [a.id, a.handle]))
  const cards = db.content.filter(c => !GONE.has(c.status) && c.account_id && handles.has(c.account_id)).map(c => {
    const first = (s?: string | null) => (s ?? '').split('\n').map(l => l.replace(/^\s*Slide\s*\d+\s*[:.\-–]\s*/i, '').trim()).find(Boolean) ?? ''
    return { c, from: [c.trend_hooks?.hook, c.trend_hooks?.caption].filter(Boolean).map(t => norm(t!)),
      lines: [c.onscreen_text, c.hook, c.script, c.description, ...(c.platform_posts ?? []).map(p => p.caption)].map(first).filter(Boolean) }
  }).filter(x => x.lines.length)
  return hooks.map(h => ({
    id: h.id, text: h.text, from_handle: h.from_handle,
    posts: cards.filter(x => x.from.includes(norm(h.text))
      // by words: only posts touched since she favorited it (older ones didn't come from her pick)
      || ((x.c.updated_at ?? x.c.created_at ?? '') >= h.created_at && x.lines.some(l => followsTemplate(h.text, l))))
      .map(x => ({ id: x.c.id, title: x.c.title, line: (x.lines.find(l => followsTemplate(h.text, l)) ?? x.lines[0]).slice(0, 220), account_id: x.c.account_id!, handle: handles.get(x.c.account_id!)!, state: stateOf(x.c) })),
  })).filter(h => h.posts.length)
    .sort((a, b) => Number(b.posts.some(p => p.state === 'waiting')) - Number(a.posts.some(p => p.state === 'waiting')))
}
