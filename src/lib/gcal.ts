// Dec 29: Mandi's own Google Calendars, read-only. She pastes each calendar's "Secret address in iCal
// format" once; RISE can read that calendar and nothing else (it can't change it). Works for any number of
// calendars on any Google account. The addresses are secrets: they live in their own file beside the
// database, never go to the browser, a log or a model, and only Google's own address is accepted.
// Event names stay between her and the screen: no agent prompt reads them (see planBrief.briefText).
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import ICAL from 'ical.js'

const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'db.json')
const FILE = path.join(path.dirname(DB_PATH), 'calendar_feeds.json')
const TZ = 'America/Chicago'
const STALE_MS = 15 * 60000
const BACK = 7, AHEAD = 120   // days kept around today

export type Mark = 'away' | 'mine' | 'ignore'
/** One thing on her calendar, in Central time. `end` is the last day it touches. */
export type Occurrence = { key: string; title: string; date: string; end: string; time: string | null; end_time: string | null; minutes: number; free: boolean; repeats: boolean }
type Feed = { id: string; url: string; name: string; added_at: string; ok_at: string | null; error: string | null; events: Occurrence[] }
type Store = { feeds: Feed[]; marks: Record<string, Mark>; fetched_at: string | null }

function read(): Store {
  try { return { feeds: [], marks: {}, fetched_at: null, ...JSON.parse(fs.readFileSync(FILE, 'utf-8')) } } catch { return { feeds: [], marks: {}, fetched_at: null } }
}
function write(s: Store) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  const tmp = `${FILE}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 }); fs.renameSync(tmp, FILE)
}

/** Google's iCal address, cleaned, or null for anything else. */
export function cleanUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim().replace(/^webcal:/i, 'https:'))
    return u.protocol === 'https:' && u.hostname === 'calendar.google.com' && !u.port && !u.username && /^\/calendar\/ical\/[^/]+\/[^/]+\/basic\.ics$/.test(u.pathname) ? `https://calendar.google.com${u.pathname}` : null
  } catch { return null }
}

const local = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function central(d: Date): { date: string; time: string } {
  const p = Object.fromEntries(local.formatToParts(d).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/** Everything on one calendar between two days. `owner` = the calendar's address, to leave out what she declined. */
export function readIcs(text: string, from: string, to: string, owner = ''): { name: string; events: Occurrence[] } {
  const cal = new ICAL.Component(ICAL.parse(text))
  for (const z of cal.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(z)
  const all = cal.getAllSubcomponents('vevent')
  const byUid = new Map<string, { master: ICAL.Component | null; changes: ICAL.Component[] }>()
  for (const v of all) {
    const uid = String(v.getFirstPropertyValue('uid') ?? '')
    const g = byUid.get(uid) ?? { master: null, changes: [] }
    if (v.hasProperty('recurrence-id')) g.changes.push(v); else g.master = v
    byUid.set(uid, g)
  }
  const out: Occurrence[] = []
  const add = (v: ICAL.Component, uid: string, start: ICAL.Time, end: ICAL.Time | null, repeats: boolean) => {
    if (String(v.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    if (owner && v.getAllProperties('attendee').some(a => String(a.getFirstValue()).toLowerCase() === `mailto:${owner.toLowerCase()}` && String(a.getParameter('partstat')).toUpperCase() === 'DECLINED')) return
    let date: string, last: string, time: string | null = null, endTime: string | null = null, minutes: number
    if (start.isDate) {
      date = start.toString().slice(0, 10)
      last = end ? addDays(end.toString().slice(0, 10), -1) : date
      if (last < date) last = date
      minutes = 1440
    } else {
      const a = start.toJSDate(), b = end ? end.toJSDate() : a
      const s = central(a), e = central(b)
      date = s.date; time = s.time; endTime = e.time
      last = e.time === '00:00' && e.date > s.date ? addDays(e.date, -1) : e.date
      minutes = Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000))
    }
    if (last < from || date > to) return
    out.push({ key: crypto.createHash('sha256').update(uid).digest('hex').slice(0, 16), title: String(v.getFirstPropertyValue('summary') ?? 'Busy').slice(0, 120), date, end: last, time, end_time: endTime, minutes, free: String(v.getFirstPropertyValue('transp') ?? '').toUpperCase() === 'TRANSPARENT', repeats })
  }
  for (const [uid, g] of byUid) {
    try {
      if (!g.master) { for (const v of g.changes) { const e = new ICAL.Event(v); add(v, uid, e.startDate, e.endDate, true) } ; continue }
      const ev = new ICAL.Event(g.master, { exceptions: g.changes, strictExceptions: false })
      if (!ev.isRecurring()) { add(g.master, uid, ev.startDate, ev.endDate, false); continue }
      const freq = Object.keys(ev.getRecurrenceTypes())
      const often = freq.length === 0 || freq.some(f => f !== 'YEARLY')   // a birthday or anniversary isn't routine
      const it = ev.iterator()
      for (let n = 0, t = it.next(); t && n < 20000; n++, t = it.next()) {
        if (t.toString().slice(0, 10) > addDays(to, 1)) break
        const d = ev.getOccurrenceDetails(t)
        add(d.item.component, uid, d.startDate, d.endDate, often)
      }
    } catch { /* one odd event never hides the rest */ }
  }
  return { name: String(cal.getFirstPropertyValue('x-wr-calname') ?? ''), events: out }
}

async function load(url: string): Promise<{ name: string; events: Occurrence[] }> {
  let r: Response
  try { r = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) }) } catch { throw new Error('Google Calendar didn’t answer. RISE tries again on its own.') }
  if (!r.ok) throw new Error(r.status === 404 || r.status === 403 ? 'Google says this address doesn’t work any more. Copy the secret address again.' : `Google Calendar answered with an error (${r.status}).`)
  const text = await r.text()
  if (!text.startsWith('BEGIN:VCALENDAR')) throw new Error('That address didn’t return a calendar.')
  const today = central(new Date()).date
  const owner = decodeURIComponent(new URL(url).pathname.split('/')[3] ?? '')
  try { return readIcs(text, addDays(today, -BACK), addDays(today, AHEAD), owner) } catch { throw new Error('RISE couldn’t read that calendar.') }
}

let running: Promise<void> | null = null
/** Re-read every connected calendar when the last read is over 15 minutes old. A failure keeps the last good copy. */
export function refreshCalendars(force = false): Promise<void> {
  const s = read()
  if (!s.feeds.length || (!force && s.fetched_at && Date.now() - Date.parse(s.fetched_at) < STALE_MS)) return Promise.resolve()
  return running ??= (async () => {
    const got = await Promise.all(s.feeds.map(async f => { try { return { id: f.id, ...(await load(f.url)), error: null } } catch (e) { return { id: f.id, error: e instanceof Error ? e.message : 'Couldn’t read it.' } } }))
    const now = read(), at = new Date().toISOString()   // re-read: she may have changed something meanwhile
    for (const g of got) { const f = now.feeds.find(x => x.id === g.id); if (!f) continue; f.error = g.error; if ('events' in g) { f.events = g.events; f.ok_at = at; f.name = g.name || f.name } }
    now.fetched_at = at; write(now)
  })().finally(() => { running = null })
}
/** For a page load: refresh, but never hold the screen more than a few seconds. */
export const refreshSoon = () => Promise.race([refreshCalendars().catch(() => undefined), new Promise<void>(r => setTimeout(r, 4000))])

export async function connectCalendar(raw: string): Promise<{ name: string; count: number } | { error: string }> {
  const url = cleanUrl(raw)
  if (!url) return { error: 'That isn’t a Google Calendar iCal address. It starts with https://calendar.google.com/calendar/ical/ and ends with basic.ics.' }
  if (read().feeds.some(f => f.url === url)) return { error: 'That calendar is already connected.' }
  try {
    const got = await load(url), at = new Date().toISOString()
    const s = read()
    if (s.feeds.some(f => f.url === url)) return { error: 'That calendar is already connected.' }
    s.feeds.push({ id: crypto.randomUUID(), url, name: got.name || 'My calendar', added_at: at, ok_at: at, error: null, events: got.events })
    s.fetched_at ??= at; write(s)
    return { name: got.name || 'My calendar', count: got.events.length }
  } catch (e) { return { error: e instanceof Error ? e.message : 'Couldn’t read that calendar.' } }
}
export function disconnectCalendar(id: string) { const s = read(); s.feeds = s.feeds.filter(f => f.id !== id); write(s) }
export function markEvent(key: string, mark: Mark) { const s = read(); s.marks[key] = mark; write(s) }
/** What the screen may know: names and whether they work. Never the address. */
export const connectedCalendars = () => read().feeds.map(f => ({ id: f.id, name: f.name, ok_at: f.ok_at, error: f.error }))

const AWAY = /\b(trip|travel(l?ing)?|vacation|vacay|holiday in|away|out of (town|office)|ooo|pto|cruise|camping|road ?trip|getaway|retreat|weekend off|day off|time off)\b/i
/** Her events between two days, sorted into away or busy. Weekly routines and things marked "free" don't count unless she says so. */
export function calendarMoments(from: string, to: string): (Occurrence & { kind: 'away' | 'mine' })[] {
  const s = read(), seen = new Set<string>()
  return s.feeds.flatMap(f => f.events).filter(o => o.end >= from && o.date <= to).flatMap(o => {
    const dup = `${o.title.toLowerCase()}|${o.date}|${o.time}`; if (seen.has(dup)) return []   // the same event on two calendars
    seen.add(dup)
    const m = s.marks[o.key]
    if (m === 'ignore') return []
    if (m) return [{ ...o, kind: m }]
    if ((o.time === null || o.end > o.date) && AWAY.test(o.title)) return [{ ...o, kind: 'away' as const }]
    if (o.repeats || (o.free && o.time !== null)) return []
    return [{ ...o, kind: 'mine' as const }]
  })
}
