'use client'
import { useState } from 'react'
import { PenLine, Loader2, Sparkles, CheckCheck, Send } from 'lucide-react'

// Script Studio (Create › Story, beside Cora's Story desk).
// Mandi submits a script → it comes back improved (embellished, funnier, still hers) plus one new
// script with the same characters. She can tweak either one and send the ones she likes to Cap.
export type Script = { title: string; script: string; note: string }

export function ScriptCard({ label, initial, belief, onSent }: { label: string; initial: Script; belief?: string; onSent?: (contentId: number) => void }) {
  const [title, setTitle] = useState(initial.title)
  const [script, setScript] = useState(initial.script)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const send = async () => {
    setSending(true); setError('')
    try {
      const res = await fetch('/api/story/script', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', title, script, belief }),
      })
      const d = await res.json()
      if (d.ok) { setSent(true); onSent?.(d.content_id) }
      else setError(d.error || 'Could not send it to Cap.')
    } catch { setError('Connection failed.') }
    finally { setSending(false) }
  }

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <span style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--purple)' }}>{label}</span>
      <input value={title} onChange={e => setTitle(e.target.value)} disabled={sent}
        style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '14px', fontWeight: 700, fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', outline: 'none' }} />
      {initial.note && <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>{initial.note}</p>}
      <textarea value={script} onChange={e => setScript(e.target.value)} disabled={sent} rows={Math.min(18, Math.max(8, script.split('\n').length + 1))}
        style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', fontSize: '13px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.7 }} />
      <button onClick={send} disabled={sent || sending || !script.trim()}
        style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px', borderRadius: '10px', border: 'none', cursor: sent ? 'default' : 'pointer', fontWeight: 800, fontSize: '13px', fontFamily: 'inherit', background: sent ? '#E8F7F1' : 'var(--purple)', color: sent ? '#3DAA7C' : '#fff' }}>
        {sent ? <><CheckCheck size={14} /> Sent to Cap</> : sending ? <><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Sending…</> : <><Send size={14} /> Send to Cap</>}
      </button>
      {error && <p style={{ fontSize: '12px', color: '#E05252' }}>⚠ {error}</p>}
    </div>
  )
}

export default function StoryStudio() {
  const [draft, setDraft] = useState('')
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<{ improved: Script; extra: Script } | null>(null)
  const [round, setRound] = useState(0)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!draft.trim()) return
    setWorking(true); setError('')
    try {
      const res = await fetch('/api/story/script', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ script: draft }),
      })
      const d = await res.json()
      if (d.improved && d.extra) { setResult({ improved: d.improved, extra: d.extra }); setRound(r => r + 1) }
      else setError(d.error || 'Could not finish the scripts.')
    } catch { setError('Connection failed.') }
    finally { setWorking(false) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderTop: '3px solid var(--purple)', borderRadius: '16px', padding: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
          <PenLine size={15} color="var(--purple)" />
          <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--purple)' }}>Script Studio</span>
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '14px', lineHeight: 1.5 }}>
          Write or paste a script. It comes back improved (embellished, funnier, still yours), plus one new script with the same characters. Send the ones you like to Cap. Your original is saved to Notes.
        </p>
        <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={8}
          placeholder={'Inner Child: …\nAdult me: …\n\nOr just write it the way you’d say it.'}
          style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', fontSize: '13px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.7, marginBottom: '12px' }} />
        <button onClick={submit} disabled={working || !draft.trim()}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '11px 20px', borderRadius: '10px', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: '13px', background: working || !draft.trim() ? 'var(--border)' : 'var(--purple)', color: '#fff', fontFamily: 'inherit', opacity: working ? 0.8 : 1 }}>
          {working ? <><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Reviewing, improving, multiplying…</> : <><Sparkles size={14} /> Submit</>}
        </button>
        {error && <p style={{ fontSize: '12px', color: '#E05252', marginTop: '8px' }}>⚠ {error}</p>}
      </div>

      {result && (
        <>
          <ScriptCard key={`a${round}`} label="Your script, improved" initial={result.improved} />
          <ScriptCard key={`b${round}`} label="One more, same characters" initial={result.extra} />
        </>
      )}
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
