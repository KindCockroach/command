'use client'
// Phase 8 · B6: the Media Inbox (Library › Media). Bulk-drop footage; each file uploads, a video is
// transcribed and a few frames are read, then Cap places it in an empty planned slot, parks it as
// inventory with a reason, or says exactly what it needs. A finished video goes to an account once;
// a new edit is dropped as an edit of the original.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { UploadCloud, Loader2, RotateCw } from 'lucide-react'
import { uploadBig } from '@/lib/uploadBig'
import { extractFrames } from '@/lib/videoFrames'
import { openRecord } from '@/lib/openRecord'
import type { InboxAsset } from '@/lib/db'

type Job = { name: string; step: string; pct?: number; error?: string }
const LABEL: Record<InboxAsset['status'], string> = { placed: 'Placed', parked: 'Parked', needs_work: 'Needs work', failed: 'Didn’t read' }

export default function MediaInbox() {
  const [assets, setAssets] = useState<InboxAsset[] | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [parent, setParent] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [msg, setMsg] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(() => fetch('/api/media/inbox').then(r => r.json()).then(d => setAssets(d?.assets ?? [])).catch(() => setAssets([])), [])
  useEffect(() => { load() }, [load])
  useDataChanged(load)

  const setJob = (i: number, patch: Partial<Job>) => setJobs(js => js.map((j, k) => k === i ? { ...j, ...patch } : j))

  // One file at a time, so a big batch never floods the AI budget or the upload pipe.
  const takeFiles = async (files: File[]) => {
    const list = files.filter(f => f.type.startsWith('video') || f.type.startsWith('image'))
    if (!list.length) { setMsg('Drop photos or videos.'); return }
    setMsg('')
    const start = jobs.length
    setJobs(js => [...js, ...list.map(f => ({ name: f.name, step: 'Waiting…' }))])
    const asEdit = parent ? Number(parent) : null
    for (let k = 0; k < list.length; k++) {
      const f = list[k], i = start + k, isVideo = f.type.startsWith('video')
      try {
        setJob(i, { step: 'Uploading', pct: 0 })
        const framesP = isVideo ? extractFrames(f).then(fr => fr.filter((_, n, a) => n % Math.max(1, Math.ceil(a.length / 6)) === 0).slice(0, 6)).catch(() => []) : Promise.resolve([] as string[])
        const { publicUrl } = await uploadBig(f, 'media', p => setJob(i, { pct: p.pct }))
        let transcript = ''
        if (isVideo) {
          setJob(i, { step: 'Listening', pct: undefined })
          const t = await fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audioUrl: publicUrl }) }).then(r => r.json()).catch(() => ({}))
          transcript = typeof t?.transcript === 'string' ? t.transcript : ''
        }
        setJob(i, { step: 'Cap is looking' })
        const frames = await framesP
        const r = await fetch('/api/media/inbox', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: publicUrl, name: f.name, type: isVideo ? 'video' : 'image', size: f.size, frames, transcript, parent_id: asEdit }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
        if (r?.error) setJob(i, { step: 'Stopped', error: r.error })
        else setJob(i, { step: `Done: ${LABEL[(r.asset as InboxAsset).status]}` })
      } catch (e) { setJob(i, { step: 'Stopped', error: e instanceof Error ? e.message : 'Upload failed' }) }
      load()
    }
    setParent('')
    window.dispatchEvent(new Event('rise-data-changed'))
  }

  const again = async (a: InboxAsset) => {
    setBusy(a.id); setMsg('')
    const r = await fetch('/api/media/inbox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'again', id: a.id }) }).then(x => x.json()).catch(() => ({ error: 'Connection hiccup.' }))
    setBusy(null)
    setMsg(r?.error ? r.error : `#${a.id}: ${r.asset?.note ?? 'done'}`)
    load()
  }

  const running = jobs.some(j => !/^Done|^Stopped/.test(j.step))
  const acctOf = (a: InboxAsset) => a.pick?.account_id ?? null

  return (
    <section className="rp-card mi" aria-label="Media Inbox">
      <div className="mi-head">
        <h2>Media Inbox</h2>
        <p className="qc-sub">Drop a batch. Cap looks at each one and places it in an empty planned slot, parks it with a reason, or says what it needs. Nothing posts by itself.</p>
      </div>

      <label className="qc-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); takeFiles([...(e.dataTransfer.files ?? [])]) }}>
        <UploadCloud size={26} aria-hidden />
        <span className="qc-drop-main">Drop photos and videos</span>
        <span className="qc-drop-sub">Tap to pick several · videos get transcribed and a few frames read · one at a time</span>
        <input ref={inputRef} type="file" accept="image/*,video/*" multiple hidden onChange={e => { takeFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
      </label>
      {(assets ?? []).length > 0 && (
        <select className="qc-select" value={parent} onChange={e => setParent(e.target.value)} aria-label="Is this a new edit?" disabled={running}>
          <option value="">These are new files</option>
          {(assets ?? []).filter(a => a.type === 'video').slice(0, 40).map(a => <option key={a.id} value={a.id}>A new edit of #{a.id} · {a.name}</option>)}
        </select>
      )}

      {jobs.length > 0 && (
        <div className="mi-jobs">
          {jobs.map((j, i) => (
            <div key={i} className="mi-job">
              <span className="mi-name">{j.name}</span>
              <span className={j.error ? 'qc-err mi-step' : 'mi-step'}>
                {!/^Done|^Stopped/.test(j.step) && j.step !== 'Waiting…' ? <Loader2 size={12} className="qc-spin" /> : null} {j.step}{j.pct !== undefined ? ` ${Math.round(j.pct)}%` : ''}{j.error ? `: ${j.error}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
      {msg && <p className="qc-sub" role="status">{msg}</p>}

      {assets === null ? <div className="qc-skel" aria-hidden><span /><span /><span /></div> : assets.length === 0 ? null : (
        <div className="mi-list">
          {assets.map(a => (
            <div key={a.id} className={`mi-item ${a.status}`}>
              <div className="mi-thumb">{a.has_children ? <span className="mi-hidden" title="Hidden: shows your children">🚫</span> : a.type === 'image' ? <img src={a.url} alt="" loading="lazy" /> : <video src={a.url} muted playsInline preload="metadata" />}</div>
              <div className="mi-body">
                <div className="mi-top">
                  <b>#{a.id} {a.name}</b>
                  <span className={`mi-tag ${a.status}`}>{LABEL[a.status]}</span>
                  {a.parent_id ? <span className="qc-sub">edit of #{a.parent_id}</span> : null}
                </div>
                {a.description && <span className="qc-sub">{a.description}</span>}
                {a.note && <span className="mi-note">{a.note}</span>}
                {a.status === 'needs_work' && a.pick?.change && !(a.note ?? '').includes(a.pick.change) && <span className="mi-note">Change: {a.pick.change}</span>}
                {a.used_on.length > 0 && <span className="qc-sub">Ran on: {a.used_on.map(u => u.account_id).join(', ')}</span>}
                <div className="mi-actions">
                  {a.card_id ? <button type="button" className="rp-pill rp-secondary" onClick={() => openRecord('card', a.card_id!)}>Open card #{a.card_id}</button> : null}
                  {a.status === 'placed' && !a.has_children && (
                    <button type="button" className="rp-pill rp-quiet" disabled={busy === a.id} onClick={() => again(a)} title={`Use this same file on another account (never ${acctOf(a) ?? 'the same one'} again)`}>
                      {busy === a.id ? <Loader2 size={13} className="qc-spin" /> : <RotateCw size={13} />} Use on another account
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
