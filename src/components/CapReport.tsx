'use client'
import { useCallback, useEffect, useState } from 'react'
import { useDataChanged } from '@/lib/useDataChanged'

// Dec 8 · Cap's weekly report (Part E): one card per branch. Where every goal stands against its stepping
// stone and its north star, what Cap did this week and why, the lesson from the last event, and Her's
// one-number questions (seats so far, paying guests, listens). Shown on Home, at the top of Plan and in Goals.
type Ask = { key: string; goal_id: number; question: string }
type Acct = { account_id: string; handle: string; posts: number; invite_share: number; lean_days: string[]; why: string | null; overridden: boolean; plan_id: string }
type Goal = { id: number; line: string; target: number; branch: string | null; metric: string; target_by: string | null; event_date: string | null }
type Report = {
  frame_line: string; growth: string; resets_paused_until: string | null; reset_push_from?: string | null
  branches: { branch: string; name: string; lines: string[]; accounts: Acct[]; lesson: string | null; plan_note?: string | null }[]
  goals: Goal[]; asks: Ask[]
}

const box = { border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', background: 'var(--bg)' } as const
const btn = { border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', borderRadius: 9, padding: '6px 12px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', minHeight: 32 } as const
const input = { width: 80, fontSize: 16, padding: '6px 10px', borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'inherit' } as const
const post = (body: object) => fetch('/api/cap/campaign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup.' }))

const md = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// Dec 29: Plan shows Her's questions on top (part="asks") and the rest folded under the calendar (part="rest").
export default function CapReport({ compact = false, part }: { compact?: boolean; part?: 'asks' | 'rest' }) {
  const [r, setR] = useState<Report | null>(null)
  const [vals, setVals] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<number | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const load = useCallback(async () => { const d = await fetch('/api/cap/campaign').then(x => x.json()).catch(() => null); if (d?.branches) setR(d) }, [])
  useEffect(() => { load() }, [load])
  useDataChanged(load)
  if (!r) return null
  if (part === 'asks' && !r.asks.length) return null
  const live = r.branches.filter(b => b.lines.length || b.accounts.some(a => a.why))
  if (!live.length && !r.asks.length && compact) return null

  async function act(label: string, body: object, ok: (d: Record<string, unknown>) => string) {
    setBusy(label); setMsg('')
    const d = await post(body); setBusy('')
    if (d.error) setMsg(String(d.error)); else { setMsg(ok(d)); if (d.report) setR(d.report as Report) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {part !== 'asks' && <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', margin: 0 }}>🧭 Cap’s week: {r.frame_line}</p>}

      {part !== 'rest' && r.asks.map(a => (
        <div key={a.goal_id + a.key} style={{ ...box, borderColor: '#B7791F' }}>
          <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--text)', lineHeight: 1.4 }}><b>Her asks:</b> {a.question}</p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input inputMode="numeric" style={input} value={vals[a.goal_id + a.key] ?? ''} onChange={e => setVals(v => ({ ...v, [a.goal_id + a.key]: e.target.value }))} placeholder="#" />
            <button style={{ ...btn, background: '#5A4FCF', color: '#fff', borderColor: '#5A4FCF' }} disabled={!!busy || !/^\d+$/.test((vals[a.goal_id + a.key] ?? '').trim())}
              onClick={() => act('a' + a.goal_id, { action: 'answer', goal_id: a.goal_id, key: a.key, value: Number(vals[a.goal_id + a.key]) }, d => `Saved. ${d.line ?? ''}${d.closed ? ` Cap’s lesson: ${d.closed}` : ''}${d.steer ? ' It fell behind, so Cap re-steered the week.' : ''}`)}>Save</button>
            <button style={btn} disabled={!!busy} onClick={() => act('s' + a.goal_id, { action: 'answer', goal_id: a.goal_id, key: a.key, value: null }, d => String(d.line ?? 'Skipped.'))}>Skip</button>
          </div>
        </div>
      ))}

      {part !== 'asks' && r.resets_paused_until && r.resets_paused_until >= new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) && <p style={{ margin: 0, fontSize: 14, color: 'var(--text)' }}>No Resets until after {md(r.resets_paused_until)}.{r.reset_push_from ? ` Daily invites ${r.reset_push_from > new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) ? 'start' : 'started'} ${md(r.reset_push_from)}.` : ''}</p>}

      {part !== 'asks' && r.branches.map(b => (
        <div key={b.branch} style={box}>
          <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{b.name}</p>
          {b.lines.length ? b.lines.map((l, i) => <p key={i} style={{ margin: '0 0 4px', fontSize: 14.5, color: 'var(--text)', lineHeight: 1.45 }}>{l}</p>)
            : <p style={{ margin: 0, fontSize: 14, color: 'var(--text-subtle)' }}>{b.plan_note ?? 'No event on the plan in the next five weeks, so nothing to steer toward yet.'}</p>}
          {b.lines.length > 0 && b.plan_note && <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--text-subtle)' }}>{b.plan_note}</p>}
          {b.branch === 'wfh' && b.lines.length > 0 && <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--text-subtle)' }}>{r.growth}</p>}
          {b.lesson && <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-subtle)' }}>📒 Cap’s lesson: {b.lesson}</p>}
          {!compact && b.accounts.filter(a => a.why || a.overridden).map(a => (
            <div key={a.account_id} style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text)', lineHeight: 1.45 }}><b>{a.handle}</b> · {a.posts} posts · {Math.round(a.invite_share * 100)}% invite. {a.why}</p>
              {!a.overridden && <button style={{ ...btn, marginTop: 6 }} disabled={!!busy} onClick={() => act('o' + a.plan_id, { action: 'override', plan_id: a.plan_id }, () => `${a.handle} is back on the starting counts this week. Cap leaves it until Monday.`)}>Use the starting counts this week</button>}
            </div>
          ))}
          {!compact && r.goals.filter(g => g.branch === b.branch).map(g => (
            <div key={g.id} style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
              {editing === g.id ? (<>
                <span style={{ color: 'var(--text-subtle)' }}>Target for {g.event_date}:</span>
                <input inputMode="numeric" style={{ ...input, width: 70, fontSize: 14 }} value={vals['t' + g.id] ?? String(g.target)} onChange={e => setVals(v => ({ ...v, ['t' + g.id]: e.target.value }))} />
                <button style={btn} disabled={!!busy} onClick={() => { setEditing(null); act('t' + g.id, { action: 'target', goal_id: g.id, target: Number(vals['t' + g.id] ?? g.target) }, () => 'Target saved. Cap won’t change yours.') }}>Save</button>
              </>) : <button style={{ ...btn, padding: '3px 8px', fontSize: 14 }} onClick={() => setEditing(g.id)}>Change the {g.event_date ? md(g.event_date) : ''} target ({g.target}{g.target_by === 'mandi' ? ', yours' : ', Cap’s'})</button>}
            </div>
          ))}
        </div>
      ))}

      {!compact && part !== 'asks' && <div><button style={btn} disabled={!!busy} onClick={() => act('steer', { action: 'steer' }, d => String(d.receipt ?? 'Cap steered the week.'))}>{busy === 'steer' ? 'Cap is steering…' : 'Have Cap re-steer the week now'}</button></div>}
      {msg && <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-subtle)' }}>{msg}</p>}
    </div>
  )
}
