'use client'
import { useState } from 'react'
import { PREVIEW_FILE } from '../meds'

// Name + email → /api/subscribe. Success replaces the form with the free meditation.
export default function SubscribeForm() {
  const [f, setF] = useState({ name: '', email: '' })
  const [status, setStatus] = useState<'idle' | 'busy' | 'done'>('idle')
  const [err, setErr] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setStatus('busy'); setErr('')
    const d = await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) })
      .then(r => r.json()).catch(() => ({ error: 'The connection dropped. Please try again.' }))
    if (!d.ok) { setStatus('idle'); setErr(d.error || 'That didn’t go through. Please try again.'); return }
    setStatus('done')
  }

  if (status === 'done') return (
    <div className="sdone" role="status">
      <h2>You&rsquo;re in.</h2>
      <p>Start tonight with &ldquo;The Little You.&rdquo; Seven minutes, headphones, after bedtime.</p>
      <audio controls preload="none" src={PREVIEW_FILE} />
      <p className="sfine">Watch for my email. It comes from &ldquo;AI Mom,&rdquo; and that&rsquo;s me. If you don&rsquo;t see it, check Promotions or All Mail.</p>
    </div>
  )

  return (
    <form className="sform" onSubmit={submit}>
      <label>First name <span>(optional)</span>
        <input autoComplete="given-name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Email
        <input type="email" required autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
      {err && <p className="serr" role="alert">{err}</p>}
      <button disabled={status === 'busy'}>{status === 'busy' ? 'One moment…' : 'Subscribe'}</button>
      <p className="sfine">Free. Unsubscribe anytime.</p>
    </form>
  )
}
