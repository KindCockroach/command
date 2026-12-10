// Mandi's picks from the Trends tab (12-09). She clicks the hooks, formats, buzzwords and keywords
// she likes on the cards of the accounts she watches; they go on Cap's list. Ed reads that list
// every time he writes a card or captions (lib/cap.ts writeCaptions, lib/cardAudit.ts fillCardBasics),
// next to Cap's direction, and borrows one only where it fits the account, the reader and the post's job.
// No AI call here and no timer: it costs nothing. Ten's weekly trend note is switched off (tabled).
import { readDb, writeDb, type TrendPick } from './db'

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

/** One block for a writer's prompt; '' when she hasn't picked anything. */
export function trendPicksText(): string {
  const picks = listTrendPicks()
  if (!picks.length) return ''
  const lines = PICK_KINDS.map(k => {
    const xs = picks.filter(p => p.kind === k).slice(0, CAP[k])
    if (!xs.length) return ''
    const sep = k === 'hook' || k === 'format' ? '\n' : ', '
    const body = xs.map(p => k === 'hook' || k === 'format' ? `- ${p.text}${p.from_handle ? ` (${p.from_handle})` : ''}` : p.text).join(sep)
    return `${LABEL[k]}:${k === 'hook' || k === 'format' ? '\n' : ' '}${body}`
  }).filter(Boolean)
  return `MANDI'S PICKS FROM HER TRENDS TAB (hooks, formats and words she chose from accounts she watches). Use them where they fit THIS account, its reader and this post's job: borrow one hook structure and fill its [slots] with her story, or work in a buzzword or keyword naturally. Never copy another creator's content, never force one in, and skip them all if none fit.\n${lines.join('\n')}`
}
