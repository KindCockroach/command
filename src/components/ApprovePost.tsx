'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'
import { useDataChanged } from '@/lib/useDataChanged'
import { LOOK_LABEL, type LookKey } from '@/lib/cardLook'
import type { DeskPost } from '@/lib/approveDesk'
import GrowBox from './GrowBox'

// 12-11: one post in Approve. The down arrow opens its hook, caption and suggested visual, with three
// buttons: Approve, Decline (her note goes to Cap), Improve (her note goes to Ed, and his changes land
// here while she watches). Everything saves on the card itself, so every other screen shows the same.

export type ApproveRow = { id: number; title: string; account_id: string; handle: string; date: string | null; waiting: boolean; question: boolean; why: string }
const MAIN: LookKey[] = ['hook', 'say', 'caption', 'visual']
const isVid = (u: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u)

export default function ApprovePost({ r, n, onOpenCard, onDone }: { r: ApproveRow; n: number; onOpenCard: () => void; onDone: (msg: string) => void }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState<DeskPost | null>(null)
  const [box, setBox] = useState<'decline' | 'improve' | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'approve' | 'decline' | 'improve' | null>(null)
  const [err, setErr] = useState('')
  const [reply, setReply] = useState('')
  const [was, setWas] = useState<Partial<Record<LookKey, boolean>>>({})
  const changes = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const d = await fetch(`/api/approve-desk?id=${r.id}`).then(x => x.json()).catch(() => null)
    if (d?.look) setP(d); else setErr(d?.error ?? 'Couldn’t load this post. Close it and open it again.')
  }, [r.id])
  useEffect(() => { if (open) load() }, [open, load])
  useDataChanged(() => { if (open && !busy) load() })

  const post = async (url: string, method: string, body: unknown) =>
    fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async x => { const j = await x.json().catch(() => null); return x.ok ? j : { error: j?.error ?? `That didn’t save (error ${x.status}). Try again.` } })
      .catch(() => ({ error: 'Connection hiccup. Try again.' }))

  const approve = async () => {
    setBusy('approve'); setErr('')
    const d = await post('/api/content', 'PATCH', { id: r.id, status: 'approved' })
    setBusy(null)
    if (d?.error) return setErr(d.error)
    onDone(`Approved: ${r.title.slice(0, 60)}. It’s on Content Day now.`)
  }
  const send = async () => {
    const which = box
    if (!which || busy || (which === 'improve' && !text.trim())) return
    setBusy(which); setErr(''); setReply('')
    const d = await post('/api/approve-desk', 'POST', { action: which, id: r.id, note: text.trim() })
    setBusy(null)
    if (d?.error) return setErr(d.error)   // her note stays in the box
    setText(''); setBox(null)
    if (which === 'decline') return onDone(`Declined: ${r.title.slice(0, 60)}. It’s with Cap now, and off your calendar.`)
    setP(d.post); setReply(d.reply); setWas({})
    requestAnimationFrame(() => changes.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const toggle = (k: 'decline' | 'improve') => { setBox(b => b === k ? null : k); setErr('') }

  const asks = p?.questions ?? []
  const changed = (k: LookKey) => !!p?.last?.changed.includes(k)
  const Part = (k: LookKey) => {
    const v = p!.look[k]
    if (!v && (k === 'say' || !MAIN.includes(k))) return null
    return (
      <div key={k} className={`apx-p${changed(k) ? ' new' : ''}${busy === 'improve' ? ' wait' : ''}`}>
        <span className="apx-k">{LOOK_LABEL[k]}{changed(k) && <em>Changed</em>}
          {changed(k) && p!.last!.before[k] && <button type="button" className="apx-l" aria-expanded={!!was[k]} onClick={() => setWas(w => ({ ...w, [k]: !w[k] }))}>{was[k] ? 'Hide old' : 'See old'}</button>}
        </span>
        {was[k] && <div className="apx-t apx-old">{p!.last!.before[k]}</div>}
        <div className={`apx-t${k === 'hook' ? ' big' : ''}`}>{v || <span className="apx-none">{k === 'visual' ? 'None yet. Tap Improve and Ed will suggest one.' : 'Not written yet. Tap Improve and Ed will write it.'}</span>}</div>
      </div>
    )
  }

  return (
    <div className="apx">
      <style>{css}</style>
      <button type="button" className="apx-h" aria-expanded={open} aria-controls={`apx-${r.id}`} onClick={() => setOpen(o => !o)}>
        <span className="apx-n">{n + 1}</span>
        <span className="apx-tt">
          <span className={`apx-w${r.date && r.why.startsWith('Overdue') ? ' late' : ''}`}>{r.why}{r.waiting && r.date ? ' · Cap is waiting' : ''}{r.question && !r.why.startsWith('Has a question') ? ' · Has a question' : ''}</span>
          <b>{r.title}</b>
          <span className="apx-s">{r.handle} · #{r.id}</span>
        </span>
        <ChevronDown size={20} className={`apx-c${open ? ' up' : ''}`} aria-hidden />
      </button>

      {open && (
        <div id={`apx-${r.id}`} className="apx-b" ref={changes}>
          {!p && !err && <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />}
          {p && <>
            {reply && <p className="apx-r" role="status"><b>Ed:</b> {reply}{p.last && (p.last.lesson || p.last.assessment) ? <span>Noted for Cap: {p.last.lesson || p.last.assessment}</span> : null}</p>}
            {!reply && p.last && p.last.changed.length > 0 && <p className="apx-s">You asked Ed: “{p.last.said}”</p>}
            {MAIN.slice(0, 3).map(Part)}
            <div>
              {Part('visual')}
              {p.media && (isVid(p.media) ? <video className="apx-m" src={`${p.media}#t=0.1`} controls preload="metadata" playsInline /> : <img className="apx-m" src={p.media} alt="What’s attached to this post" />)}
            </div>
            {Part('slides')}
            {(['script', 'article'] as LookKey[]).filter(k => p.look[k]).map(k => changed(k) ? Part(k) : (
              <details key={k} className="apx-d"><summary>Read the {k}</summary><div className="apx-t">{p.look[k]}</div></details>
            ))}
            {asks.length > 0 && <div className="apx-q"><b>It needs an answer from you first</b>{asks.map((q, i) => <span key={i}>{q}</span>)}<span>Tap Improve and type your answer. Ed puts it in the post.</span></div>}

            <div className="apx-a">
              <button type="button" className="apx-yes" disabled={!!busy || asks.length > 0} onClick={approve}>{busy === 'approve' && <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />}Approve</button>
              <button type="button" className={`apx-no${box === 'decline' ? ' on' : ''}`} aria-expanded={box === 'decline'} disabled={!!busy} onClick={() => toggle('decline')}>Decline</button>
              <button type="button" className={`apx-im${box === 'improve' ? ' on' : ''}`} aria-expanded={box === 'improve'} disabled={!!busy} onClick={() => toggle('improve')}>Improve</button>
              <button type="button" className="apx-l" onClick={onOpenCard}>Open full card</button>
            </div>
            {box && (
              <div className="apx-box">
                <GrowBox key={box} autoFocus rows={2} value={text} disabled={!!busy} onChange={e => setText(e.target.value)} aria-label={box === 'decline' ? 'Why not? This goes to Cap' : 'What should change? This goes to Ed'}
                  placeholder={box === 'decline' ? 'Why not? Cap keeps this for next time.' : 'What should change? e.g. The hook is too soft. Say it like a dare.'} />
                <button type="button" className={box === 'decline' ? 'apx-nogo' : 'apx-yes'} disabled={!!busy || (box === 'improve' && !text.trim())} onClick={send}>
                  {busy === box && <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />}{busy === 'improve' ? 'Ed is on it' : busy === 'decline' ? 'Sending' : box === 'decline' ? 'Decline and send to Cap' : 'Send to Ed'}
                </button>
              </div>
            )}
            {busy === 'improve' && <p className="apx-s" role="status">Ed is rewriting it now. The changes show up right here.</p>}
          </>}
          {err && <p className="apx-e" role="alert">{err}</p>}
        </div>
      )}
    </div>
  )
}

const css = `
.apx{border-top:1px solid var(--border)}
.apx-h{all:unset;box-sizing:border-box;width:100%;display:flex;align-items:center;gap:10px;padding:11px 0;cursor:pointer;color:var(--text)}
.apx-h:focus-visible,.apx button:focus-visible{outline:2px solid var(--link);outline-offset:2px;border-radius:8px}
.apx-n{flex-shrink:0;width:24px;height:24px;border-radius:99px;background:var(--surface-raised,#F4F1EC);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:var(--text-subtle)}
.apx-tt{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:14px}
.apx-tt b{font-weight:600;overflow-wrap:anywhere}
.apx-w{font-size:11.5px;font-weight:700;color:var(--link)}
.apx-w.late{color:var(--needs,#B3125A)}
.apx-s{margin:0;font-size:12px;color:var(--text-subtle);line-height:1.5}
.apx-c{flex-shrink:0;color:var(--text-subtle);transition:transform .15s}
.apx-c.up{transform:rotate(180deg)}
.apx-b{display:flex;flex-direction:column;gap:14px;padding:4px 0 18px 34px;color:var(--text)}
.apx-p{display:flex;flex-direction:column;gap:4px;transition:opacity .2s}
.apx-p.wait{opacity:.5}
.apx-p.new{background:var(--surface-raised,#F4F1EC);border-radius:12px;padding:10px 12px;margin:0 -12px}
.apx-k{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--text-subtle)}
.apx-k em{font-style:normal;color:#fff;background:#5A4FCF;border-radius:99px;padding:1px 8px;font-size:11px}
.apx-t{font-size:14.5px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.apx-t.big{font-size:18px;font-weight:600;line-height:1.35}
.apx-old{color:var(--text-subtle);padding-bottom:8px;margin-bottom:4px;border-bottom:1px solid var(--border)}
.apx-none{color:var(--text-subtle);font-size:14px;font-weight:400}
.apx-m{display:block;margin-top:8px;max-width:180px;max-height:240px;border-radius:10px;object-fit:cover}
.apx-d summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--link)}
.apx-d .apx-t{margin-top:6px}
.apx-q{display:flex;flex-direction:column;gap:3px;font-size:13px;line-height:1.5}
.apx-q b{color:var(--needs,#B3125A)}
.apx-r{margin:0;font-size:13.5px;line-height:1.5}
.apx-r span{display:block;font-size:12px;color:var(--text-subtle);margin-top:2px}
.apx-a{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.apx-a button:not(.apx-l),.apx-box button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;border-radius:999px;padding:0 18px;font-size:13.5px;font-weight:600;cursor:pointer;border:1px solid var(--border);background:var(--surface);color:var(--text)}
.apx .apx-yes{border-color:#5A4FCF!important;background:#5A4FCF!important;color:#fff!important}
.apx .apx-no,.apx .apx-nogo{color:var(--needs,#B3125A)!important}
.apx .apx-no.on,.apx .apx-nogo{border-color:var(--needs,#B3125A)!important}
.apx .apx-im.on{border-color:var(--link)!important;color:var(--link)!important}
.apx button:disabled{opacity:.5;cursor:default}
.apx-l{all:unset;cursor:pointer;font-size:12px;font-weight:600;color:var(--link)}
.apx-box{display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.apx-box textarea{width:100%;box-sizing:border-box;font:inherit;font-size:16px;border:1px solid var(--border);border-radius:12px;padding:10px 12px;background:var(--bg);color:var(--text)}
.apx-e{margin:0;font-size:13px;font-weight:600;color:var(--needs,#B3125A)}
@media(max-width:640px){.apx-b{padding-left:0}.apx-a button:not(.apx-l){flex:1;padding:0 10px}}
@media(prefers-reduced-motion:reduce){.apx-c,.apx-p{transition:none}}
`
