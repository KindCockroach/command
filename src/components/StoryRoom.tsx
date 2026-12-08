'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Star, Send, Copy, CheckCheck, Sparkles, Rocket, CalendarPlus, PenLine, Plus, Trash2, ArrowRight, ChevronDown, Check, MessageCircle } from 'lucide-react'
import DictateButton from './DictateButton'

// Cora's Story Room (Create › Story). Mandi's personal journalist and thought partner + Full Send, in one place.
// A story keeps growing (chapters). Cora reads it, talks with her, interviews her, drafts the catchiest hooks,
// and Full Send writes every piece from the WHOLE story. Every piece is saved and editable right in its box;
// 📅 sends one to Cap for the calendar, ✏️ hands it back to Cora with a note.
// Everything Cora makes from the story is usable in a click: "Use this" puts a hook or line straight into
// a Full Send piece, "where it can go" lines turn into hooks or a plan, her questions open a new chapter.

type Chapter = { id: string; text: string; at: string; kind: 'original' | 'chapter' }
type Turn = { role: 'cora' | 'mandi'; text: string; at: string }
type Hook = { id: string; text: string; why?: string; kept?: boolean; used?: string[] }
type Read = { holds: boolean; why: string; serves: string[]; missing: string[]; at: string }
type Pair = { onscreen?: string; broll?: string; script?: string }
type Piece = { key: string; label: string; text: string; pair?: Pair; sendable: boolean; edited?: boolean; sent?: { content_id: number; handoff_id: string; at: string } | null }
type Room = { id: string; title: string; core: boolean; note_id: number | null; chapters: Chapter[]; chat: Turn[]; hooks: Hook[]; read: Read | null; pieces: Piece[]; kit_at: string | null; created_at: string; updated_at: string }
type NoteLite = { id: number; title: string; body: string; tags?: string[] }

const call = (body: Record<string, unknown>) => fetch('/api/storyroom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.json()).catch(() => ({ error: 'Connection hiccup. Try again.' }))
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

const card: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px' }
const label: React.CSSProperties = { fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-subtle)' }
const btn = (on = true, color = 'var(--purple)'): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 14px', borderRadius: '10px', border: 'none', cursor: on ? 'pointer' : 'default', fontWeight: 800, fontSize: '12px', fontFamily: 'inherit', background: on ? color : 'var(--border)', color: '#fff' })
const ghost: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontWeight: 700, fontSize: '11px', fontFamily: 'inherit', color: 'var(--text-muted)' }
const rowsFor = (t: string, min = 3, max = 22) => Math.min(max, Math.max(min, Math.ceil((t || '').length / 70) + (t || '').split('\n').length))

// Where a line can go in Full Send (mirrors USE_TARGETS in lib/storyRoom.ts).
const USE_TARGETS: { target: string; piece: string; label: string; standalone?: boolean }[] = [
  { target: 'medium_title', piece: 'medium', label: 'Medium headline' },
  { target: 'ig_onscreen', piece: 'ig_short', label: 'On-screen text (b-roll reel)' },
  { target: 'slide1', piece: 'carousel', label: 'Carousel slide 1' },
  { target: 'tiktok', piece: 'tiktok', label: 'Reel / TikTok opening line', standalone: true },
  { target: 'threads', piece: 'threads', label: 'Threads post', standalone: true },
  { target: 'substack', piece: 'substack', label: 'Substack subject line', standalone: true },
]
// Pieces Cora can rewrite to open on a line (the line alone isn't the piece).
const OPEN_ON: { key: string; label: string }[] = [
  { key: 'ig_short', label: 'the short caption' },
  { key: 'ig_story', label: 'the story caption' },
  { key: 'medium', label: 'the Medium article' },
  { key: 'standup', label: 'the stand-up bit' },
]
const targetLabel = (t: string) => USE_TARGETS.find(u => u.target === t)?.label ?? t
const goTo = (key: string) => setTimeout(() => document.getElementById(`piece-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60)

type MenuItem = { label: string; hint?: string; done?: boolean; disabled?: boolean; onClick: () => void } | 'divider'
// A "Use this ▾" button with a small menu of places the line can go.
function UseMenu({ items, busy, labelText = 'Use this' }: { items: MenuItem[]; busy?: boolean; labelText?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button style={{ ...ghost, borderColor: 'var(--hot-pink)', color: 'var(--hot-pink)' }} disabled={busy} onClick={() => setOpen(o => !o)}>
        {busy ? <Loader2 size={12} className="spin" /> : <ArrowRight size={12} />} {labelText} <ChevronDown size={11} />
      </button>
      {open && (
        <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 4px)', zIndex: 30, minWidth: '310px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,0.14)', padding: '6px' }}>
          {items.map((it, i) => it === 'divider'
            ? <div key={i} style={{ height: '1px', background: 'var(--border)', margin: '5px 4px' }} />
            : <button key={i} disabled={it.disabled} onClick={() => { setOpen(false); it.onClick() }}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', textAlign: 'left', padding: '7px 9px', border: 'none', borderRadius: '8px', background: 'transparent', cursor: it.disabled ? 'default' : 'pointer', fontFamily: 'inherit', fontSize: '12px', fontWeight: 700, color: it.disabled ? 'var(--text-subtle)' : 'var(--text)' }}
                onMouseEnter={e => { if (!it.disabled) e.currentTarget.style.background = 'var(--bg)' }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
                <span style={{ width: '12px', display: 'flex' }}>{it.done && <Check size={12} color="#3DAA7C" />}</span>
                <span style={{ flex: 1 }}>{it.label}</span>
                {it.hint && <span style={{ fontSize: '10px', fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--text-subtle)' }}>{it.hint}</span>}
              </button>)}
        </div>
      )}
    </div>
  )
}

// The Full Send spots for a line: straight in, or (for a hook) saved for Full Send to place.
function spotItems(room: Room, place: (target: string) => void, opts: { used?: string[]; isHook: boolean; skipPiece?: string }): MenuItem[] {
  return USE_TARGETS.filter(u => u.piece !== opts.skipPiece).map(u => {
    const p = room.pieces.find(x => x.key === u.piece)
    const done = !!opts.used?.includes(u.target)
    if (p?.sent) return { label: u.label, hint: `with Cap · #${p.sent.content_id}`, disabled: true, done, onClick: () => {} }
    if (!p && !u.standalone) return { label: u.label, hint: opts.isHook ? 'after Full Send' : 'run Full Send first', disabled: !opts.isHook, done, onClick: () => place(u.target) }
    return { label: u.label, done, onClick: () => place(u.target) }
  })
}

function CopyIt({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return <button style={ghost} onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500) }}>
    {ok ? <CheckCheck size={12} color="#3DAA7C" /> : <Copy size={12} />} {ok ? 'Copied' : 'Copy'}
  </button>
}

const ONE_LINERS = ['tiktok', 'threads', 'substack']
const PAIR_FIELDS: Record<string, { field: keyof Pair; label: string; rows: number }[]> = {
  ig_short: [{ field: 'onscreen', label: 'On-screen text (over the b-roll)', rows: 2 }, { field: 'broll', label: 'B-roll to film', rows: 2 }],
  ig_story: [{ field: 'script', label: 'Script: say this to camera (goes to Content Day)', rows: 8 }],
}

// The caption's match: editable, saves when you click away.
function PairField({ room, piece, field, title, rows, onRoom }: { room: Room; piece: Piece; field: keyof Pair; title: string; rows: number; onRoom: (r: Room) => void }) {
  const initial = piece.pair?.[field] ?? ''
  const [v, setV] = useState(initial)
  useEffect(() => { setV(initial) }, [initial])
  return (
    <div style={{ marginTop: '10px' }}>
      <p style={{ ...label, marginBottom: '4px' }}>{title}</p>
      <textarea className="qc-input" value={v} onChange={e => setV(e.target.value)} rows={Math.max(rows, rowsFor(v, rows, 16))} style={{ fontSize: '14px', resize: 'vertical', fontWeight: field === 'onscreen' ? 700 : 400 }}
        onBlur={async () => { if (v !== initial) { const r = await call({ action: 'edit_piece', id: room.id, key: piece.key, field, text: v }); if (r.room) onRoom(r.room) } }} />
    </div>
  )
}

// One Full Send piece: editable in place (saves when you click away), 📅 to Cap, ✏️ rework with Cora.
function PieceBox({ room, piece, onRoom, flash, onUsed, onAnswer }: { room: Room; piece: Piece; onRoom: (r: Room) => void; flash?: boolean; onUsed: (key: string, note: string) => void; onAnswer: (q: string) => void }) {
  const [text, setText] = useState(piece.text)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [reworkOpen, setReworkOpen] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => { setText(piece.text) }, [piece.text])
  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr('')
    const r = await call({ id: room.id, key: piece.key, ...body })
    setBusy('')
    if (r.error) setErr(r.error); else if (r.room) onRoom(r.room)
    return r
  }
  const saveText = () => { if (text !== piece.text) act('save', { action: 'edit_piece', text }) }
  return (
    <div id={`piece-${piece.key}`} style={{ ...card, padding: '14px', borderLeft: `3px solid ${piece.sent ? '#3DAA7C' : piece.sendable ? 'var(--purple)' : 'var(--border)'}`, boxShadow: flash ? '0 0 0 3px var(--hot-pink)' : 'none', transition: 'box-shadow 0.4s' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
        <span style={{ ...label, color: piece.sendable ? 'var(--purple)' : 'var(--text-subtle)' }}>{piece.label}{piece.edited ? ' · edited by you' : ''}</span>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <CopyIt text={text} />
          {ONE_LINERS.includes(piece.key) && text.trim() && (
            <UseMenu labelText="Use it as" busy={busy === 'use'} items={spotItems(room, async target => {
              const spot = USE_TARGETS.find(u => u.target === target)!
              const r = await act('use', { action: 'use', target, text })
              if (!r.error) onUsed(spot.piece, r.note ?? '')
            }, { isHook: false, skipPiece: piece.key })} />
          )}
          <button style={ghost} onClick={() => setReworkOpen(v => !v)} disabled={!!busy}><PenLine size={12} /> Rework with Cora</button>
          {piece.sendable && (piece.sent
            ? <span style={{ ...ghost, cursor: 'default', color: '#3DAA7C', borderColor: '#3DAA7C' }}>📅 With Cap · card #{piece.sent.content_id}</span>
            : <button style={{ ...ghost, borderColor: 'var(--purple)', color: 'var(--purple)' }} disabled={!!busy} onClick={() => act('send', { action: 'send' })}>
                {busy === 'send' ? <Loader2 size={12} className="spin" /> : <CalendarPlus size={12} />} To the calendar (Cap)
              </button>)}
        </div>
      </div>
      <textarea className="qc-input" value={text} onChange={e => setText(e.target.value)} onBlur={saveText} rows={rowsFor(text)} disabled={busy === 'rework'}
        style={{ fontSize: '14px', resize: 'vertical' }} />
      {busy === 'save' && <p style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '4px' }}>Saving…</p>}
      {PAIR_FIELDS[piece.key] && (() => {
        const fields = PAIR_FIELDS[piece.key]
        const missing = fields.some(f => !(piece.pair?.[f.field] ?? '').trim())
        return <>
          {fields.filter(f => (piece.pair?.[f.field] ?? '').trim() || !missing).map(f => <PairField key={f.field} room={room} piece={piece} field={f.field} title={f.label} rows={f.rows} onRoom={onRoom} />)}
          {missing && (
            <button style={{ ...ghost, marginTop: '10px', borderColor: 'var(--purple)', color: 'var(--purple)' }} disabled={!!busy} onClick={() => act('pair', { action: 'pair' })}>
              {busy === 'pair' ? <><Loader2 size={12} className="spin" /> Cora is writing it…</> : <><Sparkles size={12} /> {piece.key === 'ig_short' ? 'Write the matching on-screen text + b-roll' : 'Write the matching script'}</>}
            </button>
          )}
        </>
      })()}
      {piece.key === 'reflect' && (() => {
        const qs = piece.text.split('\n').map(l => l.replace(/^\s*[•\-*]\s*/, '').trim()).filter(Boolean)
        return qs.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '8px' }}>
          {qs.map((q, i) => <button key={i} style={{ ...ghost, justifyContent: 'flex-start', textAlign: 'left', fontWeight: 600 }} onClick={() => onAnswer(q)}><Plus size={12} style={{ flexShrink: 0 }} /> Answer it as a chapter: <span style={{ color: 'var(--text)' }}>{q}</span></button>)}
        </div>
      })()}
      {piece.sent && <p style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '6px' }}>Changes here don’t reach card #{piece.sent.content_id} anymore; edit the card itself.{piece.key === 'ig_story' ? ' Its script is on Content Day, in the order of its calendar date.' : ''}</p>}
      {reworkOpen && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
          <input className="qc-input" value={note} onChange={e => setNote(e.target.value)} placeholder='Tell Cora what to change: "shorter", "open on the hospital", "funnier ending"…'
            onKeyDown={e => { if (e.key === 'Enter') { act('rework', { action: 'rework', note }).then(r => { if (!r.error) { setReworkOpen(false); setNote('') } }) } }}
            style={{ fontSize: '13px', padding: '9px 12px' }} />
          <button style={btn(busy !== 'rework')} disabled={busy === 'rework'} onClick={() => act('rework', { action: 'rework', note }).then(r => { if (!r.error) { setReworkOpen(false); setNote('') } })}>
            {busy === 'rework' ? <Loader2 size={13} className="spin" /> : 'Rework'}
          </button>
        </div>
      )}
      {busy === 'rework' && !reworkOpen && <p style={{ fontSize: '11px', color: 'var(--purple)', marginTop: '6px' }}>Cora is reworking it…</p>}
      {err && <p style={{ fontSize: '12px', color: '#E05252', marginTop: '6px' }}>⚠ {err}</p>}
    </div>
  )
}

function ChapterBox({ room, ch, i, onRoom }: { room: Room; ch: Chapter; i: number; onRoom: (r: Room) => void }) {
  const [text, setText] = useState(ch.text)
  useEffect(() => { setText(ch.text) }, [ch.text])
  return (
    <div>
      <p style={{ ...label, marginBottom: '4px' }}>{i === 0 ? `The story · ${day(ch.at)}` : `Chapter ${i + 1} · added ${day(ch.at)}`}</p>
      <textarea className="qc-input" value={text} onChange={e => setText(e.target.value)} rows={rowsFor(text, 2, 16)} style={{ fontSize: '14px', resize: 'vertical' }}
        onBlur={async () => { if (text.trim() && text !== ch.text) { const r = await call({ action: 'edit_chapter', id: room.id, chapter_id: ch.id, text }); if (r.room) onRoom(r.room) } }} />
    </div>
  )
}

function RoomView({ room, onRoom, onDeleted }: { room: Room; onRoom: (r: Room) => void; onDeleted: () => void }) {
  const [say, setSay] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [newCh, setNewCh] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [hookDir, setHookDir] = useState('')
  const [title, setTitle] = useState(room.title)
  const [ask, setAsk] = useState('')                       // the question a new chapter answers
  const [flash, setFlash] = useState<{ key: string; note: string } | null>(null)
  const chatEnd = useRef<HTMLDivElement>(null)

  useEffect(() => { setTitle(room.title) }, [room.title])
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 3500); return () => clearTimeout(t) }, [flash])
  useEffect(() => { const el = chatEnd.current?.parentElement; if (el) el.scrollTop = el.scrollHeight }, [room.chat.length, busy])

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr('')
    const r = await call({ id: room.id, ...body })
    setBusy('')
    if (r.error) setErr(r.error); else if (r.room) onRoom(r.room)
    return r
  }
  const talkText = async (t: string) => {
    if (!t.trim() || busy) return
    onRoom({ ...room, chat: [...room.chat, { role: 'mandi', text: t, at: new Date().toISOString() }] })
    const r = await act('say', { action: 'say', text: t })
    if (r.error) setSay(t)
  }
  const talk = () => { const t = say.trim(); if (!t || busy) return; setSay(''); talkText(t) }
  // A line landed in a piece: point at it.
  const used = (key: string, note: string) => {
    setFlash({ key, note })
    if (room.pieces.some(p => p.key === key)) goTo(key)
  }
  // Answer one of Cora's questions: opens a new chapter with the question on it.
  const answer = (q: string) => {
    setAsk(q); setShowAdd(true)
    setTimeout(() => { const el = document.getElementById(`story-add-${room.id}`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.querySelector('textarea')?.focus() }, 60)
  }
  const putHook = async (h: Hook, target: string) => {
    const r = await act(`use_${h.id}`, { action: 'use', hook_id: h.id, target })
    if (!r.error) used(USE_TARGETS.find(u => u.target === target)!.piece, r.note ?? '')
  }
  const openOn = async (h: Hook, key: string) => {
    if (!h.kept) await call({ action: 'hook', id: room.id, hook_id: h.id, kept: true })
    const r = await act(`use_${h.id}`, { action: 'rework', key, note: `Open on this hook (as the first line, or as close to it as the piece allows), and make the rest pay it off: “${h.text}”` })
    if (!r.error) used(key, 'Cora reworked it to open on your hook.')
  }
  const leadWith = async (h: Hook) => {
    if (!h.kept) { const r = await act(`use_${h.id}`, { action: 'hook', hook_id: h.id, kept: true }); if (r.error) return }
    await act('fullsend', { action: 'fullsend' })
  }
  const hookItems = (h: Hook): MenuItem[] => {
    const open = OPEN_ON.filter(o => { const p = room.pieces.find(x => x.key === o.key); return p && !p.sent })
    return [
      ...spotItems(room, t => putHook(h, t), { used: h.used, isHook: true }),
      ...(open.length ? ['divider' as const, ...open.map(o => ({ label: `Cora: open ${o.label} on it`, hint: '✨', onClick: () => openOn(h, o.key) }))] : []),
      'divider',
      { label: room.kit_at ? 'Full Send again, leading with it' : 'Lead Full Send with it', hint: '🚀', onClick: () => leadWith(h) },
    ]
  }
  const sendable = room.pieces.filter(p => p.sendable)
  const notes = room.pieces.filter(p => !p.sendable)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* The story */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <input value={title} onChange={e => setTitle(e.target.value)} onBlur={() => title.trim() && title !== room.title && act('title', { action: 'set', title })}
            style={{ flex: 1, fontSize: '18px', fontWeight: 800, border: 'none', background: 'transparent', color: 'var(--text)', fontFamily: 'inherit', outline: 'none', minWidth: 0 }} />
          <button title={room.core ? 'Core story: one you come back to again and again (Ed, Pod and Cap draw on it)' : 'Mark as a core story'} onClick={() => act('core', { action: 'set', core: !room.core })}
            style={{ ...ghost, borderColor: room.core ? '#F2A65A' : 'var(--border)', color: room.core ? '#C47A1A' : 'var(--text-muted)' }}>
            <Star size={13} fill={room.core ? '#F2A65A' : 'none'} /> {room.core ? 'Core story' : 'Make core'}
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {room.chapters.map((c, i) => <ChapterBox key={c.id} room={room} ch={c} i={i} onRoom={onRoom} />)}
        </div>
        {showAdd ? (
          <div id={`story-add-${room.id}`} style={{ marginTop: '12px' }}>
            <p style={{ ...label, marginBottom: '4px' }}>{ask ? 'Answer it: this becomes a new chapter' : 'Add to the story: a detail, a correction, what happened next'}</p>
            {ask && <p style={{ fontSize: '13px', color: 'var(--purple)', fontWeight: 700, margin: '0 0 6px', lineHeight: 1.45 }}>Cora asked: {ask}</p>}
            <textarea className="qc-input" value={newCh} onChange={e => setNewCh(e.target.value)} rows={4} style={{ fontSize: '14px' }} placeholder="It was 5 years of yoga, and then…" />
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', alignItems: 'center' }}>
              <button style={btn(!!newCh.trim() && !busy)} disabled={!newCh.trim() || !!busy} onClick={async () => { const r = await act('chapter', { action: 'chapter', text: newCh }); if (!r.error) { setNewCh(''); setShowAdd(false); setAsk('') } }}>
                {busy === 'chapter' ? <Loader2 size={13} className="spin" /> : <Plus size={13} />} Add chapter
              </button>
              <DictateButton title="Say it" onText={t => setNewCh(x => (x ? x + ' ' : '') + t)} />
              <button style={ghost} onClick={() => { setShowAdd(false); setAsk('') }}>Cancel</button>
            </div>
          </div>
        ) : (
          <button style={{ ...ghost, marginTop: '12px' }} onClick={() => setShowAdd(true)}><Plus size={12} /> Add a chapter</button>
        )}
      </div>

      {/* Cora's read */}
      {room.read && (
        <div style={{ ...card, borderTop: `3px solid ${room.read.holds ? '#3DAA7C' : '#F2A65A'}` }}>
          <p style={{ ...label, marginBottom: '6px' }}>Cora’s read {room.read.holds ? '· it holds' : '· not there yet'}</p>
          <p style={{ fontSize: '14px', color: 'var(--text)', lineHeight: 1.6 }}>{room.read.why}</p>
          {room.read.serves.length > 0 && <>
            <p style={{ ...label, margin: '12px 0 4px' }}>Where it can go right now</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>{room.read.serves.map((s, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', padding: '6px 10px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)' }}>
                <span style={{ flex: '1 1 220px', fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5 }}>{s}</span>
                <button style={ghost} disabled={!!busy} title="Cora drafts hooks aimed at this" onClick={() => act('hooks', { action: 'hooks', direction: `for this: ${s}` })}>
                  {busy === 'hooks' ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Hooks for this
                </button>
                <button style={ghost} disabled={!!busy} title="Ask Cora what to make for this, in the chat" onClick={() => talkText(`Let's use it for this: ${s}. What exactly should I make, and what's the first step?`)}>
                  <MessageCircle size={12} /> Plan it with Cora
                </button>
              </div>
            ))}</div>
          </>}
          {room.read.missing.length > 0 && <>
            <p style={{ ...label, margin: '12px 0 4px' }}>What would make it land harder</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>{room.read.missing.map((s, i) => (
              <button key={i} style={{ ...ghost, justifyContent: 'flex-start', textAlign: 'left', fontWeight: 600, fontSize: '13px' }} title="Answer it: it becomes a new chapter" onClick={() => answer(s)}>
                <Plus size={12} style={{ flexShrink: 0 }} /> <span style={{ color: 'var(--text)' }}>{s}</span>
              </button>
            ))}</div>
          </>}
          <button style={{ ...ghost, marginTop: '10px' }} disabled={!!busy} onClick={() => act('read', { action: 'read' })}>{busy === 'read' ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Read it again</button>
        </div>
      )}

      {/* Talk to Cora */}
      <div style={{ ...card, borderTop: '3px solid var(--purple)' }}>
        <p style={{ ...label, color: 'var(--purple)', marginBottom: '8px' }}>💬 Talk to Cora</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto', paddingRight: '4px' }}>
          {room.chat.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-subtle)' }}>Ask Cora what this story is for, tell her what happened next, or ask for hooks. New details become chapters.</p>}
          {room.chat.map((m, i) => (
            <div key={i} style={{ alignSelf: m.role === 'mandi' ? 'flex-end' : 'flex-start', maxWidth: '85%', padding: '10px 13px', borderRadius: '14px', fontSize: '14px', lineHeight: 1.55, whiteSpace: 'pre-wrap',
              background: m.role === 'mandi' ? 'var(--purple)' : 'var(--bg)', color: m.role === 'mandi' ? '#fff' : 'var(--text)', border: m.role === 'mandi' ? 'none' : '1px solid var(--border)' }}>{m.text}</div>
          ))}
          {busy === 'say' && <div style={{ alignSelf: 'flex-start', fontSize: '13px', color: 'var(--text-subtle)', display: 'flex', alignItems: 'center', gap: '6px' }}><Loader2 size={13} className="spin" /> Cora is thinking…</div>}
          <div ref={chatEnd} />
        </div>
        <div style={{ display: 'flex', gap: '8px', marginTop: '10px', alignItems: 'flex-end' }}>
          <textarea className="qc-input" value={say} onChange={e => setSay(e.target.value)} rows={2} placeholder="Tell Cora more, or ask her anything about this story… (Enter sends, Shift+Enter for a new line)"
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); talk() } }} style={{ fontSize: '14px' }} />
          <DictateButton title="Talk to Cora" onText={t => setSay(x => (x ? x + ' ' : '') + t)} />
          <button style={btn(!!say.trim() && !busy)} disabled={!say.trim() || !!busy} onClick={talk}><Send size={14} /></button>
        </div>
      </div>

      {/* Hooks */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
          <p style={{ ...label, color: 'var(--purple)' }}>🪝 Cora’s hooks & headlines</p>
          <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>⭐ the ones you love: Full Send leads with them · “Use this” puts one right where you want it</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {room.hooks.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-subtle)' }}>No hooks yet.</p>}
          {room.hooks.map(h => (
            <div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', padding: '8px 10px', borderRadius: '10px', background: h.kept ? 'rgba(242,166,90,0.1)' : 'var(--bg)', border: `1px solid ${h.kept ? '#F2A65A' : 'var(--border)'}` }}>
              <button onClick={() => act('hook', { action: 'hook', hook_id: h.id, kept: !h.kept })} title={h.kept ? 'Unstar' : 'Star it'} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'flex' }}>
                <Star size={15} color={h.kept ? '#F2A65A' : 'var(--text-subtle)'} fill={h.kept ? '#F2A65A' : 'none'} />
              </button>
              <span style={{ flex: '1 1 240px', fontSize: '14px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.4 }}>
                {h.text}
                {(h.used ?? []).length > 0 && <span style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                  {h.used!.map(t => {
                    const key = USE_TARGETS.find(u => u.target === t)?.piece ?? ''
                    const there = room.pieces.some(p => p.key === key)
                    return <button key={t} onClick={() => there && goTo(key)} title={there ? 'Go to it' : 'Full Send puts it there'}
                      style={{ border: 'none', borderRadius: '999px', padding: '2px 8px', fontSize: '10px', fontWeight: 700, fontFamily: 'inherit', cursor: there ? 'pointer' : 'default', background: 'rgba(230,57,140,0.1)', color: 'var(--hot-pink)' }}>
                      → {targetLabel(t)}{there ? '' : ' (after Full Send)'}
                    </button>
                  })}
                </span>}
              </span>
              {h.why && <span style={{ fontSize: '10px', color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>{h.why}</span>}
              <CopyIt text={h.text} />
              <UseMenu busy={busy === `use_${h.id}`} items={hookItems(h)} />
            </div>
          ))}
        </div>
        {flash && !room.pieces.some(p => p.key === flash.key) && <p style={{ fontSize: '12px', color: 'var(--hot-pink)', fontWeight: 700, marginTop: '8px' }}>✓ {flash.note}</p>}
        <div style={{ display: 'flex', gap: '6px', marginTop: '10px' }}>
          <input className="qc-input" value={hookDir} onChange={e => setHookDir(e.target.value)} placeholder='Optional: "funnier", "for Medium", "for a reel"…' style={{ fontSize: '13px', padding: '8px 12px' }} />
          <button style={btn(!busy)} disabled={!!busy} onClick={async () => { const r = await act('hooks', { action: 'hooks', direction: hookDir || undefined }); if (!r.error) setHookDir('') }}>
            {busy === 'hooks' ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />} {room.hooks.length ? 'More hooks' : 'Draft hooks'}
          </button>
        </div>
      </div>

      {/* Full Send */}
      <div style={{ ...card, borderTop: '3px solid var(--hot-pink)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <div>
            <p style={{ ...label, color: 'var(--hot-pink)' }}>🚀 Full Send</p>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {room.kit_at ? `Written ${day(room.kit_at)} from the whole story, your talk with Cora and your starred hooks. Run it again after you add chapters (pieces already with Cap stay as they are).` : 'Every piece, written from the whole story, your talk with Cora and your starred hooks. Saved here, editable, yours to send.'}
            </p>
          </div>
          <button style={btn(!busy, 'var(--hot-pink)')} disabled={!!busy} onClick={() => act('fullsend', { action: 'fullsend' })}>
            {busy === 'fullsend' ? <><Loader2 size={14} className="spin" /> Writing every piece… (a minute or two)</> : <><Rocket size={14} /> {room.kit_at ? 'Full Send again' : 'Full Send'}</>}
          </button>
        </div>
        {sendable.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
          {[...sendable, ...notes].map(p => <div key={p.key}>
            {flash?.key === p.key && flash.note && <p style={{ fontSize: '12px', color: 'var(--hot-pink)', fontWeight: 700, margin: '0 0 4px' }}>✓ {flash.note}</p>}
            <PieceBox room={room} piece={p} onRoom={onRoom} flash={flash?.key === p.key} onUsed={used} onAnswer={answer} />
          </div>)}
        </div>}
      </div>

      {err && <p style={{ fontSize: '13px', color: '#E05252' }}>⚠ {err}</p>}
      <button style={{ ...ghost, alignSelf: 'flex-start', color: '#E05252' }} onClick={async () => { if (!confirm('Remove this story from the Story Room? Your words stay in Notes.')) return; await call({ action: 'delete', id: room.id }); onDeleted() }}>
        <Trash2 size={12} /> Remove from the Story Room
      </button>
    </div>
  )
}

export default function StoryRoom() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [notes, setNotes] = useState<NoteLite[]>([])

  const load = useCallback(async () => {
    const r = await fetch('/api/storyroom').then(x => x.json()).catch(() => null)
    const list: Room[] = r?.rooms ?? []
    setRooms(list); setLoaded(true)
    setSel(s => s && list.some(x => x.id === s) ? s : list[0]?.id ?? null)
    if (!list.length) setNewOpen(true)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    fetch('/api/notes').then(r => r.json()).then(d => {
      const all: NoteLite[] = Array.isArray(d) ? d : d.notes ?? []
      setNotes(all.filter(n => (n.tags ?? []).includes('free-write') && !(n.tags ?? []).includes('story-room')).slice(0, 6))
    }).catch(() => {})
  }, [rooms.length])

  const onRoom = (r: Room) => setRooms(list => list.map(x => x.id === r.id ? r : x))
  const start = async (body: Record<string, unknown>, key: string) => {
    setBusy(key); setErr('')
    const r = await call(body)
    setBusy('')
    if (r.error) { setErr(r.error); return }
    setRooms(list => [r.room, ...list.filter(x => x.id !== r.room.id)]); setSel(r.room.id)
    setText(''); setTitle(''); setNewOpen(false)
  }
  const room = rooms.find(r => r.id === sel) ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ ...card, borderTop: '3px solid var(--purple)' }}>
        <p style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--purple)' }}>✍️ Cora’s Story Room</p>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.5 }}>
          Let the story out. Cora reads it, tells you where it can go, interviews you for what’s missing, drafts the hooks, and Full Send turns the whole thing into every piece. Your stories keep growing: add a chapter any time.
        </p>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '12px' }}>
          {rooms.map(r => (
            <button key={r.id} onClick={() => { setSel(r.id); setNewOpen(false) }}
              style={{ ...ghost, fontSize: '12px', borderColor: sel === r.id && !newOpen ? 'var(--purple)' : 'var(--border)', color: sel === r.id && !newOpen ? 'var(--purple)' : 'var(--text-muted)', background: sel === r.id && !newOpen ? 'var(--purple-light)' : 'var(--surface)' }}>
              {r.core && <Star size={11} fill="#F2A65A" color="#F2A65A" />} {r.title.length > 42 ? r.title.slice(0, 40) + '…' : r.title}
            </button>
          ))}
          <button style={{ ...ghost, fontSize: '12px', borderStyle: 'dashed' }} onClick={() => setNewOpen(true)}><Plus size={12} /> New story</button>
        </div>
      </div>

      {(newOpen || (loaded && !rooms.length)) && (
        <div style={card}>
          <p style={{ ...label, marginBottom: '8px' }}>A new story</p>
          <input className="qc-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Title (optional)" style={{ marginBottom: '8px', fontWeight: 700 }} />
          <textarea className="qc-input" value={text} onChange={e => setText(e.target.value)} rows={8} placeholder="Write it the way it comes. Cora takes it from here." style={{ fontSize: '14px', resize: 'vertical' }} />
          <div style={{ display: 'flex', gap: '8px', marginTop: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button style={btn(!!text.trim() && !busy)} disabled={!text.trim() || !!busy} onClick={() => start({ action: 'create', text, title }, 'create')}>
              {busy === 'create' ? <><Loader2 size={14} className="spin" /> Cora is reading…</> : <><Sparkles size={14} /> Give it to Cora</>}
            </button>
            <DictateButton title="Say it" onText={t => setText(x => (x ? x + ' ' : '') + t)} />
            {rooms.length > 0 && <button style={ghost} onClick={() => setNewOpen(false)}>Cancel</button>}
          </div>
          {notes.length > 0 && <>
            <p style={{ ...label, margin: '16px 0 6px' }}>Or bring in a story you already wrote</p>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {notes.map(n => (
                <button key={n.id} style={ghost} disabled={!!busy} onClick={() => start({ action: 'import', note_id: n.id }, `n${n.id}`)}>
                  {busy === `n${n.id}` ? <Loader2 size={12} className="spin" /> : '📖'} {n.title.replace(/^✍️\s*/, '').slice(0, 50)}
                </button>
              ))}
            </div>
          </>}
          {err && <p style={{ fontSize: '12px', color: '#E05252', marginTop: '8px' }}>⚠ {err}</p>}
        </div>
      )}

      {room && !newOpen && <RoomView key={room.id} room={room} onRoom={onRoom} onDeleted={() => { setRooms(l => l.filter(x => x.id !== room.id)); setSel(null); load() }} />}
      <style>{`.spin { animation: spin 1s linear infinite } @keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
