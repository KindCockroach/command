'use client'
import { useEffect, useState } from 'react'
import { ChevronDown, Copy, Check, CornerDownLeft, X } from 'lucide-react'

// Create › Script: the Hook templates shelf (12-09).
// The templates live in her Notes, tagged "hook-templates" (Note #393 = Inner Child Skit Hooks), so she edits
// them in Notes and the shelf follows. One template per line; every [bracket] is a PROMPT to answer.
// Tap a template → one box per bracket → the filled hook goes into line 1 of the script (or gets copied).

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
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit', fontSize: '16px', outline: 'none' }

function Filler({ template, onUse, onClose }: { template: string; onUse: (line: string) => void; onClose: () => void }) {
  const parts = partsOf(template)
  const prompts = parts.filter(p => p.prompt)
  const [answers, setAnswers] = useState<string[]>(() => prompts.map(() => ''))
  const [copied, setCopied] = useState(false)
  let k = -1
  const filled = parts.map(p => { if (!p.prompt) return p.text; k++; return answers[k].trim() || `[${p.text}]` }).join('').replace(/\s+/g, ' ').trim()
  const done = answers.every(a => a.trim())
  let j = -1
  return (
    <div style={{ background: 'var(--bg)', borderRadius: '12px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ ...label, color: 'var(--purple)' }}>Fill it in</span>
        <button type="button" aria-label="Close" onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px' }}><X size={14} /></button>
      </div>
      {prompts.map((p, i) => (
        <label key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>{p.text}</span>
          <input value={answers[i]} autoFocus={i === 0} onChange={e => setAnswers(a => a.map((x, n) => n === i ? e.target.value : x))} style={field} />
        </label>
      ))}
      <p style={{ fontSize: '15px', lineHeight: 1.5, fontWeight: 700, color: 'var(--text)', margin: 0 }}>
        {parts.map((p, i) => { if (!p.prompt) return <span key={i}>{p.text}</span>; j++; const a = answers[j].trim(); return a ? <span key={i} style={{ color: 'var(--purple)' }}>{a}</span> : <span key={i} style={{ color: 'var(--text-subtle)', fontWeight: 600 }}>[{p.text}]</span> })}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button type="button" onClick={() => onUse(filled)} style={{ ...ghost, ...(done ? { background: 'var(--purple)', color: '#fff', borderColor: 'var(--purple)' } : {}) }}><CornerDownLeft size={13} /> Put it in line 1</button>
        <button type="button" onClick={() => { navigator.clipboard?.writeText(filled); setCopied(true); setTimeout(() => setCopied(false), 1500) }} style={ghost}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}</button>
      </div>
    </div>
  )
}

export default function HookShelf({ onUse }: { onUse: (line: string) => void }) {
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
                  ? <Filler key={t} template={t} onClose={() => setPicked(null)} onUse={line => { onUse(line); setPicked(null) }} />
                  : (
                    <button type="button" key={t} onClick={() => setPicked(t)}
                      style={{ textAlign: 'left', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontFamily: 'inherit', fontSize: '14px', lineHeight: 1.5, color: 'var(--text)' }}>
                      {partsOf(t).map((p, i) => p.prompt ? <span key={i} style={{ color: 'var(--purple)', fontWeight: 700 }}>[{p.text}]</span> : <span key={i}>{p.text}</span>)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
          {groups && groups.length > 0 && <p style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Tap one to fill it in. To change the list, edit the Note.</p>}
        </div>
      )}
    </div>
  )
}
