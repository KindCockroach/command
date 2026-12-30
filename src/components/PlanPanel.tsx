'use client'
import { isProtectedFormat } from '@/lib/protectedFormats'
import { useCallback, useEffect, useState } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { Loader2, ChevronDown } from 'lucide-react'
import PlanCalendar from './PlanCalendar'
import CapReport from './CapReport'
import PlanBriefCard, { daysAway } from './PlanBriefCard'
import type { PlanBrief } from '@/lib/planBrief'
import { EVENT } from './stageMeta'
import { PlatformBadge, PLATFORM_CHOICES, platKey } from './PlatformBadge'

// CAP'S PLAN + CALENDAR. Monthly plan per branch → weekly cadence per account → the next two
// weeks of daily items. Each calendar item points at ONE content record (the same record
// Content Day shows); nothing is copied. Joyful Media sorts first everywhere.
type Channel = { format: string; per_week: number }
type Plan = {
  id: string; level: 'monthly' | 'weekly'; branch_id: 'joyful_media' | 'wfh'; period_start: string; period_end: string
  status: 'proposed' | 'approved' | 'declined'; summary: string
  feedback?: { kind: 'question' | 'decline' | 'reopen'; text: string; at: string; answer?: string | null }[]
  monthly?: { goals: string[]; initiatives: string[]; campaigns: { product_id: string; note: string }[]; dates: { date: string; label: string }[]; priorities: string[]; paused: string[] }
  weekly?: { account_id: string; handle: string; channels: Channel[]; posts_per_week: number; per_day: string; batch: string; campaign_balance: string; arc: string; experiments?: { review_id: string; text: string }[]; basis?: string; why?: string | null; invite_share?: number | null }
}
type Acct = { id: string; handle: string; platform: string; status: string; mirrors_account_id: string | null }
type Data = { plans: Plan[]; accounts?: Acct[]; monthly_due?: string[]; briefs?: PlanBrief[] }

const STATUS_TAG = { approved: ['APPROVED', '#2F7D5B'], declined: ['DECLINED', '#B23A48'], proposed: ['WAITING FOR YOU', '#B7791F'] } as const

const NAME = { joyful_media: 'Joyful Media', wfh: 'WFH' } as const
const card = { border: '1px solid var(--border)', borderRadius: '14px', background: 'var(--surface)', marginBottom: '8px' } as const
const btn = { border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', borderRadius: '99px', padding: '10px 18px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const
const primary = { ...btn, background: '#5A4FCF', color: '#fff', border: '1px solid #5A4FCF' } as const
const lbl = { fontSize: '20px', fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text)', margin: '32px 0 10px' } as const

const post = (body: object) => fetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json())
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

export default function PlanPanel() {
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [calKey, setCalKey] = useState(0)
  const [open, setOpen] = useState<{ id: string; mode: 'ask' | 'decline' } | null>(null)
  const [text, setText] = useState('')
  const [mirror, setMirror] = useState('')
  const [drafts, setDrafts] = useState<Record<string, number[]>>({})   // unsaved per-week counts, per plan

  const load = useCallback(async () => { setData(await fetch('/api/plan?briefs=1').then(r => r.json()).catch(() => null)) }, [])
  useEffect(() => { load() }, [load])
  useDataChanged(load)

  async function run(label: string, body: object, summarize?: (d: Record<string, unknown>) => string) {
    setBusy(label); setMsg('')
    const d = await post(body).catch(() => ({ error: 'Connection hiccup.' }))
    setBusy('')
    setMsg(d.error ? String(d.error) : summarize ? summarize(d) : '')
    load(); setCalKey(k => k + 1)
  }
  // Count changes stay a draft until she presses Save or Approve; Approve carries them in the same call.
  const draftChannels = (plan: Plan) => { const d = drafts[plan.id]; return d ? plan.weekly!.channels.map((c, j) => ({ ...c, per_week: d[j] ?? c.per_week })) : null }
  const isDirty = (plan: Plan) => { const d = drafts[plan.id]; return !!d && plan.weekly!.channels.some((c, j) => d[j] !== undefined && d[j] !== c.per_week) }
  const setDraft = (plan: Plan, i: number, n: number) => setDrafts(ds => { const cur = ds[plan.id] ?? plan.weekly!.channels.map(c => c.per_week); const next = [...cur]; next[i] = n; return { ...ds, [plan.id]: next } })
  const clearDraft = (id: string) => setDrafts(ds => { const n = { ...ds }; delete n[id]; return n })
  const approve = async (p: Plan) => { const ch = p.weekly && isDirty(p) ? draftChannels(p) : null; await run('a' + p.id, { action: 'approve', id: p.id, ...(ch ? { channels: ch } : {}) }, () => `Approved${ch ? ' with your new counts' : ''}.`); clearDraft(p.id) }
  const saveDraft = async (p: Plan) => { await run('e' + p.id, { action: 'edit', id: p.id, patch: { channels: draftChannels(p) } }, () => p.status === 'approved' ? 'Saved. Changing an approved plan sends it back for your approval.' : 'Saved.'); clearDraft(p.id) }

  const setPlatform = async (id: string, platform: string) => {
    setBusy('pl' + id)
    await fetch('/api/accounts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, platform }) }).catch(() => null)
    setBusy(''); load()
  }
  const openBox = (id: string, mode: 'ask' | 'decline') => { setOpen(o => (o && o.id === id && o.mode === mode ? null : { id, mode })); setText(''); setMirror('') }
  async function sendBox(p: Plan) {
    if (!open || !text.trim()) return
    if (open.mode === 'ask') await run('q' + p.id, { action: 'ask', id: p.id, question: text }, () => 'Cap answered below.')
    else await run('d' + p.id, { action: 'decline', id: p.id, reason: text, mirrors_account_id: mirror || null }, () => mirror ? 'Declined. That account is now marked as a mirror, so Cap won’t draft a separate plan for it.' : 'Declined. Your reason goes onto Cap’s next draft.')
    setOpen(null); setText(''); setMirror('')
  }

  // Approve · Ask Cap · Decline, plus the thread of her notes and Cap's answers.
  const actions = (p: Plan) => {
    const isOpen = open && open.id === p.id
    const notes = p.feedback ?? []
    const others = (data?.accounts ?? []).filter(a => a.id !== p.weekly?.account_id && a.status === 'active')
    return (
      <div>
        {notes.length > 0 && (
          <div style={{ borderLeft: '3px solid var(--border)', paddingLeft: 10, margin: '8px 0' }}>
            {notes.filter(n => n.kind !== 'reopen').map((n, i) => (
              <div key={i} style={{ fontSize: 14.5, margin: '6px 0', color: 'var(--text)' }}>
                <div><strong>{n.kind === 'decline' ? 'You declined:' : 'You asked:'}</strong> {n.text}</div>
                {n.kind === 'question' && <div style={{ marginTop: 3, color: 'var(--text-subtle)' }}><strong style={{ color: 'var(--link)' }}>Cap:</strong> {n.answer ?? 'Thinking…'}</div>}
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
          {p.status !== 'approved' && <button style={primary} disabled={!!busy} onClick={() => approve(p)}>{busy === 'a' + p.id ? 'Approving…' : p.weekly && isDirty(p) ? 'Approve with these counts' : 'Approve'}</button>}
          {p.weekly && isDirty(p) && <button style={btn} disabled={!!busy} onClick={() => saveDraft(p)}>Save counts</button>}
          {p.weekly && isDirty(p) && <button style={{ ...btn, border: '1px solid transparent', color: 'var(--text-subtle)' }} onClick={() => clearDraft(p.id)}>Undo</button>}
          <button style={{ ...btn, ...(isOpen && open!.mode === 'ask' ? { borderColor: '#5A4FCF', color: 'var(--link)' } : {}) }} disabled={!!busy} onClick={() => openBox(p.id, 'ask')}>Ask Cap</button>
          {p.status === 'declined'
            ? <button style={btn} disabled={!!busy} onClick={() => run('o' + p.id, { action: 'reopen', id: p.id })}>Reopen</button>
            : <button style={{ ...btn, ...(isOpen && open!.mode === 'decline' ? { borderColor: '#B23A48', color: 'var(--bad)' } : {}) }} disabled={!!busy} onClick={() => openBox(p.id, 'decline')}>Decline…</button>}
        </div>
        {isOpen && (
          <div style={{ marginTop: 8, border: '1px solid var(--border)', borderRadius: 10, padding: 10 }}>
            <textarea autoFocus rows={2} value={text} onChange={e => setText(e.target.value)}
              placeholder={open!.mode === 'ask' ? 'Ask Cap anything about this plan…' : 'Why not? e.g. “This FB page gets everything from IG automatically.”'}
              style={{ width: '100%', boxSizing: 'border-box', font: 'inherit', fontSize: 14, padding: '7px 9px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg)', color: 'var(--text)', resize: 'vertical' }} />
            {open!.mode === 'decline' && p.weekly && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5, color: 'var(--text)', marginTop: 6, flexWrap: 'wrap' }}>
                This account just reposts from
                <select value={mirror} onChange={e => setMirror(e.target.value)} style={{ font: 'inherit', fontSize: 14.5, padding: '3px 6px', border: '1px solid var(--border)', borderRadius: 7, background: 'var(--bg)', color: 'var(--text)' }}>
                  <option value="">(no, it&rsquo;s separate)</option>
                  {others.map(a => <option key={a.id} value={a.id}>{a.handle} · {a.platform}</option>)}
                </select>
              </label>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button style={open!.mode === 'decline' ? { ...primary, background: '#B23A48', borderColor: '#B23A48' } : primary} disabled={!!busy || !text.trim()} onClick={() => sendBox(p)}>
                {busy === 'q' + p.id ? 'Cap is thinking…' : open!.mode === 'ask' ? 'Ask' : 'Decline with this reason'}
              </button>
              <button style={btn} onClick={() => setOpen(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    )
  }

  if (!data) return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={20} className="spin" /></div>
  const monthly = data.plans.filter(p => p.level === 'monthly').sort((a, b) => (a.branch_id === 'joyful_media' ? -1 : 1) - (b.branch_id === 'joyful_media' ? -1 : 1))
  const weekly = data.plans.filter(p => p.level === 'weekly').sort((a, b) => (a.branch_id === 'joyful_media' ? -1 : 1) - (b.branch_id === 'joyful_media' ? -1 : 1))
  const ended = (p: Plan) => p.period_end < new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
  const monthlyApproved = monthly.some(p => p.status === 'approved')
  const weeklyApproved = weekly.some(p => p.status === 'approved')
  const acct = (p: Plan) => (data.accounts ?? []).find(a => a.id === p.weekly?.account_id)
  const mirrors = (data.accounts ?? []).filter(a => a.mirrors_account_id && a.status === 'active')

  const briefs = data.briefs ?? []
  const waiting = briefs.filter(b => b.status === 'proposed')
  const next = briefs.flatMap(b => b.events.filter(e => e.days_left >= 0).map(e => ({ ...e, branch: b.branch }))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4)
  const other = monthly.filter(p => !briefs.some(b => b.plan_id === p.id) && (p.status === 'declined' || !briefs.some(b => b.branch === p.branch_id)))

  return (
    <div className="pp">
      <style>{css}</style>
      {waiting.length > 0 && (
        <button type="button" className="pp-wait" onClick={() => window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view: 'approve' } }))}>
          <span aria-hidden>✋</span><b>{waiting.length === 1 ? `Cap’s ${waiting[0].name} plan needs your yes` : `Cap’s ${waiting.length} monthly plans need your yes`}</b><em>Read and approve →</em>
        </button>
      )}
      <CapReport part="asks" />
      {next.length > 0 && (
        <div className="pp-next">
          {next.map(e => (
            <div key={e.kind + e.date} style={{ background: EVENT[e.kind].bg }}>
              <span aria-hidden>{EVENT[e.kind].emoji}</span>
              <div><b>{day(e.date)}</b><span>{e.label} · {daysAway(e.days_left)}</span><span>Goal: {e.target} {e.unit}</span></div>
            </div>
          ))}
        </div>
      )}
      {msg && <p role="status" style={{ fontSize: 14, fontWeight: 600, margin: '10px 0', color: /hiccup|no approved/i.test(msg) ? 'var(--bad)' : 'var(--done)' }}>{msg}</p>}

      {/* Cap's calendar comes first (Mandi, Nov 24); the plans that feed it sit below. */}
      <div style={{ margin: '16px 0 0' }}><PlanCalendar refreshKey={calKey} /></div>
      <button style={{ ...primary, marginTop: 12 }} disabled={!!busy || !weeklyApproved && !monthlyApproved} onClick={() => run('c', { action: 'generate_calendar' }, d => `Added ${d.created} new items and reused ${d.reused} existing cards.${(d.dropped as string[]).length ? ` ${(d.dropped as string[]).length} didn’t fit.` : ''}${((d.held as string[]) ?? []).length ? ` Held ${(d.held as string[]).length} filmed slot${(d.held as string[]).length === 1 ? '' : 's'} to fit your hours.` : ''}`)}>{busy === 'c' ? 'Building…' : 'Fill the calendar from approved plans'}</button>

      <h3 style={lbl}>The month</h3>
      {(data.monthly_due?.length ?? 0) > 0 && <button style={{ ...primary, marginBottom: 10 }} disabled={!!busy} onClick={() => run('m', { action: 'renew_monthly' }, d => `Cap drafted ${(d.plans as unknown[]).length} monthly plan${(d.plans as unknown[]).length === 1 ? '' : 's'}. Approve below.`)}>{busy === 'm' ? 'Drafting…' : 'Ask Cap for the next monthly plans'}</button>}
      <div className="pp-month">
        {briefs.map(b => { const p = monthly.find(x => x.id === b.plan_id); return <PlanBriefCard key={b.plan_id} b={b} folded>{p && actions(p)}</PlanBriefCard> })}
      </div>
      {other.map(p => (
        <div key={p.id} style={{ ...card, padding: '14px 16px', marginTop: 10 }}>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{NAME[p.branch_id]}, {day(p.period_start)} to {day(p.period_end)}: {p.status === 'declined' ? 'you declined this one' : 'ended'}</p>
          {p.status === 'declined' && actions(p)}
        </div>
      ))}

      <h3 style={lbl}>Each account’s week</h3>
      {!weekly.length && <button style={btn} disabled={!!busy || !monthlyApproved} title={monthlyApproved ? '' : 'Approve a monthly plan first'} onClick={() => run('w', { action: 'propose_weekly' }, d => { const s = (d.skipped as string[]) || []; return `Cap set ${(d.plans as unknown[]).length} account weeks. They’re live now (receipts in Activity); edit or decline any of them here.${s.length ? ` Not drafted: ${s.length} (accounts not placed in a branch yet, or branch not approved).` : ''}` })}>{busy === 'w' ? 'Drafting…' : monthlyApproved ? 'Ask Cap for each account’s week' : 'Approve a monthly plan first'}</button>}
      {weekly.map(p => (
        <details key={p.id} className="pp-acct" style={card} open={isDirty(p) || undefined}>
          <summary>
            <b className="pp-n">{p.weekly!.posts_per_week}</b><span className="pp-per">a week</span>
            <b className="pp-h">{p.weekly!.handle}</b>
            <PlatformBadge platform={acct(p)?.platform} handle={p.weekly!.handle} />
            {p.status !== 'approved' && <em style={{ color: p.status === 'declined' ? 'var(--text-subtle)' : 'var(--needs)' }}>{p.status === 'declined' ? 'Declined' : 'Needs your yes'}</em>}
            <ChevronDown size={18} className="pp-chev" />
          </summary>
          <div className="pp-in">
          {(() => { const a = acct(p); return a && (
            <label style={{ fontSize: 14, color: 'var(--text)' }}>Platform <select value={PLATFORM_CHOICES.find(c => c.toLowerCase() === platKey(a.platform)) || ''} disabled={!!busy} onChange={e => setPlatform(a.id, e.target.value)}
              style={{ font: 'inherit', fontSize: 14, padding: '5px 8px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg)', color: 'var(--text)' }}>
              <option value="" disabled>{a.platform || 'Pick'}</option>
              {PLATFORM_CHOICES.map(c => <option key={c} value={c}>{c}</option>)}
            </select></label>) })()}
          {p.weekly!.channels.map((c, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, margin: '5px 0', color: 'var(--text)' }}>
              <input type="number" min={0} value={drafts[p.id]?.[i] ?? c.per_week} style={{ width: 52, padding: '3px 6px', border: `1px solid ${drafts[p.id] && drafts[p.id][i] !== c.per_week ? '#5A4FCF' : 'var(--border)'}`, borderRadius: 7, background: 'var(--bg)', color: 'var(--text)' }}
                onChange={e => setDraft(p, i, Math.max(0, Math.round(Number(e.target.value) || 0)))} /> a week · {c.format}{isProtectedFormat(p.weekly!.account_id, c.format) && <span title="Protected format: always gets its slot, never trimmed for hours" style={{ fontSize: 14, color: 'var(--text-subtle)' }}> 🔒 protected</span>}
            </div>
          ))}
          {p.weekly!.basis && <p style={{ margin: '6px 0', fontSize: 14, color: 'var(--text)' }}>⏱️ {p.weekly!.basis}</p>}
          {p.weekly!.why && <p style={{ margin: '6px 0', fontSize: 14, color: 'var(--text)' }}>🧭 Cap this week: {p.weekly!.why}</p>}
          <p style={{ margin: '6px 0', fontSize: 14, color: 'var(--text)' }}>{p.weekly!.campaign_balance} {p.weekly!.batch}</p>
          {(p.weekly!.experiments?.length ?? 0) > 0 && (
            <div style={{ margin: '6px 0', padding: '8px 10px', borderRadius: 10, background: 'rgba(124,77,219,.08)', fontSize: 14.5, color: 'var(--text)' }}>
              <b>🧪 Cap’s experiment from the winners:</b>{p.weekly!.experiments!.map(e => <div key={e.review_id}>{e.text}</div>)}
            </div>
          )}
          {actions(p)}
          </div>
        </details>
      ))}
      {mirrors.length > 0 && <p style={{ fontSize: 14.5, color: 'var(--text-subtle)', margin: '4px 0 8px' }}>No plan needed (they repost automatically): {mirrors.map(a => `${a.handle} ← ${(data.accounts ?? []).find(x => x.id === a.mirrors_account_id)?.handle || a.mirrors_account_id}`).join(' · ')}</p>}
      {weekly.length > 0 && monthlyApproved && <button style={btn} disabled={!!busy} onClick={() => run('w', { action: 'propose_weekly' }, d => `Cap set ${(d.plans as unknown[]).length} account weeks. Live ones stay as they are; any you declined come back for your yes, with your notes.`)}>{busy === 'w' ? 'Planning…' : 'Ask Cap to plan the accounts without a week'}</button>}
      {weeklyApproved && <button style={btn} disabled={!!busy} onClick={() => run('r', { action: 'retire_cadence' }, d => d.error ? String(d.error) : `Preview: this would retire ${(d.goals_retired as string[]).length} old November 11 quota goals (kept, not deleted) and add ${(d.goals_created as string[]).length} goals from the plan. Press again to confirm.`)}>Retire the old daily quotas…</button>}
      {msg.startsWith('Preview:') && <button style={{ ...primary, marginLeft: 8 }} disabled={!!busy} onClick={() => run('r2', { action: 'retire_cadence', confirm: true }, d => `Done. Retired ${(d.goals_retired as string[]).length} old goals and added ${(d.goals_created as string[]).length} from Cap’s plan. Backup saved first.`)}>Confirm</button>}

      <details className="pp-acct" style={{ ...card, marginTop: 28 }}>
        <summary><b className="pp-h">🧭 Cap’s notes and goals this week</b><ChevronDown size={18} className="pp-chev" /></summary>
        <div className="pp-in"><CapReport part="rest" /></div>
      </details>
    </div>
  )
}

const css = `
.pp{padding:4px 2px;max-width:1180px;color:var(--text)}
.pp button{font-family:inherit}
.pp-wait{all:unset;box-sizing:border-box;cursor:pointer;width:100%;display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;background:var(--needs-bg);border:2px solid var(--needs);border-radius:16px;padding:14px 18px;margin-bottom:12px;font-size:16px}
.pp-wait:focus-visible{outline:2px solid var(--act);outline-offset:2px}
.pp-wait>span{font-size:22px}
.pp-wait b{font-weight:600}
.pp-wait em{margin-left:auto;font-style:normal;font-weight:600;color:var(--needs)}
.pp-next{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-top:12px}
.pp-next>div{display:flex;gap:14px;align-items:center;border-radius:16px;padding:14px 16px;color:#fff}
.pp-next>div>span{font-size:30px}
.pp-next div div{display:flex;flex-direction:column;font-size:14px;line-height:1.4}
.pp-next b{font-size:20px;font-weight:600;line-height:1.2}
.pp-month{display:flex;flex-direction:column;gap:14px}
.pp-acct summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap;padding:12px 16px;font-size:14px}
.pp-acct summary::-webkit-details-marker{display:none}
.pp-acct summary:focus-visible{outline:2px solid var(--act);border-radius:14px}
.pp-n{font-size:24px;font-weight:600;min-width:32px;text-align:right;line-height:1}
.pp-per{width:56px}
.pp-h{font-size:16px;font-weight:600}
.pp-acct summary em{font-style:normal;font-weight:600}
.pp-chev{margin-left:auto;transition:transform .15s}
.pp-acct[open] .pp-chev{transform:rotate(180deg)}
.pp-in{border-top:1px solid var(--border);padding:12px 16px 16px}
`
