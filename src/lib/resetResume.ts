// Dec 8, 2026 (Mandi): no Resets until the next paid one on a date she picks (Jan 10, 2027).
// One step, preview first: set the Reset rhythm to start on that Sunday and pause everything before
// it, take the phantom Reset events off the calendar, and hold Reset-promo posts written for Resets
// that aren't happening. Backup before writing. Nothing is deleted: cards are archived or held.
import { readDb, writeDb, backupDb, logActivity, type ContentPiece } from './db'
import { getPlanConfig, addDays } from './plan'

const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
const DONE = new Set(['published', 'archived'])

export type ResumeLine = { card_id: number; date: string; title: string; status: string }
export type ResumePreview = {
  date: string; sunday: boolean; config_before: { reset_anchor: string; resets_paused_until: string | null }
  config_after: { reset_anchor: string; resets_paused_until: string }
  events_off: ResumeLine[]      // the Reset event itself, on a date inside the pause → calendar item removed, card archived
  promos_held: ResumeLine[]     // Reset-promo posts before the new date, not posted yet → status held
  applied?: boolean; backup?: string
}

export function resumeResetsOn(date: string, opts: { apply?: boolean } = {}): ResumePreview | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Date must be YYYY-MM-DD.' }
  const today = todayCT()
  if (date <= today) return { error: 'Pick a date after today.' }
  const cfg = getPlanConfig()
  const until = addDays(date, -1)
  const db = readDb()
  const cards = new Map((db.content ?? []).map(c => [c.id, c]))
  const line = (c: ContentPiece, d: string): ResumeLine => ({ card_id: c.id, date: d, title: c.title, status: c.status })
  const inGap = (d: string) => d >= today && d < date

  const eventItems = (db.calendar_items ?? []).filter(i => i.slot === 'reset' && inGap(i.date))
  const events_off = eventItems.map(i => cards.get(i.content_id)).filter((c): c is ContentPiece => !!c && !DONE.has(c.status))
    .map(c => line(c, eventItems.find(i => i.content_id === c.id)!.date))

  const promoDate = new Map<number, string>()
  for (const i of db.calendar_items ?? []) if (i.slot !== 'reset' && inGap(i.date)) promoDate.set(i.content_id, i.date)
  for (const c of db.content ?? []) { const d = c.scheduled_at?.slice(0, 10); if (d && inGap(d) && !promoDate.has(c.id)) promoDate.set(c.id, d) }
  const promos_held = [...promoDate.entries()].map(([id, d]) => ({ c: cards.get(id), d }))
    .filter((x): x is { c: ContentPiece; d: string } => !!x.c && (x.c.tags ?? []).includes('reset-promo') && !DONE.has(x.c.status) && x.c.status !== 'held')
    .sort((a, b) => a.d.localeCompare(b.d)).map(x => line(x.c, x.d))

  const out: ResumePreview = {
    date, sunday: new Date(date + 'T12:00:00Z').getUTCDay() === 0,
    config_before: { reset_anchor: cfg.reset_anchor, resets_paused_until: cfg.resets_paused_until ?? null },
    config_after: { reset_anchor: date, resets_paused_until: cfg.resets_paused_until && cfg.resets_paused_until > until ? cfg.resets_paused_until : until },
    events_off, promos_held,
  }
  if (!opts.apply) return out

  const backup = backupDb('pre-reset-resume')
  const w = readDb()
  w.plan_config = { ...cfg, ...out.config_after }
  const now = new Date().toISOString()
  const note = (c: ContentPiece, text: string) => { c.notes = `${c.notes ? c.notes + '\n' : ''}${text}`; c.updated_at = now }
  const offIds = new Set(events_off.map(e => e.card_id))
  w.calendar_items = (w.calendar_items ?? []).filter(i => !(i.slot === 'reset' && inGap(i.date) && offIds.has(i.content_id)))
  for (const c of w.content ?? []) {
    if (offIds.has(c.id)) { c.status = 'archived'; note(c, `Dec 8: archived. No Reset on this date; the next Reset is ${date}.`) }
    else if (promos_held.some(p => p.card_id === c.id)) { c.status = 'held'; note(c, `Dec 8: on hold. Written for a Reset that isn't happening; the next Reset is ${date}. Rewrite it for that date, or leave it.`) }
  }
  writeDb(w)
  logActivity({ type: 'note', icon: '🌙', source: 'cap', title: `Resets paused until ${date}`, detail: `${events_off.length} Reset date${events_off.length === 1 ? '' : 's'} off the calendar, ${promos_held.length} promo post${promos_held.length === 1 ? '' : 's'} on hold. Backup: ${backup}` })
  return { ...out, applied: true, backup }
}
