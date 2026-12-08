// Phase 8 · C4: what's working. Every email RISE sends is logged once (db.sends via logSend).
// Resend's webhook tells us what happened next (delivered / opened / clicked / bounced / complained);
// we write that onto the same send record. A purchase that follows is read from product history
// (C1), never copied. Data only: Cap's copy suggestions come later.
import { readDb, type SendRecord } from './db'

type DbLike = { sends?: SendRecord[] }
export type ResendEvent = { type?: string; created_at?: string; data?: { email_id?: string; created_at?: string; to?: string[] | string; subject?: string } }
export type ResultKind = 'delivered' | 'opened' | 'clicked' | 'bounced' | 'complained'

const KIND: Record<string, ResultKind> = {
  'email.delivered': 'delivered', 'email.opened': 'opened', 'email.clicked': 'clicked',
  'email.bounced': 'bounced', 'email.complained': 'complained',
}
export const resultKind = (type?: string): ResultKind | null => (type && KIND[type]) || null

const MATCH_WINDOW_MS = 5 * 60 * 1000          // our log is written within seconds of Resend creating the email
const BOUGHT_WITHIN_MS = 14 * 86400000          // a purchase within 14 days of the email counts as "bought after"

/** Find the send this event is about: Resend's email id first, else the same recipient's send closest
 *  to the time Resend created the email (within 5 minutes). Returns null when nothing fits. */
export function findSend(sends: SendRecord[], ev: ResendEvent, email: string): SendRecord | null {
  const id = ev.data?.email_id
  if (id) { const hit = sends.find(s => s.resend_id === id); if (hit) return hit }
  const t = Date.parse(ev.data?.created_at ?? ev.created_at ?? '')
  if (!Number.isFinite(t)) return null
  let best: SendRecord | null = null, gap = Infinity
  for (const s of sends) {
    if (s.email !== email || s.status !== 'sent' || (id && s.resend_id && s.resend_id !== id)) continue
    const d = Math.abs(Date.parse(s.at) - t)
    if (d <= MATCH_WINDOW_MS && d < gap) { best = s; gap = d }
  }
  return best
}

/** Write one Resend event onto its send (caller saves the db). Returns how many sends it touched. */
export function applyResendEvent(db: DbLike, ev: ResendEvent): number {
  const kind = resultKind(ev.type)
  if (!kind) return 0
  const at = ev.created_at ?? new Date().toISOString()
  const to = (Array.isArray(ev.data?.to) ? ev.data!.to : [ev.data?.to]).filter(Boolean).map(e => String(e).trim().toLowerCase())
  let n = 0
  for (const email of to) {
    const s = findSend(db.sends ?? [], ev, email)
    if (!s) continue
    if (ev.data?.email_id && !s.resend_id) s.resend_id = ev.data.email_id
    if (kind === 'delivered') s.delivered_at ??= at
    else if (kind === 'opened') { s.opened_at ??= at; s.opens = (s.opens ?? 0) + 1; s.delivered_at ??= at }
    else if (kind === 'clicked') { s.clicked_at ??= at; s.clicks = (s.clicks ?? 0) + 1; s.opened_at ??= at; s.delivered_at ??= at }
    else if (kind === 'bounced') s.bounced_at ??= at
    else if (kind === 'complained') s.complained_at ??= at
    n++
  }
  return n
}

export type EmailRow = {
  key: string; subject: string; product: string | null; first_at: string; last_at: string
  sent: number; failed: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number
  bought: number; bought_products: string[]
}
export type EmailResults = { rows: EmailRow[]; tracking: { delivered: boolean; opens: boolean; clicks: boolean }; totals: Omit<EmailRow, 'key' | 'subject' | 'product' | 'first_at' | 'last_at' | 'bought_products'> }

/** One row per email (same product + subject), newest first. Counts are people, not events. */
export function emailResults(opts: { days?: number } = {}): EmailResults {
  const db = readDb()
  const since = opts.days ? Date.now() - opts.days * 86400000 : 0
  const sends = (db.sends ?? []).filter(s => Date.parse(s.at) >= since)
  const products = new Map((db.products ?? []).map(p => [p.id, p.name]))
  const buys = new Map<string, { at: number; product: string }[]>()
  for (const h of db.product_history ?? []) if (h.how === 'bought') {
    const l = buys.get(h.email) ?? []; l.push({ at: Date.parse(h.at), product: h.product_id }); buys.set(h.email, l)
  }
  const groups = new Map<string, SendRecord[]>()
  for (const s of sends) { const k = `${s.product ?? ''}|${s.subject}`; const l = groups.get(k) ?? []; l.push(s); groups.set(k, l) }
  const rows: EmailRow[] = [...groups.entries()].map(([key, l]) => {
    const ok = l.filter(s => s.status === 'sent')
    const people = (f: (s: SendRecord) => boolean) => new Set(ok.filter(f).map(s => s.email)).size
    const bought = new Set<string>(), what = new Set<string>()
    for (const s of ok) {
      const t = Date.parse(s.at)
      for (const b of buys.get(s.email) ?? []) if (b.at > t && b.at - t <= BOUGHT_WITHIN_MS) { bought.add(s.email); what.add(products.get(b.product) ?? b.product) }
    }
    const ats = l.map(s => s.at).sort()
    return {
      key, subject: l[0].subject, product: l[0].product ?? null, first_at: ats[0], last_at: ats[ats.length - 1],
      sent: people(() => true), failed: new Set(l.filter(s => s.status === 'failed').map(s => s.email)).size,
      delivered: people(s => !!s.delivered_at), opened: people(s => !!s.opened_at), clicked: people(s => !!s.clicked_at),
      bounced: people(s => !!s.bounced_at), complained: people(s => !!s.complained_at),
      bought: bought.size, bought_products: [...what],
    }
  }).sort((a, b) => b.last_at.localeCompare(a.last_at))
  const sum = (k: keyof EmailResults['totals']) => rows.reduce((n, r) => n + r[k], 0)
  return {
    rows,
    tracking: { delivered: sends.some(s => s.delivered_at), opens: sends.some(s => s.opened_at), clicks: sends.some(s => s.clicked_at) },
    totals: { sent: sum('sent'), failed: sum('failed'), delivered: sum('delivered'), opened: sum('opened'), clicked: sum('clicked'), bounced: sum('bounced'), complained: sum('complained'), bought: sum('bought') },
  }
}

/** For the "never opened" smart group: people we sent at least one TRACKED email (Resend told us it was
 *  delivered) who never opened any. Empty until open tracking is on, so nobody is wrongly flagged. */
export function neverOpened(sends: SendRecord[]): string[] {
  if (!sends.some(s => s.opened_at)) return []
  const tracked = new Set<string>(), opened = new Set<string>()
  for (const s of sends) {
    if (s.status !== 'sent') continue
    if (s.delivered_at) tracked.add(s.email)
    if (s.opened_at) opened.add(s.email)
  }
  return [...tracked].filter(e => !opened.has(e))
}
