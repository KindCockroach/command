'use client'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { withRecordLinks } from './RecordText'
import DictateButton from './DictateButton'
import GrowBox from './GrowBox'
import { HER_CSS } from './HerPanel'
import { getFocusCard } from '@/lib/focusCard'

// Cap on Home: the same chat as Her's (11-29: "match Cap's chat to Her's"): same bubbles, text
// size, box, Send pill and mic, same keys (Enter = new line, Cmd/Ctrl+Enter = send). It talks to
// Cap's one running thread (cap:general). The per-item Talk to Cap in Approve/Campaigns is unchanged.
type Turn = { role: 'mandi' | 'cap'; text: string; at: string }
const ID = 'cap:general'

export default function CapChat() {
  const [turns, setTurns] = useState<Turn[] | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const end = useRef<HTMLDivElement>(null)
  // The card she has open, shown so she knows what "this one" means to Cap. Re-read on focus/typing.
  const [focusNow, setFocusNow] = useState<ReturnType<typeof getFocusCard>>(null)
  useEffect(() => {
    const read = () => setFocusNow(getFocusCard())
    read(); const t = setInterval(read, 3000); return () => clearInterval(t)
  }, [])
  useEffect(() => {
    let live = true
    fetch(`/api/approvals?chat=${encodeURIComponent(ID)}`).then(r => r.json()).then(d => { if (live) setTurns(d?.turns ?? []) }).catch(() => { if (live) setTurns([]) })
    return () => { live = false }
  }, [])
  // Scroll ONLY inside the message list, never the page (scrollIntoView yanked Home up and down).
  useEffect(() => { const log = end.current?.parentElement; if (log) log.scrollTop = log.scrollHeight }, [turns?.length])

  const send = async () => {
    const t = text.trim(); if (!t || busy) return
    setBusy(true); setErr(''); setText('')
    setTurns(x => [...(x ?? []), { role: 'mandi', text: t, at: new Date().toISOString() }])
    const d = await fetch('/api/approvals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ID, text: t, focus: getFocusCard() }) }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup. Your words are still here; send again.' }))
    setBusy(false)
    if (d?.turns) setTurns(d.turns)
    else { setErr(d?.error ?? 'Cap didn’t answer.'); setText(t) }
  }

  return (
    <div className="her">
      <style>{HER_CSS}</style>
      <div className="her-head">
        <div>
          <p className="her-t">Cap</p>
          <p className="her-s">Your plans, the calendar, series and campaigns. Tell me what to move, group, change or fix and I’ll do it. Say “this one” and I’ll use the card you have open.</p>
          {focusNow && <p className="her-s" style={{ marginTop: 4, fontWeight: 700 }}>Looking at: card #{focusNow.id} ({focusNow.where})</p>}
        </div>
      </div>

      {turns && turns.length > 0 && (
        <div className="her-log">
          {turns.map((t, i) => (
            <div key={i} className={`her-msg ${t.role === 'mandi' ? 'mandi' : 'her'}`}>
              <div className="her-b">{t.role === 'cap' ? withRecordLinks(t.text) : t.text}</div>
            </div>
          ))}
          <div ref={end} />
        </div>
      )}

      <div className="her-in">
        <GrowBox value={text} rows={2} maxHeight={260} placeholder={turns?.length ? 'Keep going…' : 'Ask Cap: what’s on the calendar this week? Where does the next Reset promo live?'} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send() }} />
        <div className="her-row">
          <DictateButton title="Talk to Cap" onText={t => setText(x => (x ? x + ' ' : '') + t)} />
          <button type="button" className="her-send" disabled={busy || !text.trim()} onClick={send}>
            {busy ? <><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Thinking…</> : <><Send size={14} /> Send</>}
          </button>
        </div>
        {err && <p className="her-err">{err}</p>}
      </div>
    </div>
  )
}
