'use client'
import ResetPeoplePanel from './ResetPeoplePanel'
import AutomationsPanel from './AutomationsPanel'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Loader2, X, Save, Plus, Trash2, ExternalLink, Sparkles, Send, Eye, ChevronDown } from 'lucide-react'
import EmailResults from './EmailResults'   // Phase 8 · C4

// CAMPAIGNS — compose-first. The tab opens as the composer itself: pick what you're
// sending → Cap drafts → pick who gets it → send. Mission / fit / links / cadence are
// reference that lives in a quiet "details" panel, not in the way of the one job.
type Brand = 'btfh' | 'wfh' | 'joyful'
type Link = { label: string; url: string }
type Product = {
  id: string; name: string; brand: Brand; kind: string; status: 'live' | 'soon' | 'deferred' | 'paused'; price?: string; branch_id: 'joyful_media' | 'wfh'
  mission: string; fits: string; links: Link[]; cadence_days: number
  last_sent: string | null; days_since: number | null; overdue: boolean
}
type Person = { key?: string; name?: string; email?: string; labels: string[]; unsubscribed?: boolean; resets?: { event_id: string; status: string; attended: boolean }[] }
type ResetEv = { id: string; name: string; date: string }
const lc = (e?: string) => (e || '').trim().toLowerCase()
// People → "Email selected" hands its picks over through sessionStorage, then opens Campaigns.
export const PICKED_KEY = 'rise-email-picked'
type Draft = { subject: string; preview?: string; body: string; cta_label?: string; cta_url?: string; send_offset_days?: number }

const BRAND_TEXT: Record<Brand, string> = { btfh: 'Be There For Her', wfh: 'AI Works For Her', joyful: 'Joyful Media' }
const BRAND_COLOR: Record<Brand, string> = { btfh: '#C2693F', wfh: '#5A4FCF', joyful: '#E2508A' }
const BRAND_EMOJI: Record<Brand, string> = { btfh: '🌙', wfh: '🎈', joyful: '🎙' }
const KIND_TEXT: Record<string, string> = { free_download: 'Free download', paid_download: 'Paid download', live: 'Live session', membership: 'Membership', podcast: 'Podcast', service: 'Service', guest_track: 'Comms track', newsletter: 'Newsletter' }
const ORDER: Brand[] = ['btfh', 'wfh', 'joyful']   // brand houses, still used by the Add-campaign form
// Two branches, Joyful Media first (it is the primary business). The podcast lives under WFH.
const BRANCHES: { id: 'joyful_media' | 'wfh'; name: string; emoji: string; color: string; note: string }[] = [
  { id: 'joyful_media', name: 'Joyful Media', emoji: '🌙', color: '#C2693F', note: 'Mindfulness · primary' },
  { id: 'wfh', name: 'WFH (Works For Her)', emoji: '🎙', color: 'var(--link)', note: 'AI · podcast only for now, marketing paused' },
]
const STATUS_BADGE: Record<string, string> = { soon: 'SOON', deferred: 'DEFERRED', paused: 'PAUSED' }
// Phase 8 · C1: the groups come from the data (/api/groups): the umbrella lists, one per product, then labels.
type Group = { id: string; kind: 'list' | 'product' | 'smart' | 'tag' | 'label'; name: string; branch: 'joyful_media' | 'wfh' | null; count: number; emails: string[]; detail?: string }
type Backfill = { add: number; people: number; by_product?: { product_id: string; name: string; how: Record<string, number> }[]; sample?: { who: string; product: string; how: string; source: string }[] }
const GROUP_ROWS: { kind: Group['kind']; text: string }[] = [{ kind: 'list', text: 'Lists' }, { kind: 'product', text: 'Products' }, { kind: 'smart', text: 'Smart' }, { kind: 'tag', text: 'Your tags' }, { kind: 'label', text: 'Labels' }]

const stepLbl = { fontSize: '11px', fontWeight: 800 as const, textTransform: 'uppercase' as const, letterSpacing: '0.06em', color: 'var(--text-subtle)' }
const miniLbl = { fontSize: '10.5px', fontWeight: 800 as const, textTransform: 'uppercase' as const, letterSpacing: '0.05em', color: 'var(--text-subtle)' }
const input = { width: '100%', border: '1px solid var(--border)', borderRadius: '9px', padding: '9px 11px', fontSize: '13px', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' as const }

function cadenceText(p: Product): { text: string; color: string } {
  if (p.cadence_days === 0) return { text: 'no cadence', color: 'var(--text-subtle)' }
  if (p.overdue) return { text: p.days_since === null ? 'never reached out' : `${p.days_since}d — reach out`, color: 'var(--gold)' }
  return { text: p.days_since === 0 ? 'reached today' : `reached ${p.days_since}d ago`, color: '#15803D' }
}

export default function CampaignsPanel() {
  const [resetOpen, setResetOpen] = useState(() => { try { return localStorage.getItem('rise-campaigns-reset-open') !== '0' } catch { return true } })
  useEffect(() => { try { localStorage.setItem('rise-campaigns-reset-open', resetOpen ? '1' : '0') } catch { /* private mode */ } }, [resetOpen])
  const [products, setProducts] = useState<Product[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showDetails, setShowDetails] = useState(false)
  const [showOverdue, setShowOverdue] = useState(false)
  const [adding, setAdding] = useState(false)

  // composer state
  const [goal, setGoal] = useState('')
  const [count, setCount] = useState(1)
  const [labels, setLabels] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [feedback, setFeedback] = useState('')
  const [preview, setPreview] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState<false | 'draft' | 'send'>(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState('')
  // Who actually gets it: the checked emails. Starts as everyone in the chosen groups;
  // Mandi unchecks anyone. The send button and the server only ever use this list.
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [fromPeople, setFromPeople] = useState(0)
  const [events, setEvents] = useState<ResetEv[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [backfill, setBackfill] = useState<Backfill | null>(null)
  const [bfOpen, setBfOpen] = useState(false)
  const [bfBusy, setBfBusy] = useState(false)
  const [bfMsg, setBfMsg] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    const [c, pp, rs, gr] = await Promise.all([
      fetch('/api/campaigns').then(r => r.json()).catch(() => ({ products: [] })),
      fetch('/api/people').then(r => r.json()).catch(() => ({ people: [] })),
      fetch('/api/reset-sequence').then(r => r.json()).catch(() => ({ events: [] })),
      fetch('/api/groups').then(r => r.json()).catch(() => ({ groups: [] })),
    ])
    setProducts(c.products || []); setPeople(pp.people || []); setEvents(rs.events || []); setGroups(gr.groups || []); setBackfill(gr.backfill ?? null); setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { const on = () => { load() }; window.addEventListener('rise-data-changed', on); return () => window.removeEventListener('rise-data-changed', on) }, [load])

  const openBackfill = async () => {
    setBfOpen(o => !o); setBfMsg('')
    if (backfill?.by_product) return
    const r = await fetch('/api/groups?backfill=preview').then(x => x.json()).catch(() => null)
    if (r?.preview) setBackfill(r.preview)
  }
  const writeBackfill = async () => {
    setBfBusy(true); setBfMsg('')
    const r = await fetch('/api/groups', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'backfill' }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setBfBusy(false)
    if (r?.error) { setBfMsg(r.error); return }
    setBfMsg(`Done: ${r.applied.people} people are now in their product groups (pick a product below, then “Who gets it”). Nothing was sent. A backup was saved first.`); setBfOpen(false)
    window.dispatchEvent(new Event('rise-data-changed'))
  }

  const selected = products.find(p => p.id === selectedId) || null
  const color = selected ? BRAND_COLOR[selected.brand] : '#5A4FCF'
  const overdue = products.filter(p => p.overdue)

  // Live headcount: everyone in ANY of the chosen groups (OR). `labels` holds group ids.
  const unionOf = useCallback((ids: string[]) => new Set(groups.filter(g => ids.includes(g.id)).flatMap(g => g.emails)), [groups])
  const group = useMemo(() => { const u = unionOf(labels); return people.filter(p => p.email && (labels.length ? u.has(lc(p.email)) : true)) }, [people, labels, unionOf])
  // Branch rule: never cross-promote. Only this product's branch + groups tied to no branch.
  const branchOf = selected?.branch_id ?? null
  const visibleGroups = useMemo(() => groups.filter(g => !branchOf || !g.branch || g.branch === branchOf), [groups, branchOf])
  const hiddenGroups = groups.length - visibleGroups.length
  const eligible = useMemo(() => group.filter(p => !p.unsubscribed), [group])
  const optedOut = group.length - eligible.length
  // Picked people outside the current groups (e.g. handed over from People) stay listed too.
  const shown = useMemo(() => {
    const inGroup = new Set(eligible.map(p => lc(p.email)))
    const extra = people.filter(p => p.email && !p.unsubscribed && picked.has(lc(p.email)) && !inGroup.has(lc(p.email)))
    return [...extra, ...eligible].sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))
  }, [eligible, people, picked])
  const audienceCount = useMemo(() => shown.filter(p => picked.has(lc(p.email))).length, [shown, picked])

  // Handed over from People: check exactly those people.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PICKED_KEY)
      if (!raw) return
      sessionStorage.removeItem(PICKED_KEY)
      const list = (JSON.parse(raw) as string[]).map(lc).filter(Boolean)
      if (list.length) { setPicked(new Set(list)); setFromPeople(list.length) }
    } catch { /* nothing handed over */ }
  }, [])

  const lastReset = useMemo(() => {
    const today = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
    return [...events].filter(e => e.date < today).sort((a, b) => b.date.localeCompare(a.date))[0] || null
  }, [events])
  const resetPick = (kind: 'came' | 'no_show' | 'not_registered') => {
    if (!lastReset) return
    const hit = (p: Person) => {
      const r = (p.resets || []).find(x => x.event_id === lastReset.id)
      if (kind === 'came') return !!r?.attended
      if (kind === 'no_show') return !!r && r.status === 'registered' && !r.attended
      return !r || (r.status !== 'registered' && !r.attended)
    }
    setPicked(new Set(shown.filter(hit).map(p => lc(p.email))))
  }

  const pick = (id: string) => {
    // A new product may sit in the other branch: drop any group it can't use.
    const br = products.find(p => p.id === id)?.branch_id
    if (br) setLabels(ls => ls.filter(g => { const gg = groups.find(x => x.id === g); return !gg?.branch || gg.branch === br }))
    setSelectedId(id); setDrafts([]); setErr(''); setResult(''); setShowDetails(false); setFeedback('')
  }
  const toggleLabel = (id: string) => {
    const next = labels.includes(id) ? labels.filter(x => x !== id) : [...labels, id]
    setLabels(next); setFromPeople(0)
    const u = unionOf(next)
    setPicked(new Set(people.filter(p => p.email && !p.unsubscribed && (next.length ? u.has(lc(p.email)) : true)).map(p => lc(p.email))))
  }
  const togglePerson = (e: string) => setPicked(s => { const n = new Set(s); n.has(e) ? n.delete(e) : n.add(e); return n })
  const setDraft = (i: number, patch: Partial<Draft>) => setDrafts(ds => ds.map((x, j) => j === i ? { ...x, ...patch } : x))

  const draft = async (revise = false) => {
    if (!selected) return
    setBusy('draft'); setErr(''); setResult('')
    const d = await fetch('/api/campaigns/compose', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: selected.id, goal, audience_groups: labels, count, feedback: revise ? feedback : '', previous: revise ? JSON.stringify(drafts) : '' }),
    }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setBusy(false)
    if (d.error) { setErr(d.error); return }
    setDrafts(d.emails || []); setFeedback('')
  }

  const send = async (dft: Draft) => {
    if (!selected) return
    const to = shown.filter(p => picked.has(lc(p.email)))
    if (!to.length) { setErr('Nobody is checked. Check who gets it in step 3.'); return }
    const names = to.map(p => p.name || p.email).slice(0, 12).join(', ') + (to.length > 12 ? `, +${to.length - 12} more` : '')
    if (!confirm(`Send "${dft.subject}" to these ${to.length} ${to.length === 1 ? 'person' : 'people'} now?\n\n${names}`)) return
    setBusy('send'); setErr('')
    const d = await fetch('/api/campaigns/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: selected.id, subject: dft.subject, preview: dft.preview, body: dft.body, cta_label: dft.cta_label, cta_url: dft.cta_url, recipient_emails: to.map(p => lc(p.email)) }),
    }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setBusy(false)
    if (d.error) { setErr(d.error); return }
    setResult(`Sent to ${d.sent}${d.failed ? `, ${d.failed} failed${d.error_detail ? ` (${d.error_detail})` : ''}` : ''}${d.skipped ? `, ${d.skipped} skipped (unsubscribed)` : ''}.`)
    load()
  }

  return (
    <div style={{ padding: '4px 2px', maxWidth: '720px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '14px', marginBottom: '4px', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: 'var(--text)' }}>Campaigns</h2>
        <span style={miniLbl}>write it · send it</span>
        <button onClick={() => setAdding(true)} style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', borderRadius: '9px', padding: '6px 12px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          <Plus size={13} /> Add campaign
        </button>
      </div>
      <p style={{ fontSize: '12.5px', color: 'var(--text-subtle)', margin: '0 0 16px' }}>Pick what you&rsquo;re sending, Cap drafts it, you choose who gets it, send.</p>

      {/* The Reset emails live here (moved from People): Cap briefs → Ed writes → Cap checks → you approve. */}
      <details open={resetOpen} onToggle={e => setResetOpen((e.target as HTMLDetailsElement).open)} style={{ marginBottom: '18px', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
        <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>💌 Reset emails · the 6-touch sequence + welcomes</summary>
        <div style={{ marginTop: '10px' }}><ResetPeoplePanel part="emails" /></div>
      </details>

      {/* Phase 8 · C3a: every automation, on/off, steps, who's in it, dry run. Read-only. */}
      <details style={{ marginBottom: '18px', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
        <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>⚙️ Automations · what sends on its own, and when</summary>
        <div style={{ marginTop: '10px' }}><AutomationsPanel /></div>
      </details>

      {/* Overdue nudge — quiet, taps straight into composing */}
      {overdue.length > 0 && (
        <div style={{ marginBottom: '18px' }}>
          <button onClick={() => setShowOverdue(s => !s)} style={{ display: 'flex', alignItems: 'center', gap: '7px', border: '1px solid #F0C2A0', background: '#FEF3EC', borderRadius: '10px', padding: '8px 13px', fontSize: '12.5px', fontWeight: 700, color: 'var(--gold)', cursor: 'pointer', fontFamily: 'inherit' }}>
            🔴 {overdue.length} overdue to reach out
            <ChevronDown size={14} style={{ transform: showOverdue ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          </button>
          {showOverdue && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '9px' }}>
              {overdue.map(p => (
                <button key={p.id} onClick={() => pick(p.id)} style={{ border: `1px solid ${BRAND_COLOR[p.brand]}`, background: 'transparent', color: BRAND_COLOR[p.brand], borderRadius: '999px', padding: '5px 13px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                  {p.name} · {cadenceText(p).text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Phase 8 · C4: what's working: per email, sent / opened / clicked / bought. Read-only. */}
      <details style={{ marginBottom: '18px', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
        <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>📈 What's working · who opened, clicked and bought</summary>
        <div style={{ marginTop: '10px' }}><EmailResults /></div>
      </details>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Loader2 size={20} className="spin" style={{ color: 'var(--text-subtle)' }} /></div>
      ) : (
        <>
          {/* C1: the one-time product-history backfill (preview first, backup before writing) */}
          {backfill && backfill.add > 0 && (
            <div style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '11px 13px', marginBottom: '18px', background: 'var(--bg)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>Product groups need one fill-in.</span>
                <span style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>RISE found {backfill.add} things {backfill.people} people already did (cookbook downloads, Resets, purchases). Look, then write them so each product&rsquo;s group has its people.</span>
                <button onClick={openBackfill} style={{ marginLeft: 'auto', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', borderRadius: '9px', padding: '6px 12px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{bfOpen ? 'Hide' : 'Look first'}</button>
              </div>
              {bfOpen && backfill.by_product && (
                <div style={{ marginTop: '10px', fontSize: '12.5px', color: 'var(--text)' }}>
                  {backfill.by_product.map(b => <div key={b.product_id}><b>{b.name}</b>: {Object.entries(b.how).map(([h, n]) => `${n} ${h.replace('_', ' ')}`).join(' · ')}</div>)}
                  {!!backfill.sample?.length && <div style={{ color: 'var(--text-subtle)', marginTop: '6px' }}>For example: {backfill.sample.slice(0, 4).map(x => `${x.who} ${x.how.replace('_', ' ')} ${x.product}`).join('; ')}.</div>}
                  <button onClick={writeBackfill} disabled={bfBusy} style={{ marginTop: '9px', display: 'inline-flex', alignItems: 'center', gap: '6px', border: 0, borderRadius: '9px', padding: '8px 14px', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: 'var(--link)', color: '#fff', opacity: bfBusy ? 0.6 : 1 }}>
                    {bfBusy ? <Loader2 size={13} className="spin" /> : null} Write them (a backup is saved first)
                  </button>
                </div>
              )}
            </div>
          )}
          {bfMsg && <p role="status" style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text)', margin: '0 0 14px' }}>{bfMsg}</p>}

          {/* STEP 1 — what are you sending */}
          <p style={{ ...stepLbl, margin: '0 0 10px' }}>1 · What are you sending?</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
            {BRANCHES.map(br => {
              const items = products.filter(p => p.branch_id === br.id)
              if (!items.length) return null
              return (
                <div key={br.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '8px' }}>
                    <span style={{ fontSize: '13px' }}>{br.emoji}</span>
                    <span style={{ fontSize: '11.5px', fontWeight: 800, color: br.color }}>{br.name}</span>
                    <span style={{ fontSize: '10.5px', color: 'var(--text-subtle)' }}>{br.note}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {items.map(p => {
                      const on = p.id === selectedId
                      const cad = cadenceText(p)
                      const held = p.status === 'deferred' || p.status === 'paused'
                      return (
                        <button key={p.id} onClick={() => !held && pick(p.id)} disabled={held} title={held ? (p.status === 'deferred' ? 'Deferred to later in 2027' : 'Paused until you say go') : undefined} style={{
                          opacity: held ? 0.55 : 1, cursor: held ? 'not-allowed' : 'pointer',
                          textAlign: 'left', fontFamily: 'inherit',
                          border: `1.5px solid ${on ? BRAND_COLOR[p.brand] : 'var(--border)'}`,
                          background: on ? BRAND_COLOR[p.brand] : 'var(--bg)', color: on ? '#fff' : 'var(--text)',
                          borderRadius: '13px', padding: '9px 13px', display: 'flex', flexDirection: 'column', gap: '3px', minWidth: '130px',
                        }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13.5px', fontWeight: 800 }}>
                            {p.name}
                            {p.status !== 'live' && <span style={{ fontSize: '8.5px', fontWeight: 800, letterSpacing: '0.04em', color: on ? '#fff' : '#92400E', background: on ? 'rgba(255,255,255,0.25)' : '#FEF3C7', padding: '1px 6px', borderRadius: '999px' }}>{STATUS_BADGE[p.status]}</span>}
                          </span>
                          <span style={{ fontSize: '10.5px', opacity: 0.85, color: on ? '#fff' : cad.color, fontWeight: 600 }}>
                            {KIND_TEXT[p.kind] || p.kind}{p.price ? ` · ${p.price}` : ''}
                          </span>
                          <span style={{ fontSize: '10px', opacity: on ? 0.9 : 1, color: on ? '#fff' : cad.color, fontWeight: 700 }}>
                            {p.cadence_days === 0 ? '' : (p.overdue ? '🔴 ' : '🟢 ') + cad.text}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {!selected ? (
            <div style={{ border: '1px dashed var(--border)', borderRadius: '13px', padding: '26px', textAlign: 'center', fontSize: '13px', color: 'var(--text-subtle)' }}>
              Pick a campaign above to start writing.
            </div>
          ) : (
            <>
              {/* selected context + collapsible details/edit */}
              <div style={{ border: '1px solid var(--border)', borderRadius: '13px', padding: '13px 15px', marginBottom: '22px', background: 'var(--bg-subtle, rgba(0,0,0,0.02))' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '14.5px', fontWeight: 800, color: 'var(--text)' }}>{selected.name}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-subtle)', marginTop: '2px', lineHeight: 1.5 }}>{selected.mission}</div>
                  </div>
                  <button onClick={() => setShowDetails(s => !s)} style={{ display: 'flex', alignItems: 'center', gap: '4px', border: 0, background: 'transparent', cursor: 'pointer', color, fontSize: '11.5px', fontWeight: 800, fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                    Details <ChevronDown size={13} style={{ transform: showDetails ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
                  </button>
                </div>
                {selected.links.length > 0 && (
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '9px' }}>
                    {selected.links.map((l, i) => (
                      <a key={i} href={l.url} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', color, textDecoration: 'none', fontWeight: 600 }}>
                        <ExternalLink size={12} /> {l.label || l.url}
                      </a>
                    ))}
                  </div>
                )}
                {showDetails && <DetailsEditor product={selected} color={color} onSaved={() => { setShowDetails(false); load() }} />}
              </div>

              {/* STEP 2 — the message */}
              <p style={{ ...stepLbl, margin: '0 0 9px' }}>2 · The message</p>
              <textarea value={goal} onChange={e => setGoal(e.target.value)} rows={2} placeholder={'Tell Cap the goal — e.g. “invite them to Sunday’s Reset, gentle, one yes”'} style={{ ...input, resize: 'vertical', marginBottom: '11px' }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
                <span style={miniLbl}>Length</span>
                {[1, 3, 5].map(n => <button key={n} onClick={() => setCount(n)} style={{ border: `1px solid ${count === n ? color : 'var(--border)'}`, background: count === n ? color : 'transparent', color: count === n ? '#fff' : 'var(--text-subtle)', borderRadius: '8px', padding: '5px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{n === 1 ? 'Single' : `${n}-part`}</button>)}
                <button onClick={() => draft(false)} disabled={busy !== false} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '7px', border: 0, borderRadius: '10px', padding: '10px 18px', fontSize: '13.5px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: color, color: '#fff', opacity: busy ? 0.6 : 1 }}>
                  {busy === 'draft' ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} {drafts.length ? 'Redraft' : 'Draft with Cap'}
                </button>
              </div>

              {err && <p style={{ color: '#b23b3b', fontSize: '13px', margin: '0 0 12px' }}>{err}</p>}
              {result && <p style={{ color: '#15803D', fontSize: '13.5px', fontWeight: 700, margin: '0 0 14px' }}>✅ {result}</p>}

              {drafts.length > 0 && (
                <>
                  {/* STEP 3 — who gets it (shared across the drafts) */}
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', margin: '0 0 9px' }}>
                    <p style={{ ...stepLbl, margin: 0 }}>3 · Who gets it</p>
                    <span style={{ fontSize: '13px', fontWeight: 800, color }}>{audienceCount} {audienceCount === 1 ? 'person' : 'people'}</span>
                  </div>
                  {GROUP_ROWS.map(row => {
                    const gs = visibleGroups.filter(g => g.kind === row.kind)
                    if (!gs.length) return null
                    return (
                      <div key={row.kind} style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ ...miniLbl, minWidth: '62px' }}>{row.text}</span>
                        {gs.map(g => {
                          const on = labels.includes(g.id), empty = g.count === 0
                          return (
                            <button key={g.id} onClick={() => !empty && toggleLabel(g.id)} disabled={empty} title={g.detail || (empty ? 'Nobody here yet' : '')} style={{ border: `1px solid ${on ? color : 'var(--border)'}`, background: on ? color : 'transparent', color: on ? '#fff' : 'var(--text)', borderRadius: '999px', padding: '5px 12px', fontSize: '12px', fontWeight: 700, cursor: empty ? 'not-allowed' : 'pointer', opacity: empty ? 0.5 : 1, fontFamily: 'inherit' }}>
                              {g.kind === 'tag' ? '# ' : ''}{g.name} <span style={{ fontWeight: 800, opacity: on ? 0.9 : 0.75 }}>{g.count}</span>
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                  {hiddenGroups > 0 && selected && <p style={{ fontSize: '12px', color: 'var(--text-subtle)', margin: '0 0 6px' }}>The other branch&rsquo;s groups are hidden: {selected.name} never goes to {branchOf === 'wfh' ? 'the Joyful Media list' : 'the AI Mom list'}.</p>}
                  {labels.length > 0 && (() => { const d = visibleGroups.filter(g => labels.includes(g.id) && g.detail).map(g => `${g.name}: ${g.detail}`); return d.length ? <p style={{ fontSize: '12px', color: 'var(--text-subtle)', margin: '0 0 6px' }}>{d.join(' · ')}</p> : null })()}
                  <p style={{ fontSize: '12px', color: 'var(--text-subtle)', margin: '0 0 8px' }}>Tap a group to check everyone in it, then uncheck anyone who shouldn&rsquo;t get it. Nobody is checked until you choose.</p>
                  {fromPeople > 0 && <p style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text)', margin: '0 0 8px' }}>✓ {fromPeople} picked in People are checked below.</p>}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={miniLbl}>Last Reset{lastReset ? ` (${new Date(`${lastReset.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })})` : ''}:</span>
                    {/* C2: Came / Registered-didn't-come are Smart groups now; this row keeps the one they don't cover. */}
                    {([['not_registered', 'Didn’t register']] as const).map(([k, t]) => (
                      <button key={k} onClick={() => resetPick(k)} disabled={!lastReset} title={lastReset ? '' : 'Import a Reset from Luma (People › Reset · Luma import) to use these.'} style={{ border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', borderRadius: '999px', padding: '4px 11px', fontSize: '12px', fontWeight: 700, cursor: lastReset ? 'pointer' : 'not-allowed', opacity: lastReset ? 1 : 0.5, fontFamily: 'inherit' }}>{t}</button>
                    ))}
                    {!lastReset && <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Import a Reset from Luma to use these.</span>}
                  </div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: '11px', marginBottom: '18px', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', padding: '7px 11px', borderBottom: '1px solid var(--border)', fontSize: '12.5px' }}>
                      <strong style={{ color: 'var(--text)' }}>{audienceCount} of {shown.length} checked</strong>
                      <button onClick={() => setPicked(new Set(shown.map(p => lc(p.email))))} style={{ border: 0, background: 'transparent', color: 'var(--link)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px' }}>Check all</button>
                      <button onClick={() => setPicked(new Set())} style={{ border: 0, background: 'transparent', color: 'var(--link)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px' }}>Uncheck all</button>
                      {optedOut > 0 && <span style={{ marginLeft: 'auto', color: 'var(--text-subtle)' }}>{optedOut} unsubscribed, never sent</span>}
                    </div>
                    <div style={{ maxHeight: '260px', overflowY: 'auto' }}>
                      {shown.length === 0 && <p style={{ margin: 0, padding: '10px 11px', fontSize: '12.5px', color: 'var(--text-subtle)' }}>Nobody in these groups has an email.</p>}
                      {shown.map(p => {
                        const e = lc(p.email)
                        return (
                          <label key={e} style={{ display: 'flex', gap: '9px', alignItems: 'center', padding: '6px 11px', fontSize: '13px', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
                            <input type="checkbox" checked={picked.has(e)} onChange={() => togglePerson(e)} />
                            <span style={{ fontWeight: 700, color: 'var(--text)' }}>{p.name || '(no name)'}</span>
                            <span style={{ color: 'var(--text-subtle)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.email}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>

                  {drafts.map((d, i) => (
                    <div key={i} style={{ border: '1px solid var(--border)', borderRadius: '13px', padding: '14px', marginBottom: '12px', background: 'var(--bg)' }}>
                      {drafts.length > 1 && <div style={{ fontSize: '11px', fontWeight: 800, color, marginBottom: '8px' }}>EMAIL {i + 1}{typeof d.send_offset_days === 'number' ? ` · day ${d.send_offset_days}` : ''}</div>}
                      <input value={d.subject} onChange={e => setDraft(i, { subject: e.target.value })} placeholder="Subject" style={{ width: '100%', border: '1px solid var(--border)', borderRadius: '8px', padding: '8px 10px', fontSize: '14px', fontWeight: 700, background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit', marginBottom: '8px' }} />
                      {preview.has(i) ? (
                        <div style={{ fontFamily: 'Georgia, serif', fontSize: '14px', lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-wrap', padding: '6px 2px' }}>{d.body}</div>
                      ) : (
                        <textarea value={d.body} onChange={e => setDraft(i, { body: e.target.value })} rows={7} style={{ width: '100%', border: '1px solid var(--border)', borderRadius: '8px', padding: '9px 11px', fontSize: '13px', lineHeight: 1.55, background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit', resize: 'vertical' }} />
                      )}
                      <div style={{ display: 'flex', gap: '6px', margin: '8px 0' }}>
                        <input value={d.cta_label || ''} onChange={e => setDraft(i, { cta_label: e.target.value })} placeholder="Button label" style={{ flex: '0 0 40%', border: '1px solid var(--border)', borderRadius: '8px', padding: '7px 10px', fontSize: '12.5px', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' }} />
                        <input value={d.cta_url || ''} onChange={e => setDraft(i, { cta_url: e.target.value })} placeholder="https://…" style={{ flex: 1, border: '1px solid var(--border)', borderRadius: '8px', padding: '7px 10px', fontSize: '12.5px', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' }} />
                      </div>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <button onClick={() => setPreview(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })} style={{ display: 'flex', alignItems: 'center', gap: '5px', border: '1px solid var(--border)', borderRadius: '8px', padding: '7px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: 'transparent', color: 'var(--text-subtle)' }}><Eye size={13} /> {preview.has(i) ? 'Edit' : 'Preview'}</button>
                        <button onClick={() => send(d)} disabled={busy !== false} style={{ display: 'flex', alignItems: 'center', gap: '6px', border: 0, borderRadius: '8px', padding: '7px 15px', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: color, color: '#fff', opacity: busy ? 0.6 : 1 }}>
                          {busy === 'send' ? <Loader2 size={13} className="spin" /> : <Send size={13} />} Send to {audienceCount} {audienceCount === 1 ? 'person' : 'people'}
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* revise */}
                  <div style={{ marginTop: '6px' }}>
                    <p style={{ ...miniLbl, margin: '0 0 6px' }}>Comment for Cap, then redraft</p>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <textarea value={feedback} onChange={e => setFeedback(e.target.value)} rows={2} placeholder="e.g. warmer open, shorter, lead with the invitation" style={{ ...input, flex: 1, minWidth: '240px', resize: 'vertical' }} />
                      <button onClick={() => draft(true)} disabled={busy !== false || !feedback.trim()} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '6px', border: `1px solid ${color}`, borderRadius: '9px', padding: '9px 15px', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: 'transparent', color, opacity: (busy || !feedback.trim()) ? 0.5 : 1 }}>
                        {busy === 'draft' ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />} Revise
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
      {adding && <AddCampaignModal onClose={() => setAdding(false)} onCreated={id => { setAdding(false); load(); pick(id) }} />}
      <style>{`.spin{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

// "+ Add campaign" — create a new product/campaign on the tab.
function AddCampaignModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('')
  const [brand, setBrand] = useState<Brand>('joyful')
  const [kind, setKind] = useState('newsletter')
  const [price, setPrice] = useState('')
  const [mission, setMission] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const color = BRAND_COLOR[brand]
  const create = async () => {
    if (!name.trim()) { setErr('Give it a name.'); return }
    setBusy(true); setErr('')
    const d = await fetch('/api/campaigns', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, brand, kind, price, mission }),
    }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setBusy(false)
    if (d.error || !d.product) { setErr(d.error || 'Could not create it.'); return }
    onCreated(d.product.id)
  }
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(10,8,20,0.5)', zIndex: 70, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '24px 16px', overflowY: 'auto' }}>
      <div onClick={e => e.stopPropagation()} style={{ width: 'min(460px, 100%)', background: 'var(--bg, #fff)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', boxShadow: '0 40px 90px -40px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--text)' }}>New campaign</h3>
          <button onClick={onClose} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)' }}><X size={18} /></button>
        </div>
        <p style={{ ...miniLbl, margin: '0 0 5px' }}>Name</p>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Substack, Newsletter, Black Friday" style={{ ...input, marginBottom: '12px' }} autoFocus />
        <p style={{ ...miniLbl, margin: '0 0 5px' }}>Brand</p>
        <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
          {ORDER.map(b => (
            <button key={b} onClick={() => setBrand(b)} style={{ border: `1px solid ${brand === b ? BRAND_COLOR[b] : 'var(--border)'}`, background: brand === b ? BRAND_COLOR[b] : 'transparent', color: brand === b ? '#fff' : 'var(--text-subtle)', borderRadius: '999px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{BRAND_EMOJI[b]} {BRAND_TEXT[b]}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
          <div style={{ flex: 1 }}>
            <p style={{ ...miniLbl, margin: '0 0 5px' }}>Type</p>
            <select value={kind} onChange={e => setKind(e.target.value)} style={{ ...input, cursor: 'pointer' }}>
              {Object.keys(KIND_TEXT).map(k => <option key={k} value={k}>{KIND_TEXT[k]}</option>)}
            </select>
          </div>
          <div style={{ width: '120px' }}>
            <p style={{ ...miniLbl, margin: '0 0 5px' }}>Price</p>
            <input value={price} onChange={e => setPrice(e.target.value)} placeholder="free / $33" style={input} />
          </div>
        </div>
        <p style={{ ...miniLbl, margin: '0 0 5px' }}>Mission <span style={{ fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>(optional)</span></p>
        <textarea value={mission} onChange={e => setMission(e.target.value)} rows={2} placeholder="What this campaign is for" style={{ ...input, resize: 'vertical', marginBottom: '14px' }} />
        {err && <p style={{ color: '#b23b3b', fontSize: '12.5px', margin: '0 0 10px' }}>{err}</p>}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={create} disabled={busy} style={{ display: 'flex', alignItems: 'center', gap: '7px', border: 0, borderRadius: '10px', padding: '10px 16px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: color, color: '#fff', opacity: busy ? 0.6 : 1 }}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} Create campaign
          </button>
          <button onClick={onClose} style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 16px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: 'transparent', color: 'var(--text-subtle)' }}>Cancel</button>
        </div>
      </div>
    </div>
  )
}

// Compact inline details editor — mission, fit, price, cadence, status, links via PATCH.
function DetailsEditor({ product, color, onSaved }: { product: Product; color: string; onSaved: () => void }) {
  const [f, setF] = useState({ mission: product.mission, fits: product.fits, price: product.price || '', cadence_days: product.cadence_days, status: product.status })
  const [links, setLinks] = useState<Link[]>(product.links)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    await fetch('/api/campaigns', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: product.id, ...f, links: links.filter(l => l.url.trim()) }) })
    setBusy(false); onSaved()
  }
  return (
    <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--border)' }}>
      <p style={{ ...miniLbl, margin: '0 0 5px' }}>Mission</p>
      <textarea value={f.mission} onChange={e => setF({ ...f, mission: e.target.value })} rows={2} style={{ ...input, resize: 'vertical', marginBottom: '11px' }} />
      <p style={{ ...miniLbl, margin: '0 0 5px' }}>How it fits the big picture</p>
      <textarea value={f.fits} onChange={e => setF({ ...f, fits: e.target.value })} rows={2} style={{ ...input, resize: 'vertical', marginBottom: '11px' }} />
      <div style={{ display: 'flex', gap: '10px', marginBottom: '11px', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '120px' }}><p style={{ ...miniLbl, margin: '0 0 5px' }}>Price</p><input value={f.price} onChange={e => setF({ ...f, price: e.target.value })} style={input} /></div>
        <div style={{ width: '120px' }}><p style={{ ...miniLbl, margin: '0 0 5px' }}>Reach out every (days)</p><input type="number" min={0} value={f.cadence_days} onChange={e => setF({ ...f, cadence_days: Number(e.target.value) })} style={input} /></div>
        <div>
          <p style={{ ...miniLbl, margin: '0 0 5px' }}>Status</p>
          <div style={{ display: 'flex', gap: '6px' }}>
            {(['live', 'soon'] as const).map(s => (
              <button key={s} onClick={() => setF({ ...f, status: s })} style={{ border: `1px solid ${f.status === s ? color : 'var(--border)'}`, background: f.status === s ? color : 'transparent', color: f.status === s ? '#fff' : 'var(--text-subtle)', borderRadius: '999px', padding: '7px 13px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{s === 'live' ? 'Live' : 'Soon'}</button>
            ))}
          </div>
        </div>
      </div>
      <p style={{ ...miniLbl, margin: '0 0 6px' }}>Funnel links</p>
      {links.map((l, i) => (
        <div key={i} style={{ display: 'flex', gap: '6px', marginBottom: '7px' }}>
          <input value={l.label} placeholder="Label" onChange={e => setLinks(links.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} style={{ ...input, flex: '0 0 34%' }} />
          <input value={l.url} placeholder="https://…" onChange={e => setLinks(links.map((x, j) => j === i ? { ...x, url: e.target.value } : x))} style={{ ...input, flex: 1 }} />
          <button onClick={() => setLinks(links.filter((_, j) => j !== i))} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)' }}><Trash2 size={15} /></button>
        </div>
      ))}
      <button onClick={() => setLinks([...links, { label: '', url: '' }])} style={{ display: 'flex', alignItems: 'center', gap: '5px', border: 0, background: 'transparent', color: 'var(--text-subtle)', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', marginTop: '2px' }}><Plus size={13} /> Add link</button>
      <div style={{ marginTop: '14px' }}>
        <button onClick={save} disabled={busy} style={{ display: 'flex', alignItems: 'center', gap: '7px', border: 0, borderRadius: '9px', padding: '9px 16px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: color, color: '#fff', opacity: busy ? 0.6 : 1 }}>
          {busy ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save details
        </button>
      </div>
    </div>
  )
}
