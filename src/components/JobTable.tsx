'use client'
import { useEffect, useState } from 'react'

// Routing R1 · which model does which kind of work. Read-only: the table lives in
// lib/router.ts and the switch is the RISE_ROUTER setting on the server.
type Row = { job: string; what: string; was: string; model: string; effort: string; on: boolean }
type Data = { mode: 'off' | 'all' | 'some'; jobs: Row[] }

export default function JobTable() {
  const [d, setD] = useState<Data | null>(null)
  useEffect(() => { fetch('/api/router').then(r => r.json()).then(setD).catch(() => setD(null)) }, [])
  if (!d?.jobs?.length) return null
  const status = d.mode === 'all' ? 'On for every kind of work.' : d.mode === 'some' ? 'On for some kinds of work.' : 'Off. Everything runs on the model it ran on before.'
  const cell = { padding: '8px 10px', textAlign: 'left' as const, verticalAlign: 'top' as const, borderTop: '1px solid var(--border)' }
  return (
    <section className="rp-card" style={{ marginTop: 16 }}>
      <h3 style={{ margin: 0, fontSize: 'var(--fs-lg)' }}>Which model does what</h3>
      <p style={{ margin: '4px 0 12px', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
        Each kind of work has a starting model. {status}
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-sm)' }}>
          <thead>
            <tr style={{ color: 'var(--text-muted)' }}>
              <th style={{ ...cell, borderTop: 'none' }}>Kind of work</th>
              <th style={{ ...cell, borderTop: 'none' }}>Model when on</th>
              <th style={{ ...cell, borderTop: 'none' }}>Runs on now</th>
            </tr>
          </thead>
          <tbody>
            {d.jobs.map(r => (
              <tr key={r.job}>
                <td style={cell}>{r.what}</td>
                <td style={cell}>{r.model}{r.model.includes('effort') ? '' : `, ${r.effort} effort`}</td>
                <td style={{ ...cell, fontWeight: r.on ? 600 : 400 }}>{r.on ? 'The new model' : r.was}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
