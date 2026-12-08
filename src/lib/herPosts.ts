// Dec 8 · Decision 3 ("Cap is a boss"): Cap may change anything about the week, but every post Mandi
// explicitly asked for (mandi_requested) stays somewhere on the schedule. Any code path may MOVE it.
// No automatic path may drop it, hold it or archive it. If its day is full, it goes to the next open day
// and she is told; it never disappears.
//
// guardHers() is the ONE check every automatic remove / hold / archive path calls first:
//   plan.removeCalendarItem (when not Mandi), generateCalendar (holds), capPieces + quickCaption (blank-slot
//   archive), Cap 6's trim (capCampaign.ts). Mandi's own clicks (decline on Content Day, retire an
//   account, remove in Plan) are hers to make and don't go through it.

import { readDb, writeDb, logActivity, DEFAULT_PLAN_CONFIG, type ContentPiece, type CalendarItem, type Db } from './db'

const DAY = 86400000
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)

export const isHers = (c?: Pick<ContentPiece, 'mandi_requested'> | null) => !!c?.mandi_requested

/** May an automatic path drop / hold / archive this card? Never when Mandi asked for it. */
export function guardHers(contentId: number | null | undefined, action: 'drop' | 'hold' | 'archive', by = 'cap', db?: Db): { ok: true } | { ok: false; reason: string } {
  if (by === 'mandi' || contentId == null) return { ok: true }
  const c = (db ?? readDb()).content.find(x => x.id === contentId)
  if (!isHers(c)) return { ok: true }
  return { ok: false, reason: `“${c!.title}” is a post you asked for, so ${by === 'cap' ? 'Cap' : by} can move it but never ${action} it.` }
}

/** Cap's empty placeholder slot (no script, no footage) that he may hand to another card. Never one of hers. */
export function isBlankCapSlot(x?: ContentPiece | null): boolean {
  return !!x && x.river_source === 'cap-plan' && !x.script && !x.media_url && !(x.media_urls ?? []).length
    && (x.status === 'idea' || x.status === 'in_progress') && guardHers(x.id, 'archive', 'cap').ok
}

/** Mark a card as one Mandi asked for (idempotent; mutates the given db when passed). */
export function markHers(contentId: number, db?: Db): void {
  const d = db ?? readDb()
  const c = d.content.find(x => x.id === contentId)
  if (!c || c.mandi_requested) return
  c.mandi_requested = true
  if (!db) writeDb(d)
}

/** Items on each day (all of the calendar, not just one window). */
function loadByDay(db: Db): Record<string, number> {
  const load: Record<string, number> = {}
  for (const i of db.calendar_items ?? []) load[i.date] = (load[i.date] ?? 0) + 1
  return load
}

/** The first day on or after `from` with room (under day_capacity) that isn't one of her out days. Never null:
 *  if 90 days are full it returns the day after that, so her post still has a date. */
export function nextOpenDay(db: Db, from: string, extraLoad: Record<string, number> = {}): string {
  const cap = { ...DEFAULT_PLAN_CONFIG, ...(db.plan_config ?? {}) }.day_capacity
  const out = new Set(db.week_capacity?.out_days ?? [])
  const load = loadByDay(db)
  let d = from
  for (let k = 0; k < 90; k++, d = addDays(d, 1)) if (!out.has(d) && (load[d] ?? 0) + (extraLoad[d] ?? 0) < cap) return d
  return d
}

/** Her requested cards that are open but have no date on the calendar. */
export function hersOffCalendar(db: Db): ContentPiece[] {
  const placed = new Set((db.calendar_items ?? []).map(i => i.content_id))
  return db.content.filter(c => isHers(c) && !placed.has(c.id) && !['published', 'archived'].includes(c.status) && !!c.account_id)
}

/** Put every one of her open requested cards on the calendar: the day she wanted (scheduled_at) or `from`,
 *  else the next open day. Mutates db; returns plain receipts ("moved" when her day was full). */
export function keepHersOn(db: Db, from: string, extraLoad: Record<string, number> = {}): { placed: string[]; moved: string[] } {
  const placed: string[] = [], moved: string[] = []
  const branchOf = (accountId: string) => (db.brand_accounts ?? []).find(a => a.id === accountId)?.branch_id ?? 'joyful_media'
  db.calendar_items ??= []; db.next_calendar_id ??= 1
  for (const c of hersOffCalendar(db)) {
    const wanted = c.scheduled_at && /^\d{4}-\d{2}-\d{2}/.test(c.scheduled_at) && c.scheduled_at.slice(0, 10) >= from ? c.scheduled_at.slice(0, 10) : from
    const day = nextOpenDay(db, wanted, extraLoad)
    const plan = (db.plans ?? []).find(p => p.level === 'weekly' && p.status === 'approved' && p.weekly?.account_id === c.account_id)
    const item: CalendarItem = { id: `cal_${db.next_calendar_id++}`, date: day, branch_id: branchOf(c.account_id!), account_id: c.account_id!, content_id: c.id, plan_id: plan?.id ?? 'mandi', slot: 'post', time: null, created_at: new Date().toISOString() }
    db.calendar_items.push(item)
    if (day !== wanted) moved.push(`“${c.title}” → ${day} (${wanted} was full)`)
    else placed.push(`“${c.title}” → ${day}`)
  }
  return { placed, moved }
}

/** Log the receipt for her posts Cap moved (one line in Activity). */
export function logHersMoved(moved: string[]) {
  if (moved.length) logActivity({ type: 'plan', icon: '🗓️', source: 'cap', title: `Cap moved ${moved.length} of your posts to an open day`, detail: `Never dropped: ${moved.join('; ')}.` })
}
