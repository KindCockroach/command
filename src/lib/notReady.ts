// Dec 14 (Mandi): Content Day's "Move to bottom" = "I'm not ready to make it". The card goes last in
// whatever list she's looking at AND its calendar date moves later, so the calendar agrees with her.
// - New date: after the last dated post in that list (at most 4 weeks out), on the next day with room
//   that isn't an out day. Always later than the date it had.
// - A post that invites to an event never moves past it: it takes the latest open day before the event,
//   or keeps its date when there is none (it still goes to the bottom).
// - A post with no date stays undated: it only goes to the bottom.
// - The old day is not refilled (rescheduleCard's rule): she said not ready, so that week gets lighter.
// - Undo puts the card's calendar entries back exactly as they were.
import { readDb, writeDb, logActivity, type CalendarItem, type Db } from './db'
import { rescheduleCard } from './cardOps'
import { nextOpenDay } from './herPosts'
import { addDays, getPlanConfig, resetDates } from './plan'

const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const FAR = 28
const max = (...d: string[]) => d.sort()[d.length - 1]

/** The event this post invites to, if any: the slot's own event, else the next Reset for a Reset promo. */
function eventFor(db: Db, id: number, it: CalendarItem | undefined, today: string): string | null {
  if (it?.job === 'invite' && it.job_event && it.job_event >= today) return it.job_event
  const c = db.content.find(x => x.id === id)
  if (!(c?.tags ?? []).includes('reset-promo')) return null
  return resetDates(getPlanConfig(), today, addDays(today, 70))[0] ?? null
}

export type NotReady = { ok: true; date: string | null; from: string | null; event: string | null; later: NonNullable<Db['content'][number]['deck_later']> }

export function notReadyYet(id: number, after?: string | null): NotReady | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (['published', 'archived'].includes(c.status)) return { error: `That card is already ${c.status}.` }
  if (c.status === 'scheduled' || (c.platform_posts ?? []).some(p => p.status === 'scheduled')) return { error: 'It’s already scheduled on the platform. Change it there first.' }
  const today = todayCT()
  const mine = (db.calendar_items ?? []).filter(i => i.content_id === id).sort((a, b) => a.date.localeCompare(b.date))
  if (mine.some(i => i.slot !== 'post')) return { error: 'That one is an event, so it keeps its date.' }
  const it = mine.find(i => i.date >= today) ?? mine[mine.length - 1]
  const from = it?.date ?? (c.scheduled_at ? c.scheduled_at.slice(0, 10) : null)
  const event = from ? eventFor(db, id, it, today) : null
  const prev = { items: mine.map(i => ({ ...i })), scheduled_at: c.scheduled_at ?? null }

  let date = from
  if (from) {
    const last = after && DAY_RE.test(after) ? after : from
    const start = max(addDays(today, 1), addDays(from, 1), [addDays(last, 1), addDays(today, FAR)].sort()[0])
    const open = nextOpenDay(db, start)
    if (!event || open < event) date = open
    else {
      // Latest open day before the event that is still later than the date it had.
      let d = addDays(event, -1)
      while (d > from && d > today && nextOpenDay(db, d) !== d) d = addDays(d, -1)
      if (d > from && d > today) date = d
    }
    if (date && date !== from) {
      const r = rescheduleCard(id, date, it?.time ?? null)
      if ('error' in r) return r
    }
  }

  const db2 = readDb()
  const c2 = db2.content.find(x => x.id === id)!
  // One post, one date: an older entry would keep showing it as overdue.
  if (date && date !== from) db2.calendar_items = (db2.calendar_items ?? []).filter(i => i.content_id !== id || i.date >= date!)
  // Back in due order 3 days before it's due, so it's in front of her in time to make it.
  const until = date ? max(addDays(date, -3), addDays(today, 1)) : '9999-12-31'
  c2.deck_later = { at: new Date().toISOString(), date, until, prev }
  c2.updated_at = c2.deck_later.at
  writeDb(db2)
  return { ok: true, date, from, event, later: c2.deck_later }
}

export function undoNotReady(id: number): { ok: true; date: string | null } | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c?.deck_later) return { error: 'There’s nothing to undo on that card.' }
  const { prev, date } = c.deck_later
  const now = (db.calendar_items ?? []).filter(i => i.content_id === id)
  // Moved again since (Cap, or her on the calendar): that newer date wins, only the order is undone.
  if ((now[0]?.date ?? null) === date || (!now.length && !prev.items.length)) {
    db.calendar_items = [...(db.calendar_items ?? []).filter(i => i.content_id !== id), ...prev.items]
    if (prev.scheduled_at) c.scheduled_at = prev.scheduled_at
  }
  delete c.deck_later
  c.updated_at = new Date().toISOString()
  writeDb(db)
  const back = db.calendar_items?.filter(i => i.content_id === id).map(i => i.date).sort()[0] ?? c.scheduled_at?.slice(0, 10) ?? null
  if (prev.items.length) logActivity({ type: 'scheduled', icon: '🗓', source: 'mandi', account_id: c.account_id ?? null, content_id: id, title: `Put back${back ? ` on ${back}` : ''}: ${c.title}`.slice(0, 140) })
  return { ok: true, date: back }
}
