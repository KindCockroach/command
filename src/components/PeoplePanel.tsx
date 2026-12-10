'use client'
import { useState, useEffect, useCallback } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { Loader2, Plus, Search, X, ExternalLink, Save, ChevronDown } from 'lucide-react'
import GuestsPanel from './GuestsPanel'
import ResetPeoplePanel from './ResetPeoplePanel'
import { PICKED_KEY } from './CampaignsPanel'

// PEOPLE — RISE's CRM, replacing GoHighLevel. One list of everyone (signups,
// guests, persons of interest, customers) wearing LABELS, with filters + search.
// The deep podcast-guest workspace lives behind the "Guests" sub-view, unchanged.
type Label = 'free_customer' | 'paid_customer' | 'member_wellspring' | 'sub_podcast' | 'sub_btfh' | 'sub_joyful' | 'reset_attendee' | 'reset_pass' | 'guest' | 'poi' | 'invited'
type PEvent = { at: string; kind: 'signup' | 'download' | 'sent' | 'received' | 'note' | 'event' | 'skipped'; text: string; status?: string }
type Person = {
  key: string; name: string; email?: string; labels: Label[]; sources: string[]
  instagram?: string; website?: string; phone?: string; why?: string; notes?: string
  guest_id?: string; contact_id?: string; signup_note?: string; events?: PEvent[]; created_at: string
  lists?: ('joyful_media' | 'wfh')[]; consent_luma?: 'yes' | 'no' | 'unknown'; attendance_count?: number; unsubscribed?: boolean; bounced?: boolean
  product_history?: { product_id: string; name: string; how: 'signed_up' | 'downloaded' | 'registered' | 'attended' | 'bought'; at: string; ref?: string }[]
  tags?: string[]   // C2: her own tags
  resets?: { event_id: string; status: string; attended: boolean; paid?: string; edited_at?: string }[]
}

// One person on each Reset, fixable by hand: Luma's "joined" misses people who came without its link,
// and a payment can sit on the wrong Reset. Saves right away; a later Luma import never overwrites it.
function ResetRows({ person, onChanged }: { person: Person; onChanged: () => void }) {
  const rows = [...(person.resets ?? [])].sort((a, b) => a.event_id.localeCompare(b.event_id))
  const [edit, setEdit] = useState<Record<string, { status: string; attended: boolean; paid: string }>>(() => Object.fromEntries(rows.map(r => [r.event_id, { status: r.status === 'registered' ? 'registered' : 'invited', attended: r.attended, paid: r.paid && r.paid !== '$0.00' ? r.paid : '' }])))
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  if (!person.contact_id || !rows.length) return null
  const nice = (id: string) => { const d = id.replace(/^reset_/, ''); try { return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) } catch { return d } }
  const save = async (id: string) => {
    const e = edit[id]; setBusy(id); setMsg('')
    const r = await fetch('/api/people/luma', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact_id: person.contact_id, event_id: id, status: e.status, attended: e.attended, paid: e.paid }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setBusy(null)
    if (r?.error) { setMsg(r.error); return }
    setMsg(`Saved ${nice(id)}. A backup was saved first.`); onChanged(); window.dispatchEvent(new Event('rise-data-changed'))
  }
  const set = (id: string, patch: Partial<{ status: string; attended: boolean; paid: string }>) => setEdit(m => ({ ...m, [id]: { ...m[id], ...patch } }))
  return (
    <>
      <p style={{ ...label, margin: '18px 0 6px' }}>Resets</p>
      <p style={{ fontSize: '11.5px', color: 'var(--text-subtle)', margin: '0 0 8px' }}>Luma only counts someone as there if she joined through its link. Fix it here from what you know.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {rows.map(r => { const e = edit[r.event_id]; if (!e) return null; return (
          <div key={r.event_id} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '12.5px', color: 'var(--text)' }}>
            <b style={{ minWidth: '52px' }}>{nice(r.event_id)}</b>
            <select value={e.status} onChange={x => set(r.event_id, { status: x.target.value })} aria-label={`Status on ${nice(r.event_id)}`} style={{ ...input, width: 'auto', padding: '5px 8px' }}>
              <option value="registered">Registered</option>
              <option value="invited">Only invited</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={e.attended} onChange={x => set(r.event_id, { attended: x.target.checked, ...(x.target.checked ? { status: 'registered' } : {}) })} /> Came</label>
            <input value={e.paid} onChange={x => set(r.event_id, { paid: x.target.value })} placeholder="Paid (blank = no)" aria-label={`Paid for ${nice(r.event_id)}`} style={{ ...input, width: '120px', padding: '5px 8px' }} />
            <button type="button" onClick={() => save(r.event_id)} disabled={busy === r.event_id} style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '5px 11px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: 'transparent', color: 'var(--text)' }}>{busy === r.event_id ? '…' : 'Save'}</button>
            {r.edited_at && <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>fixed by you</span>}
          </div>
        ) })}
      </div>
      {msg && <p role="status" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text)', margin: '6px 0 0' }}>{msg}</p>}
    </>
  )
}

// C2: her own tags. Saved right away (no Save button needed); they become groups in Campaigns.
const postTag = (keys: string[], tag: string, on: boolean) => fetch('/api/people/tags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys, tag, on }) }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup.' }))
function TagChip({ t, active, onClick, onRemove }: { t: string; active?: boolean; onClick?: () => void; onRemove?: () => void }) {
  return (
    <span onClick={onClick} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', border: '1px dashed var(--border)', borderRadius: '999px', padding: '2px 9px', fontSize: '11px', fontWeight: 700, cursor: onClick ? 'pointer' : 'default', background: active ? 'var(--text)' : 'transparent', color: active ? 'var(--bg)' : 'var(--text)' }}>
      # {t}
      {onRemove && <button type="button" aria-label={`Remove tag ${t}`} onClick={e => { e.stopPropagation(); onRemove() }} style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, lineHeight: 1, fontSize: '13px' }}>×</button>}
    </span>
  )
}

const EVENT_ICON: Record<PEvent['kind'], string> = { signup: '✍️', download: '📥', sent: '📤', received: '📨', note: '📝', event: '🌙', skipped: '⏭️' }
const fmtDate = (iso: string) => { try { return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return '' } }

// THE JOURNEY — one step per person: the furthest she's reached. Each step is the next email you'd send her.
// Programs don't get their own filters; they show as small tags on the person.
type Stage = 'invited' | 'subscriber' | 'registered' | 'came' | 'came_back' | 'member'
const STAGES: { id: Stage; name: string; hint: string }[] = [
  { id: 'invited', name: 'Invited', hint: 'Got an invite but never signed up for anything. Not on a list, so invites only.' },
  { id: 'subscriber', name: 'Subscriber', hint: 'On a list, hasn’t registered for a program yet.' },
  { id: 'registered', name: 'Registered', hint: 'Signed up for a program but hasn’t come yet.' },
  { id: 'came', name: 'Came', hint: 'Came once.' },
  { id: 'came_back', name: 'Came back', hint: 'Came two or more times.' },
  { id: 'member', name: 'Member', hint: 'A member (The Wellspring or the Reset pass).' },
]
const timesCame = (p: Person) => {
  const seen = new Set<string>()
  for (const h of p.product_history ?? []) if (h.how === 'attended') seen.add(`${h.product_id}:${h.ref ?? h.at.slice(0, 10)}`)
  for (const r of p.resets ?? []) if (r.attended) seen.add(`reset:${r.event_id}`)
  return seen.size
}
function stageOf(p: Person): Stage | null {
  if (p.labels.includes('member_wellspring') || p.labels.includes('reset_pass')) return 'member'
  const came = timesCame(p)
  if (came >= 2) return 'came_back'
  if (came === 1) return 'came'
  if ((p.product_history ?? []).some(h => h.how === 'registered' || h.how === 'bought') || (p.resets ?? []).some(r => r.status === 'registered')) return 'registered'
  if (subscriptions(p).length) return 'subscriber'
  if (p.labels.includes('invited') || (p.resets ?? []).some(r => r.status === 'invited')) return 'invited'
  return null
}
// What she subscribed to: the lists, plus anything free she signed up for or downloaded.
function subscriptions(p: Person): string[] {
  const out: string[] = []
  if (p.lists?.includes('joyful_media') || p.labels.includes('sub_joyful') || p.labels.includes('sub_btfh')) out.push('Joyful Media')
  if (p.lists?.includes('wfh') || p.labels.includes('sub_podcast')) out.push('AI Mom Podcast')
  for (const h of p.product_history ?? []) if ((h.how === 'signed_up' || h.how === 'downloaded') && !out.includes(h.name)) out.push(h.name)
  return out
}
const isPaid = (p: Person) => p.labels.includes('paid_customer') || (p.product_history ?? []).some(h => h.how === 'bought') || (p.resets ?? []).some(r => !!r.paid && r.paid !== '$0.00')
// Each program once, at the furthest thing she did with it ("The Reset · came 2×").
function programTags(p: Person): string[] {
  const RANK = { signed_up: 1, downloaded: 2, registered: 3, bought: 3, attended: 4 } as const
  const WORD = { signed_up: 'signed up', downloaded: 'downloaded', registered: 'registered', bought: 'registered', attended: 'came' } as const
  const best = new Map<string, { name: string; how: keyof typeof RANK; times: number }>()
  const times = new Map<string, Set<string>>()
  for (const h of p.product_history ?? []) {
    if (h.how === 'signed_up' || h.how === 'downloaded') continue   // those show as subscriptions
    if (h.how === 'attended') { const t = times.get(h.product_id) ?? new Set(); t.add(h.ref ?? h.at.slice(0, 10)); times.set(h.product_id, t) }
    const b = best.get(h.product_id); if (!b || RANK[h.how] > RANK[b.how]) best.set(h.product_id, { name: h.name, how: h.how, times: 0 })
  }
  return [...best.entries()].map(([id, b]) => { const n = times.get(id)?.size ?? 0; return `${b.name} · ${WORD[b.how]}${b.how === 'attended' && n > 1 ? ` ${n}×` : ''}` })
}
const miniTag = { display: 'inline-block', border: '1px solid var(--border)', borderRadius: '999px', padding: '1px 8px', fontSize: '10.5px', fontWeight: 700, color: 'var(--text-subtle)', whiteSpace: 'nowrap' as const }
function TagLine({ p }: { p: Person }) {
  const subs = subscriptions(p), progs = programTags(p)
  const extra: string[] = []
  if (p.labels.includes('guest')) extra.push('Podcast guest')
  if (p.labels.includes('poi')) extra.push('Person of interest')
  const warn: string[] = []
  if (p.unsubscribed) warn.push('unsubscribed')
  if (p.bounced) warn.push('bounced')
  if (!subs.length && !progs.length && !extra.length && !warn.length) return null
  return (
    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
      {subs.map(t => <span key={'s' + t} style={miniTag}>✉︎ {t}</span>)}
      {progs.map(t => <span key={'p' + t} style={miniTag}>{t}</span>)}
      {extra.map(t => <span key={'x' + t} style={miniTag}>{t}</span>)}
      {warn.map(t => <span key={'w' + t} style={{ ...miniTag, color: '#b23b3b', borderColor: '#b23b3b' }}>{t}</span>)}
    </div>
  )
}

// A person's history timeline — what they signed up for, downloaded, and what we sent.
function Timeline({ events }: { events?: PEvent[] }) {
  if (!events || events.length === 0) return <p style={{ fontSize: '12px', color: 'var(--text-subtle)', margin: '2px 0 0' }}>No history yet.</p>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {events.map((e, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: '8px', fontSize: '12.5px' }}>
          <span style={{ flexShrink: 0 }}>{EVENT_ICON[e.kind]}</span>
          <span style={{ flex: 1, color: 'var(--text)' }}>{e.text}{e.status === 'failed' && <span style={{ color: '#b23b3b', fontWeight: 700 }}> · failed</span>}{e.status === 'drafted' && <span style={{ color: 'var(--text-subtle)' }}> · draft</span>}</span>
          <span style={{ flexShrink: 0, color: 'var(--text-subtle)', fontSize: '11px' }}>{fmtDate(e.at)}</span>
        </div>
      ))}
    </div>
  )
}

const LABEL_TEXT: Record<Label, string> = {
  free_customer: 'Free Customer', paid_customer: 'Paid Customer',
  member_wellspring: 'Member · Wellspring',
  sub_podcast: 'Subscriber · AI Mom Podcast', sub_btfh: 'Subscriber · Joyful Media', sub_joyful: 'Subscriber · Joyful Media',
  reset_attendee: 'Reset · attended', reset_pass: 'Reset pass ($44/mo)',
  guest: 'Guest', poi: 'Person of Interest', invited: 'Invited',
}
const LABEL_COLOR: Record<Label, string> = {
  free_customer: '#3DAA7C', paid_customer: '#D97706', member_wellspring: '#8B5CF6', sub_podcast: '#5A4FCF', sub_btfh: '#C2693F', sub_joyful: '#E2508A', reset_attendee: '#7C3AED', reset_pass: '#B45309', guest: '#2D6E3E', poi: '#6B7280', invited: '#2563EB',
}
// Be There For Her is merged into Joyful Media (12-09), so its old label isn't offered any more.
const ALL_LABELS = (Object.keys(LABEL_TEXT) as Label[]).filter(l => l !== 'sub_btfh')

const label = { fontSize: '10.5px', fontWeight: 800, textTransform: 'uppercase' as const, letterSpacing: '0.05em', color: 'var(--text-subtle)' }
const input = { width: '100%', border: '1px solid var(--border)', borderRadius: '9px', padding: '8px 11px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' as const }

function Chip({ l, active, onClick }: { l: Label; active?: boolean; onClick?: () => void }) {
  const c = LABEL_COLOR[l] ?? '#6B7280'
  const style = {
    border: `1px solid ${c}`, color: active ? '#fff' : c, background: active ? c : 'transparent',
    borderRadius: '999px', padding: '4px 11px', fontSize: '11.5px', fontWeight: 700, cursor: onClick ? 'pointer' : 'default', fontFamily: 'inherit',
  }
  // Inside a row button a chip is plain text: a button can't hold another button.
  if (!onClick) return <span style={{ ...style, display: 'inline-block' }}>{LABEL_TEXT[l] ?? l}</span>
  return <button onClick={onClick} style={style}>{LABEL_TEXT[l] ?? l}</button>
}

export default function PeoplePanel() {
  // Daily Command's "Open guest admin" lands here → jump straight to the guest workspace
  // (GuestsPanel itself consumes the guests-mode flag for admin, so we only peek).
  const [mode, setMode] = useState<'people' | 'guests' | 'reset'>(() => {
    try { if (typeof window !== 'undefined' && sessionStorage.getItem('guests-mode') === 'admin') return 'guests' } catch { /* ignore */ }
    return 'people'
  })
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState<Stage | 'all' | 'none'>('all')
  const [subFilter, setSubFilter] = useState<string | null>(null)
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [bulkTag, setBulkTag] = useState('')
  const [tagMsg, setTagMsg] = useState('')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [adding, setAdding] = useState(false)
  // Pick people to email: checked emails go to Campaigns' composer, already checked there.
  const [sel, setSel] = useState<Set<string>>(new Set())
  const mail = (p: Person) => (p.email && !p.unsubscribed ? p.email.trim().toLowerCase() : '')
  const toggleSel = (e: string) => setSel(s => { const n = new Set(s); n.has(e) ? n.delete(e) : n.add(e); return n })
  const emailSelected = () => {
    try { sessionStorage.setItem(PICKED_KEY, JSON.stringify([...sel])) } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view: 'campaigns/campaigns' } }))
  }
  const toggleExp = (k: string) => setExpanded(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })

  const load = useCallback(async () => {
    setLoading(true)
    const d = await fetch('/api/people').then(r => r.json()).catch(() => ({ people: [] }))
    setPeople(d.people || []); setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])
  useDataChanged(load)

  const stageCount = (s: Stage | 'none') => people.filter(p => (stageOf(p) ?? 'none') === s).length
  const inStage = (p: Person) => stage === 'all' || (stageOf(p) ?? 'none') === stage
  const subNames = stage === 'subscriber' ? [...new Set(people.filter(inStage).flatMap(subscriptions))] : []
  const pickStage = (s: Stage | 'all' | 'none') => { setStage(s); setSubFilter(null) }
  const shown = people.filter(p => {
    if (!inStage(p)) return false
    if (subFilter && !subscriptions(p).includes(subFilter)) return false
    if (tagFilter && !(p.tags ?? []).includes(tagFilter)) return false
    if (q.trim()) { const s = q.toLowerCase(); return (p.name + ' ' + (p.email || '') + ' ' + (p.instagram || '')).toLowerCase().includes(s) }
    return true
  })
  const open = people.find(p => p.key === openKey) || null
  const tagNames = [...new Set(people.flatMap(p => p.tags ?? []))].sort((a, b) => a.localeCompare(b))
  const tagSelected = async () => {
    const t = bulkTag.trim(); if (!t || !sel.size) return
    const r = await postTag([...sel].map(e => `e:${e}`), t, true)
    if (r?.error) { setTagMsg(r.error); return }
    setTagMsg(`Tagged ${r.changed} ${r.changed === 1 ? 'person' : 'people'} #${r.tag}. It’s a group in Campaigns now.`); setBulkTag('')
    load(); window.dispatchEvent(new Event('rise-data-changed'))
  }

  return (
    <div style={{ padding: '4px 2px' }}>
      {/* Header + sub-view toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: 'var(--text)' }}>People</h2>
        <div style={{ display: 'flex', gap: '4px', background: 'var(--bg-subtle, rgba(0,0,0,0.04))', padding: '3px', borderRadius: '10px' }}>
          {(['people', 'reset', 'guests'] as const).map(m => (
            <button key={m} onClick={() => setMode(m)} style={{
              border: 0, borderRadius: '8px', padding: '6px 14px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
              background: mode === m ? 'var(--accent, #5A4FCF)' : 'transparent', color: mode === m ? '#fff' : 'var(--text-subtle)',
            }}>{m === 'people' ? 'All people' : m === 'reset' ? 'Reset · Luma import' : 'Guest workspace'}</button>
          ))}
        </div>
        {mode === 'people' && <span style={{ ...label, marginLeft: 'auto' }}>{people.length} contacts</span>}
      </div>

      {mode === 'guests' ? <GuestsPanel /> : mode === 'reset' ? <ResetPeoplePanel onImported={load} part="people" /> : (
        <>
          {/* Search + add */}
          <div style={{ display: 'flex', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }} />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, handle…" style={{ ...input, paddingLeft: '30px' }} />
            </div>
            <button onClick={() => setAdding(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px', border: 0, borderRadius: '9px', padding: '8px 14px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: 'var(--accent, #5A4FCF)', color: '#fff' }}>
              <Plus size={14} /> Add person
            </button>
          </div>

          {/* The journey, in order. One step per person. */}
          <div role="tablist" aria-label="Customer journey" style={{ display: 'flex', alignItems: 'center', gap: '2px', flexWrap: 'wrap', marginBottom: '6px' }}>
            {([['all', 'Everyone', people.length, 'Everyone in People.'] as const, ...STAGES.map(st => [st.id, st.name, stageCount(st.id), st.hint] as const)]).map(([id, name, n, hint], i) => (
              <span key={id} style={{ display: 'inline-flex', alignItems: 'center' }}>
                {i > 1 && <span aria-hidden style={{ color: 'var(--text-subtle)', fontSize: '12px', padding: '0 1px' }}>›</span>}
                <button role="tab" aria-selected={stage === id} title={hint} onClick={() => pickStage(id)} style={{ border: 0, borderRadius: '8px', padding: '6px 11px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                  background: stage === id ? 'var(--accent, #5A4FCF)' : 'transparent', color: stage === id ? '#fff' : n ? 'var(--text)' : 'var(--text-subtle)', marginRight: i === 0 ? '8px' : 0 }}>
                  {name} <span style={{ opacity: 0.7, fontWeight: 800 }}>{n}</span>
                </button>
              </span>
            ))}
            {stageCount('none') > 0 && <button role="tab" aria-selected={stage === 'none'} title="Not on the journey yet: guests, people of interest, anyone added by hand with nothing else." onClick={() => pickStage('none')} style={{ border: 0, borderRadius: '8px', padding: '6px 11px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', marginLeft: '8px', background: stage === 'none' ? 'var(--accent, #5A4FCF)' : 'transparent', color: stage === 'none' ? '#fff' : 'var(--text-subtle)' }}>Not on it yet <span style={{ opacity: 0.7, fontWeight: 800 }}>{stageCount('none')}</span></button>}
          </div>
          {stage !== 'all' && <p style={{ fontSize: '11.5px', color: 'var(--text-subtle)', margin: '0 0 8px' }}>{stage === 'none' ? 'Not on the journey yet: guests, people of interest, anyone added by hand with nothing else.' : STAGES.find(x => x.id === stage)?.hint}</p>}

          {/* Inside Subscriber: what they subscribed to. */}
          {subNames.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
              <span style={label}>Subscribed to</span>
              {subNames.map(t => { const on = subFilter === t; const n = people.filter(p => inStage(p) && subscriptions(p).includes(t)).length; return (
                <button key={t} onClick={() => setSubFilter(on ? null : t)} style={{ border: '1px solid var(--border)', borderRadius: '999px', padding: '3px 10px', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: on ? 'var(--text)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text)' }}>✉︎ {t} <span style={{ opacity: 0.7 }}>{n}</span></button>
              ) })}
            </div>
          )}

          {/* Her own tags: groups she makes. */}
          {tagNames.length > 0 && (
            <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '16px' }}>
              <span style={label}>Your tags</span>
              {tagNames.map(t => <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><TagChip t={t} active={tagFilter === t} onClick={() => setTagFilter(f => f === t ? null : t)} /><span style={{ fontSize: '10.5px', color: 'var(--text-subtle)', fontWeight: 700 }}>{people.filter(p => (p.tags ?? []).includes(t)).length}</span></span>)}
              {tagFilter && <button onClick={() => setTagFilter(null)} style={{ border: 0, background: 'transparent', color: 'var(--text-subtle)', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>clear</button>}
            </div>
          )}

          {!loading && shown.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '12.5px' }}>
              <button onClick={() => setSel(new Set([...sel, ...shown.map(mail).filter(Boolean)]))} style={{ border: 0, background: 'transparent', color: 'var(--link)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px', padding: 0 }}>Check everyone shown</button>
              {sel.size > 0 && <>
                <strong style={{ color: 'var(--text)' }}>{sel.size} checked</strong>
                <button onClick={() => setSel(new Set())} style={{ border: 0, background: 'transparent', color: 'var(--link)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px', padding: 0 }}>Uncheck all</button>
                <span style={{ display: 'inline-flex', gap: '5px', alignItems: 'center', marginLeft: 'auto' }}>
                  <input value={bulkTag} onChange={e => setBulkTag(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') tagSelected() }} placeholder="Tag these…" list="rise-tag-names" aria-label="Tag the checked people" style={{ ...input, width: '140px', padding: '6px 9px' }} />
                  <button onClick={tagSelected} disabled={!bulkTag.trim()} style={{ border: '1px solid var(--border)', borderRadius: '9px', padding: '6px 11px', fontSize: '12.5px', fontWeight: 800, cursor: bulkTag.trim() ? 'pointer' : 'not-allowed', fontFamily: 'inherit', background: 'transparent', color: 'var(--text)', opacity: bulkTag.trim() ? 1 : 0.5 }}># Tag {sel.size}</button>
                </span>
                <button onClick={emailSelected} style={{ border: 0, borderRadius: '9px', padding: '7px 14px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: 'var(--act, var(--accent, #5A4FCF))', color: 'var(--on-act, #fff)' }}>✉️ Email these {sel.size}</button>
              </>}
            </div>
          )}

          {tagMsg && <p role="status" style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text)', margin: '0 0 10px' }}>{tagMsg}</p>}
          <datalist id="rise-tag-names">{tagNames.map(t => <option key={t} value={t} />)}</datalist>
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="spin" style={{ color: 'var(--text-subtle)' }} /></div>
          ) : shown.length === 0 ? (
            <p style={{ color: 'var(--text-subtle)', fontSize: '13px', textAlign: 'center', padding: '30px' }}>No one matches yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {shown.map(p => {
                const isOpen = expanded.has(p.key)
                const n = p.events?.length || 0
                return (
                  <div key={p.key} style={{ border: '1px solid var(--border)', borderRadius: '12px', background: 'var(--bg)', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      <span style={{ display: 'flex', alignItems: 'center', paddingLeft: '12px' }}>
                        {mail(p)
                          ? <input type="checkbox" aria-label={`Pick ${p.name || p.email} to email`} checked={sel.has(mail(p))} onChange={() => toggleSel(mail(p))} style={{ width: '16px', height: '16px', cursor: 'pointer' }} />
                          : <span title={p.unsubscribed ? 'Unsubscribed' : 'No email'} style={{ width: '16px' }} />}
                      </span>
                      <button onClick={() => setOpenKey(p.key)} style={{
                        display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'left', flex: 1, minWidth: 0, cursor: 'pointer', fontFamily: 'inherit',
                        border: 0, padding: '11px 14px', background: 'transparent', color: 'var(--text)',
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '14px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || p.email || 'Unnamed'}{isPaid(p) && <span title="Paid" style={{ marginLeft: '6px' }}>💲</span>}</div>
                          {p.email && <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)' }}>{p.email}</div>}
                          <TagLine p={p} />
                        </div>
                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', maxWidth: '45%' }}>
                          {stage === 'all' && (() => { const st = stageOf(p); return st ? <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--accent, #5A4FCF)' }}>{STAGES.find(x => x.id === st)?.name}</span> : null })()}
                          {(p.tags ?? []).map(t => <TagChip key={t} t={t} />)}
                        </div>
                      </button>
                      <button onClick={() => toggleExp(p.key)} title="History" style={{
                        display: 'flex', alignItems: 'center', gap: '4px', border: 0, borderLeft: '1px solid var(--border)', background: 'transparent',
                        padding: '0 12px', alignSelf: 'stretch', cursor: 'pointer', color: 'var(--text-subtle)', fontFamily: 'inherit', fontSize: '11px', fontWeight: 700,
                      }}>
                        {n > 0 && <span>{n}</span>}
                        <ChevronDown size={15} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' }} />
                      </button>
                    </div>
                    {isOpen && <div style={{ padding: '4px 14px 13px', borderTop: '1px solid var(--border)' }}><Timeline events={p.events} /></div>}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {open && <PersonDrawer person={open} onTagged={load} onClose={() => setOpenKey(null)} onSaved={() => { setOpenKey(null); load() }} onGuest={() => { setOpenKey(null); setMode('guests') }} />}
      {adding && <AddPerson onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load() }} />}
      <style>{`.spin{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

// Right-side drawer: see + edit a person. Labels are toggles; why/notes free text.
function PersonDrawer({ person, onClose, onSaved, onGuest, onTagged }: { person: Person; onClose: () => void; onSaved: () => void; onGuest: () => void; onTagged: () => void }) {
  const [labels, setLabels] = useState<Label[]>(person.labels)
  const [newTag, setNewTag] = useState('')
  const [tagErr, setTagErr] = useState('')
  const tag = async (t: string, on: boolean) => {
    if (!t.trim()) return
    const r = await postTag([person.key], t, on)
    if (r?.error) { setTagErr(r.error); return }
    setTagErr(''); setNewTag(''); onTagged(); window.dispatchEvent(new Event('rise-data-changed'))
  }
  const [why, setWhy] = useState(person.why || '')
  const [notes, setNotes] = useState(person.notes || '')
  const [busy, setBusy] = useState(false)
  const toggle = (l: Label) => setLabels(ls => ls.includes(l) ? ls.filter(x => x !== l) : [...ls, l])

  const save = async () => {
    setBusy(true)
    // Enriching a signup/guest with no CRM record yet creates one; otherwise patches it.
    if (person.contact_id) {
      await fetch('/api/people', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: person.contact_id, labels, why, notes }) })
    } else {
      await fetch('/api/people', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: person.name, email: person.email, labels, why, notes }) })
    }
    setBusy(false); onSaved()
  }

  return (
    <Overlay onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
        <div>
          <h3 style={{ margin: '0 0 2px', fontSize: '18px', fontWeight: 800, color: 'var(--text)' }}>{person.name || person.email || 'Unnamed'}</h3>
          {person.email && <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>{person.email}</div>}
        </div>
        <button onClick={onClose} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)' }}><X size={18} /></button>
      </div>

      {(person.instagram || person.website) && (
        <div style={{ display: 'flex', gap: '12px', marginTop: '10px', fontSize: '12.5px' }}>
          {person.instagram && <a href={person.instagram.startsWith('http') ? person.instagram : `https://instagram.com/${person.instagram.replace(/^@/, '')}`} target="_blank" rel="noreferrer" style={{ color: 'var(--accent, #5A4FCF)' }}>{person.instagram} ↗</a>}
          {person.website && <a href={person.website.startsWith('http') ? person.website : `https://${person.website}`} target="_blank" rel="noreferrer" style={{ color: 'var(--accent, #5A4FCF)' }}>website ↗</a>}
        </div>
      )}

      {person.guest_id && (
        <button onClick={onGuest} style={{ display: 'flex', alignItems: 'center', gap: '7px', marginTop: '12px', border: `1px solid ${LABEL_COLOR.guest}`, color: LABEL_COLOR.guest, background: 'transparent', borderRadius: '9px', padding: '8px 12px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          <ExternalLink size={13} /> Open in Guest workspace
        </button>
      )}

      <p style={{ ...label, margin: '18px 0 8px' }}>Labels</p>
      <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>{ALL_LABELS.map(l => <Chip key={l} l={l} active={labels.includes(l)} onClick={() => toggle(l)} />)}</div>

      <p style={{ ...label, margin: '18px 0 8px' }}>Your tags</p>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
        {(person.tags ?? []).map(t => <TagChip key={t} t={t} onRemove={() => tag(t, false)} />)}
        <input value={newTag} onChange={e => setNewTag(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') tag(newTag, true) }} list="rise-tag-names" placeholder="Add a tag, press Enter" aria-label="Add a tag" style={{ ...input, width: '180px', padding: '6px 9px' }} />
      </div>
      {tagErr && <p style={{ color: '#b23b3b', fontSize: '12px', margin: '6px 0 0' }}>{tagErr}</p>}
      <p style={{ fontSize: '11.5px', color: 'var(--text-subtle)', margin: '6px 0 0' }}>Tags save right away and show up as groups in Campaigns.</p>

      <ResetRows key={(person.resets ?? []).map(r => r.event_id + (r.edited_at ?? '')).join('|')} person={person} onChanged={onTagged} />

      <p style={{ ...label, margin: '18px 0 8px' }}>History — downloaded, signed up, sent</p>
      <Timeline events={person.events} />

      <p style={{ ...label, margin: '16px 0 6px' }}>Why they matter</p>
      <textarea value={why} onChange={e => setWhy(e.target.value)} rows={2} style={{ ...input, resize: 'vertical' }} placeholder="Why we follow them / why they matter…" />
      <p style={{ ...label, margin: '14px 0 6px' }}>Notes</p>
      <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} style={{ ...input, resize: 'vertical' }} />

      <button onClick={save} disabled={busy} style={{ display: 'flex', alignItems: 'center', gap: '7px', marginTop: '16px', border: 0, borderRadius: '9px', padding: '10px 16px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: 'var(--accent, #5A4FCF)', color: '#fff', opacity: busy ? 0.6 : 1 }}>
        {busy ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save
      </button>
    </Overlay>
  )
}

function AddPerson({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: '', email: '', instagram: '', website: '', why: '' })
  const [labels, setLabels] = useState<Label[]>(['poi'])
  const [busy, setBusy] = useState(false)
  const toggle = (l: Label) => setLabels(ls => ls.includes(l) ? ls.filter(x => x !== l) : [...ls, l])
  const save = async () => {
    if (!f.name && !f.email) return
    setBusy(true)
    await fetch('/api/people', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, labels }) })
    setBusy(false); onSaved()
  }
  return (
    <Overlay onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text)' }}>Add person</h3>
        <button onClick={onClose} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)' }}><X size={18} /></button>
      </div>
      <p style={{ ...label, margin: '16px 0 6px' }}>Name</p>
      <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} style={input} />
      <p style={{ ...label, margin: '12px 0 6px' }}>Email</p>
      <input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} style={input} />
      <div style={{ display: 'flex', gap: '10px' }}>
        <div style={{ flex: 1 }}><p style={{ ...label, margin: '12px 0 6px' }}>Instagram</p><input value={f.instagram} onChange={e => setF({ ...f, instagram: e.target.value })} style={input} /></div>
        <div style={{ flex: 1 }}><p style={{ ...label, margin: '12px 0 6px' }}>Website</p><input value={f.website} onChange={e => setF({ ...f, website: e.target.value })} style={input} /></div>
      </div>
      <p style={{ ...label, margin: '12px 0 6px' }}>Why they matter</p>
      <textarea value={f.why} onChange={e => setF({ ...f, why: e.target.value })} rows={2} style={{ ...input, resize: 'vertical' }} placeholder="e.g. philosopher I follow to stay informed on AI + ethics" />
      <p style={{ ...label, margin: '16px 0 8px' }}>Labels</p>
      <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>{ALL_LABELS.map(l => <Chip key={l} l={l} active={labels.includes(l)} onClick={() => toggle(l)} />)}</div>
      <button onClick={save} disabled={busy || (!f.name && !f.email)} style={{ display: 'flex', alignItems: 'center', gap: '7px', marginTop: '18px', border: 0, borderRadius: '9px', padding: '10px 16px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: 'var(--accent, #5A4FCF)', color: '#fff', opacity: (busy || (!f.name && !f.email)) ? 0.6 : 1 }}>
        {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} Add
      </button>
    </Overlay>
  )
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(10,8,20,0.45)', zIndex: 60, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={e => e.stopPropagation()} style={{ width: 'min(440px, 92vw)', height: '100%', overflowY: 'auto', background: 'var(--bg, #fff)', borderLeft: '1px solid var(--border)', padding: '22px 22px 40px', boxShadow: '-20px 0 60px -30px rgba(0,0,0,0.5)' }}>
        {children}
      </div>
    </div>
  )
}
