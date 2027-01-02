'use client'
// One section of a content card that edits in place (Dec 8).
// Click the text (or the pencil) → it becomes a box right there. Typing auto-saves
// (a quiet save ~1s after you stop). Leaving the box does a last save with Cap's
// spelling + punctuation sweep and lets RISE learn from the change. Esc puts back what
// was there when you clicked in. Undo steps back through every earlier version of THIS
// section (kept in the browser, survives a refresh). Copy copies just this section.
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Pencil, Undo2 } from 'lucide-react'

type Props = {
  postId: number
  field: string                 // the content field this section edits (description, script, …)
  label: string
  value: string
  placeholder?: string          // shown when empty; clicking it starts writing
  big?: boolean                 // hook-style large text
  copyable?: boolean            // default true
  accent?: string
  frame?: 'plain' | 'hook' | 'warn'
  learn?: boolean               // send before/after to /api/content/learn (her taste)
  proofread?: boolean           // Cap's sweep on the final save (default true)
  hint?: string                 // tiny grey line under the label
  children?: React.ReactNode    // extra row under the text (buttons that belong to this section)
  also?: (value: string) => Record<string, string>   // other fields that follow this one on every save
  onSaved?: (fixes?: string) => void
}

const stackKey = (id: number, f: string) => `undo-${id}-${f}`
const readStack = (id: number, f: string): string[] => {
  try { const v = JSON.parse(localStorage.getItem(stackKey(id, f)) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const writeStack = (id: number, f: string, s: string[]) => {
  try { s.length ? localStorage.setItem(stackKey(id, f), JSON.stringify(s.slice(-20))) : localStorage.removeItem(stackKey(id, f)) } catch { /* private mode */ }
}

// Before Cap (or any button) rewrites a field, save its current words so that section's Undo brings them back.
// Sections listening for the 'section-undo' event pick up the new step without a refresh.
export function rememberForUndo(postId: number, fields: Record<string, string | undefined | null>) {
  for (const [f, v] of Object.entries(fields)) {
    const s = readStack(postId, f)
    if ((v ?? '') !== (s[s.length - 1] ?? null)) writeStack(postId, f, [...s, v ?? ''])
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('section-undo', { detail: postId }))
}

async function patch(id: number, field: string, value: string, proofread: boolean, also?: Props['also']) {
  const r = await fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, [field]: value, ...also?.(value), ...(proofread ? { proofread: true } : {}) }) })
  if (!r.ok) throw new Error(`save failed (${r.status})`)
  return r.json().catch(() => ({})) as Promise<Record<string, unknown> & { fixes?: string[] }>
}

const iconBtn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', flexShrink: 0, fontFamily: 'inherit' }

export default function EditableSection({ postId, field, label, value, placeholder, big, copyable = true, accent = 'var(--purple)', frame = 'plain', learn, proofread = true, hint, children, also, onSaved }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'error'>('')
  const [copied, setCopied] = useState(false)
  const [stack, setStack] = useState<string[]>([])
  const startVal = useRef(value)          // what was there when she clicked in (Esc + undo point)
  const lastSaved = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const box = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    setStack(readStack(postId, field))
    const on = (e: Event) => { if ((e as CustomEvent).detail === postId) setStack(readStack(postId, field)) }
    window.addEventListener('section-undo', on)
    return () => window.removeEventListener('section-undo', on)
  }, [postId, field])
  // Outside changes (Cap rewrote it, a refresh) show up when she isn't typing here.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- follow the server copy while she isn't typing
  useEffect(() => { if (!editing) { setDraft(value); lastSaved.current = value } }, [value, editing])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const grow = () => { const el = box.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px` } }
  useEffect(() => { if (editing) { grow(); const el = box.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } } }, [editing])

  const begin = () => { startVal.current = value; lastSaved.current = value; setDraft(value); setEditing(true) }

  const quietSave = async (text: string) => {
    if (text === lastSaved.current) return
    setState('saving')
    try { await patch(postId, field, text, false, also); lastSaved.current = text; setState('saved') } catch { setState('error') }
  }
  const onType = (text: string) => {
    setDraft(text); grow(); setState('')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => quietSave(text), 1000)
  }

  const pushUndo = (prev: string) => {
    const next = [...readStack(postId, field), prev]
    writeStack(postId, field, next); setStack(next.slice(-20))
  }

  const finish = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    setEditing(false)
    const before = startVal.current
    if (draft === before) { setState(''); return }
    setState('saving')
    try {
      const res = await patch(postId, field, draft, proofread, also)
      const final = typeof res[field] === 'string' ? res[field] as string : draft
      lastSaved.current = final; setDraft(final)
      pushUndo(before)
      setState('saved'); setTimeout(() => setState(s => s === 'saved' ? '' : s), 2500)
      onSaved?.(res.fixes?.length ? res.fixes.join(' · ') : undefined)
      if (learn) fetch('/api/content/learn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: postId, before: { [field]: before }, after: { [field]: final } }) }).catch(() => {})
    } catch { setState('error') }
  }

  const cancel = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    setEditing(false); setDraft(startVal.current)
    if (lastSaved.current !== startVal.current) { try { await patch(postId, field, startVal.current, false, also); lastSaved.current = startVal.current; onSaved?.() } catch { setState('error') } }
    setState('')
  }

  const undo = async () => {
    const s = readStack(postId, field)
    if (!s.length) return
    const prev = s[s.length - 1]
    setState('saving')
    try {
      await patch(postId, field, prev, false, also)
      const rest = s.slice(0, -1); writeStack(postId, field, rest); setStack(rest)
      lastSaved.current = prev; setDraft(prev); setState('saved'); setTimeout(() => setState(x => x === 'saved' ? '' : x), 2500)
      onSaved?.()
    } catch { setState('error') }
  }

  const copy = () => { navigator.clipboard.writeText(editing ? draft : value); setCopied(true); setTimeout(() => setCopied(false), 1500) }

  const empty = !(editing ? draft : value).trim()
  const border = frame === 'warn' && empty ? '2px solid #E05252' : frame === 'hook' ? `2px solid ${accent}` : `1px solid ${editing ? accent : 'var(--border)'}`
  const bg = frame === 'warn' && empty ? 'rgba(224,82,82,0.06)' : frame === 'hook' ? `color-mix(in srgb, ${accent} 6%, transparent)` : 'var(--surface)'
  const textStyle: React.CSSProperties = { fontSize: big ? '16px' : '12.5px', fontWeight: big ? 900 : 400, lineHeight: big ? 1.3 : 1.6, color: 'var(--text)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }

  return (
    <div style={{ background: bg, border, borderRadius: '10px', padding: '10px 12px', transition: 'border-color 0.15s' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
        <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-subtle)', margin: 0, flex: 1, minWidth: 0 }}>{label}</p>
        {state && <span aria-live="polite" style={{ fontSize: '10px', fontWeight: 700, color: state === 'error' ? '#E05252' : state === 'saved' ? '#3DAA7C' : 'var(--text-subtle)' }}>{state === 'saving' ? 'Saving…' : state === 'saved' ? '✓ Saved' : '⚠ Not saved, try again'}</span>}
        {stack.length > 0 && !editing && (
          <button onClick={undo} title={`Undo: put back the version before your last change${stack.length > 1 ? ` (${stack.length} steps back available)` : ''}`} style={iconBtn}><Undo2 size={11} /> Undo</button>
        )}
        {copyable && !empty && (
          <button onClick={copy} title="Copy this section" style={{ ...iconBtn, color: copied ? '#3DAA7C' : 'var(--text-muted)' }}>{copied ? <Check size={11} /> : <Copy size={11} />} {copied ? 'Copied' : 'Copy'}</button>
        )}
        {editing
          ? <button onMouseDown={e => e.preventDefault()} onClick={finish} title="Done (saves)" style={{ ...iconBtn, background: accent, color: '#fff', border: 'none' }}><Check size={11} /> Done</button>
          : <button onClick={begin} title="Edit this section" style={iconBtn}><Pencil size={11} /> Edit</button>}
      </div>
      {hint && !editing && <p style={{ fontSize: '10px', color: 'var(--text-subtle)', margin: '-2px 0 6px' }}>{hint}</p>}
      {editing ? (
        <>
          <textarea ref={box} value={draft} onChange={e => onType(e.target.value)} onBlur={finish} rows={2}
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); cancel() } }}
            aria-label={label}
            style={{ ...textStyle, width: '100%', padding: '8px 10px', borderRadius: '8px', border: `1px solid ${accent}`, fontFamily: 'inherit', background: 'var(--bg)', resize: 'none', outline: 'none', boxSizing: 'border-box', overflow: 'hidden', display: 'block' }} />
          <p style={{ fontSize: '10px', color: 'var(--text-subtle)', margin: '4px 0 0' }}>Saves as you type. Click away or Done to finish · Esc puts it back</p>
        </>
      ) : (
        <div role="button" tabIndex={0} onClick={begin} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); begin() } }} title="Click to edit"
          style={{ cursor: 'text', borderRadius: '6px', margin: '-3px -4px', padding: '3px 4px' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(127,127,127,0.07)')} onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
          {empty
            ? <p style={{ ...textStyle, fontSize: '12.5px', fontWeight: frame === 'warn' ? 800 : 500, color: frame === 'warn' ? '#E05252' : 'var(--text-subtle)', fontStyle: frame === 'warn' ? 'normal' : 'italic' }}>{placeholder ?? 'Empty. Click to write.'}</p>
            : <p style={textStyle}>{value}</p>}
        </div>
      )}
      {children && <div style={{ marginTop: '8px' }}>{children}</div>}
    </div>
  )
}
