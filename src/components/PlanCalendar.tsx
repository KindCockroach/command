'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { ChevronLeft, ChevronRight, X, UserPlus, Clock } from 'lucide-react'
import { GuestKitModal, InviteModal, handleUrl, HANDLE_ICON, type Kit } from './GuestKit'
import CardMedia from './CardMedia'
import { openInContentDay } from '@/lib/openCard'
import { uploadToCard } from '@/lib/cardUpload'
import type { Stage } from '@/lib/stage'
import type { PlanBrief, PlanMoment } from '@/lib/planBrief'
import { STAGE, STAGE_ORDER, StageTile, StageBar, EVENT, MOMENT, BRANCH_LOOK } from './stageMeta'

// The calendar for Cap's plan: Month / Week / Day, Google-Calendar style.
// Drag any piece to another day (or hour, in Week and Day). Only the calendar item
// moves; the content card it points at stays the one Content Day shows.
// Tap a piece to open it: move it by date/time there (works on phones), or jump to Content Day.
// Footage: drop files from Finder onto a piece (or open it and drop/pick). They upload into
// that piece's ONE content card, which Content Day shows too, and Cap gets a note.

type Item = {
  id: string; date: string; time?: string | null; branch_id: 'joyful_media' | 'wfh'; slot: 'reset' | 'podcast' | 'post'
  handle: string; title: string; status: string; has_script: boolean; has_media: boolean; content_id: number
  stage: Stage; invite?: boolean
  upload_state?: 'uploading' | 'incomplete' | null; waiting_on_cap?: boolean
}
type View = 'month' | 'week' | 'day'
type Filter = 'all' | 'joyful_media' | 'wfh'

const BRANCH = {
  joyful_media: { name: BRANCH_LOOK.joyful_media.name, color: BRANCH_LOOK.joyful_media.color },
  wfh: { name: BRANCH_LOOK.wfh.name, color: BRANCH_LOOK.wfh.color },
} as const
const HOUR_FIRST = 6, HOUR_LAST = 23, HOUR_PX = 52

// ── plain date helpers (YYYY-MM-DD, UTC math so nothing drifts) ──
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const add = (d: string, n: number) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10)
const localToday = () => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())).toISOString().slice(0, 10) }
const dow = (d: string) => new Date(ms(d)).getUTCDay()
const startOfWeek = (d: string) => add(d, -dow(d))
const startOfMonth = (d: string) => `${d.slice(0, 7)}-01`
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(ms(d)).toLocaleDateString('en-US', { ...o, timeZone: 'UTC' })
const hourLabel = (h: number) => (h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`)
const timeLabel = (t: string) => { const [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; const hh = h % 12 || 12; return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}` }
const slotIcon = (s: Item['slot']) => (s === 'reset' ? '🌙 ' : s === 'podcast' ? '🎙️ ' : '')

function rangeFor(view: View, anchor: string): [string, string] {
  if (view === 'day') return [anchor, anchor]
  if (view === 'week') { const s = startOfWeek(anchor); return [s, add(s, 6)] }
  const s = startOfWeek(startOfMonth(anchor)); return [s, add(s, 41)]
}

export default function PlanCalendar({ refreshKey = 0 }: { refreshKey?: number }) {
  const [view, setView] = useState<View>('week')
  const [anchor, setAnchor] = useState(localToday())
  const [items, setItems] = useState<Item[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [only, setOnly] = useState<Stage | null>(null)   // Dec 29: tap a symbol in the key to see just those
  const [hoursOn, setHoursOn] = useState(false)          // the hour grid, off until she wants it
  const [moments, setMoments] = useState<PlanMoment[]>([])
  const [adding, setAdding] = useState<{ name: string; date: string; end: string; kind: 'away' | 'mine' | 'release' } | null>(null)
  const [gcals, setGcals] = useState<{ id: string; name: string; ok_at: string | null; error: string | null }[]>([])
  const [gOpen, setGOpen] = useState(false)
  const [gUrl, setGUrl] = useState('')
  const [gBusy, setGBusy] = useState(false)
  const [gMsg, setGMsg] = useState('')
  const [mark, setMark] = useState<PlanMoment | null>(null)
  const [briefs, setBriefs] = useState<PlanBrief[]>([])
  const [open, setOpen] = useState<Item | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [fileOver, setFileOver] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [guests, setGuests] = useState<Kit[]>([])
  const [guestOpen, setGuestOpen] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)
  const [gcfg, setGcfg] = useState<{ auto_questionnaire: boolean; questionnaire_days_before: number } | null>(null)
  const today = localToday()
  const [from, to] = rangeFor(view, anchor)

  // Phones open on Day (a 7-column week is too tight to read there).
  useEffect(() => { if (typeof window !== 'undefined' && window.innerWidth < 640) setView('day') }, [])

  const load = useCallback(async () => {
    setLoading(true)
    const [d, g] = await Promise.all([
      fetch(`/api/plan?from=${from}&to=${to}&briefs=1`).then(r => r.json()).catch(() => null),
      fetch(`/api/guests/kit?from=${from}&to=${to}`).then(r => r.json()).catch(() => null),
    ])
    setItems(d?.calendar ?? []); setBriefs(d?.briefs ?? []); setMoments(d?.moments ?? []); setGcals(d?.calendars ?? []); setGuests(g?.guests ?? []); setGcfg(g?.config ?? null); setLoading(false)
    if (g?.auto?.sent?.length) flash(`Questionnaire sent automatically to ${g.auto.sent.join(', ')}`)
    if (g?.auto?.failed?.length) flash(`Questionnaire didn’t send: ${g.auto.failed.join('; ')}`)
  }, [from, to])
  useEffect(() => { load() }, [load, refreshKey])
  useDataChanged(load)

  const inBranch = useMemo(() => items.filter(i => filter === 'all' || i.branch_id === filter), [items, filter])
  const shown = useMemo(() => inBranch.filter(i => !only || i.slot !== 'post' || i.stage === only), [inBranch, only])
  const tally = (xs: Item[]) => Object.fromEntries(STAGE_ORDER.map(k => [k, xs.filter(i => i.stage === k).length])) as Record<Stage, number>
  const planned = useMemo(() => {
    const m: Record<string, { kind: 'reset' | 'podcast'; waiting: boolean }[]> = {}
    for (const b of briefs) if (filter === 'all' || b.branch === filter) for (const e of b.events) {
      if (items.some(i => i.date === e.date && i.slot === e.kind) || m[e.date]?.some(x => x.kind === e.kind)) continue
      ;(m[e.date] ??= []).push({ kind: e.kind, waiting: b.status === 'proposed' })
    }
    return m
  }, [briefs, items, filter])
  const byDay = useMemo(() => {
    const m: Record<string, Item[]> = {}
    // Joyful Media first inside a day (it wins ties), then by time
    for (const i of [...shown].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || (a.branch_id === 'joyful_media' ? -1 : 1) - (b.branch_id === 'joyful_media' ? -1 : 1))) (m[i.date] ??= []).push(i)
    return m
  }, [shown])

  const guestsByDay = useMemo(() => {
    const m: Record<string, Kit[]> = {}
    if (filter === 'joyful_media') return m   // guests are WFH (podcast) work
    for (const g of guests) if (g.date) (m[g.date] ??= []).push(g)
    return m
  }, [guests, filter])

  // Dates to plan around: hers, holidays and releases. Hers can be taken off here.
  const around = (d: string) => moments.filter(m => m.date <= d && m.end >= d).map(m => m.gkey
    ? <button key={m.gkey + m.date + m.time} type="button" className={`pc-mom ${m.kind}`} title={`${m.name}: tap to change how Cap counts it`} onClick={e => { e.stopPropagation(); setMark(m) }}><i>{MOMENT[m.kind].emoji}</i><span>{m.time && m.date === d ? `${timeLabel(m.time)} ` : ''}{m.name}</span></button>
    : m.id == null
    ? <span key={m.name} className={`pc-mom ${m.kind}`} title={m.name}><i>{MOMENT[m.kind].emoji}</i><span>{m.name}</span></span>
    : <button key={m.id} type="button" className={`pc-mom ${m.kind}`} title={`${m.name}: tap to remove`} onClick={e => { e.stopPropagation(); dropMoment(m) }}><i>{MOMENT[m.kind].emoji}</i><span>{m.name}</span></button>)
  async function dropMoment(m: PlanMoment) {
    if (!confirm(`Take “${m.name}” off your dates?`)) return
    const r = await fetch(`/api/events?id=${m.id}`, { method: 'DELETE' }).catch(() => null)
    flash(r?.ok ? 'Date removed.' : 'Didn’t remove it. Try again.'); load()
  }
  const gPost = (body: object) => fetch('/api/calendar-feeds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup. Try again.' }))
  async function connectG() {
    setGBusy(true); setGMsg('')
    const r = await gPost({ action: 'connect', url: gUrl }); setGBusy(false)
    if (r.error) { setGMsg(r.error); return }
    setGUrl(''); setGcals(r.calendars); setGMsg(`Connected ${r.name}. Its events are on your calendar now.`); load()
  }
  async function disconnectG(id: string, name: string) {
    if (!confirm(`Stop reading “${name}”? Its events come off RISE. Google Calendar isn’t touched.`)) return
    const r = await gPost({ action: 'disconnect', id }); if (r.error) { setGMsg(r.error); return }
    setGcals(r.calendars); setGMsg(`Stopped reading ${name}.`); load()
  }
  async function saveMark(k: 'away' | 'mine' | 'ignore') {
    if (!mark?.gkey) return
    const r = await gPost({ action: 'mark', key: mark.gkey, mark: k })
    setMark(null); flash(r.error ?? (k === 'ignore' ? 'Cap won’t count that one.' : 'Saved. Cap’s plan counts it that way now.')); load()
  }
  async function saveMoment() {
    if (!adding?.name.trim() || !adding.date) return
    const r = await fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: adding.name.trim(), date: adding.date, end_date: adding.end || null, away: adding.kind === 'away', kind: adding.kind === 'release' ? 'launch' : 'personal' }) }).catch(() => null)
    if (!r?.ok) { flash('Didn’t save. Try again.'); return }
    setAdding(null); flash('Added. Cap’s plan counts it now.'); load()
  }

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2600) }

  async function move(id: string, date: string, time: string | null) {
    const before = items.find(i => i.id === id); if (!before) return
    if (before.date === date && (before.time ?? null) === time) return
    setItems(xs => xs.map(i => (i.id === id ? { ...i, date, time } : i)))   // feels instant
    setOpen(o => (o && o.id === id ? { ...o, date, time } : o))
    const r = await fetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'move', id, date, time }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    if (r.error) { setItems(xs => xs.map(i => (i.id === id ? before : i))); flash(`Didn’t move: ${r.error}`) }
    else flash(`Moved to ${fmt(date, { weekday: 'short', month: 'short', day: 'numeric' })}${time ? `, ${timeLabel(time)}` : ''}`)
  }

  async function remove(id: string) {
    const before = items.find(i => i.id === id); if (!before) return
    setItems(xs => xs.filter(i => i.id !== id)); setOpen(null)
    const r = await fetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'remove', id }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    if (r.error) { setItems(xs => [...xs, before]); flash(`Didn’t remove: ${r.error}`) }
    else flash('Taken off the calendar. The card is still in Content Day.')
  }

  // drag + drop (desktop). The drop key says where: "YYYY-MM-DD" (keep time) / "YYYY-MM-DD@" (any time) / "YYYY-MM-DD@HH:00".
  // Footage dropped straight onto a piece → upload into its card, open it to show progress.
  const fileDropProps = (it: Item) => ({
    onDragOver: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; if (fileOver !== it.id) setFileOver(it.id) },
    onDragLeave: () => setFileOver(f => (f === it.id ? null : f)),
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault(); e.stopPropagation(); setFileOver(null)
      const files = Array.from(e.dataTransfer.files).filter(f => f.size > 0)
      if (!files.length) { flash('That came straight from Photos, which won’t hand files to a browser. Drag it to the Desktop first.'); return }
      setOpen(it)
      ;(async () => { for (const f of files) if (!(await uploadToCard(it.content_id, f, { calendarItemId: it.id, onDone: () => load() }))) break })()
    },
  })
  const dragProps = (it: Item) => ({
    ...fileDropProps(it),
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData('text/plain', it.id); e.dataTransfer.effectAllowed = 'move'; setDragId(it.id) },
    onDragEnd: () => { setDragId(null); setOver(null) },
  })
  const dropProps = (key: string) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer.types.includes('Files')) { e.dataTransfer.dropEffect = 'none'; return }   // footage goes on a piece, not a day
      e.dataTransfer.dropEffect = 'move'; if (over !== key) setOver(key)
    },
    onDragLeave: () => setOver(o => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); setOver(null)
      if (e.dataTransfer.files?.length) { flash('Drop footage onto a piece (or open it) so it lands on the right card.'); return }
      const id = e.dataTransfer.getData('text/plain') || dragId; if (!id) return
      const [date, t] = key.split('@')
      const keep = items.find(i => i.id === id)?.time ?? null
      move(id, date, key.includes('@') ? (t || null) : keep)
    },
  })

  const step = (n: number) => setAnchor(a => (view === 'day' ? add(a, n) : view === 'week' ? add(a, 7 * n) : (() => { const d = new Date(ms(startOfMonth(a))); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10) })()))
  const title = view === 'month' ? fmt(anchor, { month: 'long', year: 'numeric' })
    : view === 'week' ? (from.slice(0, 7) === to.slice(0, 7) ? `${fmt(from, { month: 'long', day: 'numeric' })} – ${fmt(to, { day: 'numeric' })}, ${from.slice(0, 4)}` : `${fmt(from, { month: 'short', day: 'numeric' })} – ${fmt(to, { month: 'short', day: 'numeric' })}, ${to.slice(0, 4)}`)
    : fmt(anchor, { weekday: 'long', month: 'long', day: 'numeric' })

  // An event (Reset / episode) is a solid block; a post is a card with one symbol for where it stands.
  const chip = (it: Item) => {
    const flag = it.upload_state === 'incomplete' ? '⚠️ Upload didn’t finish' : it.waiting_on_cap ? '🎬 Footage is with Cap' : ''
    const cls = `${dragId === it.id ? ' dragging' : ''}${fileOver === it.id ? ' fileover' : ''}`
    if (it.slot !== 'post') { const e = EVENT[it.slot]; return (
      <button key={it.id} {...dragProps(it)} onClick={ev => { ev.stopPropagation(); setOpen(it) }} className={`pc-event${cls}`} style={{ background: e.bg }}>
        <span>{e.emoji}</span><b>{e.name}</b>{(it.time || it.slot === 'reset') && <span>{it.time ? timeLabel(it.time) : '8 PM'}</span>}
      </button>) }
    const st = STAGE[it.stage]
    return (
      <button key={it.id} {...dragProps(it)} onClick={e => { e.stopPropagation(); setOpen(it) }} className={`pc-chip${cls}${it.stage === 'posted' ? ' done' : ''}`}
        style={{ ['--c' as string]: st.color }} title={`${it.title} · ${st.label}`}>
        <span className="pc-ctop"><StageTile stage={it.stage} /><span className="pc-handle">{(it.handle || BRANCH[it.branch_id].name).replace(/^@/, '')}</span>{it.invite && <span title="Invite to the event" aria-label="Invite">💌</span>}</span>
        <span className="pc-ctitle">{it.time && <b>{timeLabel(it.time)} </b>}{it.handle ? it.title.replace(`${it.handle}: `, '') : it.title}</span>
        {flag && <span className="pc-flag">{flag}</span>}
      </button>
    )
  }
  // Month: one symbol per post, so a day reads at a glance. Still draggable, still opens.
  const tile = (it: Item) => (
    <button key={it.id} {...dragProps(it)} onClick={e => { e.stopPropagation(); setOpen(it) }} className={`pc-tile${dragId === it.id ? ' dragging' : ''}${fileOver === it.id ? ' fileover' : ''}`} aria-label={`${it.title}, ${STAGE[it.stage].label}`} title={`${it.title} · ${STAGE[it.stage].label}`}><StageTile stage={it.stage} size={26} /></button>
  )
  // A date in Cap's plan that isn't on the calendar yet: shown dashed so the day never looks empty.
  const ghost = (d: string) => (planned[d] ?? []).map(g => (
    <span key={g.kind} className="pc-event ghost" style={{ ['--g' as string]: EVENT[g.kind].color }}><span>{EVENT[g.kind].emoji}</span><b>{EVENT[g.kind].name}</b><span>{g.waiting ? 'Waiting for your yes' : 'Not filled in yet'}</span></span>
  ))

  const guestChip = (g: Kit) => (
    <button key={`g-${g.id}`} onClick={e => { e.stopPropagation(); setGuestOpen(g.id) }} className="pc-chip pc-gchip" style={{ ['--c' as string]: g.steps.some(s => s.overdue) ? '#C2185B' : BRANCH.wfh.color }}>
      <span className="pc-ctop"><span aria-hidden>{g.kind === 'collab' ? '🤝' : '🎙️'}</span><span className="pc-handle">{g.kind === 'collab' ? 'Collab' : 'Recording'}</span></span>
      <span className="pc-ctitle">{g.time && <b>{timeLabel(g.time)} </b>}{g.name}</span>
    </button>
  )

  // ── Month ──
  const month = () => {
    const cells = Array.from({ length: 42 }, (_, k) => add(from, k))
    const ym = anchor.slice(0, 7)
    return (
      <div className="pc-month">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="pc-mhead">{d}</div>)}
        {cells.map(d => {
          const list = byDay[d] ?? []; const gl = guestsByDay[d] ?? []
          const evs = list.filter(i => i.slot !== 'post'), posts = list.filter(i => i.slot === 'post')
          return (
            <div key={d} {...dropProps(d)} onClick={() => { setAnchor(d); setView('day') }} className={`pc-mcell${d.slice(0, 7) !== ym && !(d >= today && d.slice(0, 7) < ym) ? ' out' : ''}${d < today ? ' past' : ''}${over === d ? ' over' : ''}`}>
              <button type="button" className={`pc-mnum${d === today ? ' today' : ''}`} aria-label={fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}>{Number(d.slice(8))}</button>
              {around(d)}{evs.map(it => chip(it))}{ghost(d)}
              {gl.map(g => guestChip(g))}
              <div className="pc-mlist">{posts.map(tile)}</div>
            </div>
          )
        })}
      </div>
    )
  }

  // ── Week / Day: an "any time" lane on top, an hour grid below ──
  const grid = (days: string[]) => {
    const hours = Array.from({ length: HOUR_LAST - HOUR_FIRST + 1 }, (_, k) => HOUR_FIRST + k)
    const cols = `${hoursOn ? '56px ' : ''}repeat(${days.length}, minmax(${days.length === 1 ? 0 : 148}px, 1fr))`
    const nowTop = (() => { const n = new Date(); const h = n.getHours() + n.getMinutes() / 60; return h >= HOUR_FIRST && h <= HOUR_LAST + 1 ? (h - HOUR_FIRST) * HOUR_PX : null })()
    return (
      <div className="pc-gridwrap">
        <div className="pc-grid" style={{ gridTemplateColumns: cols }}>
          {hoursOn && <div className="pc-corner" />}
          {days.map(d => {
            const n = (byDay[d] ?? []).filter(i => i.slot === 'post')
            return (
              <button key={d} className={`pc-dhead${d === today ? ' today' : ''}${d < today ? ' past' : ''}`} onClick={() => { setAnchor(d); setView('day') }}>
                <span>{fmt(d, { weekday: 'short' })}</span><b>{Number(d.slice(8))}</b>
                <StageBar stages={tally(n)} total={n.length} height={8} />
              </button>
            )
          })}
          {hoursOn && <div className="pc-lanelbl">Any time</div>}
          {days.map(d => (
            <div key={d} {...dropProps(hoursOn ? `${d}@` : d)} className={`pc-lane${d === today ? ' today' : ''}${over === (hoursOn ? `${d}@` : d) ? ' over' : ''}`}>
              {around(d)}
              {(byDay[d] ?? []).filter(i => i.slot !== 'post' && (!hoursOn || !i.time)).map(it => chip(it))}{ghost(d)}
              {(guestsByDay[d] ?? []).filter(g => !hoursOn || !g.time).map(g => guestChip(g))}
              {(byDay[d] ?? []).filter(i => i.slot === 'post' && (!hoursOn || !i.time)).map(it => chip(it))}
            </div>
          ))}
        </div>
        {hoursOn && <div className="pc-grid pc-hours" style={{ gridTemplateColumns: cols }}>
          <div className="pc-hlabels">{hours.map(h => <div key={h} style={{ height: HOUR_PX }}><span>{hourLabel(h)}</span></div>)}</div>
          {days.map(d => (
            <div key={d} className="pc-col">
              {hours.map(h => {
                const key = `${d}@${String(h).padStart(2, '0')}:00`
                return <div key={h} {...dropProps(key)} className={`pc-hcell${over === key ? ' over' : ''}`} style={{ height: HOUR_PX }} />
              })}
              {(byDay[d] ?? []).filter(i => i.time).map(it => {
                const [h, m] = it.time!.split(':').map(Number)
                const top = (Math.max(HOUR_FIRST, Math.min(HOUR_LAST, h)) - HOUR_FIRST + m / 60) * HOUR_PX
                return <div key={it.id} className="pc-timed" style={{ top: top + 2 }}>{chip(it)}</div>
              })}
              {(guestsByDay[d] ?? []).filter(g => g.time).map(g => {
                const [h, m] = g.time!.split(':').map(Number)
                const top = (Math.max(HOUR_FIRST, Math.min(HOUR_LAST, h)) - HOUR_FIRST + (m || 0) / 60) * HOUR_PX
                return <div key={`g-${g.id}`} className="pc-timed" style={{ top: top + 2 }}>{guestChip(g)}</div>
              })}
              {d === today && nowTop !== null && <div className="pc-now" style={{ top: nowTop }} />}
            </div>
          ))}
        </div>}
      </div>
    )
  }

  const keyCount = tally(inBranch.filter(i => i.slot === 'post' && (view !== 'month' || i.date.slice(0, 7) === anchor.slice(0, 7))))
  const weekDays = Array.from({ length: 7 }, (_, k) => add(from, k))
  const counts = { all: items.length, joyful_media: items.filter(i => i.branch_id === 'joyful_media').length, wfh: items.filter(i => i.branch_id === 'wfh').length }

  return (
    <div className="pc">
      <style>{css}</style>
      <div className="pc-bar">
        <button className="pc-btn" onClick={() => setAnchor(today)}>Today</button>
        <div className="pc-nav">
          <button className="pc-icon" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <button className="pc-icon" aria-label="Next" onClick={() => step(1)}><ChevronRight size={18} /></button>
        </div>
        <h3 className="pc-title">{title}</h3>
        <button className="pc-btn" onClick={() => setAdding({ name: '', date: anchor, end: '', kind: 'away' })}>+ Add a date</button>
        <button className="pc-btn pc-invite" onClick={() => setInviting(true)}><UserPlus size={15} /> Invite</button>
        <div className="pc-seg" role="tablist">
          {(['month', 'week', 'day'] as View[]).map(v => <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
        </div>
      </div>
      <div className="pc-filters">
        {(['all', 'joyful_media', 'wfh'] as Filter[]).map(f => (
          <button key={f} className={`pc-pill${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)} style={f !== 'all' ? { ['--c' as string]: BRANCH[f].color } : undefined}>
            {f !== 'all' && <i style={{ background: BRANCH[f].color }} />}{f === 'all' ? 'Everything' : BRANCH[f].name}<span>{counts[f]}</span>
          </button>
        ))}
        <button className={`pc-pill pc-g${gcals.some(g => g.error) ? ' bad' : ''}`} onClick={() => { setGMsg(''); setGOpen(true) }}>📅 {gcals.length ? gcals.some(g => g.error) ? 'Google Calendar needs a fix' : `Google Calendar: ${gcals.length} on` : 'Connect Google Calendar'}</button>
        {view !== 'month' && <button className={`pc-pill pc-hrs${hoursOn ? ' on' : ''}`} aria-pressed={hoursOn} onClick={() => setHoursOn(x => !x)}><Clock size={15} /> Hours</button>}
      </div>
      <div className="pc-key" role="group" aria-label="What each symbol means. Tap one to see only those.">
        {STAGE_ORDER.map(k => { const n = keyCount[k]; return (
          <button key={k} className={`pc-k${only === k ? ' on' : ''}${n ? '' : ' none'}`} aria-pressed={only === k} title={STAGE[k].todo} onClick={() => setOnly(o => o === k ? null : k)}>
            <StageTile stage={k} size={32} /><b>{n}</b><span>{STAGE[k].label}</span>
          </button>) })}
      </div>

      {view === 'day' && (guestsByDay[anchor] ?? []).length > 0 && (
        <div className="pc-guests">
          {(guestsByDay[anchor] ?? []).map(g => (
            <div key={g.id} className="pc-gcard">
              <div className="pc-gtop">
                <span className="pc-gkind">{g.kind === 'collab' ? '🤝 Collab' : '🎙 Recording'}{g.time ? ` · ${timeLabel(g.time)}` : ''}</span>
                <button className="pc-btn ghost" onClick={() => setGuestOpen(g.id)}>Open kit</button>
              </div>
              <b className="pc-gname">{g.name}</b>
              <div className="pc-ghandles">
                {Object.entries(g.handles).filter(([, v]) => v).map(([k, v]) => <a key={k} href={handleUrl(k, v!)} target="_blank" rel="noreferrer"><i>{HANDLE_ICON[k] ?? '•'}</i>{v}</a>)}
                {g.email && <a href={`mailto:${g.email}`}><i>✉️</i>{g.email}</a>}
              </div>
              <div className="pc-gbar"><i style={{ width: `${Math.round((g.done / Math.max(1, g.total)) * 100)}%` }} /></div>
              <span className="pc-gmeta">{g.done}/{g.total} done · questionnaire {g.questionnaire.status.replace('_', ' ')}{g.steps.some(s => s.overdue) ? ` · ${g.steps.filter(s => s.overdue).length} overdue` : ''}</span>
            </div>
          ))}
        </div>
      )}
      {view === 'month' ? month() : view === 'week' ? grid(weekDays) : grid([anchor])}
      <p className="pc-hint">{loading ? 'Loading…' : 'Drag a post to another day. Tap it to open. Drop footage on it to attach.'}</p>
      {gcfg && (
        <div className="pc-gcfg">
          <label><input type="checkbox" checked={gcfg.auto_questionnaire} onChange={async e => {
            const on = e.target.checked
            if (on && !confirm('Send the guest questionnaire automatically to booked podcast guests who haven’t had one? It goes out when you open RISE, within the days you set.')) return
            const d = await fetch('/api/guests/kit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', patch: { auto_questionnaire: on } }) }).then(r => r.json())
            setGcfg(d.config); flash(on ? 'Guest questionnaires will send automatically.' : 'Automatic questionnaires are off.')
          }} /> Send the guest questionnaire automatically</label>
          <label><input type="number" min={1} max={30} value={gcfg.questionnaire_days_before} onChange={async e => {
            const d = await fetch('/api/guests/kit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', patch: { questionnaire_days_before: Number(e.target.value) } }) }).then(r => r.json())
            setGcfg(d.config)
          }} /> days before recording</label>
        </div>
      )}
      {!loading && !items.length && <p className="pc-empty">Nothing here yet. Approve Cap’s plan, then press “Fill the calendar” below.</p>}

      {open && (
        <div className="pc-scrim" onClick={() => setOpen(null)}>
          <div className="pc-card" role="dialog" aria-label={open.title} onClick={e => e.stopPropagation()} style={{ ['--c' as string]: BRANCH[open.branch_id].color }}>
            <button className="pc-icon pc-x" aria-label="Close" onClick={() => setOpen(null)}><X size={18} /></button>
            <span className="pc-tag">{slotIcon(open.slot)}{BRANCH[open.branch_id].name}{open.handle ? ` · ${open.handle}` : ''}</span>
            <h4>{open.title}</h4>
            <p className="pc-meta">{open.slot === 'post' ? <><StageTile stage={open.stage} /><span><b>{STAGE[open.stage].label}.</b> {STAGE[open.stage].todo}{open.invite ? ' 💌 This one invites her to the event.' : ''}</span></> : <span>{open.slot === 'reset' ? 'The event itself, 8 PM Central.' : 'The day this episode lands.'}</span>}</p>
            <div className="pc-move">
              <label>Day<input type="date" value={open.date} onChange={e => e.target.value && move(open.id, e.target.value, open.time ?? null)} /></label>
              <label>Time<input type="time" step={900} value={open.time ?? ''} onChange={e => move(open.id, open.date, e.target.value || null)} /></label>
              {open.time && <button className="pc-btn ghost" onClick={() => move(open.id, open.date, null)}>Any time</button>}
            </div>
            <CardMedia contentId={open.content_id} calendarItemId={open.id} onChanged={load} />
            <button className="pc-btn primary" onClick={() => { const id = open.content_id; setOpen(null); openInContentDay(id) }}>Open in Content Day →</button>
            <button className="pc-btn ghost" style={{ marginTop: 8 }} onClick={() => remove(open.id)}>Remove from calendar</button>
            <p className="pc-foot">Card #{open.content_id}. Moving it here never copies the card; removing it keeps the card in Content Day.</p>
          </div>
        </div>
      )}
      {gOpen && (
        <div className="pc-scrim" onClick={() => setGOpen(false)}>
          <form className="pc-card" role="dialog" aria-label="Google Calendar" autoComplete="off" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); connectG() }} style={{ ['--c' as string]: 'var(--act)' }}>
            <button type="button" className="pc-icon pc-x" aria-label="Close" onClick={() => setGOpen(false)}><X size={18} /></button>
            <h4>{gcals.length ? 'Your Google Calendars' : 'Connect your Google Calendar'}</h4>
            {gcals.map(g => <div key={g.id} className="pc-grow"><span><b>{g.name}</b>{g.error ? <em>{g.error}</em> : ' is on'}</span><button type="button" className="pc-btn ghost" onClick={() => disconnectG(g.id, g.name)}>Stop reading it</button></div>)}
            <ol className="pc-steps">
              <li><a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">Open Google Calendar settings</a> on a computer.</li>
              <li>On the left, under “Settings for my calendars,” click the calendar you want.</li>
              <li>Scroll to “Integrate calendar.” Copy the <b>Secret address in iCal format</b>.</li>
              <li>Paste it here. Do this once for each calendar.</li>
            </ol>
            <div className="pc-move"><label className="wide">Secret address<input type="password" autoComplete="off" data-1p-ignore data-lpignore="true" value={gUrl} onChange={e => setGUrl(e.target.value)} placeholder="Ends in basic.ics" /></label></div>
            {gMsg && <p role="status" className="pc-gmsg">{gMsg}</p>}
            <p className="pc-meta">RISE can only read it, never change it. Your events stay private and never become content. Treat the address like a password.</p>
            <button type="submit" className="pc-btn primary" style={{ background: '#5A4FCF', color: '#fff' }} disabled={gBusy || !gUrl.trim()}>{gBusy ? 'Connecting…' : 'Connect'}</button>
          </form>
        </div>
      )}
      {mark && (
        <div className="pc-scrim" onClick={() => setMark(null)}>
          <div className="pc-card" role="dialog" aria-label={mark.name} onClick={e => e.stopPropagation()} style={{ ['--c' as string]: 'var(--act)' }}>
            <button type="button" className="pc-icon pc-x" aria-label="Close" onClick={() => setMark(null)}><X size={18} /></button>
            <h4>{mark.name}</h4>
            <p className="pc-meta">{fmt(mark.date, { weekday: 'long', month: 'long', day: 'numeric' })}{mark.end > mark.date ? ` to ${fmt(mark.end, { month: 'long', day: 'numeric' })}` : ''}{mark.time ? `, ${timeLabel(mark.time)}` : ''}. From your Google Calendar.</p>
            <p className="pc-gmsg">How should Cap count it?</p>
            <div className="pc-kinds">
              <button type="button" className={`pc-pill${mark.kind === 'away' ? ' on' : ''}`} onClick={() => saveMark('away')}>🧳 I’m away</button>
              <button type="button" className={`pc-pill${mark.kind === 'mine' ? ' on' : ''}`} onClick={() => saveMark('mine')}>💛 I’m busy then</button>
              <button type="button" className="pc-pill" onClick={() => saveMark('ignore')}>Leave it out</button>
            </div>
          </div>
        </div>
      )}
      {adding && (
        <div className="pc-scrim" onClick={() => setAdding(null)}>
          <form className="pc-card" role="dialog" aria-label="Add a date" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); saveMoment() }} style={{ ['--c' as string]: 'var(--act)' }}>
            <button type="button" className="pc-icon pc-x" aria-label="Close" onClick={() => setAdding(null)}><X size={18} /></button>
            <h4>Add a date to plan around</h4>
            <div className="pc-kinds" role="group" aria-label="What kind of date">
              {(['away', 'mine', 'release'] as const).map(k => <button key={k} type="button" aria-pressed={adding.kind === k} className={`pc-pill${adding.kind === k ? ' on' : ''}`} onClick={() => setAdding({ ...adding, kind: k })}>{MOMENT[k].emoji} {MOMENT[k].name}</button>)}
            </div>
            <div className="pc-move">
              <label className="wide">What is it?<input autoFocus value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value })} placeholder={adding.kind === 'release' ? 'e.g. New iPhone' : adding.kind === 'away' ? 'e.g. Beach trip' : 'e.g. School concert'} /></label>
              <label>First day<input type="date" value={adding.date} onChange={e => setAdding({ ...adding, date: e.target.value })} /></label>
              <label>Last day<input type="date" min={adding.date} value={adding.end} onChange={e => setAdding({ ...adding, end: e.target.value })} /></label>
            </div>
            <p className="pc-meta">{adding.kind === 'release' ? 'Cap sees this and can plan posts around it.' : 'Private. Cap plans around it and never makes content from it.'}</p>
            <button type="submit" className="pc-btn primary" style={{ background: '#5A4FCF', color: '#fff' }} disabled={!adding.name.trim() || !adding.date}>Add it</button>
          </form>
        </div>
      )}
      {guestOpen && <GuestKitModal id={guestOpen} onClose={() => setGuestOpen(null)} onChanged={load} />}
      {inviting && <InviteModal onClose={() => setInviting(false)} onCreated={(id, m) => { setInviting(false); if (m) flash(m); load(); setGuestOpen(id) }} />}
      {toast && <div className="pc-toast" role="status">{toast}</div>}
    </div>
  )
}

const css = `
.pc{--pc-bg:var(--bg,#fff);--pc-line:var(--border,#E7E1D6);--pc-text:var(--text,#171C3A);--pc-sub:var(--text-subtle,#6B6E85);--pc-wash:rgba(23,28,58,0.03);color:var(--pc-text);font-family:inherit;position:relative}
.pc button{font-family:inherit}
.pc-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.pc-btn{border:1px solid var(--pc-line);background:var(--pc-bg);color:var(--pc-text);border-radius:999px;padding:7px 16px;font-size:14px;font-weight:600;cursor:pointer;transition:background .15s,box-shadow .15s}
.pc-btn:hover{background:var(--pc-wash);box-shadow:0 1px 2px rgba(0,0,0,.06)}
.pc-btn.primary{background:var(--c,#5A4FCF);border-color:var(--c,#5A4FCF);color:#fff;width:100%;padding:10px 16px;margin-top:6px}
.pc-btn.ghost{padding:6px 12px;font-size:12px}
.pc-nav{display:flex;gap:2px}
.pc-icon{border:0;background:none;color:var(--pc-sub);width:34px;height:34px;border-radius:50%;display:grid;place-items:center;cursor:pointer;transition:background .15s}
.pc-icon:hover{background:var(--pc-wash);color:var(--pc-text)}
.pc-title{margin:0 auto 0 4px;font-size:20px;font-weight:600;letter-spacing:-.01em;white-space:nowrap}
.pc-seg{display:inline-flex;border:1px solid var(--pc-line);border-radius:999px;padding:3px;gap:2px;background:var(--pc-bg)}
.pc-seg button{border:0;background:none;color:var(--pc-sub);font-size:14px;font-weight:600;padding:6px 14px;border-radius:999px;cursor:pointer;transition:all .15s}
.pc-seg button.on{background:var(--pc-text);color:var(--pc-bg)}
.pc-filters{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.pc-pill{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--pc-line);background:var(--pc-bg);color:var(--pc-sub);border-radius:999px;padding:8px 14px;font-size:14px;font-weight:600;cursor:pointer}
.pc-hrs{margin-left:auto}
.pc-pill i{width:10px;height:10px;border-radius:50%}
.pc-pill span{font-weight:600;opacity:.7}
.pc-pill.on{color:var(--pc-text);border-color:var(--c,var(--pc-text));box-shadow:inset 0 0 0 1px var(--c,var(--pc-text))}
.pc-hint{margin:10px 0 0;font-size:14px;color:var(--pc-sub)}
.pc-empty{text-align:center;color:var(--pc-sub);font-size:14px;margin:14px 0}

.pc-chip{all:unset;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;width:100%;padding:8px;border-radius:12px;background:var(--surface);border:1px solid var(--pc-line);border-top:4px solid var(--c);font-size:14px;line-height:1.3;color:var(--pc-text);cursor:grab;transition:box-shadow .12s,opacity .12s}
.pc-chip:hover{box-shadow:var(--lift)}
.pc-chip:focus-visible,.pc-event:focus-visible,.pc-tile:focus-visible,.pc-k:focus-visible,.pc-dhead:focus-visible{outline:2px solid var(--act);outline-offset:1px}
.pc-chip.dragging,.pc-event.dragging,.pc-tile.dragging{opacity:.35}
.pc-chip.fileover,.pc-event.fileover,.pc-tile.fileover{box-shadow:0 0 0 3px #E2508A}
.pc-chip.done{opacity:.65}
.pc-ctop{display:flex;align-items:center;gap:7px;min-width:0}
.pc-handle{flex:1;min-width:0;font-size:13px;font-weight:600;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-ctitle{font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.pc-flag{font-size:12px;font-weight:600;color:var(--needs)}
.pc-mom{all:unset;box-sizing:border-box;display:flex;gap:5px;align-items:center;width:100%;border-radius:8px;padding:5px 7px;font-size:13px;font-weight:600;background:var(--idea-bg);color:var(--pc-text);min-width:0}
.pc-mom i{font-style:normal}
.pc-mom span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.pc-mom{cursor:pointer}
button.pc-mom:focus-visible{outline:2px solid var(--act)}
.pc-mom.away{background:repeating-linear-gradient(135deg,var(--surface-raised) 0 8px,var(--bg) 8px 16px);border:1px solid var(--pc-line)}
.pc-g{margin-left:auto}
.pc-g+.pc-hrs{margin-left:0}
.pc-g.bad{border-color:var(--needs);color:var(--needs)}
.pc-steps{margin:0 0 14px;padding-left:22px;list-style:decimal;font-size:15px;line-height:1.5;display:flex;flex-direction:column;gap:5px}
.pc-steps a{color:var(--link);font-weight:600}
.pc-gmsg{margin:0 0 10px;font-size:14px;font-weight:600}
.pc-grow{display:flex;gap:10px;align-items:center;justify-content:space-between;font-size:14px;border:1px solid var(--pc-line);border-radius:12px;padding:8px 12px;margin-bottom:8px}
.pc-grow em{display:block;font-style:normal;color:var(--needs)}
.pc-kinds{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 14px}
.pc-move label.wide{width:100%}
.pc-event{all:unset;box-sizing:border-box;width:100%;display:flex;flex-direction:column;gap:1px;border-radius:12px;padding:10px;color:#fff;font-size:14px;line-height:1.3;cursor:grab}
.pc-event>span:first-child{font-size:20px}
.pc-event b{font-size:16px;font-weight:600}
.pc-event.ghost{cursor:default;color:var(--pc-text);background:var(--surface);border:2px dashed var(--g)}
.pc-tile{all:unset;cursor:grab;border-radius:8px;display:inline-flex}

.pc-month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border:1px solid var(--pc-line);border-radius:14px;overflow:hidden;background:var(--pc-bg)}
.pc-mhead{padding:8px 0;text-align:center;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--pc-sub);border-bottom:1px solid var(--pc-line)}
.pc-mcell{min-height:118px;padding:7px;border-right:1px solid var(--pc-line);border-bottom:1px solid var(--pc-line);display:flex;flex-direction:column;gap:6px;cursor:pointer;transition:background .12s;min-width:0}
.pc-mcell:nth-child(7n){border-right:0}
.pc-mcell.out{background:var(--pc-wash)}
.pc-mcell.out>*{opacity:.5}
.pc-mcell:hover{background:var(--pc-wash)}
.pc-mcell.over,.pc-lane.over,.pc-hcell.over{background:rgba(90,79,207,0.12);box-shadow:inset 0 0 0 2px var(--act)}
.pc-mnum{all:unset;cursor:pointer;align-self:flex-start;font-size:16px;font-weight:600;min-width:28px;height:28px;display:grid;place-items:center;border-radius:50%}
.pc-mnum:focus-visible{outline:2px solid var(--act)}
.pc-mnum.today,.pc-dhead.today b{background:#C2185B;color:#fff}
.pc-mcell.past .pc-mnum:not(.today),.pc-dhead.past b{color:var(--text-subtle)}
.pc-mlist{display:flex;flex-wrap:wrap;gap:4px}
.pc-month .pc-event{padding:6px 8px;border-radius:9px}
.pc-month .pc-event>span:first-child{font-size:16px}
.pc-month .pc-event b{font-size:14px}
.pc-month .pc-event>span:last-child:not(:first-child){font-size:12px}
.pc-key{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-bottom:12px}
.pc-k{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:0 10px;background:var(--surface);border:1px solid var(--pc-line);border-radius:14px;padding:10px 12px}
.pc-k>span:first-child{grid-row:1/3}
.pc-k b{font-size:22px;line-height:1.1;font-weight:600}
.pc-k>span:last-child{font-size:14px;line-height:1.2}
.pc-k.on{border-color:var(--act);box-shadow:inset 0 0 0 1px var(--act)}
.pc-k.none b,.pc-k.none>span:last-child{color:var(--text-subtle)}

.pc-gridwrap{border:1px solid var(--pc-line);border-radius:14px;background:var(--pc-bg);overflow:auto;max-height:80vh}
.pc-grid{display:grid;min-width:0}
.pc-corner,.pc-lanelbl{border-bottom:1px solid var(--pc-line)}
.pc-dhead{all:unset;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px;padding:9px 9px 10px;border-bottom:1px solid var(--pc-line);border-left:1px solid var(--pc-line);position:sticky;top:0;background:var(--pc-bg);z-index:2}
.pc-dhead>span:first-child{font-size:14px;font-weight:600;color:var(--pc-text)}
.pc-dhead b{font-size:20px;font-weight:600;width:36px;height:36px;display:grid;place-items:center;border-radius:50%}
.pc-dhead:hover b{background:var(--pc-wash)}
.pc-lanelbl{font-size:12px;line-height:1.15;color:var(--pc-sub);text-align:right;padding:8px 8px 0 0;text-transform:uppercase;letter-spacing:.04em}
.pc-lane{min-height:120px;padding:7px;display:flex;flex-direction:column;gap:7px;border-left:1px solid var(--pc-line);border-bottom:1px solid var(--pc-line);transition:background .12s;min-width:0}
.pc-lane.today{background:var(--pc-wash)}
.pc-grid>.pc-dhead:first-child,.pc-dhead:last-of-type+.pc-lane{border-left:0}
.pc-hlabels div{position:relative}
.pc-hlabels span{position:absolute;top:-7px;right:8px;font-size:12px;color:var(--pc-sub)}
.pc-hlabels div:first-child span{display:none}
.pc-col{position:relative;border-left:1px solid var(--pc-line)}
.pc-hcell{border-bottom:1px solid var(--pc-line);transition:background .12s}
.pc-hcell:hover{background:var(--pc-wash)}
.pc-timed{position:absolute;left:3px;right:3px;z-index:1}
.pc-now{position:absolute;left:0;right:0;height:2px;background:#E2508A;z-index:1;pointer-events:none}
.pc-now::before{content:'';position:absolute;left:-5px;top:-4px;width:10px;height:10px;border-radius:50%;background:#E2508A}

.pc-scrim{position:fixed;inset:0;background:rgba(15,18,40,.35);display:grid;place-items:center;z-index:60;padding:16px;animation:pcfade .15s ease}
.pc-card{position:relative;width:min(480px,100%);max-height:calc(100vh - 32px);overflow-y:auto;box-sizing:border-box;background:var(--pc-bg);color:var(--pc-text);border-radius:18px;padding:20px 20px 16px;box-shadow:0 20px 60px rgba(0,0,0,.25);border-top:5px solid var(--c);animation:pcpop .18s ease}
.pc-x{position:absolute;top:10px;right:10px}
.pc-tag{font-size:12px;font-weight:600;letter-spacing:.04em;color:var(--c);text-transform:uppercase}
.pc-card h4{margin:6px 0 6px;font-size:20px;line-height:1.3;padding-right:28px}
.pc-meta{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--pc-sub);margin:0 0 14px}
.pc-meta .pc-dot{margin:0}
.pc-move{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:8px}
.pc-move label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--pc-sub);text-transform:uppercase;letter-spacing:.04em}
.pc-move input{font:inherit;font-size:14px;color:var(--pc-text);background:var(--pc-bg);border:1px solid var(--pc-line);border-radius:10px;padding:8px 10px}
.pc-foot{font-size:12px;color:var(--pc-sub);margin:10px 0 0;text-align:center}
.pc-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#171C3A;color:#fff;font-size:14px;font-weight:600;padding:10px 18px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:70;animation:pcfade .15s ease}

.pc-invite{display:inline-flex;align-items:center;gap:6px;background:#5A4FCF;border-color:#5A4FCF;color:#fff}
.pc-invite:hover{background:#4A40B8}
.pc-gchip{cursor:pointer}
.pc-guests{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;margin-bottom:12px}
.pc-gcard{border:1px solid rgba(90,79,207,.25);background:linear-gradient(180deg,rgba(90,79,207,.06),transparent);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.pc-gtop{display:flex;align-items:center;justify-content:space-between}
.pc-gkind{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--link)}
.pc-gname{font-size:16px}
.pc-ghandles{display:flex;flex-wrap:wrap;gap:5px}
.pc-ghandles a{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--pc-text);text-decoration:none;border:1px solid var(--pc-line);border-radius:999px;padding:3px 9px;background:var(--pc-bg);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-ghandles a:hover{border-color:#5A4FCF}
.pc-ghandles i{font-style:normal;font-size:12px;font-weight:600;color:var(--link)}
.pc-gbar{height:5px;border-radius:99px;background:rgba(90,79,207,.12);overflow:hidden}
.pc-gbar i{display:block;height:100%;background:linear-gradient(90deg,#5A4FCF,#E2508A)}
.pc-gmeta{font-size:12px;color:var(--pc-sub)}
.pc-gcfg{display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin-top:10px;font-size:14px;color:var(--pc-text)}
.pc-gcfg label{display:inline-flex;align-items:center;gap:6px}
.pc-gcfg input[type=number]{width:52px;font:inherit;padding:3px 6px;border:1px solid var(--pc-line);border-radius:7px;background:var(--pc-bg);color:var(--pc-text)}
@keyframes pcfade{from{opacity:0}to{opacity:1}}
@keyframes pcpop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}

@media (max-width:900px){.pc-key{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:640px){
  .pc-title{font-size:18px;order:5;width:100%;margin:2px 0 0}
  .pc-k{padding:8px 7px;gap:0 7px}
  .pc-k>span:first-child{width:24px!important;height:24px!important}
  .pc-k>span:last-child{font-size:13px}
  .pc-mcell{min-height:74px;padding:4px;gap:3px}
  .pc-mlist{gap:2px;justify-content:center}
  .pc-mlist .pc-tile>span{width:16px!important;height:16px!important}
  .pc-mlist .pc-tile svg{width:11px;height:11px}
  .pc-month .pc-mom{justify-content:center;padding:2px}
  .pc-month .pc-mom span{display:none}
  .pc-mnum{align-self:center}
  .pc-month .pc-event{padding:3px;align-items:center}
  .pc-month .pc-event b,.pc-month .pc-event>span:last-child:not(:first-child){display:none}
  .pc-month .pc-gchip .pc-handle,.pc-month .pc-gchip .pc-ctitle{display:none}
}
`
