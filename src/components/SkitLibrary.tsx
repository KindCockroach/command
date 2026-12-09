'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X, ChevronDown, Copy, Check, PenLine, FilePlus2, ExternalLink, Trash2, Loader2, Library } from 'lucide-react'
import { openRecord } from '@/lib/openRecord'
import type { Shelf } from '@/lib/beliefs'

// The Skit Library (Create › Script, under the Ed/Man chat). Her Script-tab drafts + every skit already
// on a card, in one quiet list: search, filter, tap to read, then open, copy, reuse or spin a new one.

export type LibItem = {
  key: string; kind: 'draft' | 'card'; id: string | number; belief: string; shelf: Shelf | null
  title: string; text: string; cast: string[]; status: string; account: string | null; at: string; cards?: number[]
}
type ShelfRow = { id: Shelf; label: string; emoji: string }
type Kind = 'all' | 'draft' | 'card' | 'posted' | 'archived'

const label: React.CSSProperties = { fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-subtle)' }
const ghost: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 10px', borderRadius: '9px', borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--border)', background: 'var(--surface)', cursor: 'pointer', fontWeight: 700, fontSize: '12px', fontFamily: 'inherit', color: 'var(--text-muted)', whiteSpace: 'nowrap' }
const chip = (on: boolean): React.CSSProperties => ({ ...ghost, padding: '5px 10px', borderRadius: '999px', fontSize: '12px', ...(on ? { background: 'var(--purple)', borderColor: 'var(--purple)', color: '#fff' } : {}) })

const STATUS: Record<string, string> = {
  draft: 'Draft', with_ed: 'Ed polished', sent: 'With Cap',
  idea: 'Idea', in_progress: 'In progress', ready: 'Ready', approved: 'Approved', scheduled: 'Scheduled', published: 'Posted', held: 'On hold', archived: 'Archived',
}
const when = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) }
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '')
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Bold the search words where they show up.
function Hl({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>
  const parts = text.split(new RegExp(`(${terms.map(esc).join('|')})`, 'ig'))
  return <>{parts.map((p, i) => terms.some(t => norm(p) === norm(t)) ? <mark key={i} style={{ background: '#FFE9A8', color: 'inherit', borderRadius: '3px', padding: '0 1px' }}>{p}</mark> : <span key={i}>{p}</span>)}</>
}

// "Name: line" → bold name; [stage directions] quiet and italic. Anything else reads as plain text.
export function parseScriptText(text: string): { who: string; line: string }[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^\**([^:\n[\]]{1,32}?)\**:\s*(.*)$/)
    return m ? { who: m[1].trim(), line: m[2].trim() } : { who: '', line: l }
  })
}
function ScriptRead({ text, terms }: { text: string; terms: string[] }) {
  const rows = parseScriptText(text)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px', lineHeight: 1.55, color: 'var(--text)' }}>
      {rows.map((r, i) => (
        <div key={i} style={r.who ? { display: 'grid', gridTemplateColumns: 'minmax(70px, 30%) 1fr', gap: '8px' } : {}}>
          {r.who && <b style={{ fontSize: '13px', color: 'var(--purple)' }}><Hl text={r.who} terms={terms} /></b>}
          <span>{r.line.split(/(\[[^\]]*\])/).map((p, j) => p.startsWith('[') ? <i key={j} style={{ color: 'var(--text-subtle)' }}>{p}</i> : <Hl key={j} text={p} terms={terms} />)}</span>
        </div>
      ))}
    </div>
  )
}

export default function SkitLibrary({ shelves, stamp, currentId, onOpenDraft, onStartFrom, onNewOnBelief, onDeleteDraft, onBeliefsChanged }: {
  shelves: ShelfRow[]; stamp: string; currentId?: string
  onBeliefsChanged?: () => void
  onOpenDraft: (id: string) => void
  onStartFrom: (item: LibItem) => void
  onNewOnBelief: (belief: string) => void
  onDeleteDraft: (id: string) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<LibItem[] | null>(null)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind>('all')
  const [shelf, setShelf] = useState<Shelf | 'all'>('all')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [naming, setNaming] = useState<'idle' | 'working' | string>('idle')
  const [nameErr, setNameErr] = useState('')
  // Skits on cards with no belief yet: one read names them (SOP), then the list refreshes.
  const nameBeliefs = async () => {
    setNaming('working')
    const r = await fetch('/api/scripts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'past' }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    if (r.error) { setNaming('idle'); setNameErr(r.error); return }
    setNameErr('')
    setNaming(r.found ? `Named ${r.found} belief${r.found === 1 ? '' : 's'}.` : (r.note || 'Nothing new to name.'))
    onBeliefsChanged?.()
    load()
  }

  const load = () => { fetch('/api/scripts?library=1').then(r => r.json()).then(d => setItems(d.items ?? [])).catch(() => setItems(x => x ?? [])) }
  useEffect(() => { if (open) load() }, [open, stamp])   // fresh every time it opens, and when a draft saves
  useEffect(() => { if (open) setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 50) }, [open])

  const terms = useMemo(() => norm(q).split(/\s+/).filter(t => t.length > 1), [q])
  // Archived skits only show under their own chip (never in All, cards or search counts elsewhere).
  const byKind = (it: LibItem, k: Kind) => k === 'archived' ? it.status === 'archived' : it.status !== 'archived' && (k === 'all' || (k === 'draft' && it.kind === 'draft') || (k === 'card' && it.kind === 'card' && it.status !== 'published') || (k === 'posted' && it.status === 'published'))
  const matches = (it: LibItem) => !terms.length || terms.every(t => norm(`${it.belief} ${it.title} ${it.text} ${it.cast.join(' ')} ${it.account ?? ''}`).includes(t))
  const searched = useMemo(() => (items ?? []).filter(matches), [items, terms])   // eslint-disable-line react-hooks/exhaustive-deps
  const shown = searched.filter(it => byKind(it, kind) && (shelf === 'all' || it.shelf === shelf))
  const count = (k: Kind) => searched.filter(it => byKind(it, k) && (shelf === 'all' || it.shelf === shelf)).length
  const shelfCount = (s: Shelf) => searched.filter(it => byKind(it, kind) && it.shelf === s).length

  const copy = (it: LibItem) => { navigator.clipboard?.writeText(`${it.belief ? `${it.belief}\n\n` : ''}${it.text}`); setCopied(it.key); setTimeout(() => setCopied(null), 1500) }
  const clear = () => { setQ(''); setKind('all'); setShelf('all') }

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
        style={{ display: 'flex', width: '100%', alignItems: 'center', gap: '8px', padding: '14px 16px', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '14px', fontWeight: 800, color: 'var(--text)' }}>
        <Library size={16} color="var(--purple)" /> Skit library
        {items && <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-subtle)' }}>{items.filter(it => it.status !== 'archived').length}</span>}
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>{open ? 'Close' : 'Open'} <ChevronDown size={16} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} /></span>
      </button>

      {open && (
        <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }} />
            <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Search beliefs, lines, characters…" aria-label="Search skits"
              onKeyDown={e => { if (e.key === 'Escape') { if (q) setQ(''); else setOpen(false) } }}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 36px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit', fontSize: '16px', outline: 'none' }} />
            {q && <button type="button" aria-label="Clear search" onClick={() => setQ('')} style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', padding: '6px', color: 'var(--text-subtle)' }}><X size={15} /></button>}
          </div>

          <div className="sl-chips">
            {([['all', 'All'], ['draft', 'My drafts'], ['card', 'On cards'], ['posted', 'Posted'], ['archived', 'Archived']] as const).map(([k, l]) => (
              <button type="button" key={k} style={chip(kind === k)} onClick={() => setKind(k)}>{l} <span style={{ opacity: 0.7 }}>{count(k)}</span></button>
            ))}
          </div>
          <div className="sl-chips">
            <button type="button" style={chip(shelf === 'all')} onClick={() => setShelf('all')}>Every shelf</button>
            {shelves.map(s => { const n = shelfCount(s.id); return n || shelf === s.id ? <button type="button" key={s.id} style={chip(shelf === s.id)} onClick={() => setShelf(shelf === s.id ? 'all' : s.id)} title={s.label}>{s.emoji} {s.label} <span style={{ opacity: 0.7 }}>{n}</span></button> : null })}
          </div>

          {(() => {
            const loose = (items ?? []).filter(it => it.kind === 'card' && !it.belief).length
            if (!loose && naming === 'idle') return null
            return (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)', background: 'var(--bg)', borderRadius: '10px', padding: '8px 10px' }}>
                {naming === 'idle' || naming === 'working'
                  ? <><span>{loose} skit{loose === 1 ? '' : 's'} on cards {loose === 1 ? 'has' : 'have'} no belief yet.</span>
                      <button type="button" style={{ ...ghost, padding: '4px 9px' }} disabled={naming === 'working'} onClick={nameBeliefs}>{naming === 'working' ? <><Loader2 size={12} className="spin" /> Reading them…</> : '✨ Name their beliefs'}</button></>
                  : <span>{naming}</span>}
                {nameErr && <span style={{ color: '#E05252', width: '100%' }}>⚠ {nameErr}</span>}
              </div>
            )
          })()}

          <div style={{ maxHeight: '62vh', overflowY: 'auto', margin: '0 -4px', padding: '0 4px' }}>
            {!items && <p style={{ fontSize: '13px', color: 'var(--text-subtle)', display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 0' }}><Loader2 size={13} className="spin" /> Opening the library…</p>}
            {items && shown.length === 0 && (
              <div style={{ padding: '18px 4px', textAlign: 'center', fontSize: '13px', color: 'var(--text-subtle)' }}>
                {kind === 'archived' && !q && shelf === 'all' ? 'No archived skits.' : items.length === 0 ? 'No skits yet. The ones you write here, and the skits on your cards, land in this list.' : <>Nothing matches. <button type="button" style={{ ...ghost, padding: '4px 9px', marginLeft: '4px' }} onClick={clear}>Clear filters</button></>}
              </div>
            )}
            {shown.map(it => {
              const isOpen = openKey === it.key
              const current = it.kind === 'draft' && it.id === currentId
              return (
                <div key={it.key} style={{ borderTop: '1px solid var(--border)' }}>
                  <button type="button" onClick={() => setOpenKey(isOpen ? null : it.key)} aria-expanded={isOpen}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '11px 2px', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)' }}>
                    <span style={{ ...label, color: it.belief ? 'var(--purple)' : 'var(--text-subtle)', display: 'block', marginBottom: '3px', textTransform: 'none', letterSpacing: 0, fontSize: '12px' }}>
                      {it.shelf ? `${shelves.find(s => s.id === it.shelf)?.emoji ?? ''} ` : ''}<Hl text={it.belief || 'No belief yet'} terms={terms} />
                    </span>
                    <span style={{ display: 'block', fontSize: '14px', fontWeight: 600, lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: isOpen ? 'normal' : 'nowrap' }}><Hl text={it.title} terms={terms} /></span>
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px', fontSize: '11px', color: 'var(--text-subtle)' }}>
                      <span style={{ fontWeight: 800, color: it.kind === 'draft' ? 'var(--purple)' : it.status === 'published' ? '#3DAA7C' : it.status === 'archived' ? 'var(--text-subtle)' : 'var(--text-muted)' }}>{it.kind === 'draft' ? '✏️' : it.status === 'archived' ? '🗄️' : '🎬'} {STATUS[it.status] ?? it.status}</span>
                      {current && <span>· open in writer</span>}
                      {it.account && <span>· {it.account}</span>}
                      {it.cast.length > 0 && <span>· {it.cast.slice(0, 3).join(', ')}{it.cast.length > 3 ? ` +${it.cast.length - 3}` : ''}</span>}
                      <span>· {when(it.at)}</span>
                    </span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: '4px 2px 14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ background: 'var(--bg)', borderRadius: '12px', padding: '12px 14px' }}><ScriptRead text={it.text || '(no lines yet)'} terms={terms} /></div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {it.kind === 'draft'
                          ? <button type="button" style={{ ...ghost, borderColor: 'var(--purple)', color: 'var(--purple)' }} onClick={() => onOpenDraft(String(it.id))}><PenLine size={13} /> {current ? 'Back to it' : 'Open in writer'}</button>
                          : <button type="button" style={{ ...ghost, borderColor: 'var(--purple)', color: 'var(--purple)' }} onClick={() => onStartFrom(it)} title="Copies this skit into the writer as a new draft. The card isn't changed."><PenLine size={13} /> Rework as a new draft</button>}
                        {it.belief && <button type="button" style={ghost} onClick={() => onNewOnBelief(it.belief)}><FilePlus2 size={13} /> New skit, same belief</button>}
                        <button type="button" style={ghost} onClick={() => copy(it)}>{copied === it.key ? <Check size={13} /> : <Copy size={13} />} {copied === it.key ? 'Copied' : 'Copy'}</button>
                        {it.kind === 'card' && <button type="button" style={ghost} onClick={() => openRecord('card', Number(it.id))}><ExternalLink size={13} /> Open card</button>}
                        {(it.cards ?? []).map(id => <button type="button" key={id} style={ghost} onClick={() => openRecord('card', id)}><ExternalLink size={13} /> Card #{id}</button>)}
                        {it.kind === 'draft' && <button type="button" aria-label="Delete draft" style={{ ...ghost, marginLeft: 'auto' }} onClick={async () => { await onDeleteDraft(String(it.id)); setOpenKey(null); load() }}><Trash2 size={13} /></button>}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {items && items.length > 0 && <p style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Showing {shown.length} of {items.filter(it => kind === 'archived' ? it.status === 'archived' : it.status !== 'archived').length}{kind === 'archived' ? ' archived. These are off the board; Rework copies one into a new draft.' : '. Archived skits are under Archived.'}</p>}
        </div>
      )}
      <style>{`.sl-chips { display: flex; flex-wrap: wrap; gap: 6px; }`}</style>
    </div>
  )
}
