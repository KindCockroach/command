'use client'
// Phase 8 · B2: compact receipts beside the Home chat (wide screens only, hidden on phones by CSS).
// On a wide screen the chat's own receipt blocks are hidden, so this panel carries them all,
// including the ones still waiting or in progress (11-29).
// What got routed where, what was handed off, what got made — straight from the handoff receipts.
import { withRecordLinks } from './RecordText'
import { useEffect, useState } from 'react'

type Ref = { type: string; id: number | string; label?: string }
type H = { id: string; from: string; to: string; what?: string; status: 'open' | 'done' | 'failed'; receipt?: string | null; receipt_refs?: Ref[]; updated_at: string }
const NAME: Record<string, string> = { her: 'Her', commander: 'Man', man: 'Man', cap: 'Cap', ed: 'Ed', pod: 'Pod', cora: 'Cora', ten: 'Ten', rex: 'Ed', mandi: 'You', biz: 'Biz' }
const nm = (a: string) => NAME[a] ?? a
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d` }
const go = (view: string) => window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view } }))

export default function HomeReceipts() {
  const [list, setList] = useState<H[] | null>(null)
  useEffect(() => {
    const load = () => fetch('/api/handoffs?limit=40').then(r => r.json()).then(d => {
      const hs = (d?.handoffs ?? []) as H[]
      // Only what needs Mandi (11-29): failed, or handed to her and still open. The rest: Agents › Activity.
      // This panel is the ONE place receipts show on Home (the chats show none).
      setList(hs.filter(h => h.status === 'failed' || (h.to === 'mandi' && h.status === 'open')).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 10))
    }).catch(() => setList([]))
    load()
    const t = setInterval(load, 60000)
    const on = () => load()
    window.addEventListener('rise-data-changed', on)
    return () => { clearInterval(t); window.removeEventListener('rise-data-changed', on) }
  }, [])

  const dismiss = (id: string) => fetch('/api/handoffs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'dismiss', id }) })
    .then(() => window.dispatchEvent(new Event('rise-data-changed'))).catch(() => {})
  const retry = (id: string) => fetch('/api/handoffs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'retry', id }) })
    .then(() => window.dispatchEvent(new Event('rise-data-changed'))).catch(() => {})
  // Dec 2: on a wide screen the column always holds its place (it popping in/out made the chat jump
  // sideways); when nothing needs her it says so. On a phone an empty one stays hidden (CSS).
  if (!list || list.length === 0) return (
    <aside className="rp-card hr hr-empty" aria-label="Needs you">
      <p className="hr-h">Needs you</p>
      <p className="hr-s">{list ? 'Nothing right now.' : 'Checking…'}</p>
      <button type="button" className="rp-pill rp-quiet" onClick={() => go('activity')}>All activity →</button>
    </aside>
  )
  return (
    <aside className="rp-card hr" aria-label="Needs you">
      <p className="hr-h">Needs you</p>
      {list.map(h => {
          const cards = (h.receipt_refs ?? []).filter(r => r.type === 'card').length
          return (
            <div key={h.id} className={`hr-i ${h.status}`}>
              <span className="hr-who">{nm(h.from)} → {nm(h.to)} <span className="hr-t">{ago(h.updated_at)}</span></span>
              <span className="hr-w">{withRecordLinks(h.what || '(no note)')}</span>
              {h.status === 'open' ? <span className="hr-s">{h.to === 'mandi' ? 'Waiting on you' : `${nm(h.to)} has it`}</span>
                : h.status === 'failed' ? <><span className="hr-bad">Didn’t finish{h.receipt ? `: ${h.receipt.slice(0, 90)}` : ''}</span><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button type="button" className="rp-pill rp-secondary" onClick={() => retry(h.id)}>Retry</button><button type="button" className="rp-pill rp-quiet" title="You know why: hide it. It's kept, and a retry brings it back." onClick={() => dismiss(h.id)}>Dismiss</button></span></>
                : h.receipt ? <span className="hr-s">{withRecordLinks(h.receipt.split('\n')[0].slice(0, 120))}</span> : null}
              {cards > 0 && <span className="hr-tag">{cards} card{cards === 1 ? '' : 's'}</span>}
            </div>
          )
        })}
      <button type="button" className="rp-pill rp-quiet" onClick={() => go('activity')}>All activity →</button>
    </aside>
  )
}
