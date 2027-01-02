'use client'
import MusicLine from './MusicLine'
import MakeView from './MakeView'
import { Fragment, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { cardNumbers } from '@/lib/cardNumbers'
import type { ContentPiece, BrandAccount, Character, Db } from '@/lib/db'
import { parseScript, isChildCharacter, type ScriptLine } from '@/lib/characters'
import { RefreshCw, Camera, Clapperboard, Loader2, ChevronLeft, ChevronRight, Check, X, Plus, Send, Search, ArrowDownToLine } from 'lucide-react'
import CardMedia from './CardMedia'
import { ink } from '@/lib/ink'
import { isFaceless, hasVideo, inContentDay, isLongformAccount, byDeckOrder, isLater } from '@/lib/shootList' // shared with Her's Brief
import { OPEN_CARD_KEY, OPEN_CARD_EVENT, openInAccount } from '@/lib/openCard'
import { setFocusCard } from '@/lib/focusCard'

// CONTENT DAY is EXCLUSIVELY for filming: the director's chair. The script, the emotion to hit,
// the context that sells the acting. Not a place to plan or coordinate content (that's Cap's
// plan and the calendar).
//
// • Only posts that still need filming: a card with a video on it, or one she marked Filmed ✓,
//   leaves the deck.
// • DUE ORDER (default): every card in the order it goes out on Cap's calendar, overdue first.
//   The order she films in is the order it posts in. Up next shows what's coming and where the
//   outfit changes.
// • CHARACTER RAIL: an optional filter to batch by outfit, still in due order.
// • A card with several characters is one card with a take per character: film each take, the
//   card leaves once every take is done.
// • FILM view (default): the script big, her character's lines front and center, the director
//   strip beside it. ← → (or swipe) moves to the next card.
// • POST view: the card as it will publish (caption, hashtags, status, account). Toggle back.
// • The final goes on the card right here (drop it under the script). A card with its final on it
//   counts as filmed.
// • FINISH (Dec 4): everything filmed or with footage that isn't posted yet. Drop the final, check
//   the captions, then Posted ✓. Rewrite (captions, via Cap) and Decline live here too, so she
//   rarely has to open an account.
// Dec 4: ONE search bar at the top searches Shoot and Make. Opened from Approve ("Film these" /
// "Upload these"), Content Day shows ONLY that list until she taps Show everything. Cards on a dead
// (paused) account never show. In Make, swipe a card left for Decline (or Rewrite).
// Dec 4 (her flow): a post is approved in its ACCOUNT first; only approved (and scheduled) cards come
// here. Then: search, decline, film, upload (it lands on the same card in Accounts and the calendar),
// then Scheduled or Posted.

const MONO = 'ui-monospace, "IBM Plex Mono", Menlo, monospace'
const UNTAGGED = '__untagged'
const ALL = '__all'   // the rail's first chip: every card, in due order
// Accounts Mandi called dead that may not be paused yet: hidden now, one tap archives their cards.
const DEAD_ACCOUNTS = ['aimomatwork']
type Focus = { kind: 'filming' | 'uploads'; label: string; ids: number[] }
const FOCUS_KEY = 'rise-cd-focus'

const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const shiftDay = (d: string, n: number) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
// "Overdue · Nov 27" · "Due today" · "Due tomorrow" · "Due Tue, Dec 1" · "Not on the calendar"
function dueLabel(d: string | undefined): { text: string; late: boolean } {
  if (!d) return { text: 'Not on the calendar', late: false }
  const t = todayStr()
  const nice = new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  if (d < t) return { text: `Overdue · ${nice}`, late: true }
  if (d === t) return { text: 'Due today', late: false }
  if (d === shiftDay(t, 1)) return { text: 'Due tomorrow', late: false }
  return { text: `Due ${nice}`, late: false }
}

type PlanLine = { text: string; emotion: string; camera: string }
type ShootPlan = {
  mode: 'dialogue' | 'solo'
  title?: string
  sections?: { role: string; setup: string; lines: PlanLine[] }[]
  beats?: { label: string; cue: string; text: string; emotion: string; camera: string }[]
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()

function readPlan(p: ContentPiece): ShootPlan | null {
  if (!p.shoot_plan) return null
  try { const x = JSON.parse(p.shoot_plan); return x && (x.sections?.length || x.beats?.length) ? x : null } catch { return null }
}

// Match a plan line (emotion + camera) to a script line by its opening words.
function planCue(plan: ShootPlan | null, text: string): { emotion?: string; camera?: string } {
  if (!plan) return {}
  const k = norm(text).slice(0, 28)
  if (!k) return {}
  const all: { text: string; emotion: string; camera: string }[] = [...(plan.sections ?? []).flatMap(s => s.lines ?? []), ...(plan.beats ?? [])]
  const hit = all.find(l => { const n = norm(l.text); return n.startsWith(k) || k.startsWith(n.slice(0, 28)) })
  return hit ? { emotion: hit.emotion, camera: hit.camera } : {}
}

export default function ContentDay() {
  const [posts, setPosts] = useState<ContentPiece[]>([])
  const [accounts, setAccounts] = useState<BrandAccount[]>([])
  const [roster, setRoster] = useState<Character[]>([])
  const [dates, setDates] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<'film' | 'post'>('film')          // always opens in Film
  const [character, setCharacter] = useState<string>(ALL)   // rail filter: ALL = every card in due order
  const [take, setTake] = useState<Record<number, string>>({})  // multi-character card → the take she's on
  const [outfit, setOutfit] = useState('')                       // the character she filmed last (stay in it when she can)
  const [idx, setIdx] = useState(0)
  const [filmedNow, setFilmedNow] = useState<number[]>([])           // filmed this session: greyed at the bottom
  const [planning, setPlanning] = useState<Record<number, boolean>>({})
  const [err, setErr] = useState('')
  const [addName, setAddName] = useState('')
  const [want, setWant] = useState<number | null>(null)   // a card someone asked to open (calendar)
  const [jumpTo, setJumpTo] = useState<number | null>(null)
  const [note, setNote] = useState('')
  // SHOOT = the director's chair (scripted cards to film) · MAKE = every open card, searchable and
  // filtered by what she wants to make (talking head, role play, b-roll, carousel).
  type Mode = 'shoot' | 'finish' | 'make'
  const [mode, setModeRaw] = useState<Mode>(() => { try { const m = localStorage.getItem('rise-contentday-mode'); return m === 'make' || m === 'finish' ? m : 'shoot' } catch { return 'shoot' } })
  const setMode = (m: Mode) => { setModeRaw(m); try { localStorage.setItem('rise-contentday-mode', m) } catch { /* ok */ } }
  const [makeOpen, setMakeOpen] = useState<number | null>(null)
  const [finishOpen, setFinishOpen] = useState<number | null>(null)
  const [resetIds, setResetIds] = useState<Set<number>>(new Set())
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState<Focus | null>(null)
  const [holding, setHolding] = useState<number | null>(null)

  const load = useCallback((quiet?: boolean) => {
    if (!quiet) setLoading(true)
    Promise.all([
      fetch('/api/characters').then(r => r.json()).catch(() => ({})),   // tags untagged cards first
      fetch('/api/content').then(r => r.json()),
      fetch('/api/accounts').then(r => r.json()),
      fetch(`/api/plan?from=${shiftDay(todayStr(), -30)}&to=${shiftDay(todayStr(), 60)}`).then(r => r.json()).catch(() => ({})),
    ]).then(([ch, c, a, pl]) => {
      setRoster(Array.isArray(ch?.characters) ? ch.characters : [])
      setPosts(Array.isArray(c) ? c : [])
      setAccounts(Array.isArray(a) ? a : [])
      const d: Record<number, string> = {}
      const rs = new Set<number>()
      for (const i of (pl?.calendar ?? []) as { content_id: number; date: string; slot?: string }[]) {
        if (!d[i.content_id] || i.date < d[i.content_id]) d[i.content_id] = i.date
        if (i.slot === 'reset') rs.add(i.content_id)
      }
      for (const p of (Array.isArray(c) ? c : []) as ContentPiece[]) {
        if ((p.tags ?? []).includes('reset-promo')) rs.add(p.id)
        if (!d[p.id] && p.scheduled_at) d[p.id] = p.scheduled_at.slice(0, 10)   // scheduled but not on Cap's calendar
      }
      setDates(d); setResetIds(rs)
    }).finally(() => setLoading(false))
  }, [])
  useEffect(() => { load() }, [load])
  useDataChanged(() => load(true))

  // A card handed over from the calendar: on mount (sessionStorage) or while already open (event).
  useEffect(() => {
    const take = () => {
      let v = ''
      try { v = sessionStorage.getItem(OPEN_CARD_KEY) || ''; sessionStorage.removeItem(OPEN_CARD_KEY) } catch { /* ok */ }
      const n = Number(v); if (n) setWant(n)
    }
    take()
    const onOpen = (e: Event) => { const id = Number((e as CustomEvent).detail?.id); if (id) { try { sessionStorage.removeItem(OPEN_CARD_KEY) } catch { /* ok */ } setWant(id) } }
    window.addEventListener(OPEN_CARD_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_CARD_EVENT, onOpen)
  }, [])

  // Dec 4: opened from Approve → only those cards (Film these → Shoot, Upload these → Make).
  useEffect(() => {
    const apply = (f: Focus | null) => {
      if (!f || !Array.isArray(f.ids)) return
      setFocus(f); setQ(''); setCharacter(ALL); setIdx(0); setNote('')
      setMode(f.kind === 'filming' ? 'shoot' : 'finish')   // Upload these → Finish (filmed, waiting for the final)
    }
    try { const raw = sessionStorage.getItem(FOCUS_KEY); if (raw) { sessionStorage.removeItem(FOCUS_KEY); apply(JSON.parse(raw)) } } catch { /* none */ }
    const on = (e: Event) => { try { sessionStorage.removeItem(FOCUS_KEY) } catch { /* ok */ } apply((e as CustomEvent).detail as Focus) }
    window.addEventListener('rise-cd-focus', on)
    return () => window.removeEventListener('rise-cd-focus', on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const focusIds = useMemo(() => focus ? new Set(focus.ids) : null, [focus])

  const rosterDb = useMemo(() => ({ characters: roster.map(r => ({ ...r })) }) as unknown as Db, [roster])
  const acct = (id?: string | null) => accounts.find(a => a.id === id)
  // Dead accounts: paused ones, plus any Mandi named dead that isn't paused yet.
  // Plus Substack/Medium: Content Day is image-based social only, never newsletters or articles.
  const dead = useMemo(() => new Set([...accounts.filter(a => a.status === 'paused' || isLongformAccount(a)).map(a => a.id), ...DEAD_ACCOUNTS, 'substack', 'medium']), [accounts])
  const live = useMemo(() => posts.filter(p => !p.account_id || !dead.has(p.account_id)), [posts, dead])
  const words = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q])
  // Dec 14 (Mandi): card numbers, one or several ("1519, 1524 #1530"). Each one gets a row under the search.
  const nums = useMemo(() => cardNumbers(q), [q])
  const matches = useCallback((p: ContentPiece) => {
    if (!words.length) return true
    if (nums) return nums.includes(p.id)
    const hay = `${p.title} ${p.onscreen_text ?? ''} ${p.script ?? ''} ${p.description ?? ''} ${(p.platform_posts ?? []).map(x => x.caption).join(' ')} ${p.post_job ?? ''} ${(p.tags ?? []).join(' ')} ${(p.characters ?? []).join(' ')} ${accounts.find(a => a.id === p.account_id)?.handle ?? ''} #${p.id}`.toLowerCase()
    return words.every(w => hay.includes(w))
  }, [words, nums, accounts])

  // The shoot list: scripted, not faceless, no video yet, not filmed (unless filmed just now).
  const shootAll = useMemo(() => live.filter(p =>
    p.status === 'approved' && (p.script ?? '').trim() && !isFaceless(p)
    && ((!p.filmed_at && !hasVideo(p)) || filmedNow.includes(p.id)) && !p.film_hold   // B4: declined / out for a rewrite = off the deck
  ), [live, filmedNow])
  // What the deck shows: the Approve list when she came from there, then her search.
  const shoot = useMemo(() => shootAll.filter(p => (!focusIds || focusIds.has(p.id)) && matches(p)), [shootAll, focusIds, matches])
  // Finish: filmed or has footage, not posted, not held. Same Approve list and search as the deck.
  const finish = useMemo(() => live.filter(p =>
    inContentDay(p) && !p.film_hold && (!!p.filmed_at || hasVideo(p))
    && (!focusIds || focusIds.has(p.id)) && matches(p)
  ), [live, focusIds, matches])

  // Film View: a multi-character card is filmed one character at a time (each outfit is its own pass).
  const isMulti = (p: ContentPiece) => (p.characters?.length ?? 0) > 1
  const doneFor = (p: ContentPiece, ch: string) => !!p.filmed_at || hasVideo(p) || (isMulti(p) && (p.filmed_chars ?? []).includes(ch))

  // Character rail: counts are UNFILMED cards for that character (the batch size for that outfit).
  const rail = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of shoot) {
      if (p.filmed_at || hasVideo(p)) continue
      const cs = p.characters?.length ? p.characters : [UNTAGGED]
      for (const c of cs) if (!doneFor(p, c)) counts.set(c, (counts.get(c) ?? 0) + 1)
    }
    const order = roster.map(r => r.name)
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
  }, [shoot, roster])

  // A character filter that has run out of cards falls back to every card in due order.
  useEffect(() => { if (character !== ALL && !rail.some(([c]) => c === character)) setCharacter(ALL) }, [rail, character])
  // Picking a character keeps the card she's on when that card has the character; otherwise the
  // filter starts at its soonest card.
  const pick = (c: string) => {
    const here = deck[Math.min(idx, Math.max(0, deck.length - 1))]
    setCharacter(c)
    if (here && (c === ALL || (here.characters ?? []).includes(c) || (c === UNTAGGED && !here.characters?.length))) setJumpTo(here.id)
    else setIdx(0)
  }

  // Which character this card is being filmed as right now. With a character filter on, that one.
  // In due order: the take she picked, else the outfit she's already in, else the first take left.
  const activeChar = (p: ContentPiece): string => {
    if (character !== ALL) return character
    const cs = p.characters ?? []
    if (!cs.length) return UNTAGGED
    const open = cs.filter(c => !doneFor(p, c))
    if (take[p.id] && cs.includes(take[p.id])) return take[p.id]
    if (outfit && open.includes(outfit)) return outfit
    return open[0] ?? cs[0]
  }
  // Done for this deck: in due order, every take is filmed; with a filter, this character's take is.
  const doneHere = (p: ContentPiece) => character === ALL ? (!!p.filmed_at || hasVideo(p)) : doneFor(p, character)
  const isAll = character === ALL

  // The deck: the order it goes out on the calendar (overdue first, undated last); filmed ones drop
  // to the bottom. The order she films in is the order it posts in.
  const deck = useMemo(() => shoot
    .filter(p => character === ALL ? true : character === UNTAGGED ? !p.characters?.length : (p.characters ?? []).includes(character))
    .sort((a, b) => (doneHere(a) ? 1 : 0) - (doneHere(b) ? 1 : 0) || byDeckOrder(todayStr(), dates)(a, b) || a.id - b.id)
  , [shoot, character, dates]) // eslint-disable-line react-hooks/exhaustive-deps
  const left = deck.filter(p => !doneHere(p)).length
  const allLeft = shoot.filter(p => !p.filmed_at && !hasVideo(p)).length

  // Open the asked-for card: switch to its character, then land on it. If it isn't on the shoot
  // list, say why instead of showing some other card.
  useEffect(() => {
    if (want == null || loading) return
    const p = posts.find(x => x.id === want)
    setWant(null)
    if (!p) { setNote(`Card #${want} wasn’t found. It may have been deleted.`); return }
    const name = `“${(p.title || `Card #${p.id}`).slice(0, 70)}”`
    if (['published', 'archived'].includes(p.status)) { setNote(`${name} is already ${p.status}.`); return }
    setNote('')
    // Not approved yet: it's approved in its account first (then it comes here).
    if (!inContentDay(p) && p.account_id) { openInAccount(p.id, p.account_id); return }
    if (focusIds && !focusIds.has(p.id)) setFocus(null)
    if (!matches(p)) setQ('')
    // Filmed or footage in (and not just now): it's in Finish. No script yet, b-roll, carousel: Make.
    if (!filmedNow.includes(p.id) && !p.film_hold && (p.filmed_at || hasVideo(p))) { setMode('finish'); setFinishOpen(p.id); return }
    const filmable = (p.script ?? '').trim() && !isFaceless(p) && !p.film_hold
    if (!filmable) { setMode('make'); setMakeOpen(p.id); return }
    setMode('shoot')
    const cs = p.characters?.length ? p.characters : [UNTAGGED]
    setCharacter(c => c === ALL || cs.includes(c) ? c : ALL)
    setJumpTo(p.id)
  }, [want, loading, posts, filmedNow]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (jumpTo == null) return
    const i = deck.findIndex(x => x.id === jumpTo)
    if (i >= 0) { setIdx(i); setJumpTo(null) }
  }, [jumpTo, deck])
  const cur = deck[Math.min(idx, Math.max(0, deck.length - 1))]
  useEffect(() => { if (mode === 'shoot' && cur?.id) setFocusCard(cur.id, 'Content Day') }, [mode, cur?.id])

  const go = useCallback((d: number) => setIdx(i => deck.length ? (i + d + deck.length) % deck.length : 0), [deck.length])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current; touch.current = null
    if (!s) return
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
  }

  const patch = (id: number, body: Partial<ContentPiece>) =>
    fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }) }).then(r => r.json()).catch(() => null)

  // Filmed ✓ → greys out and drops to the bottom of the batch; it's gone next time she opens.
  // A multi-character card: Filmed ✓ marks THIS character only; the card is filmed once every character is.
  const markFilmed = async (p: ContentPiece) => {
    const character = activeChar(p)   // the take being filmed (shadows the rail filter on purpose)
    const multi = isMulti(p) && character !== UNTAGGED
    const on = !doneFor(p, character)
    if (on && character !== UNTAGGED) setOutfit(character)
    const chars = multi ? (on ? Array.from(new Set([...(p.filmed_chars ?? []), character])) : (p.filmed_chars ?? []).filter(c => c !== character)) : (p.filmed_chars ?? [])
    const all = multi ? (p.characters ?? []).every(c => chars.includes(c)) : on
    const at = all ? (p.filmed_at ?? new Date().toISOString()) : null
    const body: Partial<ContentPiece> = multi ? { filmed_chars: chars, filmed_at: at } : { filmed_at: at }
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, ...body } : x))
    if (all) setFilmedNow(f => [...f, p.id])
    const rest = multi ? (p.characters ?? []).filter(c => !chars.includes(c)) : []
    if (multi && on) {
      // In due order the card stays up and moves to its next take; with a filter it goes to the bottom.
      if (rest.length && isAll) setTake(t => ({ ...t, [p.id]: rest[0] }))
      setNote(rest.length ? `#${p.id}: ${charName(character)} done. Next take on this card: ${rest.map(charName).join(', ')}.` : `#${p.id}: every take is filmed.`)
    }
    const r = await patch(p.id, body)
    if (!r || r.error) { setErr('Couldn’t save that. Try again.'); setPosts(ps => ps.map(x => x.id === p.id ? { ...x, filmed_at: p.filmed_at ?? null, filmed_chars: p.filmed_chars } : x)) }
    // The card left the top of the deck: the next card slides into this spot.
    if (on && (all || !isAll)) setIdx(i => Math.min(i, Math.max(0, left - 2)))
  }

  // Dec 14: from a card-number search. Every take at once (or back to not filmed).
  const markWholeCard = async (p: ContentPiece, on: boolean) => {
    const body: Partial<ContentPiece> = { filmed_at: on ? new Date().toISOString() : null, filmed_chars: on ? (p.characters ?? []) : [] }
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, ...body } : x))
    setFilmedNow(f => f.filter(id => id !== p.id))
    const r = await patch(p.id, body)
    if (!r || r.error) { setErr('Couldn’t save that. Try again.'); setPosts(ps => ps.map(x => x.id === p.id ? { ...x, filmed_at: p.filmed_at ?? null, filmed_chars: p.filmed_chars } : x)) }
  }
  // Where a card is right now, in plain words.
  const whereIs = (p: ContentPiece): string =>
    p.status === 'published' ? 'Posted' : p.status === 'archived' ? 'Archived'
    : !inContentDay(p) ? 'Not approved yet'
    : p.film_hold ? 'Out for a rewrite'
    : p.filmed_at || hasVideo(p) ? 'Finish · filmed'
    : (p.script ?? '').trim() && !isFaceless(p) ? 'Shoot list · not filmed' : 'Make'

  // B4: Skip (next card, stays in the deck), Rewrite (her note → Cap → Ed; leaves until it's back),
  // Decline (leaves the deck, kept; Cap fills the gap). Move to bottom = not ready: last in the list, later date.
  const [ask, setAsk] = useState<{ kind: 'rewrite' | 'decline'; text: string } | null>(null)
  const [acting, setActing] = useState(false)
  const holdCard = async (p: ContentPiece, kind: 'rewrite' | 'decline', text: string) => {
    setActing(true); setErr('')
    const r = await fetch('/api/contentday', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(kind === 'rewrite' ? { action: 'rewrite', id: p.id, note: text } : { action: 'decline', id: p.id, reason: text }) }).then(x => x.json()).catch(() => null)
    setActing(false)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t do that. Try again.'); return }
    setAsk(null)
    const at = new Date().toISOString()
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, film_hold: { kind: kind === 'rewrite' ? 'rewrite' : 'declined', at, note: text || undefined, handoff_id: r.handoff_id }, ...(kind === 'decline' ? { status: 'archived' as const } : {}) } : x))
    setIdx(i => Math.max(0, Math.min(i, deck.length - 2)))
    setNote(kind === 'rewrite'
      ? `#${p.id} went to Cap for a new script. Ed writes it; it comes back to this deck on its same date.`
      : `#${p.id} is off the deck (kept in the archive). Cap is filling the gap from the plan.`)
    window.dispatchEvent(new Event('rise-data-changed'))
  }

  // Dec 14: Move to bottom = "I'm not ready to make it". Last in the list she's looking at, and a later
  // calendar date (the server picks a day with room). Undo puts both back.
  const [undoId, setUndoId] = useState<number | null>(null)
  const say = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  const canMoveDown = (p: ContentPiece) => p.status !== 'scheduled' && !(p.platform_posts ?? []).some(x => x.status === 'scheduled')
  const moveDown = async (p: ContentPiece, list: ContentPiece[]) => {
    setHolding(p.id); setErr('')
    const after = list.map(x => dates[x.id]).filter(Boolean).sort().pop()
    const r = await fetch('/api/contentday', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'later', id: p.id, after }) }).then(x => x.json()).catch(() => null)
    setHolding(null)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t move it. Try again.'); return }
    setAsk(null)
    if (mode === 'shoot') {   // land on the card that was next
      const open = deck.filter(x => !doneHere(x)), i = open.findIndex(x => x.id === p.id)
      const next = open[i + 1] ?? open[0]
      if (next) setJumpTo(next.id)
    }
    if (mode === 'finish' && finishOpen === p.id) setFinishOpen(null)
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, deck_later: r.later } : x))
    if (r.date) setDates(d => ({ ...d, [p.id]: r.date }))
    setNote(!r.date ? `#${p.id} is at the bottom. It has no calendar date, so nothing else changed.`
      : r.date === r.from ? `#${p.id} is at the bottom. It kept its date (${say(r.date)})${r.event ? ` because it invites people to ${say(r.event)} and there’s no open day left before that` : ''}.`
      : `#${p.id} is at the bottom and moved from ${say(r.from)} to ${say(r.date)}${r.event ? `, before the ${say(r.event)} event it invites to` : ''}.`)
    setUndoId(p.id)
  }
  const undoMove = async (id: number) => {
    const r = await fetch('/api/contentday', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'later_undo', id }) }).then(x => x.json()).catch(() => null)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t undo that. Try again.'); return }
    setPosts(ps => ps.map(x => x.id === id ? { ...x, deck_later: undefined } : x))
    setDates(d => { const n = { ...d }; if (r.date) n[id] = r.date; else delete n[id]; return n })
    if (mode === 'shoot') setJumpTo(id)
    setNote(`#${id} is back where it was${r.date ? `, on ${say(r.date)}` : ''}.`)
  }
  // The Undo belongs to the message about that card only.
  const undoShown = undoId != null && note.startsWith(`#${undoId} is at the bottom`) ? undoId : null
  useEffect(() => { if (undoShown == null) return; const t = setTimeout(() => setNote(''), 15000); return () => clearTimeout(t) }, [undoShown, note])

  // Posted ✓: she put it up herself. Every platform goes to Posted and the card leaves Content Day.
  const [posting, setPosting] = useState<number | null>(null)
  const markPosted = async (p: ContentPiece) => {
    setPosting(p.id); setErr('')
    const r = await fetch('/api/contentday', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'posted', id: p.id }) }).then(x => x.json()).catch(() => null)
    setPosting(null)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t mark it posted. Try again.'); return }
    setAsk(null)
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, status: 'published' as const, published_at: new Date().toISOString(), film_hold: undefined } : x))
    setFilmedNow(f => f.filter(x => x !== p.id))
    if (mode === 'shoot') setIdx(i => Math.max(0, Math.min(i, deck.length - 2)))
    setNote(`#${p.id} is marked posted${r.platforms?.length ? ` on ${r.platforms.join(', ')}` : ''}. It feeds the Winner Loop when the numbers come in.`)
    window.dispatchEvent(new Event('rise-data-changed'))
  }

  // Finish · Match the final: she changed things ad hoc. Cap hears the final; Ed matches the words to it.
  const realign = async (p: ContentPiece) => {
    setActing(true); setErr('')
    const r = await fetch('/api/cardops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'realign', id: p.id, note: ask?.kind === 'rewrite' ? ask.text.trim() : '' }) }).then(x => x.json()).catch(() => null)
    setActing(false)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t start that. Try again.'); return }
    setAsk(null)
    setNote(`#${p.id}: Tan is listening to the final, then Ed matches the on-screen text and captions to it. It lands on the card in about a minute (receipt in Activity).`)
    window.dispatchEvent(new Event('rise-data-changed'))
  }

  // Finish · Rewrite: the footage is shot, so the words that change are the captions. Her note goes to
  // Cap, who briefs Ed / Pod (footage_in, which has a runner); her own captions stay.
  const rewriteCaptions = async (p: ContentPiece, text: string) => {
    setActing(true); setErr('')
    const r = await fetch('/api/content/media', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cap_note', id: p.id, note: text || 'Rewrite the captions: make them truer and tighter.' }) }).then(x => x.json()).catch(() => null)
    setActing(false)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t send that to Cap. Try again.'); return }
    setAsk(null)
    setNote(`#${p.id}: Cap has your note and is briefing the writers. The new captions land on this card.`)
    window.dispatchEvent(new Event('rise-data-changed'))
  }

  // Dec 4: Decline / Rewrite straight from a list card (swipe left in Make). No form: fast.
  const quickHold = async (p: ContentPiece, kind: 'decline' | 'rewrite') => {
    setHolding(p.id); setErr('')
    const r = await fetch('/api/contentday', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: kind, id: p.id }) }).then(x => x.json()).catch(() => null)
    setHolding(null)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t do that. Try again.'); return }
    const at = new Date().toISOString()
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, film_hold: { kind: kind === 'rewrite' ? 'rewrite' : 'declined', at, handoff_id: r.handoff_id }, ...(kind === 'decline' ? { status: 'archived' as const } : {}) } : x))
    setNote(kind === 'rewrite' ? `#${p.id} went to Cap for a new script. It comes back on its same date.` : `#${p.id} declined (kept in the archive). Cap fills the gap from the plan.`)
  }
  // Dec 4: the end of the line here. Scheduled = she scheduled it on the platform (stays until Posted);
  // Posted = it's live (published, Cap counts it).
  const setStatus = async (p: ContentPiece, status: 'scheduled' | 'published') => {
    setHolding(p.id); setErr('')
    const body: Partial<ContentPiece> = status === 'published' ? { status, published_at: new Date().toISOString() } : { status, ...(dates[p.id] && !p.scheduled_at ? { scheduled_at: dates[p.id] } : {}) }
    const r = await patch(p.id, body)
    setHolding(null)
    if (!r || r.error) { setErr('Couldn’t save that. Try again.'); return }
    setPosts(ps => ps.map(x => x.id === p.id ? r : x))
    setNote(status === 'published' ? `#${p.id} marked posted. Cap counts it and checks how it does.` : `#${p.id} marked scheduled. Tap Posted once it’s live.`)
  }

  // Direction (emotion + camera per line) for a card that hasn't been directed yet.
  const direct = async (p: ContentPiece) => {
    setPlanning(x => ({ ...x, [p.id]: true })); setErr('')
    try {
      const r = await fetch('/api/shootplan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ script: p.script, accountId: p.account_id }) })
      const d = await r.json().catch(() => ({}))
      if (d.plan) {
        const sp = JSON.stringify(d.plan)
        setPosts(ps => ps.map(x => x.id === p.id ? { ...x, shoot_plan: sp } : x))
        await patch(p.id, { shoot_plan: sp })
      } else setErr(d.error || 'Couldn’t direct it. Try again.')
    } catch { setErr('Connection error') } finally { setPlanning(x => ({ ...x, [p.id]: false })) }
  }

  const setChars = async (p: ContentPiece, names: string[]) => {
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, characters: names, characters_by: 'mandi' } : x))
    const r = await patch(p.id, { characters: names })
    if (r && !r.error) { setPosts(ps => ps.map(x => x.id === p.id ? r : x)); fetch('/api/characters').then(x => x.json()).then(d => Array.isArray(d?.characters) && setRoster(d.characters)).catch(() => {}) }
  }

  // ── styles ──
  const label: React.CSSProperties = { fontFamily: MONO, fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--purple)' }
  const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 800, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }
  const charName = (c: string) => c === UNTAGGED ? 'No character' : c

  // Dec 4: the card number opens that exact card inside its account (Accounts tab).
  const CardNo = ({ p }: { p: ContentPiece }) => p.account_id
    ? <button type="button" onClick={e => { e.stopPropagation(); openInAccount(p.id, p.account_id!) }} title={`Open #${p.id} in ${acct(p.account_id)?.handle ?? 'its account'}`}
        style={{ border: 0, background: 'transparent', padding: '8px 4px', margin: '-8px 2px -8px -4px', font: 'inherit', color: 'var(--purple)', cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '3px', fontWeight: 800, touchAction: 'manipulation' }}>#{p.id}</button>
    : <span title="Pick an account first; then the number opens it there" style={{ color: 'var(--purple)', marginRight: 6, fontWeight: 800 }}>#{p.id}</span>

  // Dec 21: the same link for every #number inside a message ("#1535 is marked posted").
  const linkNumbers = (t: string): React.ReactNode[] => t.split(/(#\d+)/).map((part, i) => {
    const p = /^#\d+$/.test(part) ? posts.find(x => x.id === Number(part.slice(1))) : undefined
    return <Fragment key={i}>{p?.account_id ? CardNo({ p }) : part}</Fragment>
  })

  // Dec 4: change the account right here (word for word; its calendar slot follows).
  const [movingAcct, setMovingAcct] = useState<number | null>(null)
  const changeAccount = async (p: ContentPiece, accountId: string) => {
    if (!accountId || accountId === p.account_id) return
    setMovingAcct(p.id); setErr('')
    const r = await fetch('/api/cardops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'account', id: p.id, account: accountId }) }).then(x => x.json()).catch(() => null)
    setMovingAcct(null)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t move it. Try again.'); return }
    setPosts(ps => ps.map(x => x.id === p.id ? { ...x, account_id: r.to } : x))
    setNote(`#${p.id} is on ${r.handle} now, word for word. Its calendar day moved with it.`)
    window.dispatchEvent(new Event('rise-data-changed'))
  }
  const AccountPick = ({ p }: { p: ContentPiece }) => {
    const a = acct(p.account_id)
    const list = accounts.filter(x => x.id === p.account_id || !dead.has(x.id))
    return (
      <select aria-label={`Account for #${p.id}`} value={p.account_id ?? ''} disabled={movingAcct === p.id} onClick={e => e.stopPropagation()}
        onChange={e => changeAccount(p, e.target.value)} title="Move this card to another account (word for word)"
        style={{ maxWidth: '100%', fontFamily: 'inherit', fontSize: '12px', fontWeight: 700, color: (a && ink(a.color)) || 'var(--text-muted)', background: 'transparent', border: '1px dashed var(--border)', borderRadius: '8px', padding: '2px 6px', cursor: 'pointer' }}>
        {!p.account_id && <option value="">Pick an account…</option>}
        {list.map(x => <option key={x.id} value={x.id}>{x.emoji ? `${x.emoji} ` : ''}{x.handle}</option>)}
      </select>
    )
  }

  // ── FILM view pieces ──
  const ScriptBlock = ({ p }: { p: ContentPiece }) => {
    const character = activeChar(p)
    const plan = readPlan(p)
    const { lines } = parseScript(rosterDb, p.script ?? '')
    const spoken = lines.filter(l => !l.direction)
    const speakers = new Set(spoken.map(l => l.speaker).filter(Boolean))
    const dialogue = speakers.size > 1
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: dialogue ? '12px' : '14px' }}>
        {spoken.map((l: ScriptLine, i) => {
          const mine = !dialogue || l.speaker === character || character === UNTAGGED || (!l.speaker && !character)
          const child = isChildCharacter(l.speaker ?? (dialogue ? null : character))
          const cue = planCue(plan, l.text)
          return (
            <div key={i} style={{
              opacity: mine ? 1 : 0.45,
              padding: mine && dialogue ? '10px 14px' : dialogue ? '2px 14px' : '0',
              borderRadius: child && mine ? '18px' : '10px',
              background: mine && dialogue ? (child ? 'rgba(232,68,138,0.09)' : 'rgba(124,77,219,0.08)') : 'transparent',
              borderStyle: mine && dialogue ? (child ? 'dashed' : 'solid') : 'none',
              borderColor: child ? 'rgba(232,68,138,0.45)' : 'var(--purple)',
              borderWidth: mine && dialogue ? (child ? '2px' : '0 0 0 4px') : 0,
            }}>
              {dialogue && l.speaker && <p style={{ ...label, color: child ? '#D0397A' : 'var(--purple)', marginBottom: '3px' }}>{l.speaker}{mine ? '' : ' · cue'}</p>}
              <p style={{
                fontSize: mine ? (dialogue ? '17px' : '19px') : '13.5px',   // snaps to the type scale: 16 / 20 / 14
                lineHeight: 1.35, fontWeight: mine ? 800 : 600, letterSpacing: '-0.01em',
                color: child && mine ? '#B42D6A' : 'var(--text)',
                fontStyle: child && mine ? 'italic' : 'normal',
              }}>{l.text}</p>
              {mine && (cue.emotion || cue.camera) && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '5px' }}>
                  {cue.emotion && <span style={{ fontSize: '12px', fontWeight: 700, fontStyle: 'italic', padding: '2px 10px', borderRadius: '99px', background: 'rgba(242,166,90,0.18)', color: '#B96A1E' }}>{cue.emotion}</span>}
                  {cue.camera && <span style={{ fontFamily: MONO, fontSize: '11.5px', color: 'var(--text-muted)' }}>🎥 {cue.camera}</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  const DirectorStrip = ({ p }: { p: ContentPiece }) => {
    const character = activeChar(p)
    const plan = readPlan(p)
    const { lines } = parseScript(rosterDb, p.script ?? '')
    const dirs = lines.filter(l => l.direction)
    const pick = (re: RegExp) => dirs.filter(l => re.test(l.direction!)).map(l => l.text).filter(Boolean)
    const section = plan?.sections?.find(s => norm(s.role) === norm(character)) ?? plan?.sections?.[0]
    const myLines = plan?.sections ? (section?.lines ?? []) : (plan?.beats ?? [])
    const emotions = Array.from(new Set(myLines.map(l => l.emotion).filter(Boolean)))
    const onscreen = [p.onscreen_text, ...pick(/overlay|on ?screen|text/i)].filter(Boolean) as string[]
    const shot = [section?.setup, ...pick(/visual|shot|camera|setup|scene/i), !plan && !dirs.length ? (p.frame_plan ?? '').slice(0, 240) : ''].filter(Boolean) as string[]
    const context = [p.post_job || p.title, ...pick(/note/i)].filter(Boolean) as string[]
    const her = (p.source_context ?? '').trim()
    const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingBottom: '11px', borderBottom: '1px dashed var(--border)' }}>
        <span style={label}>{k}</span>
        <div style={{ fontSize: '13.5px', color: 'var(--text)', lineHeight: 1.45 }}>{children}</div>
      </div>
    )
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '11px', padding: '14px', borderRadius: '14px', background: 'var(--surface-raised, rgba(124,77,219,0.04))', border: '1px solid var(--border)' }}>
        <Row k="Emotion to hit">
          {emotions.length ? emotions.join(' → ') : (
            <button style={{ ...btn, padding: '6px 10px', borderColor: 'var(--purple)', color: 'var(--purple)' }} disabled={!!planning[p.id]} onClick={() => direct(p)}>
              {planning[p.id] ? <><Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> Directing…</> : <><Clapperboard size={12} /> Direct this</>}
            </button>
          )}
        </Row>
        <Row k="What sells the moment">
          {context.map((c, i) => <p key={i}>{c}</p>)}
          {her && <p style={{ marginTop: '5px', color: 'var(--text-muted)', fontStyle: 'italic' }}>Your words: “{her.slice(0, 220)}{her.length > 220 ? '…' : ''}”</p>}
        </Row>
        <Row k="On-screen text">{onscreen.length ? onscreen.map((o, i) => <p key={i} style={{ fontWeight: 700 }}>{o}</p>) : <span style={{ color: 'var(--text-subtle)' }}>None</span>}</Row>
        {(p.type === 'video' || p.music) && <Row k="Song"><MusicLine p={p} compact onSaved={r => setPosts(ps => ps.map(x => x.id === p.id ? r : x))} /></Row>}
        <Row k="Shot and setup">{shot.length ? shot.map((s, i) => <p key={i}>{s}</p>) : <span style={{ color: 'var(--text-subtle)' }}>Your call</span>}</Row>
      </div>
    )
  }

  // ── POST view: the card as it will publish ──
  const PostView = ({ p }: { p: ContentPiece }) => {
    const a = acct(p.account_id)
    const chars = p.characters ?? []
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'baseline' }}>
          {a && <span style={{ fontSize: '13px', fontWeight: 800, color: ink(a.color) || 'var(--text)' }}>{a.emoji ? `${a.emoji} ` : ''}{a.handle}</span>}
          <span style={{ fontFamily: MONO, fontSize: '11px', color: 'var(--text-subtle)' }}>{p.status}{dates[p.id] ? ` · ${dates[p.id]}` : ' · not on the calendar'}</span>
        </div>
        {p.hook && <div><p style={label}>Hook (say this first)</p><p style={{ fontSize: '16px', fontWeight: 800 }}>{p.hook}</p></div>}
        {p.onscreen_text && <div><p style={label}>On-screen</p><p style={{ fontSize: '16px', fontWeight: 800 }}>{p.onscreen_text}</p></div>}
        <MusicLine p={p} onSaved={r => setPosts(ps => ps.map(x => x.id === p.id ? r : x))} />
        {(p.hashtags ?? '').trim() && !/#\w/.test(p.description ?? '') && <p style={{ fontSize: '13px', color: 'var(--purple)' }}>{p.hashtags}</p>}
        <div>
          <p style={label}>Characters</p>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '5px' }}>
            {chars.map(c => (
              <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 6px 4px 10px', borderRadius: '99px', background: 'var(--purple-light)', color: 'var(--purple)', fontSize: '12px', fontWeight: 700 }}>
                {c}<button aria-label={`Remove ${c}`} onClick={() => setChars(p, chars.filter(x => x !== c))} style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'flex', padding: '1px' }}><X size={12} /></button>
              </span>
            ))}
            <form onSubmit={e => { e.preventDefault(); const n = addName.trim(); if (n && !chars.includes(n)) setChars(p, [...chars, n]); setAddName('') }} style={{ display: 'inline-flex', gap: '4px' }}>
              <input list="rise-characters" value={addName} onChange={e => setAddName(e.target.value)} placeholder="Add or name a new one" style={{ padding: '5px 9px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: '12px', width: '170px' }} />
              <button type="submit" style={{ ...btn, padding: '5px 8px' }} aria-label="Add character"><Plus size={13} /></button>
              <datalist id="rise-characters">{roster.map(r => <option key={r.name} value={r.name} />)}</datalist>
            </form>
          </div>
        </div>
        <CardMedia contentId={p.id} onChanged={load} />
      </div>
    )
  }

  // ── FINISH: filmed / footage in, not posted. One card open at a time: the final, the captions, the buttons. ──
  const finishSorted = useMemo(() => [...finish].sort((a, b) =>
    byDeckOrder(todayStr(), dates)(a, b) || a.id - b.id), [finish, dates])
  const openFinish = finishSorted.some(p => p.id === finishOpen) ? finishOpen : finishSorted[0]?.id ?? null
  useEffect(() => { if (mode === 'finish' && openFinish && openFinish > 0) setFocusCard(openFinish, 'Content Day · Finish') }, [mode, openFinish])
  const Notices = () => <>
    {err && <p style={{ fontSize: '12px', color: '#C0392B', marginBottom: '8px' }}>{err}</p>}
    {note && (
      <div role="status" style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '13px', lineHeight: 1.5, color: 'var(--text)', background: 'var(--surface-raised, var(--surface))', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 12px', marginBottom: '10px',
        // With an Undo it floats: the button that moved the card is often far below the top of the list.
        ...(undoShown != null ? { position: 'fixed' as const, left: '16px', right: '84px', bottom: '88px', maxWidth: '520px', zIndex: 60, marginBottom: 0, background: 'var(--surface)', border: '2px solid var(--purple)', boxShadow: '0 8px 28px rgba(0,0,0,0.22)' } : {}) }}>
        <span style={{ flex: 1 }}>{linkNumbers(note)}</span>
        {undoShown != null && <button onClick={() => undoMove(undoShown)} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--purple)', fontWeight: 800, fontSize: '13px', fontFamily: 'inherit', padding: '0 4px', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Undo</button>}
        <button onClick={() => setNote('')} aria-label="Dismiss" style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--text-muted)', padding: 0 }}><X size={14} /></button>
      </div>
    )}
  </>
  const FinishLane = () => (
    <div style={{ padding: '14px' }}>
      {Notices()}
      {loading && !posts.length && <p style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '14px', textAlign: 'center' }}>Gathering what’s filmed…</p>}
      {!loading && !finishSorted.length && (
        <p style={{ fontSize: '13px', color: 'var(--text-subtle)', padding: '28px 14px', textAlign: 'center', lineHeight: 1.6 }}>Nothing waiting to post. 📤<br />Cards you mark Filmed ✓, or drop footage on, land here.</p>
      )}
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {finishSorted.map(p => {
          const open = p.id === openFinish
          const a = acct(p.account_id)
          const due = dueLabel(dates[p.id])
          const final = hasVideo(p) || !!(p.media_url || p.media_urls?.length)
          return (
            <li key={p.id} style={{ borderRadius: '12px', border: `1px solid ${open ? 'var(--purple)' : 'var(--border)'}`, background: 'var(--surface)', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', padding: '10px 12px', background: open ? 'var(--purple-light)' : 'transparent', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: MONO, fontSize: '11px', minWidth: '96px', color: due.late ? '#C0392B' : 'var(--text-subtle)' }}>{dates[p.id] ? due.text.replace(/^Due /, '').replace(/^./, ch => ch.toUpperCase()) : 'No date'}</span>
                <span style={{ fontSize: '13.5px' }}>{CardNo({ p: p })}</span>
                <button onClick={() => { setFinishOpen(open ? -1 : p.id); setAsk(null) }} aria-expanded={open}
                  style={{ flex: '1 1 180px', minWidth: 0, border: 0, background: 'transparent', padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--text)', fontSize: '13.5px', fontWeight: 800 }}>{p.title || 'Untitled'}</button>
                {a && !open && <span style={{ fontSize: '12px', fontWeight: 700, color: ink(a.color) || 'var(--text-muted)' }}>{a.emoji ? `${a.emoji} ` : ''}{a.handle}</span>}
                {(open || !a) && AccountPick({ p })}
                <span style={{ fontSize: '11.5px', fontWeight: 800, padding: '2px 9px', borderRadius: '99px', background: final ? 'rgba(46,139,96,0.12)' : 'rgba(242,166,90,0.18)', color: final ? '#2E8B60' : '#B96A1E' }}>{final ? 'Final is on' : 'Needs the final'}</span>
                {canMoveDown(p) && <button onClick={() => moveDown(p, finishSorted)} disabled={holding === p.id} aria-label={`Move #${p.id} to the bottom`} title="Not ready: it goes last and gets a later date" style={{ ...btn, padding: '6px 10px' }}><ArrowDownToLine size={13} /> Move to bottom</button>}
              </div>
              {open && (
                <div style={{ padding: '4px 12px 12px' }}>
                  {(p.onscreen_text ?? '').trim() && <p style={{ fontSize: '13px', fontWeight: 700, margin: '6px 0 0' }}><span style={label}>On-screen </span>{p.onscreen_text}</p>}
                  <CardMedia key={p.id} contentId={p.id} onChanged={() => load(true)} />
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button onClick={() => markPosted(p)} disabled={posting === p.id}
                      style={{ ...btn, padding: '11px 18px', fontSize: '14px', border: 0, background: '#2E8B60', color: '#fff' }}>
                      {posting === p.id ? <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={15} />} Posted ✓
                    </button>
                    <button onClick={() => setAsk(x => x?.kind === 'rewrite' ? null : { kind: 'rewrite', text: '' })} aria-expanded={ask?.kind === 'rewrite'} title="Cap has the writers redo the captions" style={{ ...btn, padding: '10px 14px' }}>Rewrite…</button>
                    <button onClick={() => setAsk(x => x?.kind === 'decline' ? null : { kind: 'decline', text: '' })} aria-expanded={ask?.kind === 'decline'} title="Don’t post it; Cap fills the gap" style={{ ...btn, padding: '10px 14px', color: 'var(--needs, #B3125A)' }}>Decline…</button>
                    <button onClick={() => realign(p)} disabled={acting} title="You changed things while making it: Cap hears the final and Ed matches the on-screen text and captions to it" style={{ ...btn, padding: '10px 14px' }}>Match the final</button>
                  </div>
                  {ask && (
                    <form onSubmit={e => { e.preventDefault(); const t = ask.text.trim(); if (ask.kind === 'rewrite') rewriteCaptions(p, t); else holdCard(p, 'decline', t) }}
                      style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-raised, var(--surface))' }}>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                        {ask.kind === 'rewrite' ? 'What should the captions do differently? (optional: Cap briefs the writers)' : 'Why not this one? (kept on the card)'}
                      </label>
                      <textarea autoFocus rows={2} value={ask.text} onChange={e => setAsk({ ...ask, text: e.target.value })}
                        placeholder={ask.kind === 'rewrite' ? 'e.g. I changed the ending; the hook is now the second line.' : 'e.g. The take didn’t land.'}
                        style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', fontSize: '16px', padding: '9px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', resize: 'vertical' }} />
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button type="submit" disabled={acting} style={{ ...btn, border: 0, padding: '9px 16px', background: ask.kind === 'rewrite' ? 'var(--purple)' : 'var(--needs, #B3125A)', color: '#fff' }}>
                          {acting ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : null}{ask.kind === 'rewrite' ? 'Send to Cap' : 'Decline it'}
                        </button>
                        <button type="button" onClick={() => setAsk(null)} style={{ ...btn, padding: '9px 14px' }}>Cancel</button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )

  return (
    <div className="rise-float" style={{ borderRadius: '16px', border: '1px solid var(--border)', background: 'var(--surface)', overflow: 'hidden' }}>
      {/* Header + view toggle */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '11px', padding: '14px 16px', borderBottom: '1px solid var(--border)', background: 'linear-gradient(120deg, var(--purple-light), transparent)' }}>
        <Camera size={18} color="var(--purple)" />
        <div style={{ flex: '1 1 150px', minWidth: 0 }}>
          <p style={{ fontFamily: MONO, fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--purple)' }}>Director’s chair</p>
          <p style={{ fontSize: '17px', fontWeight: 900, color: 'var(--text)', letterSpacing: '-0.015em', lineHeight: 1.1 }}>Content Day</p>
        </div>
        <div role="group" aria-label="Mode" style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden' }}>
          {(['shoot', 'finish', 'make'] as const).map(m => (
            <button key={m} onClick={() => { setMode(m); setAsk(null) }} aria-pressed={mode === m}
              style={{ padding: '7px 11px', border: 0, background: mode === m ? 'var(--purple)' : 'var(--surface)', color: mode === m ? '#fff' : 'var(--text-muted)', fontWeight: 800, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>
              {m === 'shoot' ? '🎬 Shoot list' : m === 'finish' ? `📤 Finish${finish.length ? ` (${finish.length})` : ''}` : '🧰 Make'}
            </button>
          ))}
        </div>
        {mode === 'shoot' && <div role="group" aria-label="View" style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden' }}>
          {(['film', 'post'] as const).map(v => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
              style={{ padding: '7px 11px', border: 0, background: view === v ? 'var(--purple)' : 'var(--surface)', color: view === v ? '#fff' : 'var(--text-muted)', fontWeight: 800, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>
              {v === 'film' ? 'Film' : 'Post'}
            </button>
          ))}
        </div>}
        <button onClick={() => load()} disabled={loading} title="Refresh" style={{ ...btn, padding: '7px 9px', color: 'var(--text-muted)' }}>
          <RefreshCw size={13} style={loading ? { animation: 'spin 1s linear infinite' } : undefined} />
        </button>
      </div>

      {/* Dec 4: one search for Shoot, Finish and Make */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', borderBottom: '1px solid var(--border)' }}>
        <Search size={15} color="var(--text-muted)" aria-hidden />
        <input value={q} onChange={e => { setQ(e.target.value); setIdx(0) }} placeholder="Search: a word, a hook, or card numbers (1519, 1524)" aria-label="Search Content Day"
          style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', fontSize: '16px', fontFamily: 'inherit' }} />
        {q && <button onClick={() => setQ('')} style={{ border: 0, background: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 12, fontFamily: 'inherit' }}>Clear</button>}
      </div>
      {nums && q.trim().replace('#', '').length >= 2 && (
        <ul aria-label="Cards by number" style={{ listStyle: 'none', margin: 0, padding: 0, borderBottom: '1px solid var(--border)' }}>
          {nums.map(n => {
            const p = posts.find(x => x.id === n)
            const open = !!p && inContentDay(p) && !p.film_hold
            return (
              <li key={n} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 13, color: 'var(--text)' }}>
                <span style={{ fontFamily: MONO, fontWeight: 700, color: 'var(--purple)' }}>{p ? CardNo({ p }) : `#${n}`}</span>
                <span style={{ flex: '1 1 180px', minWidth: 0 }}>{p ? <>{p.title}<span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{whereIs(p)}</span></> : 'No card with that number.'}</span>
                {p && open && !p.filmed_at && !hasVideo(p) && (p.script ?? '').trim() && !isFaceless(p) && <button onClick={() => markWholeCard(p, true)} style={{ ...btn, padding: '8px 12px', background: 'var(--purple)', color: '#fff' }}>Filmed ✓</button>}
                {p && open && p.filmed_at && !hasVideo(p) && <button onClick={() => markWholeCard(p, false)} style={{ ...btn, padding: '8px 12px' }}>Not filmed</button>}
                {p && !['published', 'archived'].includes(p.status) && <button onClick={() => setWant(p.id)} style={{ ...btn, padding: '8px 12px' }}>Open</button>}
              </li>
            )
          })}
        </ul>
      )}
      {focus && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderBottom: '1px solid var(--border)', background: 'var(--purple-light)', fontSize: 13, color: 'var(--text)' }}>
          <span style={{ flex: 1, minWidth: 180 }}><b>From Approve:</b> {focus.kind === 'filming' ? 'only the cards to film this week' : 'only the filmed cards waiting for footage'} ({mode === 'shoot' ? shoot.filter(p => !p.filmed_at).length : live.filter(p => focusIds!.has(p.id) && !['published', 'archived'].includes(p.status)).length} left).</span>
          <button onClick={() => setFocus(null)} style={{ ...btn, padding: '6px 11px' }}>Show everything</button>
        </div>
      )}

      {/* Character rail: batch size per outfit */}
      {mode === 'shoot' && rail.length > 0 && (
        <div style={{ display: 'flex', gap: '7px', overflowX: 'auto', padding: '11px 14px', borderBottom: '1px solid var(--border)', alignItems: 'center' }}>
          <button onClick={() => pick(ALL)} aria-pressed={isAll}
            style={{ flexShrink: 0, padding: '7px 13px', borderRadius: '99px', border: `2px solid ${isAll ? 'var(--purple)' : 'var(--border)'}`, background: isAll ? 'var(--purple)' : 'transparent', color: isAll ? '#fff' : 'var(--text-muted)', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
            In due order ({allLeft})
          </button>
          <span style={{ flexShrink: 0, fontSize: '11px', fontWeight: 700, color: 'var(--text-subtle)', padding: '0 2px' }}>or batch one outfit:</span>
          {rail.map(([c, n]) => {
            const on = c === character
            const child = isChildCharacter(c)
            const tone = child ? '#D0397A' : 'var(--purple)'
            return (
              <button key={c} onClick={() => pick(c)} aria-pressed={on}
                style={{ flexShrink: 0, padding: '7px 13px', borderRadius: '99px', border: `2px solid ${on ? tone : 'var(--border)'}`, background: on ? (child ? 'rgba(232,68,138,0.12)' : 'var(--purple-light)') : 'transparent', color: on ? tone : 'var(--text-muted)', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                {charName(c)} ({n})
              </button>
            )
          })}
        </div>
      )}

      {mode === 'finish' ? FinishLane() : mode === 'make' ? (
        <div style={{ padding: '14px' }}>
          {Notices()}
          {loading && !posts.length ? <p style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '14px', textAlign: 'center' }}>Laying out the cards…</p> : (
            <MakeView posts={live.filter(p => inContentDay(p) && matches(p))} accounts={accounts} dates={dates} resetIds={resetIds}
              openId={makeOpen} onOpened={() => setMakeOpen(null)}
              onSaved={r => setPosts(ps => ps.map(x => x.id === r.id ? r : x))} onReload={load}
              canFilm={p => shootAll.some(x => x.id === p.id)}
              onFilm={p => setWant(p.id)}
              q={q} onClearSearch={() => setQ('')} onlyIds={focusIds}
              onHold={quickHold} holding={holding} onStatus={setStatus} onBottom={moveDown} canBottom={canMoveDown} cardNo={p => CardNo({ p })} />
          )}
        </div>
      ) : (
      <div style={{ padding: '14px' }} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {loading && !posts.length && <p style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '14px', textAlign: 'center' }}>Setting up the chair…</p>}
        {!loading && !shoot.length && (
          <p style={{ fontSize: '13px', color: 'var(--text-subtle)', padding: '28px 14px', textAlign: 'center', lineHeight: 1.6 }}>{q ? <>Nothing on the shoot list matches “{q}”.</> : focus ? <>All done: nothing left to film from Approve’s list. 🎬</> : <>Nothing left to film. 🎬<br />Approved cards with a script and no video show up here. Approve posts in their account first.</>}</p>
        )}
        {Notices()}

        {cur && (
          <>
            {/* Deck nav: same character, next shot */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <button onClick={() => go(-1)} disabled={deck.length < 2} aria-label="Previous card" style={{ ...btn, padding: '7px' }}><ChevronLeft size={16} /></button>
              <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
                <p style={{ fontFamily: MONO, fontSize: '11.5px', color: 'var(--text-subtle)', fontVariantNumeric: 'tabular-nums' }}>
                  {Math.min(idx, deck.length - 1) + 1} of {deck.length} · {isAll ? 'in due order' : charName(character)} · {left} left to film
                </p>
                <p style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text)', lineHeight: 1.3, margin: '2px 0' }}>{CardNo({ p: cur })}{cur.title || 'Untitled'}</p>
                <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', gap: '6px', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
                  {AccountPick({ p: cur })}<span>·</span><span style={{ color: dueLabel(dates[cur.id]).late ? '#C0392B' : 'inherit' }}>{dueLabel(dates[cur.id]).text}</span>{isLater(cur, todayStr(), dates[cur.id]) && <><span>·</span><span>Moved to bottom</span></>}
                </p>
              </div>
              <button onClick={() => go(1)} disabled={deck.length < 2} aria-label="Next card" style={{ ...btn, padding: '7px' }}><ChevronRight size={16} /></button>
            </div>

            {isMulti(cur) && (
              <div role="group" aria-label="Takes on this card" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '12px', padding: '9px 11px', borderRadius: '12px', background: 'var(--surface-raised, rgba(124,77,219,0.04))', border: '1px solid var(--border)' }}>
                <span style={{ ...label, marginRight: '4px' }}>Takes</span>
                {(cur.characters ?? []).map((c, i) => {
                  const done = doneFor(cur, c), on = activeChar(cur) === c
                  return (
                    <button key={c} onClick={() => { setTake(t => ({ ...t, [cur.id]: c })); if (!isAll && c !== character) pick(c) }} aria-pressed={on}
                      title={`Film this card as ${c}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 11px', borderRadius: '99px', border: `2px solid ${on ? 'var(--purple)' : 'var(--border)'}`, background: on ? 'var(--purple-light)' : 'transparent', color: done ? '#2E8B60' : on ? 'var(--purple)' : 'var(--text-muted)', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {done ? <Check size={13} /> : <span style={{ fontFamily: MONO, fontSize: '11px' }}>{i + 1}</span>}{c}
                    </button>
                  )
                })}
                <span style={{ fontSize: '11.5px', color: 'var(--text-subtle)' }}>
                  {(cur.characters ?? []).filter(c => doneFor(cur, c)).length} of {cur.characters!.length} filmed{!isAll ? ` · this filter shows ${charName(character)}` : ''}
                </span>
              </div>
            )}

            <div style={{ opacity: doneFor(cur, activeChar(cur)) ? 0.5 : 1, transition: 'opacity .2s' }}>
              {view === 'film' ? (
                <div className="cd-film">
                  <div>{ScriptBlock({ p: cur })}</div>
                  {DirectorStrip({ p: cur })}
                </div>
              ) : PostView({ p: cur })}
            </div>

            {view === 'film' && (
              <div style={{ marginTop: '14px' }}>
                <p style={label}>The final</p>
                <CardMedia key={cur.id} contentId={cur.id} showPlatforms={false}
                  onChanged={() => { setFilmedNow(f => f.includes(cur.id) ? f : [...f, cur.id]); load(true) }} />
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', marginTop: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button onClick={() => markFilmed(cur)}
                style={{ ...btn, padding: '11px 18px', fontSize: '14px', border: 0, background: doneFor(cur, activeChar(cur)) ? '#2E8B60' : 'var(--purple)', color: '#fff' }}>
                <Check size={15} /> {isMulti(cur) ? (doneFor(cur, activeChar(cur)) ? `Filmed as ${charName(activeChar(cur))} ✓ (tap to undo)` : `Filmed as ${charName(activeChar(cur))} ✓`) : (cur.filmed_at ? 'Filmed ✓ (tap to undo)' : 'Filmed ✓')}
              </button>
              {!doneHere(cur) && <>
                <button onClick={() => { setAsk(null); go(1) }} disabled={deck.length < 2} title="Next card. This one stays in the deck." style={{ ...btn, padding: '10px 14px' }}>Skip</button>
                {canMoveDown(cur) && <button onClick={() => moveDown(cur, deck.filter(p => !doneHere(p)))} disabled={holding === cur.id} title="Not ready to make it: it goes last and gets a later date" style={{ ...btn, padding: '10px 14px' }}>
                  {holding === cur.id ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <ArrowDownToLine size={13} />} Move to bottom
                </button>}
                <button onClick={() => setAsk(a => a?.kind === 'rewrite' ? null : { kind: 'rewrite', text: '' })} aria-expanded={ask?.kind === 'rewrite'} title="Cap has Ed write a new script; it comes back here" style={{ ...btn, padding: '10px 14px' }}>Rewrite…</button>
                <button onClick={() => setAsk(a => a?.kind === 'decline' ? null : { kind: 'decline', text: '' })} aria-expanded={ask?.kind === 'decline'} title="Take it off the deck; Cap fills the gap" style={{ ...btn, padding: '10px 14px', color: 'var(--needs, #B3125A)' }}>Decline…</button>
              </>}
              <button onClick={() => setStatus(cur, 'scheduled')} disabled={holding === cur.id || cur.status === 'scheduled'} title="You scheduled it on the platform" style={{ ...btn, padding: '10px 14px' }}>{cur.status === 'scheduled' ? 'Scheduled ✓' : 'Scheduled'}</button>
              <button onClick={() => markPosted(cur)} disabled={posting === cur.id} title="You already posted it. Every platform goes to Posted." style={{ ...btn, padding: '10px 14px', color: '#2E8B60' }}>
                {posting === cur.id ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={13} />} Already posted
              </button>
              {doneHere(cur) && <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{cur.filmed_at || hasVideo(cur) ? 'Moved to the bottom. It’s in Finish now: drop the final there, then Posted ✓.' : `Moved to the bottom of ${charName(character)}. Its other takes are still waiting in due order.`}</span>}
            </div>
            {ask && !doneHere(cur) && (
              <form onSubmit={e => { e.preventDefault(); holdCard(cur, ask.kind, ask.text.trim()) }} style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-raised, var(--surface))' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {ask.kind === 'rewrite' ? 'What should change? (optional: Cap passes it to Ed)' : 'Why not this one? (optional: kept on the card)'}
                </label>
                <textarea autoFocus rows={2} value={ask.text} onChange={e => setAsk({ ...ask, text: e.target.value })}
                  placeholder={ask.kind === 'rewrite' ? 'e.g. Shorter. Say it like you’re texting a friend.' : 'e.g. Not true for me anymore.'}
                  style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', fontSize: '16px', padding: '9px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', resize: 'vertical' }} />
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="submit" disabled={acting} style={{ ...btn, border: 0, padding: '9px 16px', background: ask.kind === 'rewrite' ? 'var(--purple)' : 'var(--needs, #B3125A)', color: '#fff' }}>
                    {acting ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : null}{ask.kind === 'rewrite' ? 'Send to Cap' : 'Decline it'}
                  </button>
                  <button type="button" onClick={() => setAsk(null)} style={{ ...btn, padding: '9px 14px' }}>Cancel</button>
                </div>
              </form>
            )}

            {(() => {
              const i0 = Math.min(idx, deck.length - 1)
              const next = deck.slice(i0 + 1).filter(p => !doneHere(p)).slice(0, 5)
              if (!next.length) return null
              let prev = activeChar(cur)
              return (
                <div style={{ marginTop: '18px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
                  <p style={{ ...label, marginBottom: '6px' }}>Up next</p>
                  <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    {next.map(p => {
                      const cs = p.characters ?? []
                      const open = cs.filter(c => !doneFor(p, c))
                      const stays = !cs.length || (isAll ? open.includes(prev) : true)
                      const as = isAll ? (open.includes(prev) ? prev : open[0] ?? UNTAGGED) : character
                      const change = isAll && cs.length > 0 && !stays
                      // A card with several takes ends in its last take: that is the outfit she is in afterwards.
                      if (cs.length) prev = cs.length > 1 ? [as, ...open.filter(c => c !== as)].slice(-1)[0] ?? as : as
                      const due = dueLabel(dates[p.id])
                      return (
                        <li key={p.id} style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                          <span style={{ fontSize: '13px', paddingLeft: '8px' }}>{CardNo({ p: p })}</span>
                          <button onClick={() => setIdx(deck.findIndex(x => x.id === p.id))}
                            style={{ width: '100%', display: 'flex', alignItems: 'baseline', gap: '10px', padding: '7px 8px', borderRadius: '8px', border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--text)' }}>
                            <span style={{ fontFamily: MONO, fontSize: '11px', minWidth: '96px', flexShrink: 0, color: due.late ? '#C0392B' : 'var(--text-subtle)' }}>{dates[p.id] ? due.text.replace(/^Due /, '').replace(/^./, ch => ch.toUpperCase()) : 'No date'}</span>
                            <span style={{ flex: 1, minWidth: 0, fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title || 'Untitled'}</span>
                            <span style={{ fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap', color: change ? '#B96A1E' : 'var(--text-muted)' }}>
                              {change ? '↻ ' : ''}{cs.length > 1 ? `${cs.length} takes` : cs.length ? charName(as) : ''}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ol>
                  {isAll && <p style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '6px' }}>↻ = outfit change.</p>}
                </div>
              )
            })()}
          </>
        )}
      </div>
      )}
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
.cd-film { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
@media (min-width: 860px) { .cd-film { grid-template-columns: minmax(0, 1.7fr) minmax(240px, 1fr); align-items: start; } }`}</style>
    </div>
  )
}
