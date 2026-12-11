'use client'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Copy, Check, CornerDownLeft, Loader2, RefreshCw, X } from 'lucide-react'

// Create › Script: the Hook templates shelf (12-09).
// The templates live in her Notes, tagged "hook-templates" (Note #393 = Inner Child Skit Hooks), so she edits
// them in Notes and the shelf follows. One template per line; every [bracket] is a gap ED fills.
// Tap a template → three finished hooks for this script (lib/hookFill.ts) → one goes into line 1 (or gets copied).

type NoteLite = { id: number; title: string; body: string; tags: string[]; archived?: boolean }
type Group = { id: number; title: string; templates: string[] }
type Part = { text: string; prompt?: boolean }

const TAG = 'hook-templates'
const BRACKET = /\[([^\]]+)\]/g

// If the note numbers or bullets its templates, only those lines count (so an intro sentence that mentions
// a [bracket] isn't mistaken for a template). Otherwise any line with a [prompt] counts.
const LIST = /^(\d+[.)]|[-*•])\s+/
export const templatesFrom = (body: string): string[] => {
  const lines = body.split('\n').map(l => l.trim())
  const listed = lines.filter(l => LIST.test(l))
  return (listed.length ? listed : lines).map(l => l.replace(LIST, '')).filter(l => /\[[^\]]+\]/.test(l) && !/^filled example/i.test(l))
}

const partsOf = (t: string): Part[] => {
  const out: Part[] = []
  let last = 0
  for (const m of t.matchAll(BRACKET)) {
    if (m.index! > last) out.push({ text: t.slice(last, m.index) })
    out.push({ text: m[1].trim(), prompt: true })
    last = m.index! + m[0].length
  }
  if (last < t.length) out.push({ text: t.slice(last) })
  return out
}

const label: React.CSSProperties = { fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-subtle)' }
const ghost: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '8px 11px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontWeight: 700, fontSize: '12px', fontFamily: 'inherit', color: 'var(--text-muted)' }

// Ed fills the template: three finished hooks for this script's belief, its lines so far, and the reader.
function Filled({ template, from, belief, script, onUse, onClose }: { template: string; from: string; belief: string; script: string; onUse: (line: string) => void; onClose: () => void }) {
  const [hooks, setHooks] = useState<string[]>([])
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState('')
  const seen = useRef<string[]>([])
  const alive = useRef(true)
  const ask = async () => {
    setBusy(true); setErr('')
    const r = await fetch('/api/hooks/fill', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template, from, belief, script, avoid: seen.current }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup. Try again.' }))
    if (!alive.current) return
    setBusy(false)
    if (!r.hooks?.length) return setErr(r.error || 'Ed came back empty. Try again.')
    seen.current = [...seen.current, ...r.hooks]
    setHooks(r.hooks)
  }
  const asked = useRef(false)
  useEffect(() => {
    alive.current = true
    if (!asked.current) { asked.current = true; void ask() }
    return () => { alive.current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div style={{ background: 'var(--bg)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <span style={{ fontSize: '12px', lineHeight: 1.4, color: 'var(--text-muted)' }}>{template}</span>
        <button type="button" aria-label="Close" onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '10px' }}><X size={14} /></button>
      </div>
      {busy && <p role="status" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}><Loader2 size={13} className="spin" /> Ed is filling it in{belief ? ` for “${belief}”` : ''}…</p>}
      {err && <p role="alert" style={{ fontSize: '13px', color: 'var(--needs)', margin: 0 }}>{err}</p>}
      {!busy && hooks.map(h => (
        <div key={h} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <p style={{ fontSize: '15px', lineHeight: 1.5, fontWeight: 700, color: 'var(--text)', margin: 0 }}>{h}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" onClick={() => onUse(h)} style={{ ...ghost, background: 'var(--purple)', color: '#fff', borderColor: 'var(--purple)' }}><CornerDownLeft size={13} /> Put it in line 1</button>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(h); setCopied(h); setTimeout(() => setCopied(''), 1500) }} style={ghost}>{copied === h ? <Check size={13} /> : <Copy size={13} />} {copied === h ? 'Copied' : 'Copy'}</button>
          </div>
        </div>
      ))}
      {!busy && <button type="button" onClick={() => void ask()} style={{ ...ghost, alignSelf: 'flex-start' }}><RefreshCw size={13} /> {hooks.length ? 'Three more' : 'Try again'}</button>}
    </div>
  )
}

export default function HookShelf({ belief, script, onUse }: { belief: string; script: string; onUse: (line: string) => void }) {
  const [open, setOpen] = useState(false)
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    if (!open || groups) return
    fetch(`/api/notes?search=${TAG}`).then(r => r.json()).then((notes: NoteLite[]) => {
      setGroups((Array.isArray(notes) ? notes : [])
        .filter(n => !n.archived && (n.tags ?? []).includes(TAG))
        .map(n => ({ id: n.id, title: n.title.replace(/^[^\w]+/, '').trim(), templates: templatesFrom(n.body) }))
        .filter(g => g.templates.length))
    }).catch(() => setGroups([]))
  }, [open, groups])

  return (
    <div>
      <button type="button" onClick={() => setOpen(v => !v)} style={{ ...ghost, width: '100%', justifyContent: 'space-between' }}>
        <span>🪝 Hook templates</span>
        <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {open && (
        <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {groups === null && <p style={{ fontSize: '13px', color: 'var(--text-subtle)' }}>Loading…</p>}
          {groups?.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-subtle)' }}>No templates yet. Tag a Note “{TAG}” with one template per line, [prompts] in brackets.</p>}
          {groups?.map(g => (
            <div key={g.id}>
              <p style={{ ...label, marginBottom: '6px' }}>{g.title} · Note #{g.id}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {g.templates.map(t => picked === t
                  ? <Filled key={t} template={t} from={g.title} belief={belief} script={script} onClose={() => setPicked(null)} onUse={line => { onUse(line); setPicked(null) }} />
                  : (
                    <button type="button" key={t} onClick={() => setPicked(t)}
                      style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', fontSize: '14px', lineHeight: 1.5, color: 'var(--text)' }}>
                      {partsOf(t).map((p, i) => p.prompt ? <span key={i} style={{ color: 'var(--purple)', fontWeight: 700 }}>[{p.text}]</span> : <span key={i}>{p.text}</span>)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
          {groups && groups.length > 0 && <p style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Tap one and Ed fills it in for your script. To change the list, edit the Note.</p>}
        </div>
      )}
    </div>
  )
}
