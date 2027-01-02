'use client'
import { useCallback, useEffect, useState } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { Loader2, RefreshCw, ChevronDown } from 'lucide-react'
import { TalkToCapButton, TalkToCapThread } from './TalkToCap'
import GrowBox from './GrowBox'
import ApprovePost from './ApprovePost'
import PlanBriefCard from './PlanBriefCard'
import type { PlanBrief } from '@/lib/planBrief'

// Approve: everything waiting on your yes, in one window. Each thing still lives in its own tab;
// this gathers them, lets you read the draft right here, and approve (or say no with a reason).

type Action = { label: string; kind: 'post'; url: string; method?: 'POST' | 'PATCH'; body: Record<string, unknown>; reason?: string; reasonField?: string; primary?: boolean; resolve?: string } | { label: string; kind: 'open'; view: string }
type GoLink = { label: string; account: string; card?: number }
type Item = { id: string; source: string; from: string; title: string; detail?: string; body?: string; at: string; view: string; actions: Action[]; chat?: number; moves?: string; links?: GoLink[]; brief?: PlanBrief | null }
type Owed = { kind: 'filming' | 'uploads'; count: number; label: string; moves: string; view: string; cards: { id: number; title: string; date?: string }[]; ids?: number[] }
type Posts = { account_id: string; handle: string; count: number; questions: number; posts?: { id: number; title: string; question: boolean }[] }
type Row = { id: number; title: string; account_id: string; handle: string; date: string | null; waiting: boolean; question: boolean; why: string }
type Data = { items: Item[]; counts: Record<string, number>; total: number; labels: Record<string, string>; owed?: Owed[]; posts?: Posts[]; queue?: Row[] }

const ORDER = ['ask', 'plan', 'notes', 'email', 'story', 'substack', 'send', 'idea', 'question', 'brain', 'health']
const go = (view: string) => window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view } }))
// Dec 4: straight to one post inside its account (the account opens with just that card showing).
const openPost = (id: number, accountId: string) => {
  try { localStorage.setItem('station-flip-account', accountId); localStorage.setItem('station-flip-search', `#${id}`) } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent('rise:account-open', { detail: { id, account: accountId } }))
  go('accounts')
}
const goLink = (l: GoLink) => l.card ? openPost(l.card, l.account) : openAccountReview(l.account, 'all')
// Dec 4: a post is approved in its account. Open that account on its To review list.
function openAccountReview(accountId: string, bucket = 'review') {
  try { localStorage.setItem('station-flip-account', accountId); localStorage.setItem('station-flip-bucket', bucket) } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent('rise:account-open', { detail: { account: accountId, bucket } }))
  go('accounts')
}
// Dec 4: open Content Day showing ONLY the cards this ask is about (not every post).
const openFocus = (o: Owed) => {
  const focus = { kind: o.kind, label: o.label, ids: o.ids ?? o.cards.map(c => c.id) }
  try { sessionStorage.setItem('rise-cd-focus', JSON.stringify(focus)) } catch { /* the event still carries it */ }
  window.dispatchEvent(new CustomEvent('rise-cd-focus', { detail: focus }))
  go(o.view)
}

// 12-11: the same list also feeds three My board widgets (board = which one). Same rows, same buttons,
// so an answer on the board clears it in the Approve tab too.
export type BoardPart = 'ideas' | 'approvals' | 'health'
const BOARD: Record<BoardPart, { title: string; empty: string; open: string; view: string }> = {
  ideas:     { title: 'Agent ideas',  empty: 'No agent ideas waiting on you.',            open: 'Open Approve', view: 'approve' },
  approvals: { title: 'Approvals',    empty: 'Nothing waiting on your yes.',              open: 'Open Approve', view: 'approve' },
  health:    { title: 'Health check', empty: 'Nothing needs you from the health check.',  open: 'Full check',   view: 'activity' },
}
const BOARD_MAX = 5

export default function ApprovalsPanel({ board }: { board?: BoardPart } = {}) {
  const [boardAll, setBoardAll] = useState(false)
  const [d, setD] = useState<Data | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ask, setAsk] = useState<{ item: string; action: number; text: string } | null>(null)
  const [showHealth, setShowHealth] = useState(false)
  const [qShown, setQShown] = useState(12)   // Dec 4: the approve queue, a page at a time
  // Talk to Cap about one item (components/TalkToCap.tsx).
  const [chatOpen, setChatOpen] = useState<string | null>(null)

  const load = useCallback(async () => { const r = await fetch('/api/approvals').then(x => x.json()).catch(() => null); if (r?.items) setD(r) }, [])
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t) }, [load])
  useDataChanged(load)
  // The health widget runs Man's quick check when the board opens (it used to run when Her opened on Home).
  useEffect(() => { if (board === 'health') fetch('/api/health?for=her').then(() => load()).catch(() => {}) }, [board, load])

  const run = async (it: Item, a: Action, reason?: string) => {
    if (a.kind === 'open') return go(a.view)
    setBusy(it.id + a.label); setMsg('')
    const r = await fetch(a.url, { method: a.method ?? 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reason !== undefined ? { ...a.body, [a.reasonField ?? 'reason']: reason } : a.body) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup. Try again.' }))
    if (!r?.error && a.resolve) await fetch('/api/health', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'resolve', key: a.resolve }) }).catch(() => null)
    setBusy(''); setAsk(null)
    setMsg(!r?.error && it.source === 'plan' && a.kind === 'post' && a.primary ? 'Plan approved. To put its dates on the calendar, open Plan and press “Fill the calendar.”' : r?.error ? `“${it.title.slice(0, 50)}”: ${r.error}` : `Done: ${a.label.replace('…', '')} · ${it.title.slice(0, 60)}`)
    load()
  }

  if (!d) return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /></div>
  // Dec 29 (Mandi): plans matter most, so whenever one is waiting it sits on top, spelled out.
  const plans = board ? [] : d.items.filter(i => i.source === 'plan')
  const groups = ORDER.filter(s => board || s !== 'plan').map(s => ({ s, items: d.items.filter(i => i.source === s) })).filter(g => g.items.length && (g.s !== 'health' || true))

  if (board) {
    const b = BOARD[board]
    const posts = board === 'approvals' ? (d.queue ?? []) : []
    const items = board === 'ideas' ? d.items.filter(i => i.source === 'idea')
      : board === 'health' ? d.items.filter(i => i.source === 'health')
      : groups.filter(g => g.s !== 'idea' && g.s !== 'health').flatMap(g => g.items)
    const total = items.length + posts.length
    const cap = boardAll ? Infinity : BOARD_MAX
    const more = Math.max(0, items.length - cap) + Math.max(0, posts.length - cap)
    return (
      <section className="ap" style={{ maxWidth: 'none' }} aria-label={b.title}>
        <style>{css}</style>
        <div className="ap-g">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <p className="ap-gh">{b.title}{total ? ` · ${total}` : ''}</p>
            <button type="button" className="ap-ghost" onClick={() => go(b.view)}>{b.open} →</button>
          </div>
          {msg && <p className="ap-msg" role="status">{msg}</p>}
          {!total && <span className="ap-d">{b.empty}</span>}
          {items.slice(0, cap).map(row)}
          {posts.length > 0 && <p className="ap-gh" style={{ marginTop: items.length ? 10 : 4 }}>Posts to approve · {posts.length} · in order</p>}
          {posts.slice(0, cap).map(postRow)}
          {(more > 0 || boardAll) && <button type="button" className="ap-ghost" style={{ alignSelf: 'flex-start', marginTop: 8 }} onClick={() => setBoardAll(x => !x)}>{boardAll ? 'Show fewer' : `Show ${more} more`}</button>}
        </div>
      </section>
    )
  }

  return (
    <div className="ap">
      <style>{css}</style>
      <div className="ap-head">
        <div>
          <h1>Approve</h1>
          <p>{d.total ? `${d.total} waiting on you` : 'Nothing waiting on you right now.'}{plans.length ? `. Start with ${plans.length === 1 ? 'the plan' : `the ${plans.length} plans`}: everything else follows from ${plans.length === 1 ? 'it' : 'them'}.` : ''}</p>
        </div>
        <button type="button" className="ap-ghost" onClick={load}><RefreshCw size={13} /> Refresh</button>
      </div>
      {msg && <p className="ap-msg">{msg}</p>}

      {plans.map(it => it.brief
        ? <PlanBriefCard key={it.id} b={it.brief}>{controls(it)}</PlanBriefCard>
        : <div key={it.id} className="ap-g">{row(it)}</div>)}

      {/* Dec 4: posts to approve, IN ORDER (calendar soonest/overdue → waiting on her → from her notes → the rest). Each row
          opens right here (12-11: components/ApprovePost.tsx); the chips open an account's whole To review list. */}
      {(d.queue ?? []).length > 0 && (
        <div className="ap-g">
          <p className="ap-gh">Posts to approve · {(d.queue ?? []).length} · in order</p>
          <span className="ap-d">Most urgent first: what’s due soonest, then anything waiting on your answer, then posts from your notes, then the rest. Open one to read it, then approve, decline or improve it right here. Approved posts go to Content Day.</span>
          {(d.queue ?? []).slice(0, qShown).map(postRow)}
          {(d.queue ?? []).length > qShown && <button type="button" className="ap-ghost" style={{ alignSelf: 'flex-start', marginTop: 6 }} onClick={() => setQShown(x => x + 20)}>Show {Math.min(20, (d.queue ?? []).length - qShown)} more</button>}
          <div className="ap-row" style={{ marginTop: 10 }}>
            {(d.posts ?? []).map(p => <button key={p.account_id} type="button" className="ap-ghost" onClick={() => openAccountReview(p.account_id)}>Review all in {p.handle} ({p.count})</button>)}
          </div>
        </div>
      )}

      {/* B2: where you're the gap — work only you can do that isn't a yes. */}
      {(d.owed ?? []).some(o => o.count) && (
        <div className="ap-g">
          <p className="ap-gh">Only you can do these</p>
          {(d.owed ?? []).filter(o => o.count).map(o => (
            <div key={o.kind} className="ap-i">
              <span className="ap-from">{o.kind === 'filming' ? '🎬 Filming owed' : '⬆ Footage owed'}</span>
              <b>{o.label}</b>
              <span className="ap-wait">Waiting on you. {o.moves}</span>
              {o.cards.length > 0 && <span className="ap-d">{o.cards.slice(0, 5).map(c => `${c.title}${c.date ? ` (${c.date.slice(5)})` : ''}`).join(' · ')}{o.cards.length > 5 ? ` · +${o.count - 5} more` : ''}</span>}
              <div className="ap-row"><button type="button" className="ap-p" onClick={() => openFocus(o)}>{o.kind === 'filming' ? 'Film these' : 'Upload these'} ({o.count})</button></div>
            </div>
          ))}
        </div>
      )}

      {groups.map(g => g.s === 'health' ? (
        <div key={g.s} className="ap-g">
          <button type="button" className="ap-gh" onClick={() => setShowHealth(x => !x)}>{d.labels[g.s]} · {g.items.length} <ChevronDown size={13} style={{ transform: showHealth ? 'rotate(180deg)' : 'none' }} /></button>
          {showHealth && g.items.map(row)}
        </div>
      ) : (
        <div key={g.s} className="ap-g">
          <p className="ap-gh">{d.labels[g.s]} · {g.items.length}</p>
          {g.items.map(row)}
        </div>
      ))}
    </div>
  )

  function postRow(r: Row, n: number) {
    return <ApprovePost key={r.id} r={r} n={n} onOpenCard={() => openPost(r.id, r.account_id)} onDone={m => { setMsg(m); load() }} />
  }

  // A plain render helper, NOT a component: a component defined inside this one is a brand-new
  // type every render, so React threw away each row (and the text she was typing) on every refresh.
  function row(it: Item) {
    return (
      <div key={it.id} className="ap-i">
        <span className="ap-from">{it.from}</span>
        <b>{it.title}</b>
        {it.detail && <span className="ap-d">{it.detail}</span>}
        {it.moves && <span className="ap-wait">Waiting on you. {it.moves}</span>}
        {it.body && <>
          <button type="button" className="ap-link" onClick={() => setOpen(o => ({ ...o, [it.id]: !o[it.id] }))}>{open[it.id] ? 'Hide' : 'Read it here'}</button>
          {open[it.id] && <div className="ap-body">{it.body}</div>}
        </>}
        {(it.links ?? []).length > 0 && (
          <div className="ap-row">
            {(it.links ?? []).map(l => <button key={l.label} type="button" className="ap-p" onClick={() => goLink(l)}>{l.label} →</button>)}
          </div>
        )}
        {controls(it)}
      </div>
    )
  }

  // The buttons under one item: talk, approve, say no with a reason.
  function controls(it: Item) {
    return (
      <>
        <div className="ap-row">
          <TalkToCapButton id={it.id} count={it.chat} open={chatOpen === it.id} onToggle={id => setChatOpen(c => c === id ? null : id)} who={it.source === 'health' ? 'Man' : 'Cap'} />
          {it.actions.map((a, k) => (
            <button key={k} type="button" className={a.kind === 'post' && a.primary ? 'ap-p' : 'ap-ghost'} disabled={busy === it.id + a.label}
              onClick={() => a.kind === 'post' && a.reason ? setAsk({ item: it.id, action: k, text: '' }) : run(it, a)}>
              {busy === it.id + a.label ? <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> : null}{a.label}
            </button>
          ))}
        </div>
        {chatOpen === it.id && (it.source === 'health'
          ? <TalkToCapThread id={it.id} who="Man" onChanged={() => load()} intro="Man runs the health check. Ask him what this means, or tell him it’s fine and why (he keeps it quiet until it changes)." placeholder="e.g. That’s fine, I archive those myself. / What does this one mean?" />
          : <TalkToCapThread id={it.id} onChanged={() => load()} />)}
        {ask?.item === it.id && (() => { const a = it.actions[ask.action] as Extract<Action, { kind: 'post' }>; return (
          <div className="ap-row">
            <GrowBox autoFocus placeholder={a.reason} value={ask.text} onChange={e => setAsk({ ...ask, text: e.target.value })} />
            <button type="button" className="ap-p" disabled={!ask.text.trim()} onClick={() => run(it, a, ask.text.trim())}>{a.label.replace('…', '')}</button>
            <button type="button" className="ap-ghost" onClick={() => setAsk(null)}>Cancel</button>
          </div>
        ) })()}
      </>
    )
  }
}

const css = `
.ap{display:flex;flex-direction:column;gap:14px;max-width:860px}
.ap button{font-family:inherit}
.ap-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}
.ap-head h1{margin:0;font-size:28px;font-weight:600;background:linear-gradient(115deg,#5A4FCF,#D98AB7);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
.ap-head p{margin:3px 0 0;font-size:14px;color:var(--text)}
.ap-msg{margin:0;font-size:14px;font-weight:600;color:var(--link)}
.ap-g{border:1px solid var(--border);border-radius:16px;background:var(--surface);padding:12px 15px;display:flex;flex-direction:column}
.ap-gh{all:unset;display:flex;align-items:center;gap:6px;cursor:default;margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text-subtle)}
button.ap-gh{cursor:pointer}
.ap-i{display:flex;flex-direction:column;gap:3px;padding:10px 0;border-top:1px solid var(--border);font-size:14px;color:var(--text)}
.ap-i:first-of-type{border-top:0}
.ap-from{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--gold)}
.ap-d{font-size:12px;color:var(--text-subtle);line-height:1.5}
.ap-wait{font-size:12px;font-weight:600;color:var(--needs,#B3125A);line-height:1.45}
.ap-link{all:unset;cursor:pointer;font-size:12px;font-weight:600;color:var(--link)}
.ap-body{white-space:pre-wrap;font-size:14px;line-height:1.55;background:var(--surface-raised,#F4F1EC);border-radius:10px;padding:10px 12px;max-height:420px;overflow-y:auto}
.ap-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:5px;align-items:flex-end}
.ap-row input,.ap-row textarea{flex:1;min-width:200px;font:inherit;font-size:12px;border:1px solid var(--border);border-radius:9px;padding:6px 9px;background:var(--bg);color:var(--text)}
.ap-p,.ap-ghost{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:6px 13px;font-size:12px;font-weight:600;cursor:pointer}
.ap-p{border:0;background:#5A4FCF;color:#fff}
.ap-ghost{border:1px solid var(--border);background:var(--surface);color:var(--text)}
.pb-foot .ap-row{margin-top:0}
.pb-foot .ap-p,.pb-foot .ap-ghost{font-size:14px;padding:10px 18px}
.pb-foot .ap-p{order:-1}
.ap-p:disabled,.ap-ghost:disabled{opacity:.5}
`
