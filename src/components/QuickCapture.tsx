'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Zap, ArrowRight, Shuffle, AlertTriangle } from 'lucide-react'
import DictateButton from './DictateButton'
import type { Capture, CaptureDest } from '@/lib/capture'

// QUICK CAPTURE (12-11): the Home box. Not an agent, no chat. Drop anything; RISE sorts it and
// hands it to the one agent whose job it is, on the model that job runs on (lib/capture.ts).
// Talking WITH an agent happens in Agents › Talk.
type Dests = Record<CaptureDest, { agent: string; label: string; view: string }>

export default function QuickCapture({ compact = false }: { compact?: boolean }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [items, setItems] = useState<Capture[]>([])
  const [dests, setDests] = useState<Dests | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)

  const load = useCallback(() => fetch('/api/capture').then(r => r.json()).then(d => {
    setItems(d?.captures ?? []); if (d?.dests) setDests(d.dests)
  }).catch(() => {}), [])
  useEffect(() => { void load() }, [load])
  // River and Owl finish in the background: check back while one is working.
  useEffect(() => {
    if (!items.some(i => i.status === 'working')) return
    const t = setInterval(() => { void load() }, 8000)
    return () => clearInterval(t)
  }, [items, load])

  const send = async (to?: CaptureDest) => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t, to }) })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || `Error ${r.status}`)
      setText('')
      setItems(xs => [d.capture, ...xs.filter(x => x.id !== d.capture.id)])
      window.dispatchEvent(new Event('rise-data-changed'))
    } catch (e) { setErr(String((e as Error).message)) }
    finally { setBusy(false); taRef.current?.focus() }
  }

  const reroute = async (id: string, to: CaptureDest) => {
    setMoving(null); setErr(null)
    setItems(xs => xs.map(x => x.id === id ? { ...x, status: 'working', receipt: `Sending it to ${dests?.[to]?.agent ?? to}…` } : x))
    try {
      const r = await fetch('/api/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, to }) })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || `Error ${r.status}`)
      setItems(xs => [d.capture, ...xs.filter(x => x.id !== id && x.id !== d.capture.id)])
    } catch (e) { setErr(String((e as Error).message)); void load() }
  }

  const go = (view: string) => window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view } }))
  const shown = compact ? items.slice(0, 3) : items.slice(0, 8)

  return (
    <section className="rp-card rp-glow-input" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="Quick Capture">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--fs-lg)', display: 'inline-flex', alignItems: 'center', gap: 6 }}><Zap size={18} /> Quick Capture</h3>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>Drop anything. RISE sends it to the right agent. To talk with an agent, go to Agents › Talk.</span>
      </div>
      <textarea ref={taRef} className="qc-input" rows={compact ? 2 : 3} value={text} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } }}
        placeholder="An idea, a to-do, a date, a story, “should I…?”, “look up…”, “where do I…?”"
        aria-label="Quick Capture" disabled={busy} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="rp-pill rp-primary" onClick={() => void send()} disabled={busy || !text.trim()}>
          {busy ? <><Loader2 size={14} className="spin" /> Sorting…</> : <>Capture <ArrowRight size={14} /></>}
        </button>
        <DictateButton onText={t => setText(v => (v ? v + ' ' : '') + t)} title="Say it" />
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>⌘↵ to send</span>
      </div>
      {err && <p role="alert" style={{ margin: 0, color: 'var(--danger, #c0392b)', fontSize: 'var(--fs-sm)' }}><AlertTriangle size={14} /> {err}</p>}

      {shown.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }} aria-label="What you captured">
          {shown.map(c => (
            <li key={c.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surface-raised)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="rp-pill rp-secondary" style={{ padding: '2px 10px', fontSize: 'var(--fs-xs)' }}>→ {c.agent}</span>
                <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 600, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.text}>{c.text}</span>
                {c.status === 'working' && <Loader2 size={14} className="spin" aria-label="working" />}
              </div>
              <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: c.status === 'failed' ? 'var(--danger, #c0392b)' : undefined }}>{c.receipt}</p>
              {c.reply && <p style={{ margin: 0, fontSize: 'var(--fs-sm)', lineHeight: 1.5, whiteSpace: 'pre-wrap', borderLeft: '3px solid var(--purple, #8b5cf6)', paddingLeft: 10 }}><b>{c.agent}:</b> {c.reply}</p>}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                <span title={c.why}>Sorted by {c.sorted_by}{c.model ? ` · ${c.agent} runs on ${c.model}` : ''}{c.rerouted_from ? ` · moved from ${dests?.[c.rerouted_from]?.agent ?? c.rerouted_from}` : ''}</span>
                <button type="button" className="rp-pill rp-quiet" style={{ padding: '2px 8px', fontSize: 'var(--fs-xs)' }} onClick={() => go(c.view)}>Open</button>
                {c.status !== 'working' && (
                  <button type="button" className="rp-pill rp-quiet" style={{ padding: '2px 8px', fontSize: 'var(--fs-xs)' }} aria-expanded={moving === c.id}
                    onClick={() => setMoving(m => m === c.id ? null : c.id)}><Shuffle size={12} /> Wrong agent?</button>
                )}
              </div>
              {moving === c.id && dests && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Send it somewhere else">
                  {(Object.keys(dests) as CaptureDest[]).filter(k => k !== c.dest).map(k => (
                    <button key={k} type="button" className="rp-pill rp-secondary" style={{ padding: '2px 10px', fontSize: 'var(--fs-xs)' }} onClick={() => void reroute(c.id, k)}>{dests[k].label}</button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
