'use client'
import { useState, useEffect, useCallback } from 'react'
import { Loader2, Eye } from 'lucide-react'

// Phase 8 · C3a: every automation in one list. Read-only: nothing here sends or switches anything.
type Step = { email_key: string; title: string; when: string; status: string }
type Auto = {
  id: string; name: string; branch: string; built_in: 'reset' | 'welcome' | null
  trigger: string; steps: Step[]; excludes: string[]
  live: boolean; switch_note: string
  in_now: number; in_now_note: string
  next: { title: string; date: string | null; count: number } | null
}
type Dec = { email: string; name: string; reason: string }
type DryStep = { email_key: string; title: string; send_on: string | null; this_week: boolean; due: boolean; blockers: string[]; send: Dec[]; skip: Dec[] }
type Dry = { id: string; kind: 'reset' | 'welcome' | 'custom'; today: string; week_end: string; live: boolean; about: string; steps: DryStep[]; this_week: { would_send: number; people: number }; error?: string }

const miniLbl = { fontSize: '10.5px', fontWeight: 800 as const, textTransform: 'uppercase' as const, letterSpacing: '0.05em', color: 'var(--text-subtle)' }
const btn = { display: 'inline-flex', alignItems: 'center', gap: '6px', border: '1px solid var(--border)', borderRadius: '9px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: 'transparent', color: 'var(--text)' }
const nice = (d: string | null) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''
const who = (d: Dec) => d.name || d.email

export default function AutomationsPanel() {
  const [list, setList] = useState<Auto[]>([])
  const [loading, setLoading] = useState(true)
  const [dry, setDry] = useState<Record<string, Dry | 'loading'>>({})

  const load = useCallback(async () => {
    setLoading(true)
    const r = await fetch('/api/automations').then(x => x.json()).catch(() => ({ automations: [] }))
    setList(r.automations || []); setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { const on = () => { load() }; window.addEventListener('rise-data-changed', on); return () => window.removeEventListener('rise-data-changed', on) }, [load])

  const runDry = async (id: string) => {
    if (dry[id] && dry[id] !== 'loading') { setDry(d => { const n = { ...d }; delete n[id]; return n }); return }
    setDry(d => ({ ...d, [id]: 'loading' }))
    const r = await fetch(`/api/automations?dry=${encodeURIComponent(id)}`).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setDry(d => ({ ...d, [id]: r }))
  }

  if (loading && !list.length) return <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}><Loader2 size={13} className="qc-spin" /> Loading automations…</div>

  return (
    <div style={{ display: 'grid', gap: '10px' }}>
      <p style={{ fontSize: '12px', color: 'var(--text-subtle)', margin: 0 }}>
        Each one: what starts it, the emails and their days, who&rsquo;s left out. Every automation is off until you switch it on. A dry run shows who would get what this week; it never sends.
      </p>
      {list.map(a => {
        const d = dry[a.id]
        return (
          <div key={a.id} style={{ border: '1px solid var(--border)', borderRadius: '11px', padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text)' }}>{a.name}</span>
              <span title={a.switch_note} style={{ fontSize: '10.5px', fontWeight: 800, padding: '2px 8px', borderRadius: '999px', background: a.live ? '#DCFCE7' : 'var(--bg)', color: a.live ? '#15803D' : 'var(--text-subtle)', border: a.live ? 0 : '1px solid var(--border)' }}>{a.live ? 'ON' : 'OFF'}</span>
              <span style={{ ...miniLbl, marginLeft: 'auto' }}>{a.branch === 'wfh' ? 'WFH' : 'Joyful Media'}</span>
            </div>
            <div style={{ fontSize: '12.5px', color: 'var(--text)', marginTop: '6px' }}><b>Starts when:</b> {a.trigger}</div>
            <div style={{ display: 'grid', gap: '3px', marginTop: '6px' }}>
              {a.steps.map(s => (
                <div key={s.email_key} style={{ fontSize: '12px', color: 'var(--text)', display: 'flex', gap: '8px' }}>
                  <span style={{ minWidth: '128px', color: 'var(--text-subtle)' }}>{s.when}</span>
                  <span>{s.title}</span>
                  <span style={{ marginLeft: 'auto', color: s.status === 'approved' ? '#15803D' : 'var(--text-subtle)' }}>{s.status}</span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '6px' }}><b>Left out:</b> {a.excludes.join(' · ')}</div>
            <div style={{ fontSize: '12px', color: 'var(--text)', marginTop: '6px' }}>
              {a.built_in === 'welcome'
                ? <>In it now: {a.in_now_note.toLowerCase()}.</>
                : <>In it now: <b>{a.in_now}</b> {a.in_now === 1 ? 'person' : 'people'} with an email still ahead{a.next ? <> · next: <b>{a.next.title}</b> on {nice(a.next.date)} {a.next.count ? <>to {a.next.count}</> : '(no one yet)'}</> : ' · nothing left to send for the last Reset'}.</>}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '4px' }}>{a.switch_note}</div>
            <div style={{ marginTop: '8px' }}>
              <button style={btn} onClick={() => runDry(a.id)}>{d === 'loading' ? <Loader2 size={13} className="qc-spin" /> : <Eye size={13} />} {d && d !== 'loading' ? 'Hide dry run' : 'Dry run: this week'}</button>
            </div>
            {d && d !== 'loading' && <DryView d={d} />}
          </div>
        )
      })}
    </div>
  )
}

function DryView({ d }: { d: Dry }) {
  if (d.error) return <div style={{ fontSize: '12px', color: 'var(--gold)', marginTop: '8px' }}>{d.error}</div>
  const week = d.steps.filter(s => s.this_week)
  const later = d.steps.filter(s => !s.this_week)
  if (d.kind === 'welcome') return (
    <div style={{ marginTop: '8px', borderTop: '1px dashed var(--border)', paddingTop: '8px', display: 'grid', gap: '8px' }}>
      <div style={{ fontSize: '12px', color: 'var(--text)' }}>{d.about} Nothing was sent.</div>
      {d.steps.map(s => <StepRow key={s.email_key} s={s} label="On the list, not welcomed yet" />)}
    </div>
  )
  return (
    <div style={{ marginTop: '8px', borderTop: '1px dashed var(--border)', paddingTop: '8px', display: 'grid', gap: '8px' }}>
      <div style={{ fontSize: '12px', color: 'var(--text)' }}>
        <b>{nice(d.today)} – {nice(d.week_end)}:</b> {d.this_week.would_send} email{d.this_week.would_send === 1 ? '' : 's'} to {d.this_week.people} {d.this_week.people === 1 ? 'person' : 'people'} would go out{d.live ? '' : ' if it were on'}. {d.about} Nothing was sent.
      </div>
      {week.length === 0 && <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Nothing falls in this week.</div>}
      {week.map(s => <StepRow key={s.email_key} s={s} />)}
      {later.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: '11.5px', color: 'var(--text-subtle)' }}>Other steps for this Reset (outside this week) ({later.length})</summary>
          <div style={{ display: 'grid', gap: '8px', marginTop: '6px' }}>{later.map(s => <StepRow key={s.email_key} s={s} />)}</div>
        </details>
      )}
    </div>
  )
}

function StepRow({ s, label = 'Would get it' }: { s: DryStep; label?: string }) {
  return (
    <div style={{ fontSize: '12px', color: 'var(--text)' }}>
      <div><b>{s.title}</b>{s.send_on ? <> · {nice(s.send_on)}{s.due ? ' (due)' : ''}</> : ''}</div>
      {s.blockers.length > 0 && <div style={{ color: 'var(--gold)', marginTop: '2px' }}>Held: {s.blockers.join(' ')}</div>}
      <div style={{ marginTop: '2px' }}>{label} ({s.send.length}): {s.send.length ? s.send.map(who).join(', ') : 'no one'}</div>
      {s.skip.length > 0 && (
        <details style={{ marginTop: '2px' }}>
          <summary style={{ cursor: 'pointer', color: 'var(--text-subtle)' }}>Left out ({s.skip.length})</summary>
          <div style={{ display: 'grid', gap: '2px', marginTop: '3px' }}>{s.skip.map(x => <div key={x.email} style={{ color: 'var(--text-subtle)' }}>{who(x)}: {x.reason}</div>)}</div>
        </details>
      )}
    </div>
  )
}
