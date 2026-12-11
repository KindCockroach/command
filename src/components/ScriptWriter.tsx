'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Send, Sparkles, Plus, Copy, Check, FilePlus2, ChevronDown, HelpCircle, Trash2, BookOpen } from 'lucide-react'
import SkitLibrary, { parseScriptText, type LibItem } from './SkitLibrary'
import DictateButton from './DictateButton'
import HookShelf from './HookShelf'
import { ScriptCard, type Script } from './StoryStudio'
import { findTwin, tidyBelief, guessShelf, shelfOf, DIALS, type Shelf } from '@/lib/beliefs'

// Create › Script (Dec 8). Belief at the top (not a title), then rows of  character | line.
// Ed (script doctor) and Dar (brainstorm partner; replaced Man 12-09) sit beside it. "Hand to Ed" runs Ed's writer's room
// (/api/story/script): her draft comes back tightened + one more on the same belief; Send to Cap schedules it.

type Row = { who: string; line: string }
type Turn = { who: 'ed' | 'dar' | 'man' | 'mandi'; to: 'ed' | 'dar' | 'man'; text: string; at: string }   // 'man' = old brainstorm turns, shown under Dar
type Buddy = 'ed' | 'dar'
type Draft = { id?: string; belief: string; dial?: string | null; lines: Row[]; chat?: Turn[]; status?: 'draft' | 'with_ed' | 'sent'; content_ids?: number[]; updated_at?: string }
type BeliefRow = { name: string; shelf: Shelf; from?: string; count: number; last: string }
type ShelfRow = { id: Shelf; label: string; emoji: string; what: string }
type View = { scripts: Draft[]; beliefs: BeliefRow[]; characters: string[]; shelves: ShelfRow[] }

const START_ROWS = 10
const blankRows = (n = START_ROWS): Row[] => Array.from({ length: n }, () => ({ who: '', line: '' }))
const fresh = (belief = ''): Draft => ({ belief, lines: blankRows(), chat: [], status: 'draft' })

const card: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px' }
const label: React.CSSProperties = { fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-subtle)' }
const ghost: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '8px 11px', borderRadius: '9px', borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--border)', background: 'var(--surface)', cursor: 'pointer', fontWeight: 700, fontSize: '12px', fontFamily: 'inherit', color: 'var(--text-muted)' }
const btn = (on = true): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '10px 15px', borderRadius: '10px', border: 'none', cursor: on ? 'pointer' : 'default', fontWeight: 800, fontSize: '13px', fontFamily: 'inherit', background: on ? 'var(--purple)' : 'var(--border)', color: '#fff' })
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit', fontSize: '16px', outline: 'none' }

const api = (body?: Record<string, unknown>) => fetch('/api/scripts', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined).then(r => r.json()).catch(() => ({ error: 'Connection hiccup. Your words are still here.' }))
const asText = (rows: Row[]) => rows.filter(r => r.line.trim()).map(r => r.who.trim() ? `${r.who.trim()}: ${r.line.trim()}` : r.line.trim()).join('\n')   // a row with no name is a stage direction
// "Name: line" pairs out of a reply from Ed or Dar, so she can drop them into empty rows.
const parseLines = (t: string): Row[] => t.split('\n').map(l => l.replace(/^\s*[-*•\d.)]+\s*/, '').replace(/\*\*/g, '')).map(l => l.match(/^([A-Z][\w’' .-]{0,28}):\s+(.+)$/)).filter(Boolean).map(m => ({ who: m![1].trim(), line: m![2].trim() }))

const SOP_RULES = [
  ['Say it, don’t label it', 'A sentence you’d say out loud. “Rest is not a reward”, not “Rest”.'],
  ['3–8 words', 'Present tense, no period, never “I believe”.'],
  ['Name the truth', 'Name what the skit lands on, not the lie it pokes at: “Your gut was right”, not “Ignoring your gut”.'],
  ['One belief, one argument', 'If a new skit fits an old name, it IS the old belief. RISE flags look-alikes.'],
  ['Shelves are fixed', 'Six shelves + Other. You never make one. RISE picks it; tap to move.'],
  ['Same belief, new skit', 'Keep the belief, turn ONE dial: who’s in it, where it happens, or what’s at stake.'],
]

function BeliefPicker({ value, onPick, beliefs, shelves, onReadPast, reading }: { value: string; onPick: (name: string) => void; beliefs: BeliefRow[]; shelves: ShelfRow[]; onReadPast: () => void; reading: boolean }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState(value)
  const [showSop, setShowSop] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(value)   // the picked belief changed from outside (opened a draft): show it
  if (seen !== value) { setSeen(value); setQ(value) }
  useEffect(() => {
    const out = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', out); document.addEventListener('touchstart', out)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('touchstart', out) }
  }, [])
  const typed = tidyBelief(q)
  const exact = beliefs.find(b => b.name.toLowerCase() === typed.toLowerCase())
  const twin = typed && !exact ? findTwin(typed, beliefs) : null
  const shown = beliefs.filter(b => !q.trim() || q === value || b.name.toLowerCase().includes(q.toLowerCase().trim()))
  const pick = (n: string) => { onPick(n); setQ(n); setOpen(false) }

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <span style={{ ...label, color: 'var(--purple)' }}>The belief this skit lands</span>
        <button type="button" style={{ ...ghost, padding: '4px 8px', fontSize: '11px' }} onClick={() => setShowSop(v => !v)}><HelpCircle size={12} /> How to name it</button>
      </div>
      {showSop && (
        <ol style={{ margin: '0 0 10px', padding: '10px 12px 10px 28px', background: 'var(--bg)', borderRadius: '10px', fontSize: '13px', lineHeight: 1.5, color: 'var(--text-muted)' }}>
          {SOP_RULES.map(([h, t]) => <li key={h} style={{ marginBottom: '4px' }}><b style={{ color: 'var(--text)' }}>{h}.</b> {t}</li>)}
        </ol>
      )}
      <div style={{ position: 'relative' }}>
        <input value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
          onKeyDown={e => { if (e.key === 'Enter' && typed) { e.preventDefault(); pick(exact?.name ?? typed) } if (e.key === 'Escape') setOpen(false) }}
          placeholder="Pick one you’ve used, or type a new one…" aria-label="Belief"
          style={{ ...field, fontSize: '18px', fontWeight: 800, paddingRight: '40px' }} />
        <button type="button" aria-label="Show my beliefs" onClick={() => setOpen(v => !v)} style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', padding: '6px', color: 'var(--text-muted)' }}><ChevronDown size={18} /></button>
      </div>
      {twin && q !== value && (
        <div style={{ marginTop: '6px', padding: '10px 12px', borderRadius: '10px', background: '#FFF6E5', color: '#8A5A00', fontSize: '13px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <span>Looks like one you already have: <b>“{twin.name}”</b></span>
          <button type="button" style={{ ...ghost, padding: '5px 9px' }} onClick={() => pick(twin.name)}>Use that</button>
          <button type="button" style={{ ...ghost, padding: '5px 9px' }} onClick={() => pick(typed)}>No, this is new</button>
        </div>
      )}
      {open && (
        <div style={{ position: 'absolute', zIndex: 30, left: 0, right: 0, top: 'calc(100% + 4px)', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', boxShadow: '0 12px 30px rgba(0,0,0,.14)', maxHeight: '55vh', overflowY: 'auto', padding: '6px' }}>
          {typed && !exact && !twin && (
            <button type="button" onClick={() => pick(typed)} style={{ ...ghost, width: '100%', justifyContent: 'flex-start', borderStyle: 'none', color: 'var(--purple)', fontSize: '14px' }}>
              <Plus size={14} /> New belief: “{typed}” <span style={{ color: 'var(--text-subtle)', fontWeight: 600 }}>→ {shelfOf(guessShelf(typed)).emoji} {shelfOf(guessShelf(typed)).label}</span>
            </button>
          )}
          {shelves.map(s => {
            const list = shown.filter(b => b.shelf === s.id)
            if (!list.length) return null
            return (
              <div key={s.id} style={{ padding: '4px 0' }}>
                <p style={{ ...label, padding: '6px 10px 2px' }}>{s.emoji} {s.label}</p>
                {list.map(b => (
                  <button type="button" key={b.name} onClick={() => pick(b.name)}
                    style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: '8px', padding: '10px', border: 'none', borderRadius: '8px', background: b.name === value ? 'var(--bg)' : 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '15px', color: 'var(--text)', textAlign: 'left' }}>
                    <span>{b.name}</span><span style={{ fontSize: '12px', color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>{b.count} skit{b.count === 1 ? '' : 's'}</span>
                  </button>
                ))}
              </div>
            )
          })}
          {beliefs.length === 0 && !typed && <p style={{ padding: '10px', fontSize: '13px', color: 'var(--text-subtle)' }}>No beliefs yet. Type your first one, or let RISE read your past skits.</p>}
          <button type="button" onClick={onReadPast} disabled={reading} style={{ ...ghost, width: '100%', justifyContent: 'center', marginTop: '6px' }}>
            {reading ? <Loader2 size={13} className="spin" /> : <BookOpen size={13} />} Find beliefs in my past skits
          </button>
        </div>
      )}
    </div>
  )
}

function Chat({ to, turns, draft, ensureSaved, onTurns, onAddLines }: { to: Buddy; turns: Turn[]; draft: Draft; ensureSaved: () => Promise<string | undefined>; onTurns: (t: Turn[]) => void; onAddLines: (rows: Row[]) => void }) {
  const [say, setSay] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = end.current?.parentElement; if (el) el.scrollTop = el.scrollHeight }, [turns.length, busy])
  const name = to === 'ed' ? 'Ed' : 'Dar'
  const talk = async (text = say) => {
    const t = text.trim(); if (!t || busy) return
    setBusy(true); setErr(''); setSay('')
    const id = await ensureSaved()
    onTurns([{ who: 'mandi', to, text: t, at: new Date().toISOString() }])
    const r = await api({ action: 'chat', to, text: t, script: { ...draft, id } })
    setBusy(false)
    if (r.error) { setErr(r.error); return }
    onTurns([{ who: to, to, text: r.reply, at: new Date().toISOString() }])
  }
  const starters = to === 'ed'
    ? ['Make the ending land harder', 'Which line is weakest?', 'Make it funnier', 'Cut it to 30 seconds']
    : ['Interview me for this skit', 'Give me 5 skit ideas on this belief', 'Turn one dial: new characters', 'Is this belief a duplicate?']
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        {to === 'ed' ? 'Ed is your script doctor. He reads what’s in your rows and helps it land.' : 'Dar is your brainstorm partner. She asks the questions that pull the skit out of you, and dares to say what needs said.'}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '46vh', minHeight: '120px', overflowY: 'auto', paddingRight: '4px' }}>
        {turns.length === 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {starters.map(s => <button type="button" key={s} style={ghost} onClick={() => talk(s)}>{s}</button>)}
          </div>
        )}
        {turns.map((m, i) => {
          const rows = m.who !== 'mandi' ? parseLines(m.text) : []
          return (
            <div key={i} style={{ alignSelf: m.who === 'mandi' ? 'flex-end' : 'flex-start', maxWidth: '90%' }}>
              <div style={{ padding: '10px 13px', borderRadius: '14px', fontSize: '14px', lineHeight: 1.55, whiteSpace: 'pre-wrap', background: m.who === 'mandi' ? 'var(--purple)' : 'var(--bg)', color: m.who === 'mandi' ? '#fff' : 'var(--text)', border: m.who === 'mandi' ? 'none' : '1px solid var(--border)' }}>{m.text}</div>
              {rows.length > 0 && <button type="button" style={{ ...ghost, marginTop: '4px', padding: '4px 9px', fontSize: '11px' }} onClick={() => onAddLines(rows)}><Plus size={11} /> Add these {rows.length} lines to my script</button>}
            </div>
          )
        })}
        {busy && <div style={{ fontSize: '13px', color: 'var(--text-subtle)', display: 'flex', alignItems: 'center', gap: '6px' }}><Loader2 size={13} className="spin" /> {name} is thinking…</div>}
        <div ref={end} />
      </div>
      {err && <p style={{ fontSize: '12px', color: '#E05252' }}>⚠ {err}</p>}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
        <textarea className="qc-input" value={say} onChange={e => setSay(e.target.value)} rows={2} placeholder={`Ask ${name}… (Enter sends)`}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); talk() } }} style={{ ...field, fontSize: '16px', resize: 'vertical' }} />
        <DictateButton title={`Talk to ${name}`} onText={t => setSay(x => (x ? x + ' ' : '') + t)} />
        <button type="button" style={btn(!!say.trim() && !busy)} disabled={!say.trim() || busy} onClick={() => talk()} aria-label={`Send to ${name}`}><Send size={14} /></button>
      </div>
    </div>
  )
}

export default function ScriptWriter() {
  const [data, setData] = useState<View>({ scripts: [], beliefs: [], characters: [], shelves: [] })
  const [draft, setDraft] = useState<Draft>(fresh())
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [buddy, setBuddy] = useState<Buddy>('ed')
  const [toEd, setToEd] = useState<'idle' | 'working'>('idle')
  const [edBack, setEdBack] = useState<{ improved: Script; extra: Script; round: number } | null>(null)
  const [err, setErr] = useState('')
  const [reading, setReading] = useState(false)
  const session = useRef(0)   // bumps when she switches drafts, so a save still in flight never stamps the old id on the new one
  const [copied, setCopied] = useState(false)
  const dirty = useRef(false)
  const draftRef = useRef(draft)
  useEffect(() => { draftRef.current = draft }, [draft])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const restored = useRef(false)   // don't overwrite the saved draft on this device before it's been read back

  const take = (r: Partial<View>) => setData(d => ({ scripts: r.scripts ?? d.scripts, beliefs: r.beliefs ?? d.beliefs, characters: r.characters ?? d.characters, shelves: r.shelves ?? d.shelves }))
  useEffect(() => {
    api().then(r => { if (!r.error) take(r) })
    // Restore the draft from this device after mount (not in useState: the server render can't see localStorage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { const local = localStorage.getItem('rise.scriptDraft'); if (local) { const d = JSON.parse(local) as Draft; if (d?.lines) { draftRef.current = d; setDraft(d) } } } catch { /* fine */ }
    restored.current = true
  }, [])

  const hasWords = (d: Draft) => !!(d.belief.trim() || d.lines.some(l => l.line.trim() || l.who.trim()))
  const inflight = useRef<Promise<string | undefined> | null>(null)
  // force: a chat with Ed or Dar on a blank draft still gets a row, so the talk is kept (Dar often interviews before any words).
  const saveNow = async (mint = false, force = false): Promise<string | undefined> => {
    const d = draftRef.current, sess = session.current
    if (!hasWords(d) && !(force && !d.id)) return d.id
    setSaved('saving')
    const r = await api({ action: 'save', mint, script: { id: d.id, belief: d.belief, dial: d.dial, lines: d.lines, status: d.status, content_ids: d.content_ids } })
    if (r.error) { setErr(r.error); setSaved('idle'); return d.id }
    take(r)
    if (sess === session.current) {
      dirty.current = false
      draftRef.current = { ...draftRef.current, id: r.script.id }
      setDraft(x => ({ ...x, id: r.script.id }))
      setSaved('saved')
    }
    return r.script.id as string
  }
  const save = useCallback(async (mint = false, force = false): Promise<string | undefined> => {
    if (inflight.current) await inflight.current   // one save at a time, so a new draft never gets two ids
    const p = saveNow(mint, force); inflight.current = p
    try { return await p } finally { if (inflight.current === p) inflight.current = null }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Autosave: on this device right away, to RISE a moment after she stops typing.
  useEffect(() => {
    if (restored.current && (hasWords(draft) || draft.id)) try { localStorage.setItem('rise.scriptDraft', JSON.stringify(draft)) } catch { /* fine */ }
    if (!dirty.current) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { save() }, 1500)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [draft, save])

  const edit = (fn: (d: Draft) => Draft) => { dirty.current = true; setSaved('idle'); setDraft(fn) }
  const setRow = (i: number, k: keyof Row, v: string) => edit(d => ({ ...d, lines: d.lines.map((r, j) => j === i ? { ...r, [k]: v } : r) }))
  const addLines = (rows: Row[]) => edit(d => {
    const lines = [...d.lines]
    for (const row of rows) { const i = lines.findIndex(l => !l.line.trim() && !l.who.trim()); if (i >= 0) lines[i] = row; else lines.push(row) }
    return { ...d, lines }
  })
  // A filled hook template opens the skit: it takes line 1 if that's empty, otherwise slides in above it.
  const putHook = (line: string) => edit(d => {
    const first = d.lines[0]
    if (first && !first.line.trim()) return { ...d, lines: [{ who: first.who, line }, ...d.lines.slice(1)] }
    return { ...d, lines: [{ who: first?.who ?? '', line }, ...d.lines] }
  })
  const delRow = (i: number) => edit(d => ({ ...d, lines: d.lines.length > 1 ? d.lines.filter((_, j) => j !== i) : blankRows(1) }))

  const names = useMemo(() => Array.from(new Set([...draft.lines.map(l => l.who.trim()).filter(Boolean), ...data.characters])), [draft.lines, data.characters])
  // A new row offers the OTHER character from the row above (dialogue goes back and forth).
  const nextWho = (i: number) => {
    const prev = draft.lines.slice(0, i).map(l => l.who.trim()).filter(Boolean)
    const cast = Array.from(new Set(prev))
    if (cast.length < 2) return ''
    return cast.find(n => n !== prev[prev.length - 1]) ?? ''
  }

  const beliefRow = data.beliefs.find(b => b.name.toLowerCase() === draft.belief.toLowerCase())
  const sameBelief = data.scripts.filter(s => s.id !== draft.id && draft.belief && s.belief.toLowerCase() === draft.belief.toLowerCase())
  const text = asText(draft.lines)

  const handToEd = async () => {
    if (!text) return
    setToEd('working'); setErr('')
    await save(true)
    const r = await fetch('/api/story/script', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script: `${draft.belief ? `[The belief this skit lands: ${draft.belief}]\n\n` : ''}${text}` }) }).then(x => x.json()).catch(() => ({ error: 'Connection failed.' }))
    setToEd('idle')
    if (r.improved && r.extra) {
      setEdBack(e => ({ improved: r.improved, extra: r.extra, round: (e?.round ?? 0) + 1 }))
      edit(d => ({ ...d, status: 'with_ed' }))
    } else setErr(r.error || 'Ed couldn’t finish. Try again.')
  }
  const readPast = async () => {
    setReading(true)
    const r = await api({ action: 'past' })
    setReading(false)
    if (r.error) setErr(r.error); else take(r)
  }
  // Switching drafts: save what's on screen first (nothing typed is lost), then load the next one.
  const switchTo = async (next: Draft) => {
    if (timer.current) clearTimeout(timer.current)
    if (dirty.current) await save()
    session.current++
    dirty.current = false
    const padded = { ...next, lines: next.lines.length >= START_ROWS ? next.lines : [...next.lines, ...blankRows(START_ROWS - next.lines.length)] }
    draftRef.current = padded
    setDraft(padded); setEdBack(null); setSaved('idle')
    try { if (hasWords(padded) || padded.id) localStorage.setItem('rise.scriptDraft', JSON.stringify(padded)); else localStorage.removeItem('rise.scriptDraft') } catch { /* fine */ }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const open = (s: Draft) => switchTo(s)
  const startNew = (belief = '', dial: string | null = null) => switchTo({ ...fresh(belief), dial })
  // A skit from a card becomes a NEW draft (the card itself is never changed).
  const startFrom = async (it: LibItem) => {
    await switchTo(fresh(it.belief))
    edit(d => ({ ...d, lines: [...parseScriptText(it.text).map(r => ({ who: r.who, line: r.line })), ...blankRows(2)] }))
  }
  const remove = async (id?: string) => { if (!id || !confirm('Delete this script draft? (Anything already sent to Cap stays.)')) return; const r = await api({ action: 'delete', id }); take(r); if (draft.id === id) { dirty.current = false; await startNew() } }
  const libStamp = `${data.scripts.length}:${data.scripts.map(s => s.status).join('')}`
  const turnsFor = (to: Buddy) => (draft.chat ?? []).filter(t => t.to === to || (to === 'dar' && t.to === 'man'))

  return (
    <div className="sw-wrap">
      <div className="sw-main">
        <div style={{ ...card, borderTop: '3px solid var(--purple)', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <BeliefPicker value={draft.belief} beliefs={data.beliefs} shelves={data.shelves} reading={reading} onReadPast={readPast}
            onPick={n => edit(d => ({ ...d, belief: n }))} />

          {draft.belief && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
              <span>Shelf:</span>
              <select value={beliefRow?.shelf ?? guessShelf(draft.belief, text)} disabled={!beliefRow}
                onChange={async e => { const r = await api({ action: 'belief', name: beliefRow!.name, shelf: e.target.value }); take(r) }}
                style={{ ...field, width: 'auto', padding: '5px 8px', fontSize: '13px' }}>
                {data.shelves.map(s => <option key={s.id} value={s.id}>{s.emoji} {s.label}</option>)}
              </select>
              {sameBelief.length > 0 && <span>· {sameBelief.length} other skit{sameBelief.length === 1 ? '' : 's'} on this belief</span>}
            </div>
          )}

          {draft.belief && (sameBelief.length > 0 || draft.dial) && (
            <div style={{ background: 'var(--bg)', borderRadius: '12px', padding: '10px 12px' }}>
              <p style={{ ...label, marginBottom: '6px' }}>New skit, same belief: turn one dial</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {DIALS.map(dl => (
                  <button type="button" key={dl.key} title={dl.hint} onClick={() => edit(d => ({ ...d, dial: d.dial === dl.key ? null : dl.key }))}
                    style={{ ...ghost, ...(draft.dial === dl.key ? { borderColor: 'var(--purple)', color: 'var(--purple)' } : {}) }}>{dl.label}</button>
                ))}
              </div>
              {draft.dial && <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px' }}>{DIALS.find(x => x.key === draft.dial)?.hint} <button type="button" style={{ ...ghost, padding: '3px 8px', fontSize: '11px' }} onClick={() => { setBuddy('dar'); document.getElementById('sw-buddy')?.scrollIntoView({ behavior: 'smooth' }) }}>Ask Dar for ideas</button></p>}
            </div>
          )}

          <HookShelf belief={draft.belief} script={text} onUse={putHook} />

          <div>
            <div className="sw-row sw-head"><span style={label}>Character</span><span style={label}>Line</span></div>
            <datalist id="sw-cast">{names.map(n => <option key={n} value={n} />)}</datalist>
            {draft.lines.map((r, i) => (
              <div className="sw-row" key={i}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <input list="sw-cast" value={r.who} onChange={e => setRow(i, 'who', e.target.value)} placeholder={nextWho(i) || 'Who?'}
                    onFocus={() => { const n = nextWho(i); if (!r.who && n && !r.line) setRow(i, 'who', n) }}
                    aria-label={`Character, line ${i + 1}`} autoCapitalize="words" style={{ ...field, fontWeight: 800, padding: '9px 10px' }} />
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: 'var(--text-subtle)', paddingLeft: '4px' }}>
                    {i + 1}
                    {(r.who || r.line) && <button type="button" tabIndex={-1} aria-label={`Clear line ${i + 1}`} onClick={() => delRow(i)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-subtle)', padding: '2px' }}><Trash2 size={12} /></button>}
                  </span>
                </div>
                <textarea value={r.line} onChange={e => setRow(i, 'line', e.target.value)} rows={3} placeholder={i === 0 ? 'What do they say? [stage directions in brackets]' : ''}
                  aria-label={`Line ${i + 1}`} style={{ ...field, resize: 'vertical', lineHeight: 1.5 }} />
              </div>
            ))}
            <button type="button" style={{ ...ghost, marginTop: '4px' }} onClick={() => edit(d => ({ ...d, lines: [...d.lines, ...blankRows(5)] }))}><Plus size={13} /> 5 more lines</button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <button type="button" style={btn(!!text && toEd === 'idle')} disabled={!text || toEd !== 'idle'} onClick={handToEd}>
              {toEd === 'working' ? <><Loader2 size={14} className="spin" /> Ed is polishing…</> : <><Sparkles size={14} /> Hand to Ed</>}
            </button>
            <button type="button" style={ghost} disabled={!text} onClick={() => { navigator.clipboard?.writeText(`${draft.belief ? `${draft.belief}\n\n` : ''}${text}`); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}</button>
            <button type="button" className="sw-jump" style={ghost} onClick={() => document.getElementById('sw-buddy')?.scrollIntoView({ behavior: 'smooth' })}>💬 Ask Ed or Dar</button>
            <button type="button" style={ghost} onClick={() => startNew(draft.belief)} title="Start a fresh script on the same belief"><FilePlus2 size={13} /> New on this belief</button>
            <button type="button" style={ghost} onClick={() => startNew()}><FilePlus2 size={13} /> Blank</button>
            <span style={{ fontSize: '11px', color: 'var(--text-subtle)', marginLeft: 'auto' }}>{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved ✓' : hasWords(draft) ? 'Saves as you type' : ''}</span>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-subtle)', lineHeight: 1.5 }}>Hand to Ed: he tightens your draft (still yours) and writes one more on the same belief. Send the ones you like to Cap to schedule.</p>
          {err && <p style={{ fontSize: '12px', color: '#E05252' }}>⚠ {err}</p>}
        </div>

        {edBack && (
          <>
            <ScriptCard key={`a${edBack.round}`} label="Ed’s polish of yours" initial={edBack.improved} belief={draft.belief}
              onSent={id => edit(d => ({ ...d, status: 'sent', content_ids: [...(d.content_ids ?? []), id] }))} />
            <ScriptCard key={`b${edBack.round}`} label="One more on this belief" initial={edBack.extra} belief={draft.belief}
              onSent={id => edit(d => ({ ...d, status: 'sent', content_ids: [...(d.content_ids ?? []), id] }))} />
          </>
        )}

      </div>

      <div className="sw-side" id="sw-buddy">
        <div style={{ ...card, borderTop: '3px solid var(--purple)' }}>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
            {([['ed', '✍️ Ed · script doctor'], ['dar', '💡 Dar · brainstorm']] as const).map(([k, l]) => (
              <button type="button" key={k} onClick={() => setBuddy(k)} style={{ ...ghost, flex: 1, justifyContent: 'center', ...(buddy === k ? { background: 'var(--purple)', color: '#fff', borderColor: 'var(--purple)' } : {}) }}>{l}</button>
            ))}
          </div>
          <Chat key={buddy} to={buddy} turns={turnsFor(buddy)} draft={draft} ensureSaved={() => save(false, true)} onAddLines={addLines}
            onTurns={t => setDraft(d => ({ ...d, chat: [...(d.chat ?? []), ...t] }))} />
        </div>
        <SkitLibrary shelves={data.shelves} stamp={libStamp} currentId={draft.id}
          onOpenDraft={id => { const s = data.scripts.find(x => x.id === id); if (s) open(s) }}
          onStartFrom={startFrom} onNewOnBelief={b => startNew(b)} onDeleteDraft={id => remove(id)}
          onBeliefsChanged={() => api().then(r => { if (!r.error) take(r) })} />
      </div>

      <style>{`
        .sw-wrap { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
        .sw-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
        .sw-side { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
        .sw-row { display: grid; grid-template-columns: minmax(110px, 37%) minmax(0, 1fr); gap: 8px; margin-bottom: 10px; align-items: start; }
        .sw-head { margin-bottom: 4px; }
        @media (min-width: 1000px) {
          .sw-wrap { grid-template-columns: minmax(0, 1.5fr) minmax(320px, 1fr); }
          .sw-side { align-self: start; }
          .sw-row { grid-template-columns: 170px minmax(0, 1fr); }
          .sw-jump { display: none !important; }
        }
        .spin { animation: spin 1s linear infinite }
        @keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
      `}</style>
    </div>
  )
}
