// Phase 4: handoff receipts — the one way agents pass work to each other.
//
// Every handoff says who it is from and to, what it is, the card or record it is about,
// its status (open → done, or failed with the reason) and a receipt of what was produced.
// An automated handoff that sits open too long reads as STUCK. Failed and stuck ones stay
// visible with a retry (acceptance scenario 6); nothing is ever marked done without a receipt.

import { readDb, writeDb, logActivity, type Handoff, type HandoffAgent, type HandoffKind, type HandoffRef } from './db'
import { SKILL_FOR_KIND, ranSkill } from './skills'

const nowIso = () => new Date().toISOString()

// Handoffs an agent picks up by itself. If one of these is still open after this long,
// the run died (a restart, a timeout) and it shows as stuck with a retry.
export const AUTO_KINDS: HandoffKind[] = ['footage_in', 'write', 'review', 'ed_check', 'rewrite', 'her_note', 'winners_in', 'film_now', 'email_write', 'email_review', 'email_rewrite', 'sweep', 'story', 'longform_write', 'longform_check', 'substack_series', 'substack_outline', 'story_find', 'interview_prep', 'interview_shape', 'card_fix', 'notes_mine', 'capacity_trim', 'trend_pick', 'script_rewrite', 'fill_gap', 'realign', 'cap_steer', 'series_script']
// Does code actually run this handoff? The ONLY honest answer to "who picks it up". A kind/agent pair
// with no runner is a gap: the health check flags it within a day, by name, instead of promising a pickup.
// Biz isn't built yet (12-10): a piece for Biz used to sit open forever ("Gap: nothing in RISE runs this").
// Until Biz has its own runner, Cap runs Biz pieces too (told they were meant for Biz).
export const isCapPiece = (h: Pick<Handoff, 'kind' | 'to'>) => h.kind === 'piece' && (h.to === 'cap' || h.to === 'biz')
export const hasRunner = (h: Pick<Handoff, 'kind' | 'to'>) => (AUTO_KINDS.includes(h.kind) && (h.kind !== 'cap_steer' || h.to === 'cap')) || isCapPiece(h)
export const STUCK_MS = 10 * 60 * 1000

export const AGENT_LABEL: Record<HandoffAgent, string> = {
  mandi: 'You', her: 'Her', commander: 'Man', cap: 'Cap', ed: 'Ed', rex: 'Rex', pod: 'Pod', biz: 'Biz',
  cora: 'Cora', owl: 'Owl', ten: 'Ten', fin: 'Fin',
  notes: 'Notes', build_log: 'Build log', posted: 'Posted',
}

export type HandoffView = Handoff & { state: 'open' | 'waiting' | 'stuck' | 'done' | 'failed'; can_retry: boolean; title?: string }

export function viewHandoff(h: Handoff, titles?: Map<number, string>): HandoffView {
  const auto = AUTO_KINDS.includes(h.kind)
  let state: HandoffView['state'] = h.status
  if (h.status === 'open') state = auto ? (Date.now() - Date.parse(h.updated_at) > STUCK_MS ? 'stuck' : 'open') : 'waiting'
  return { ...h, state, can_retry: (auto && (state === 'failed' || state === 'stuck')) || (h.kind === 'story_check' && state === 'failed') || (isCapPiece(h) && state === 'failed'), title: h.content_id && titles ? titles.get(h.content_id) : undefined }
}

export function listHandoffs(f: { to?: string; from?: string; status?: string; content_id?: number; thread_id?: string; kind?: string; limit?: number; hideDismissed?: boolean } = {}): HandoffView[] {
  const db = readDb()
  const titles = new Map(db.content.map(c => [c.id, c.title]))
  return (db.handoffs ?? [])
    .map(normalize)
    .filter(h => (!f.to || h.to === f.to) && (!f.from || h.from === f.from) && (!f.kind || h.kind === f.kind)
      && (!f.content_id || h.content_id === f.content_id) && (!f.thread_id || h.thread_id === f.thread_id) && !(f.hideDismissed && h.dismissed_at))
    .map(h => viewHandoff(h, titles))
    .filter(h => !f.status || h.status === f.status || h.state === f.status)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, f.limit ?? 500)
}

export function getHandoff(id: string): Handoff | null {
  const h = (readDb().handoffs ?? []).find(x => x.id === id)
  return h ? normalize(h) : null
}

// Phase 3 records predate from/to/what on every kind; read them the same way.
function normalize(h: Handoff): Handoff {
  return { ...h, media_urls: h.media_urls ?? [], missing: h.missing ?? [], content_id: h.content_id ?? null, what: h.what ?? (h.kind === 'footage_in' ? 'Footage landed: brief the writers' : undefined) }
}

let seq = 0
export function openHandoff(data: {
  kind: HandoffKind; from: HandoffAgent; to: HandoffAgent; what: string
  content_id?: number | null; ref?: HandoffRef | null; account_id?: string | null; note?: string
  parent_id?: string | null; thread_id?: string | null; calendar_item_id?: string | null; skit?: Handoff['skit']
}, opts: { log?: boolean } = {}): Handoff {
  const db = readDb()
  db.handoffs ??= []
  const now = nowIso()
  const h: Handoff = {
    id: `ho_${Date.now().toString(36)}_${(++seq).toString(36)}${db.handoffs.length}`,
    kind: data.kind, from: data.from, to: data.to, what: data.what.slice(0, 300),
    content_id: data.content_id ?? null, ref: data.ref ?? null, account_id: data.account_id ?? null,
    calendar_item_id: data.calendar_item_id ?? null, media_urls: [], missing: [], status: 'open',
    ...(data.skit ? { skit: data.skit } : {}),
    ...(data.note ? { note: data.note.slice(0, 2000) } : {}),
    parent_id: data.parent_id ?? null, thread_id: data.thread_id ?? null, attempts: 0,
    created_at: now, updated_at: now,
  }
  db.handoffs.push(h)
  writeDb(db)
  if (opts.log !== false) logActivity({ type: 'handoff', icon: '↪︎', source: data.from, account_id: h.account_id, content_id: h.content_id,
    title: `${AGENT_LABEL[h.from]} → ${AGENT_LABEL[h.to]}: ${h.what}`.slice(0, 140) })
  // Cap works Man's pieces on his own, right away (queued one at a time; lib/capPieces.ts).
  if (isCapPiece(h)) setTimeout(() => { void import('./capPieces').then(m => m.queueCapPiece(h)).catch(() => null) }, 50)
  return h
}

function patch(id: string, fn: (h: Handoff) => void): Handoff | null {
  const db = readDb()
  const h = (db.handoffs ?? []).find(x => x.id === id)
  if (!h) return null
  fn(h)
  h.updated_at = nowIso()
  writeDb(db)
  return normalize(h)
}

// A run began (first try or a retry): it is open again and counts an attempt.
export function startAttempt(id: string): Handoff | null {
  return patch(id, h => { h.status = 'open'; h.error = null; h.dismissed_at = null; h.attempts = (h.attempts ?? 0) + 1 })
}

/** Mandi sets a receipt aside: it leaves Home, Activity's "needs attention" and the health check. Nothing is deleted. */
export function dismissHandoff(id: string): Handoff | null {
  return patch(id, h => { h.dismissed_at = new Date().toISOString() })
}

export function completeHandoff(id: string, by: string, receipt: string, refs: HandoffRef[] = [], skillId?: string | null): Handoff | null {
  // Phase 6 (Loop 10): every receipt names the skill the agent ran, and the run is counted.
  const kind = (readDb().handoffs ?? []).find(x => x.id === id)?.kind
  const sid = skillId === null ? null : skillId ?? (kind ? SKILL_FOR_KIND[kind] : undefined)
  const tag = sid ? ranSkill(sid) : ''
  const full = tag && !receipt.includes(tag) ? `${receipt} · ${tag}` : receipt
  const h = patch(id, x => { x.status = 'done'; x.done_at = nowIso(); x.done_by = by; x.receipt = Array.from(full).slice(0, 1200).join(''); x.receipt_refs = refs; x.error = null })
  if (h) logActivity({ type: 'handoff_done', icon: '✓', source: by, account_id: h.account_id, content_id: h.content_id,
    title: `${AGENT_LABEL[h.to]} finished: ${h.what ?? h.kind}`.slice(0, 140), detail: receipt.slice(0, 300) })
  return h
}

export function failHandoff(id: string, error: string): Handoff | null {
  const h = patch(id, x => { x.status = 'failed'; x.error = (error || 'It failed without saying why.').slice(0, 500) })
  if (h) logActivity({ type: 'handoff_failed', icon: '⚠️', source: h.to, account_id: h.account_id, content_id: h.content_id,
    title: `${AGENT_LABEL[h.to]} couldn’t finish: ${h.what ?? h.kind}`.slice(0, 140), detail: h.error ?? undefined })
  return h
}

// Mandi (or a later agent) closes a waiting handoff by hand: still needs a line saying why.
export function closeByHand(id: string, by: string, receipt: string): Handoff | null {
  return completeHandoff(id, by, receipt || 'Closed by hand.')
}
