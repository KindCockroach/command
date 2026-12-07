'use client'
import { useEffect, useState } from 'react'
import { Loader2, CalendarClock, Layers, Wand2, Target } from 'lucide-react'
import type { ContentPiece } from '@/lib/db'

// Dec 4: a card's moves inside an account (lib/cardOps.ts via /api/cardops):
// • When: move it to another day / time on the calendar.
// • Series: group it with other posts under one name (part numbers follow the order she adds them).
// • Match the final: she changed things while making it. Cap hears the final, Ed rewrites the
//   on-screen text and captions to match it (her note wins).

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export default function CardOps({ post, due, accent, onChanged }: { post: ContentPiece; due?: string | null; accent: string; onChanged?: () => void }) {
  const [date, setDate] = useState((due ?? '').slice(0, 10) || '')
  const [time, setTime] = useState((due ?? '').slice(11, 16) || '')
  const [series, setSeries] = useState(post.series?.name ?? '')
  const [known, setKnown] = useState<{ name: string; count: number; purpose?: string }[]>([])
  const savedPurpose = known.find(s => s.name.toLowerCase() === (post.series?.name ?? '').toLowerCase())?.purpose ?? ''
  const [purpose, setPurpose] = useState<string | null>(null)   // null = showing what's saved
  const purposeText = purpose ?? savedPurpose
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'move' | 'series' | 'purpose' | 'realign' | null>(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  // When the card reloads with a new date or series, show it (adjusted during render, not in an effect).
  const [seen, setSeen] = useState({ due, series: post.series?.name ?? '' })
  if (seen.due !== due || seen.series !== (post.series?.name ?? '')) {
    setSeen({ due, series: post.series?.name ?? '' })
    setDate((due ?? '').slice(0, 10) || ''); setTime((due ?? '').slice(11, 16) || ''); setSeries(post.series?.name ?? ''); setPurpose(null)
  }
  const loadKnown = () => fetch('/api/cardops?series=1').then(r => r.json()).then(d => setKnown(Array.isArray(d?.series) ? d.series : [])).catch(() => {})
  useEffect(() => { loadKnown() }, [])

  const call = async (kind: 'move' | 'series' | 'purpose' | 'realign', body: Record<string, unknown>, ok: (r: Record<string, unknown>) => string) => {
    setBusy(kind); setErr(''); setMsg('')
    const r = await fetch('/api/cardops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => null)
    setBusy(null)
    if (!r || r.error) { setErr(r?.error ?? 'Couldn’t do that. Try again.'); return }
    setMsg(ok(r)); onChanged?.(); window.dispatchEvent(new Event('rise-data-changed'))
    if (kind === 'series' || kind === 'purpose') { await loadKnown(); setPurpose(null) }
  }

  const row: React.CSSProperties = { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }
  const input: React.CSSProperties = { font: 'inherit', fontSize: '12px', color: 'var(--text)', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '8px', padding: '5px 8px' }
  const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 12px', borderRadius: '999px', border: `1px solid ${accent}`, background: 'transparent', color: 'var(--text)', fontWeight: 800, fontSize: '11px', cursor: 'pointer', fontFamily: 'inherit' }
  const lbl: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-subtle)', minWidth: '78px' }
  const spin = <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} />

  return (
    <div onClick={e => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px 12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-raised, var(--surface))' }}>
      <div style={row}>
        <span style={lbl}><CalendarClock size={11} /> When</span>
        <input type="date" aria-label="Day" value={date} min={today()} onChange={e => setDate(e.target.value)} style={input} />
        <input type="time" aria-label="Time (optional)" value={time} onChange={e => setTime(e.target.value)} style={input} />
        <button type="button" style={btn} disabled={!date || busy === 'move'}
          onClick={() => call('move', { action: 'reschedule', id: post.id, date, time: time || null }, r => `Moved to ${r.date}${r.time ? ` ${r.time}` : ''}${r.from ? ` (was ${r.from})` : ''}.`)}>
          {busy === 'move' ? spin : null}{due ? 'Reschedule' : 'Put on the calendar'}
        </button>
      </div>
      <div style={row}>
        <span style={lbl}><Layers size={11} /> Series</span>
        <input list={`series-${post.id}`} aria-label="Series name" value={series} placeholder="Name a series or pick one" onChange={e => setSeries(e.target.value)} style={{ ...input, flex: '1 1 160px' }} />
        <datalist id={`series-${post.id}`}>{known.map(s => <option key={s.name} value={s.name}>{`${s.count} post${s.count === 1 ? '' : 's'}`}</option>)}</datalist>
        {post.series?.name && <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-subtle)' }}>part {post.series.part ?? '?'}</span>}
        <button type="button" style={btn} disabled={busy === 'series' || series.trim() === (post.series?.name ?? '')}
          onClick={() => call('series', { action: 'series', ids: [post.id], name: series }, r => r.name ? `In “${r.name}” as part ${(r.cards as { part: number }[])[0]?.part}.` : 'Taken out of its series.')}>
          {busy === 'series' ? spin : null}{series.trim() ? 'Add to series' : 'Take out'}
        </button>
      </div>
      {post.series?.name && (
        <div style={row}>
          <span style={lbl}><Target size={11} /> Series is for</span>
          <input aria-label={`What the series ${post.series.name} is for`} value={purposeText} maxLength={500}
            placeholder={`What is “${post.series.name}” for? One line. Ed writes every caption in it to this.`}
            onChange={e => setPurpose(e.target.value)} style={{ ...input, flex: '1 1 200px' }} />
          <button type="button" style={btn} disabled={busy === 'purpose' || purposeText.trim() === savedPurpose.trim()}
            onClick={() => call('purpose', { action: 'series_purpose', name: post.series!.name, purpose: purposeText }, r => r.purpose ? `Saved. Ed writes every “${r.name}” caption to it.` : `Cleared the purpose of “${r.name}”.`)}>
            {busy === 'purpose' ? spin : null}{purposeText.trim() || !savedPurpose ? 'Save' : 'Clear'}
          </button>
        </div>
      )}
      <div style={row}>
        <span style={lbl}><Wand2 size={11} /> Final</span>
        <input aria-label="What changed while making it" value={note} placeholder="What changed while you made it? (optional)" onChange={e => setNote(e.target.value)} style={{ ...input, flex: '1 1 200px' }} />
        <button type="button" style={btn} disabled={busy === 'realign'} title="Cap hears the final; Ed matches the on-screen text and captions to it"
          onClick={() => call('realign', { action: 'realign', id: post.id, note }, () => { setNote(''); return 'Tan is listening to the final; Ed matches the on-screen text and captions. Back on this card in about a minute.' })}>
          {busy === 'realign' ? spin : null}Match the final
        </button>
      </div>
      {msg && <p role="status" style={{ fontSize: '12px', color: '#2E8B60', fontWeight: 700, margin: 0 }}>{msg}</p>}
      {err && <p role="alert" style={{ fontSize: '12px', color: '#C0392B', margin: 0 }}>{err}</p>}
    </div>
  )
}
