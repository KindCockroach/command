'use client'
import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Radar, Plus, Sparkles, Loader2, Trash2, X, ExternalLink, Users, MessageSquareQuote, KeyRound, LayoutTemplate, RefreshCw, TrendingUp, ChevronRight } from 'lucide-react'
import type { WatchAccount, TrendPick } from '@/lib/db'
import type { WrittenHook, HookPost } from '@/lib/trendPicks'
import { openInAccount } from '@/lib/openCard'
import { useDataChanged } from '@/lib/useDataChanged'

const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Threads', 'LinkedIn', 'Pinterest']

const fmtFollowers = (n?: number) => {
  if (!n) return null
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`
  return String(n)
}

const timeAgo = (iso?: string | null) => {
  if (!iso) return 'never'
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

type PickKind = TrendPick['kind']
type Picker = { picked: (kind: PickKind, text: string) => boolean; toggle: (kind: PickKind, text: string, watchId: number) => void }
const PICK_TIP = 'Click to put it on Cap’s list (click again to take it off)'

function Chips({ items, color, kind, watchId, picker }: { items: string[]; color: string; kind: PickKind; watchId: number; picker: Picker }) {
  if (!items?.length) return null
  return (
    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
      {items.map((b, i) => {
        const on = picker.picked(kind, b)
        return (
          <button key={i} onClick={() => picker.toggle(kind, b, watchId)} title={PICK_TIP}
            style={{ fontSize: '10px', fontWeight: 600, padding: '3px 8px', borderRadius: '20px', cursor: 'pointer', fontFamily: 'inherit',
              border: `1px solid ${on ? color : 'transparent'}`, background: on ? color : `${color}14`, color: on ? '#fff' : color }}>
            {on ? '★ ' : ''}{b}
          </button>
        )
      })}
    </div>
  )
}

// A hook template or a format line on a card: click to pick it for Cap.
function PickLine({ text, kind, watchId, picker, accent, prefix = '' }: { text: string; kind: PickKind; watchId: number; picker: Picker; accent?: string; prefix?: string }) {
  const on = picker.picked(kind, text)
  return (
    <button onClick={() => picker.toggle(kind, text, watchId)} title={PICK_TIP}
      style={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: 'inherit', fontSize: '11px', color: 'var(--text)', padding: '4px 8px', borderRadius: '6px', marginBottom: '3px', cursor: 'pointer',
        borderStyle: 'solid', borderWidth: accent ? '1px 1px 1px 3px' : '1px', borderColor: `${on ? 'var(--hot-pink) '.repeat(3) : 'transparent '.repeat(3)}${accent ?? (on ? 'var(--hot-pink)' : 'transparent')}`, background: on ? 'rgba(232,68,138,0.12)' : 'var(--bg)' }}>
      {on ? '★ ' : prefix}{text}
    </button>
  )
}

// Count term frequency across all tracked accounts → what the whole niche is saying
function topTerms(watched: WatchAccount[], field: 'buzzwords' | 'keywords', limit = 25): { term: string; count: number }[] {
  const counts = new Map<string, number>()
  watched.forEach(w => (w[field] ?? []).forEach(t => {
    const k = t.toLowerCase().trim()
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }))
  return [...counts.entries()].map(([term, count]) => ({ term, count })).sort((a, b) => b.count - a.count).slice(0, limit)
}

// 12-11: starring anything opens this: how does she want it used? Ed reads the note with the pick.
// The star is already saved; tapping outside or Esc keeps whatever she typed.
const KIND_NAME: Record<PickKind, string> = { hook: 'hook', format: 'format', buzzword: 'buzzword', keyword: 'keyword' }
function NotePopup({ pick, fresh, onSave, onClose }: { pick: TrendPick; fresh: boolean; onSave: (note: string) => Promise<boolean>; onClose: () => void }) {
  const [note, setNote] = useState(pick.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    if (busy) return
    if (note.trim() === (pick.note ?? '')) return onClose()
    setBusy(true); setError('')
    if (await onSave(note)) onClose()
    else { setBusy(false); setError('That didn’t save. Your note is still here, try again.') }
  }
  return createPortal(
    <div onClick={e => { if (e.target === e.currentTarget) void save() }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); void save() } }}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(20,12,40,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div role="dialog" aria-modal="true" aria-label={`Note on this ${KIND_NAME[pick.kind]}`}
        style={{ width: '100%', maxWidth: '440px', maxHeight: '100%', overflowY: 'auto', background: 'var(--surface)', color: 'var(--text)', borderRadius: '18px', border: '1px solid var(--border)', padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>{fresh ? `Starred. This ${KIND_NAME[pick.kind]} is on Cap’s list.` : `Your note on this ${KIND_NAME[pick.kind]}`}</p>
          <p style={{ fontSize: '15px', fontWeight: 800, lineHeight: 1.4, marginTop: '4px' }}>★ {pick.text}</p>
        </div>
        <textarea autoFocus value={note} onChange={e => setNote(e.target.value)} rows={4} aria-label="Your note"
          placeholder="Add a note: what it makes you think of, which account it’s for, how to use it…"
          style={{ width: '100%', boxSizing: 'border-box', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontSize: '16px', lineHeight: 1.5, fontFamily: 'inherit', resize: 'vertical' }} />
        {error && <p role="alert" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--needs)' }}>{error}</p>}
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} disabled={busy} style={{ minHeight: '44px', padding: '8px 18px', borderRadius: '999px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontWeight: 700, fontSize: '13px', fontFamily: 'inherit', cursor: 'pointer' }}>{fresh ? 'No note' : 'Cancel'}</button>
          <button type="button" onClick={() => void save()} disabled={busy} style={{ minHeight: '44px', padding: '8px 20px', borderRadius: '999px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 700, fontSize: '13px', fontFamily: 'inherit', cursor: 'pointer' }}>{busy ? 'Saving…' : 'Save note'}</button>
        </div>
      </div>
    </div>, document.body)
}

// 12-11: her favorited hooks that became posts. Tapping a hook opens the account with just those posts:
// the ones waiting for her approval, or (when none wait) the ones already approved or posted.
const STATE: Record<HookPost['state'], string> = { waiting: 'waiting for approval', answers: 'needs your answers', approved: 'approved', posted: 'posted' }
function WrittenHooks({ hooks, favorited }: { hooks: WrittenHook[]; favorited: number }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!favorited) return null
  const rest = favorited - hooks.length
  return (
    <section aria-label="Hooks that became posts" style={{ borderRadius: '14px', border: '1px solid var(--border)', background: 'var(--surface)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '9px' }}>
      <p style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>
        ✍️ Hooks that became posts <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)' }}>· {hooks.length ? `tap one to see its posts in Accounts${rest ? ` · ${rest} not written yet` : ''}` : 'a favorited hook shows up here once a post is written from it'}</span>
      </p>
      {hooks.map(h => {
        const lead = (['waiting', 'answers', 'approved', 'posted'] as const).find(s => h.posts.some(p => p.state === s))!
        const show = h.posts.filter(p => p.state === lead)
        const accts = [...new Set(show.map(p => p.account_id))].map(id => ({ id, posts: show.filter(p => p.account_id === id) }))
        const go = (a: typeof accts[number]) => openInAccount(a.posts.map(p => p.id), a.id)
        const isOpen = open === h.id && accts.length > 1
        const counts = (Object.keys(STATE) as HookPost['state'][]).map(s => ({ s, n: h.posts.filter(p => p.state === s).length })).filter(x => x.n)
        return (
          <div key={h.id} style={{ borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg)', overflow: 'hidden' }}>
            <button type="button" onClick={() => accts.length === 1 ? go(accts[0]) : setOpen(o => o === h.id ? null : h.id)} aria-expanded={accts.length > 1 ? isOpen : undefined}
              style={{ display: 'flex', width: '100%', minHeight: '44px', alignItems: 'center', gap: '10px', padding: '10px 12px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                {/* The finished hook leads; her starred template is only where it came from. */}
                {[...new Set(show.map(p => p.line))].slice(0, 3).map(l => <span key={l} style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.4 }}>“{l}”</span>)}
                <span style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4, marginTop: '3px' }}>★ from {h.text}</span>
                <span style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '5px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  {counts.map(({ s, n }) => <span key={s} style={{ fontWeight: 700, padding: '2px 8px', borderRadius: '20px', background: s === 'waiting' ? 'rgba(232,68,138,0.14)' : 'var(--surface)', color: 'var(--text)' }}>{n} {STATE[s]}</span>)}
                  <span style={{ padding: '2px 0' }}>{accts.length === 1 ? accts[0].posts[0].handle : `${accts.length} accounts`}</span>
                </span>
              </span>
              <ChevronRight size={16} color="var(--text-subtle)" style={{ flexShrink: 0, transform: isOpen ? 'rotate(90deg)' : undefined }} />
            </button>
            {isOpen && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '0 12px 12px' }}>
                {accts.map(a => (
                  <button key={a.id} type="button" onClick={() => go(a)} style={{ minHeight: '44px', padding: '8px 14px', borderRadius: '999px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: '12px', fontFamily: 'inherit', cursor: 'pointer' }}>
                    {a.posts[0].handle} · {a.posts.length} post{a.posts.length === 1 ? '' : 's'}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

export default function AuditPanel() {
  const [watched, setWatched] = useState<WatchAccount[]>([])
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ handle: '', platform: 'Instagram', niche: '', why_watching: '', followers: '', pastedContent: '' })
  const [saving, setSaving] = useState(false)
  const [analyzingId, setAnalyzingId] = useState<number | null>(null)
  const [analyzingAll, setAnalyzingAll] = useState(false)
  const [pasteFor, setPasteFor] = useState<number | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [platformFilter, setPlatformFilter] = useState<string>('all')
  const [view, setView] = useState<'accounts' | 'intelligence'>('accounts')
  const [written, setWritten] = useState<WrittenHook[]>([])
  const [noting, setNoting] = useState<{ pick: TrendPick; fresh: boolean } | null>(null)   // the note pop-up
  const [picks, setPicks] = useState<TrendPick[]>([])
  const loadPicks = useCallback(() => fetch('/api/trends/picks').then(r => r.json()).then(d => { setPicks(d.picks || []); setWritten(d.written || []) }).catch(() => {}), [])
  useEffect(() => { loadPicks() }, [loadPicks])
  useDataChanged(loadPicks)
  const same = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
  const findPick = (kind: PickKind, text: string) => picks.find(p => p.kind === kind && same(p.text, text))
  const unpick = async (id: string) => {
    setPicks(ps => ps.filter(p => p.id !== id))
    setWritten(ws => ws.filter(w => w.id !== id))
    await fetch(`/api/trends/picks?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
  }
  const saveNote = async (id: string, note: string) => {
    const r = await fetch('/api/trends/picks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, note }) }).catch(() => null)
    const p = r?.ok ? await r.json().catch(() => null) : null
    if (p?.id) setPicks(ps => ps.map(x => x.id === p.id ? p : x))
    return !!p?.id
  }
  const picker: Picker = {
    picked: (kind, text) => !!findPick(kind, text),
    toggle: async (kind, text, watchId) => {
      const have = findPick(kind, text)
      if (have) return unpick(have.id)
      const r = await fetch('/api/trends/picks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, text, watch_id: watchId }) }).catch(() => null)
      const p = r && r.ok ? await r.json() : null
      if (p?.id) { setPicks(ps => ps.some(x => x.id === p.id) ? ps : [p, ...ps]); setNoting({ pick: p, fresh: true }); loadPicks() }
    },
  }

  useEffect(() => {
    fetch('/api/watch').then(r => r.json()).then(setWatched).catch(() => {})
  }, [])

  const addAccount = async () => {
    if (!form.handle.trim()) return
    setSaving(true)
    try {
      const created: WatchAccount = await fetch('/api/watch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: form.handle, platform: form.platform, niche: form.niche, why_watching: form.why_watching, followers: form.followers ? Number(form.followers) : undefined }),
      }).then(r => r.json())
      setWatched(prev => [...prev, created])
      const pasted = form.pastedContent
      setAdding(false)
      setForm({ handle: '', platform: 'Instagram', niche: '', why_watching: '', followers: '', pastedContent: '' })
      setAnalyzingId(created.id)
      const analyzed = await fetch('/api/watch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyze', id: created.id, pastedContent: pasted || undefined }),
      }).then(r => r.json())
      if (analyzed.id) setWatched(prev => prev.map(w => w.id === analyzed.id ? analyzed : w))
    } finally {
      setSaving(false)
      setAnalyzingId(null)
    }
  }

  const reanalyze = async (w: WatchAccount, pasted?: string) => {
    setAnalyzingId(w.id)
    try {
      const analyzed = await fetch('/api/watch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyze', id: w.id, pastedContent: pasted || undefined }),
      }).then(r => r.json())
      if (analyzed.id) setWatched(prev => prev.map(x => x.id === analyzed.id ? analyzed : x))
    } finally {
      setAnalyzingId(null)
      setPasteFor(null)
      setPasteText('')
    }
  }

  const reanalyzeAll = async () => {
    setAnalyzingAll(true)
    try {
      for (const w of watched) {
        setAnalyzingId(w.id)
        const analyzed = await fetch('/api/watch', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'analyze', id: w.id }),
        }).then(r => r.json())
        if (analyzed.id) setWatched(prev => prev.map(x => x.id === analyzed.id ? analyzed : x))
      }
    } finally {
      setAnalyzingId(null)
      setAnalyzingAll(false)
    }
  }

  const updateFollowers = async (w: WatchAccount, value: string) => {
    const followers = Number(value.replace(/[^0-9]/g, '')) || 0
    await fetch('/api/watch', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: w.id, followers }) })
    setWatched(prev => prev.map(x => x.id === w.id ? { ...x, followers } : x))
  }

  const remove = async (id: number) => {
    if (!confirm('Stop tracking this account?')) return
    await fetch(`/api/watch?id=${id}`, { method: 'DELETE' })
    setWatched(prev => prev.filter(w => w.id !== id))
  }

  const profileUrl = (w: WatchAccount) => {
    const h = w.handle.replace('@', '')
    if (w.platform === 'TikTok') return `https://tiktok.com/@${h}`
    if (w.platform === 'YouTube') return `https://youtube.com/@${h}`
    if (w.platform === 'Threads') return `https://threads.net/@${h}`
    if (w.platform === 'Pinterest') return `https://pinterest.com/${h}`
    if (w.platform === 'LinkedIn') return `https://linkedin.com/in/${h}`
    return `https://instagram.com/${h}`
  }

  const filtered = watched.filter(w => platformFilter === 'all' || w.platform === platformFilter)
  const platformCounts = PLATFORMS.map(p => ({ p, n: watched.filter(w => w.platform === p).length })).filter(x => x.n > 0)
  const allBuzz = topTerms(watched, 'buzzwords')
  const allKeys = topTerms(watched, 'keywords')
  const allFormats = [...new Set(watched.flatMap(w => w.formats ?? []))]
  const allHooks = watched.flatMap(w => (w.top_hooks ?? []).map(h => ({ hook: h, handle: w.handle, id: w.id })))
  const firstWith = (field: 'formats' | 'buzzwords' | 'keywords', t: string) => watched.find(w => (w[field] ?? []).some(x => same(x, t)))?.id ?? 0
  const totalReach = watched.reduce((sum, w) => sum + (w.followers ?? 0), 0)

  const fld = { padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '13px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', outline: 'none', width: '100%', boxSizing: 'border-box' as const }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h2 style={{ fontSize: '22px', fontWeight: 900, color: 'var(--text)', letterSpacing: '-0.03em', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Radar size={20} color="var(--hot-pink)" /> Trends Radar
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Track the accounts winning in your niches. Click the hooks, formats, buzzwords and keywords you like: they go on Cap’s list, and Ed writes from them where they fit the post.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {watched.length > 0 && (
            <button onClick={reanalyzeAll} disabled={analyzingAll}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer', opacity: analyzingAll ? 0.7 : 1 }}>
              {analyzingAll ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <RefreshCw size={13} />}
              {analyzingAll ? 'Auditing all…' : 'Audit all'}
            </button>
          )}
          <button onClick={() => setAdding(a => !a)}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px', borderRadius: '10px', border: 'none', background: 'var(--hot-pink)', color: '#fff', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
            {adding ? <X size={13} /> : <Plus size={13} />} {adding ? 'Cancel' : 'Track Account'}
          </button>
        </div>
      </div>

      {noting && <NotePopup key={noting.pick.id} pick={noting.pick} fresh={noting.fresh} onSave={n => saveNote(noting.pick.id, n)} onClose={() => setNoting(null)} />}

      {/* Cap's list — what Mandi picked off the cards. Ed reads it every time he writes (lib/trendPicks.ts). */}
      <div style={{ borderRadius: '14px', border: '1px solid var(--border)', background: 'var(--surface)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <p style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>
          ★ On Cap’s list <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)' }}>· {picks.length ? `${picks.length} picked · Ed writes from these where they fit · tap one to add a note` : 'click any hook, format, buzzword or keyword on a card below to add it'}</span>
        </p>
        {(['hook', 'format', 'buzzword', 'keyword'] as PickKind[]).map(k => {
          const xs = picks.filter(p => p.kind === k)
          if (!xs.length) return null
          return (
            <div key={k} style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', minWidth: '64px' }}>{k === 'hook' ? 'Hooks' : k === 'format' ? 'Formats' : k === 'buzzword' ? 'Buzzwords' : 'Keywords'}</span>
              {xs.map(p => (
                <span key={p.id} title={p.from_handle ? `From ${p.from_handle}` : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', padding: '3px 4px 3px 9px', borderRadius: '14px', background: 'rgba(232,68,138,0.1)', color: 'var(--text)' }}>
                  <button type="button" onClick={() => setNoting({ pick: p, fresh: false })} title={p.note ? 'Edit your note' : 'Add a note'}
                    style={{ border: 'none', background: 'transparent', padding: '2px 0', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                    {p.text}{p.note && <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}> · 📝 {p.note}</span>}
                  </button>
                  <button onClick={() => unpick(p.id)} title="Take it off Cap’s list" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)', display: 'flex', padding: '2px' }}><X size={11} /></button>
                </span>
              ))}
            </div>
          )
        })}
      </div>

      <WrittenHooks hooks={written} favorited={picks.filter(p => p.kind === 'hook').length} />

      {/* Stats strip */}
      {watched.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '10px' }}>
          {[
            { icon: <Users size={13} />, label: 'Tracked', value: String(watched.length), color: 'var(--hot-pink)' },
            { icon: <TrendingUp size={13} />, label: 'Combined reach', value: fmtFollowers(totalReach) ?? '—', color: '#3DAA7C' },
            { icon: <MessageSquareQuote size={13} />, label: 'Buzzwords', value: String(allBuzz.length), color: '#E8448A' },
            { icon: <KeyRound size={13} />, label: 'Keywords', value: String(allKeys.length), color: 'var(--link)' },
            { icon: <LayoutTemplate size={13} />, label: 'Formats', value: String(allFormats.length), color: '#F2A65A' },
          ].map(s => (
            <div key={s.label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '12px', textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', color: s.color, marginBottom: '4px' }}>{s.icon}<span style={{ fontSize: '18px', fontWeight: 900 }}>{s.value}</span></div>
              <p style={{ fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)' }}>{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* View + platform filters */}
      {watched.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '6px' }}>
            {([['accounts', 'Accounts'], ['intelligence', 'Intelligence']] as const).map(([id, label]) => (
              <button key={id} onClick={() => setView(id)}
                style={{ padding: '6px 14px', borderRadius: '8px', border: 'none', background: view === id ? 'var(--purple)' : 'var(--surface)', color: view === id ? '#fff' : 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                {label}
              </button>
            ))}
          </div>
          {view === 'accounts' && platformCounts.length > 1 && (
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              <button onClick={() => setPlatformFilter('all')} style={{ padding: '4px 10px', borderRadius: '20px', border: `2px solid ${platformFilter === 'all' ? 'var(--hot-pink)' : 'var(--border)'}`, background: 'transparent', fontSize: '10px', fontWeight: 700, cursor: 'pointer', color: platformFilter === 'all' ? 'var(--hot-pink)' : 'var(--text-muted)', fontFamily: 'inherit' }}>All · {watched.length}</button>
              {platformCounts.map(({ p, n }) => (
                <button key={p} onClick={() => setPlatformFilter(p)} style={{ padding: '4px 10px', borderRadius: '20px', border: `2px solid ${platformFilter === p ? 'var(--hot-pink)' : 'var(--border)'}`, background: 'transparent', fontSize: '10px', fontWeight: 700, cursor: 'pointer', color: platformFilter === p ? 'var(--hot-pink)' : 'var(--text-muted)', fontFamily: 'inherit' }}>{p} · {n}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {adding && (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderTop: '3px solid var(--hot-pink)', borderRadius: '14px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '10px' }}>
            <input value={form.handle} onChange={e => setForm(f => ({ ...f, handle: e.target.value }))} placeholder="@handle" style={fld} />
            <select value={form.platform} onChange={e => setForm(f => ({ ...f, platform: e.target.value }))} style={{ ...fld, cursor: 'pointer' }}>
              {PLATFORMS.map(p => <option key={p}>{p}</option>)}
            </select>
            <input value={form.followers} onChange={e => setForm(f => ({ ...f, followers: e.target.value }))} placeholder="Followers (e.g. 85000)" style={fld} />
          </div>
          <input value={form.niche} onChange={e => setForm(f => ({ ...f, niche: e.target.value }))} placeholder="Niche (e.g. AI for moms, ADHD women, homeschool)" style={fld} />
          <input value={form.why_watching} onChange={e => setForm(f => ({ ...f, why_watching: e.target.value }))} placeholder="Why track them? What are they winning at?" style={fld} />
          <textarea value={form.pastedContent} onChange={e => setForm(f => ({ ...f, pastedContent: e.target.value }))} rows={3}
            placeholder="Optional but powerful: paste 3-5 of their recent captions/hooks — the audit extracts their real patterns instead of guessing" style={{ ...fld, resize: 'vertical' }} />
          <button onClick={addAccount} disabled={saving || !form.handle.trim()}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', borderRadius: '10px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer', opacity: saving || !form.handle.trim() ? 0.6 : 1 }}>
            {saving ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={13} />}
            {saving ? 'Adding + auditing…' : 'Track & Audit'}
          </button>
        </div>
      )}

      {watched.length === 0 && !adding && (
        <div style={{ background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: '14px', padding: '40px', textAlign: 'center', color: 'var(--text-subtle)' }}>
          <p style={{ fontSize: '28px', marginBottom: '8px' }}>📡</p>
          <p style={{ fontSize: '14px', fontWeight: 700 }}>No accounts on the radar yet</p>
          <p style={{ fontSize: '12px', marginTop: '4px' }}>Add the 10-20 accounts winning in your niches. Their patterns sharpen every post the station writes.</p>
        </div>
      )}

      {/* ── INTELLIGENCE VIEW: aggregated across all tracked accounts ── */}
      {view === 'intelligence' && watched.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
            <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#E8448A', marginBottom: '10px' }}>🔥 Buzzword cloud — bigger badge = more accounts using it</p>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              {allBuzz.map(({ term, count }) => (
                <button key={term} onClick={() => picker.toggle('buzzword', term, firstWith('buzzwords', term))} title={PICK_TIP} style={{ fontFamily: 'inherit', cursor: 'pointer', border: picker.picked('buzzword', term) ? '1px solid #E8448A' : '1px solid transparent', fontSize: `${Math.min(10 + count * 3, 19)}px`, fontWeight: 700, padding: '4px 12px', borderRadius: '20px', background: `rgba(232,68,138,${Math.min(0.06 + count * 0.06, 0.3)})`, color: '#E8448A' }}>
                  {picker.picked('buzzword', term) ? '★ ' : ''}{term}{count > 1 && <sup style={{ fontSize: '9px', marginLeft: '2px' }}>×{count}</sup>}
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
            <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--link)', marginBottom: '10px' }}>🔑 Keyword cloud — discovery terms across the niche</p>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              {allKeys.map(({ term, count }) => (
                <button key={term} onClick={() => picker.toggle('keyword', term, firstWith('keywords', term))} title={PICK_TIP} style={{ fontFamily: 'inherit', cursor: 'pointer', border: picker.picked('keyword', term) ? '1px solid #5A4FCF' : '1px solid transparent', fontSize: `${Math.min(10 + count * 3, 19)}px`, fontWeight: 700, padding: '4px 12px', borderRadius: '20px', background: `rgba(90,79,207,${Math.min(0.06 + count * 0.06, 0.3)})`, color: 'var(--link)' }}>
                  {picker.picked('keyword', term) ? '★ ' : ''}{term}{count > 1 && <sup style={{ fontSize: '9px', marginLeft: '2px' }}>×{count}</sup>}
                </button>
              ))}
            </div>
          </div>

          {allHooks.length > 0 && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
              <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--hot-pink)', marginBottom: '10px' }}>🪝 Hook templates worth stealing (structure, not content)</p>
              {allHooks.map((h, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                  <div style={{ flex: 1 }}><PickLine text={h.hook} kind="hook" watchId={h.id} picker={picker} accent="var(--hot-pink)" /></div>
                  <span style={{ fontSize: '10px', color: 'var(--text-subtle)', flexShrink: 0 }}>{h.handle}</span>
                </div>
              ))}
            </div>
          )}

          {allFormats.length > 0 && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
              <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#F2A65A', marginBottom: '10px' }}>🎬 Winning formats across the radar</p>
              {allFormats.map((f, i) => (
                <PickLine key={i} text={f} kind="format" watchId={firstWith('formats', f)} picker={picker} prefix="· " />
              ))}
            </div>
          )}

          <p style={{ fontSize: '11px', color: 'var(--text-subtle)', textAlign: 'center' }}>
            Click anything here or on a card to put it on Cap’s list. Only what you pick reaches the writers.
          </p>
        </div>
      )}

      {/* ── ACCOUNTS VIEW ── */}
      {view === 'accounts' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '12px' }}>
          {filtered.map(w => (
            <div key={w.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <p style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text)' }}>{w.handle}</p>
                    {w.followers ? <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 8px', borderRadius: '20px', background: 'rgba(61,170,124,0.12)', color: '#3DAA7C' }}>{fmtFollowers(w.followers)}</span> : null}
                  </div>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{w.platform} · {w.niche}</p>
                  <p style={{ fontSize: '9px', color: 'var(--text-subtle)', marginTop: '2px' }}>Last audited: {timeAgo(w.last_analyzed)}</p>
                </div>
                <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                  <a href={profileUrl(w)} target="_blank" rel="noopener noreferrer" title="Open account" style={{ padding: '5px', color: 'var(--purple)', display: 'flex' }}>
                    <ExternalLink size={13} />
                  </a>
                  <button onClick={() => remove(w.id)} title="Stop tracking" style={{ padding: '5px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)' }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {w.why_watching && <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>{w.why_watching}</p>}
              {w.engagement_note && <p style={{ fontSize: '11px', color: '#3DAA7C', padding: '6px 10px', background: 'rgba(61,170,124,0.07)', borderRadius: '7px' }}>📊 {w.engagement_note}</p>}

              {(w.top_hooks?.length ?? 0) > 0 && (
                <div>
                  <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', marginBottom: '4px' }}>Hook templates</p>
                  {w.top_hooks!.map((h, i) => <PickLine key={i} text={h} kind="hook" watchId={w.id} picker={picker} accent="var(--hot-pink)" />)}
                </div>
              )}

              {w.formats?.length > 0 && (
                <div>
                  <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', marginBottom: '4px' }}>Winning formats</p>
                  {w.formats.map((f, i) => <PickLine key={i} text={f} kind="format" watchId={w.id} picker={picker} prefix="· " />)}
                </div>
              )}

              {w.buzzwords?.length > 0 && (
                <div>
                  <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', marginBottom: '4px' }}>Buzzwords</p>
                  <Chips items={w.buzzwords} color="#E8448A" kind="buzzword" watchId={w.id} picker={picker} />
                </div>
              )}

              {w.keywords?.length > 0 && (
                <div>
                  <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', marginBottom: '4px' }}>Keywords</p>
                  <Chips items={w.keywords} color="#5A4FCF" kind="keyword" watchId={w.id} picker={picker} />
                </div>
              )}

              {w.notes && <p style={{ fontSize: '11px', color: 'var(--text-muted)', padding: '8px 10px', background: 'var(--bg)', borderRadius: '8px', lineHeight: 1.5 }}>{w.notes}</p>}

              {/* Follower update */}
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <input defaultValue={w.followers ?? ''} placeholder="Update followers"
                  onBlur={e => { if (e.target.value !== String(w.followers ?? '')) updateFollowers(w, e.target.value) }}
                  style={{ flex: 1, padding: '6px 10px', borderRadius: '7px', border: '1px solid var(--border)', fontSize: '11px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', outline: 'none' }} />
                <span style={{ fontSize: '9px', color: 'var(--text-subtle)' }}>followers</span>
              </div>

              {pasteFor === w.id ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={3} placeholder="Paste their recent captions/hooks here…" style={fld} />
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button onClick={() => reanalyze(w, pasteText)} disabled={analyzingId === w.id}
                      style={{ flex: 1, padding: '8px', borderRadius: '8px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                      Audit pasted content
                    </button>
                    <button onClick={() => { setPasteFor(null); setPasteText('') }} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', fontSize: '11px', cursor: 'pointer', color: 'var(--text-muted)' }}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setPasteFor(w.id)} disabled={analyzingId === w.id}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: 'var(--text-muted)', marginTop: 'auto' }}>
                  {analyzingId === w.id ? <><Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} /> Auditing…</> : <><Sparkles size={11} /> Re-audit with fresh content</>}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
