'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, ArrowRight, Sparkles, MessageCircle, Send, Loader2, ChevronRight, X } from 'lucide-react'
import { linksForMove, MOVE_DESTINATIONS, type MoveLink } from '@/lib/moveLinks'

type Move = { title: string; why: string; where?: string; links?: MoveLink[] }
type Orders = { generated_at: string; doing: string[]; your_move: Move[] }
type Msg = { role: 'user' | 'assistant'; content: string }
type Acct = { id: string; handle: string }

// Jump anywhere in the station (Dashboard listens for station:navigate).
const go = (view: string) => window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view } }))
// Open one account (same path Approve uses: the account opens on all its posts).
const openAccount = (id: string) => {
  try { localStorage.setItem('station-flip-account', id); localStorage.setItem('station-flip-bucket', 'all') } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent('rise:account-open', { detail: { account: id, bucket: 'all' } }))
  go('accounts')
}
const follow = (l: MoveLink) => l.account ? openAccount(l.account) : go(MOVE_DESTINATIONS[l.to]?.view ?? l.to)
const THREADS_KEY = 'rise-yourmove-threads-v1'

// "Your move" — the Commander commanding Mandi back. She runs RISE autonomously and
// tells Mandi the human-only next actions, ranked by cash impact. Cached once/day.
// Every move links to where it's done; "Ask about this" opens a real back-and-forth.
export default function CommanderOrders() {
  const [orders, setOrders] = useState<Orders | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [err, setErr] = useState('')
  const [accounts, setAccounts] = useState<Acct[]>([])
  useEffect(() => { fetch('/api/accounts').then(r => r.json()).then(d => { if (Array.isArray(d)) setAccounts(d.map((a: Acct) => ({ id: a.id, handle: a.handle }))) }).catch(() => {}) }, [])
  // Ask the Commander about a move — one thread per move, kept for this brief.
  const [askIdx, setAskIdx] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [askBusy, setAskBusy] = useState(false)
  const [threads, setThreads] = useState<{ brief: string; byTitle: Record<string, Msg[]> }>({ brief: '', byTitle: {} })
  const threadEnd = useRef<HTMLDivElement>(null)
  useEffect(() => { try { const s = localStorage.getItem(THREADS_KEY); if (s) setThreads(JSON.parse(s)) } catch { /* fresh */ } }, [])
  const saveThreads = (t: typeof threads) => { setThreads(t); try { localStorage.setItem(THREADS_KEY, JSON.stringify(t)) } catch { /* ok */ } }
  const threadFor = (title: string) => (orders && threads.brief === orders.generated_at ? threads.byTitle[title] : undefined) ?? []
  useEffect(() => { threadEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [threads, askIdx, askBusy])
  // Check items off as you do them. DURABLE (not per-day) + told to the server so
  // the Commander never re-suggests a task you've already handled, even reworded.
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  useEffect(() => { try { const s = localStorage.getItem('rise-yourmove-checked'); if (s) setChecked(JSON.parse(s)) } catch { /* fresh */ } }, [])
  const toggleChecked = (title: string) => setChecked(c => {
    const nowDone = !c[title]
    const n = { ...c, [title]: nowDone }
    try { localStorage.setItem('rise-yourmove-checked', JSON.stringify(n)) } catch { /* ok */ }
    fetch('/api/commander/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nowDone ? { done: title } : { undone: title }) }).catch(() => {})
    return n
  })

  const ask = async (m: Move) => {
    const text = q.trim()
    if (!text || askBusy || !orders) return
    const prior = threadFor(m.title)
    const mine: Msg[] = [...prior, { role: 'user', content: text }]
    const put = (msgs: Msg[]) => saveThreads({ brief: orders.generated_at, byTitle: { ...(threads.brief === orders.generated_at ? threads.byTitle : {}), [m.title]: msgs } })
    put(mine); setQ(''); setAskBusy(true)
    // The first message carries the move so the Commander knows what "this" is.
    const context = `In today's "Your Move" briefing you told me: "${m.title}" — ${m.why}${m.where ? ` (where: ${m.where})` : ''}.\n\nMy question: `
    const send = mine.map((x, i) => i === 0 ? { ...x, content: context + x.content } : x)
    let reply: string
    try {
      const d = await fetch('/api/commander/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: send }) }).then(r => r.json())
      reply = d.reply || d.error || 'No answer came back — try again.'
    } catch { reply = 'Connection error — try again.' }
    put([...mine, { role: 'assistant', content: reply }])
    setAskBusy(false)
  }

  const label = (l: MoveLink) => l.account ? (accounts.find(a => a.id === l.account)?.handle ?? 'Account') : (MOVE_DESTINATIONS[l.to]?.label ?? l.to)

  const load = useCallback((refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true)
    fetch(`/api/commander/orders${refresh ? '?refresh=1' : ''}`)
      .then(r => r.json())
      .then(d => { if (d.orders) { setOrders(d.orders); setErr('') } else setErr(d.error || 'Could not brief right now') })
      .catch(() => setErr('Connection error'))
      .finally(() => { setLoading(false); setRefreshing(false) })
  }, [])
  useEffect(() => { load() }, [load])

  return (
    <div className="rise-magic" style={{ borderRadius: '16px', border: '1px solid var(--border)', background: 'linear-gradient(160deg, var(--surface), var(--surface-raised))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '9px', padding: '13px 16px', borderBottom: '1px solid var(--border)' }}>
        <span style={{ fontSize: '18px' }}>⚡</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: '14px', fontWeight: 900, color: 'var(--text)', letterSpacing: '-0.01em' }}>Your move</p>
          <p style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Your ranked priorities right now — projects, content &amp; money, highest-impact first</p>
        </div>
        <button onClick={() => load(true)} disabled={refreshing || loading} title="Re-brief now"
          style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '6px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
          <RefreshCw size={12} style={refreshing ? { animation: 'spin 1s linear infinite' } : undefined} /> {refreshing ? 'Thinking…' : 'Re-brief'}
        </button>
      </div>

      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {loading && <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>The Commander is reading your station…</p>}
        {!loading && err && <p style={{ fontSize: '12px', color: '#E0912F' }}>{err}</p>}

        {orders && (
          <>
            {/* YOUR MOVE — the human-only actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
              {orders.your_move.length === 0 && (
                <p style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Nothing blocking you right now — I&apos;m handling it. Keep the ideas coming. 🌊</p>
              )}
              {orders.your_move.map((m, i) => {
                const done = !!checked[m.title]
                const links = linksForMove(m, accounts)
                const thread = threadFor(m.title)
                const open = askIdx === i
                return (
                <div key={i} style={{ display: 'flex', gap: '11px', padding: '11px 12px', borderRadius: '12px', background: 'var(--surface)', border: `1px solid ${done ? 'var(--border)' : i === 0 ? 'var(--purple)' : 'var(--border)'}`, boxShadow: !done && i === 0 ? 'var(--shadow-sm)' : 'none', opacity: done ? 0.55 : 1, transition: 'opacity .15s' }}>
                  <button onClick={() => toggleChecked(m.title)} title={done ? 'Mark not done' : 'Check off — done'}
                    style={{ flexShrink: 0, width: '24px', height: '24px', borderRadius: '8px', border: done ? 'none' : `2px solid ${i === 0 ? 'var(--purple)' : 'var(--border)'}`, background: done ? '#2E8B60' : 'transparent', color: done ? '#fff' : i === 0 ? 'var(--purple)' : 'var(--text-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 900, cursor: 'pointer' }}>{done ? '✓' : i + 1}</button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* Title opens the first place this move is about */}
                    {links[0] ? (
                      <button onClick={() => follow(links[0])} className="ym-title" title={`Open ${label(links[0])}`}
                        style={{ all: 'unset', cursor: 'pointer', display: 'inline', fontSize: '13.5px', fontWeight: 800, color: 'var(--text)', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none' }}>
                        {m.title} <ChevronRight size={13} style={{ display: 'inline', verticalAlign: '-2px', color: 'var(--purple)' }} />
                      </button>
                    ) : (
                      <p style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--text)', lineHeight: 1.3, textDecoration: done ? 'line-through' : 'none' }}>{m.title}</p>
                    )}
                    <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.45, marginTop: '2px' }}>{m.why}</p>
                    {m.where && !links.length && <p style={{ fontSize: '10.5px', color: 'var(--purple)', fontWeight: 700, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '4px' }}><ArrowRight size={11} /> {m.where}</p>}

                    {/* Go-there links + Ask */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                      {links.map((l, k) => (
                        <button key={k} onClick={() => follow(l)} className="ym-chip"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '999px', border: '1px solid var(--purple)', background: k === 0 ? 'var(--purple)' : 'var(--purple-light)', color: k === 0 ? '#fff' : 'var(--purple)', fontWeight: 800, fontSize: '11px', cursor: 'pointer' }}>
                          {label(l)} <ArrowRight size={11} />
                        </button>
                      ))}
                      <button onClick={() => { setAskIdx(open ? null : i); setQ('') }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '999px', border: '1px solid var(--border)', background: open ? 'var(--surface-raised)' : 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                        {open ? <><X size={11} /> Close</> : <><MessageCircle size={11} /> {thread.length ? `Chat (${thread.filter(x => x.role === 'user').length})` : 'Ask about this'}</>}
                      </button>
                    </div>

                    {/* The conversation: messages first, the box underneath — like a normal chat */}
                    {open && (
                      <div style={{ marginTop: '9px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-raised)', overflow: 'hidden' }}>
                        {(thread.length > 0 || askBusy) && (
                          <div style={{ maxHeight: '340px', overflowY: 'auto', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {thread.map((x, k) => (
                              <div key={k} style={{ alignSelf: x.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%', padding: '8px 11px', borderRadius: x.role === 'user' ? '12px 12px 3px 12px' : '12px 12px 12px 3px', background: x.role === 'user' ? 'var(--purple)' : 'var(--surface)', color: x.role === 'user' ? '#fff' : 'var(--text)', border: x.role === 'user' ? 'none' : '1px solid var(--border)' }}>
                                {x.role === 'assistant' && <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--purple)', marginBottom: '3px' }}>⚡ The Commander</p>}
                                <p style={{ fontSize: '12px', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{x.content}</p>
                              </div>
                            ))}
                            {askBusy && (
                              <div style={{ alignSelf: 'flex-start', padding: '8px 11px', borderRadius: '12px 12px 12px 3px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> Thinking…
                              </div>
                            )}
                            <div ref={threadEnd} />
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: '6px', padding: '8px', borderTop: thread.length || askBusy ? '1px solid var(--border)' : 'none' }}>
                          <textarea value={q} onChange={e => setQ(e.target.value)} autoFocus rows={1}
                            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(m) } }}
                            placeholder={thread.length ? 'Reply…' : 'e.g. what exactly is this? is $97 right?'}
                            style={{ flex: 1, minWidth: 0, resize: 'none', padding: '8px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: '12px', lineHeight: 1.4, outline: 'none', fontFamily: 'inherit', maxHeight: '120px' }} />
                          <button onClick={() => ask(m)} disabled={askBusy || !q.trim()} title="Send"
                            style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '8px 11px', borderRadius: '9px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 800, fontSize: '12px', cursor: askBusy || !q.trim() ? 'default' : 'pointer', opacity: askBusy || !q.trim() ? 0.6 : 1 }}>
                            <Send size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                )
              })}
            </div>

            {/* WHAT I'M HANDLING — the calm reassurance */}
            {orders.doing.length > 0 && (
              <div style={{ borderTop: '1px dashed var(--border)', paddingTop: '11px' }}>
                <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}><Sparkles size={11} /> I&apos;m handling</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {orders.doing.map((d, i) => (
                    <p key={i} style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.45, display: 'flex', gap: '7px' }}><span style={{ color: '#2E8B60' }}>✓</span> {d}</p>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } } .ym-title:hover { color: var(--purple) !important; text-decoration: underline !important } .ym-chip:hover { filter: brightness(1.08) }`}</style>
    </div>
  )
}
