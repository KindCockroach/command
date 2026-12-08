'use client'
// Phase 8 · C4: What's working. Per email: how many people got it, opened it, clicked, and bought
// something within 14 days. Numbers only; Cap's suggestions come later. Read-only.
import { useCallback, useEffect, useState } from 'react'
import { useDataChanged } from '@/lib/useDataChanged'
import type { EmailResults as Results } from '@/lib/emailResults'

const RANGES = [{ days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 0, label: 'All' }]
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–')
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })

export default function EmailResults() {
  const [days, setDays] = useState(30)
  const [d, setD] = useState<Results | null>(null)
  const load = useCallback(() => {
    fetch(`/api/email/results${days ? `?days=${days}` : ''}`).then(r => r.json()).then(x => setD(x?.rows ? x : null)).catch(() => setD(null))
  }, [days])
  useEffect(() => { load() }, [load])
  useDataChanged(load)

  const cell: React.CSSProperties = { padding: '7px 8px', fontSize: '13px', color: 'var(--text)', textAlign: 'right', whiteSpace: 'nowrap' }
  const head: React.CSSProperties = { ...cell, fontSize: '12px', color: 'var(--ink-muted)', fontWeight: 700, borderBottom: '1px solid var(--border)' }
  const t = d?.tracking

  return (
    <div>
      <p style={{ fontSize: '13px', color: 'var(--ink-muted)', margin: '0 0 10px' }}>
        Every email RISE sent, and what people did next. Counts are people. &ldquo;Bought&rdquo; = bought anything within 14 days of that email.
      </p>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {RANGES.map(r => (
          <button key={r.days} className={`rp-pill ${days === r.days ? 'rp-primary' : 'rp-secondary'}`} aria-pressed={days === r.days} onClick={() => setDays(r.days)} style={{ minHeight: 32, padding: '5px 12px' }}>{r.label}</button>
        ))}
      </div>
      {d && t && (!t.opens || !t.clicks) && (
        <p style={{ fontSize: '13px', color: 'var(--needs)', background: 'var(--needs-bg)', borderRadius: 10, padding: '8px 10px', margin: '0 0 10px' }}>
          {!t.delivered
            ? 'Resend hasn’t sent RISE any delivered / opened / clicked events yet, so those columns stay empty. Setup step for you is on your Admin Day note.'
            : !t.opens ? 'Delivered is coming in, but no opens yet: open tracking may be off in Resend.' : 'Opens are coming in, but no clicks yet: click tracking may be off in Resend.'}
        </p>
      )}
      {!d ? <p style={{ fontSize: '13px', color: 'var(--ink-muted)' }}>Loading…</p>
        : !d.rows.length ? <p style={{ fontSize: '13px', color: 'var(--ink-muted)' }}>No emails sent in this window.</p>
        : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={{ ...head, textAlign: 'left' }}>Email</th>
                <th style={head}>Sent</th><th style={head}>Opened</th><th style={head}>Clicked</th><th style={head}>Bought</th><th style={head}>Bounced</th>
              </tr></thead>
              <tbody>
                {d.rows.map(r => (
                  <tr key={r.key} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ ...cell, textAlign: 'left', whiteSpace: 'normal', minWidth: 180 }}>
                      <div style={{ fontWeight: 600 }}>{r.subject}</div>
                      <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>{r.product ?? 'one-off'} · {day(r.first_at)}{r.last_at.slice(0, 10) !== r.first_at.slice(0, 10) ? `–${day(r.last_at)}` : ''}{r.failed ? ` · ${r.failed} failed` : ''}</div>
                    </td>
                    <td style={cell}>{r.sent}</td>
                    <td style={cell}>{t?.opens ? <>{r.opened} <span style={{ color: 'var(--ink-muted)' }}>{pct(r.opened, r.sent)}</span></> : '–'}</td>
                    <td style={cell}>{t?.clicks ? <>{r.clicked} <span style={{ color: 'var(--ink-muted)' }}>{pct(r.clicked, r.sent)}</span></> : '–'}</td>
                    <td style={cell} title={r.bought_products.join(', ')}>{r.bought ? <span style={{ color: 'var(--done)', fontWeight: 700 }}>{r.bought}</span> : 0}</td>
                    <td style={cell}>{r.bounced || r.complained ? <span style={{ color: 'var(--needs)' }}>{r.bounced + r.complained}</span> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  )
}
