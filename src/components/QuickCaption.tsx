'use client'
// QUICK POST (12-11; was Quick Caption, the file keeps that name). Cap gets the request: if the post is already
// written on the calendar he hands her the pieces, each with a Copy button; if not, he decides the job, the series
// and what the CTA is for, and Ed writes it right away (lib/quickCaption.ts).
// Phase 8 · B5 (Mandi, Nov 27). One card, mobile-first, its own block at the top of Home.
// Media drop (a video is transcribed + a few frames) → ONE context box → five checkboxes for what she
// needs (caption, hashtags, on-screen text, CTA, sound) → "Write it". The result shows in the same card,
// already saved as a ready card; she can edit it, copy it, and "Post it" (published + today's calendar).
// Dec 2: her raw context is banked in Notes on every run. While she edits, a live check (after each pause)
// says what changed, how it got better, and EXACTLY where it tangled. "Review" = Ed's full read + an improved
// revision of HER revision. "Schedule" (Dec 4) = Cap answers at once with the day + time and puts it on
// that account's calendar, skipping approval (she made it). Post it / Send to Cap teach every
// writer from her edit (voice lessons). Nothing here moves the page while she types.
// Dec 2: several photos at once (up to 10, a carousel): pick or drop them together, add more, remove any.
// Ed reads them all, in order; it's one card. A video stays one at a time (it gets transcribed).
import { useCallback, useEffect, useRef, useState } from 'react'
import { UploadCloud, X, Copy, CheckCircle2, Loader2, Send, Sparkles, CalendarPlus, AlertTriangle } from 'lucide-react'
import { uploadBig } from '@/lib/uploadBig'
import { extractFrames } from '@/lib/videoFrames'
import MusicLine from './MusicLine'
import type { ContentPiece } from '@/lib/db'

type Wants = { hook: boolean; caption: boolean; hashtags: boolean; onscreen: boolean; cta: boolean; sound: boolean }
const CHIPS: { k: keyof Wants; label: string }[] = [
  { k: 'hook', label: 'Hook' }, { k: 'caption', label: 'Caption' }, { k: 'hashtags', label: 'Hashtags' }, { k: 'onscreen', label: 'On-screen text' }, { k: 'cta', label: 'CTA' }, { k: 'sound', label: 'Sound' },
]
const WANTS_KEY = 'rise-qc-wants'
const MAX_IMGS = 10
type Img = { key: string; name: string; preview: string; url: string; pct: number | null; err?: boolean }
type Acct = { id: string; handle: string; status: string; mirrors_account_id?: string | null }
type Pieces = { hook?: string; onscreen?: string; caption?: string; cta?: string; hashtags?: string }
type Match = { why: string; date: string; when: string; status: string; filled: string[] }
type Brief = { job_label: string; job_why: string; series: string | null; series_why: string; cta_purpose: string }
type Result = { card: ContentPiece; account: { id: string; handle: string; why: string }; cta_basis: string; note_id?: number | null; pieces: Pieces; trend_hook: string | null; match: Match | null; brief: Brief | null }
type Fields = { onscreen_text: string; description: string }
type FieldKey = keyof Fields
type Tangle = { field: FieldKey; quote: string; why: string }
type Check = { tangled: boolean; changed: string; better: string; tangles: Tangle[] }
type Review = { changed: string; better: string; tangles: Tangle[]; revision: Partial<Fields>; why_revision: string }
const fieldsOf = (c: ContentPiece): Fields => ({ onscreen_text: c.onscreen_text ?? '', description: c.description ?? '' })
const same = (a: Fields, b: Fields) => a.onscreen_text.trim() === b.onscreen_text.trim() && a.description.trim() === b.description.trim()
// Grow a text box to fit without moving the page: setting height to 'auto' for a moment shrinks the
// document, and phones (and desktop) then clamp the scroll position. Put the scroll back after.
function grow(t: HTMLTextAreaElement | null, max = 480) {
  if (!t) return
  const y = window.scrollY
  t.style.height = 'auto'
  t.style.height = `${Math.min(t.scrollHeight + 2, max)}px`
  if (window.scrollY !== y) window.scrollTo({ top: y })
}

function CopyBtn({ text, label, say = 'Copy' }: { text: string; label: string; say?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button type="button" className="rp-pill rp-quiet qc-copy" disabled={!text.trim()} aria-label={`Copy ${label}`}
      onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1600) } catch { /* no clipboard */ } }}>
      {ok ? <CheckCircle2 size={14} /> : <Copy size={14} />} {ok ? 'Copied' : say}
    </button>
  )
}

export default function QuickCaption() {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [mediaUrl, setMediaUrl] = useState('')
  const [pct, setPct] = useState<number | null>(null)
  const [frames, setFrames] = useState<string[]>([])
  const [handoff, setHandoff] = useState<{ name: string; type: string } | null>(null)   // media sent from the Media library
  const [imgs, setImgs] = useState<Img[]>([])   // photos (one or many); a video uses file/mediaUrl above
  const moreRef = useRef<HTMLInputElement>(null)
  const [context, setContext] = useState('')
  const [wants, setWants] = useState<Wants>({ hook: true, caption: true, hashtags: true, onscreen: true, cta: true, sound: false })
  const [accounts, setAccounts] = useState<Acct[]>([])
  const [accountId, setAccountId] = useState('')
  const [step, setStep] = useState('')
  const [error, setError] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [hook, setHook] = useState('')
  const heard = useRef('')   // the transcript of her video, kept so "write it new" doesn't listen twice
  const [posted, setPosted] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  // Her edit: what RISE wrote (orig), what's in the boxes now (ed), and her OWN typing (mine: a revision she
  // accepts from Ed isn't her writing, so it never teaches the writers).
  const [orig, setOrig] = useState<Fields | null>(null)
  const [ed, setEd] = useState<Fields>({ onscreen_text: '', description: '' })
  const [mine, setMine] = useState<Fields>({ onscreen_text: '', description: '' })
  const [check, setCheck] = useState<Check | null>(null)
  const [checking, setChecking] = useState(false)
  const [review, setReview] = useState<Review | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const lastChecked = useRef('')
  const seq = useRef(0)
  const onRef = useRef<HTMLTextAreaElement>(null)
  const capRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    try { const s = localStorage.getItem(WANTS_KEY); if (s) setWants(w => ({ ...w, ...JSON.parse(s) })) } catch { /* defaults */ }
    fetch('/api/accounts').then(r => r.json()).then(d => {
      const list = (Array.isArray(d) ? d : d?.accounts ?? []) as Acct[]
      setAccounts(list.filter(a => a.status === 'active' && !a.mirrors_account_id))
    }).catch(() => {})
  }, [])
  // "Send to Quick Post" from the Media library: it saves the file's url, then opens Home.
  useEffect(() => {
    const load = () => {
      try {
        const raw = localStorage.getItem('rise-media-handoff')
        if (!raw) return
        localStorage.removeItem('rise-media-handoff')
        const h = JSON.parse(raw) as { url: string; name: string; type: string }
        if (!h.url) return
        setFile(null); setRes(null); setPosted(false); setFrames([])
        if (h.type === 'image') { setHandoff(null); setMediaUrl(''); setPreview(''); setImgs(v => [...v, { key: `h${Date.now()}`, name: h.name || 'From your Media library', preview: h.url, url: h.url, pct: null }].slice(0, MAX_IMGS)); return }
        setImgs([]); setMediaUrl(h.url); setPreview(h.url); setHandoff({ name: h.name || 'From your Media library', type: h.type === 'video' ? 'video/mp4' : '' })
      } catch { /* no handoff */ }
    }
    load()
    const later = () => setTimeout(load, 0)
    window.addEventListener('rise-goto-compose', later)
    return () => window.removeEventListener('rise-goto-compose', later)
  }, [])
  useEffect(() => { try { localStorage.setItem(WANTS_KEY, JSON.stringify(wants)) } catch { /* fine */ } }, [wants])
  // The context box grows with what she types.
  useEffect(() => { grow(taRef.current, 320) }, [context])
  useEffect(() => { grow(onRef.current, 200) }, [ed.onscreen_text, res])
  useEffect(() => { grow(capRef.current, 520) }, [ed.description, res])

  // Several files at once: photos are added (up to 10); a video replaces everything (one video per post).
  const acceptMany = (list: FileList | File[] | null | undefined) => {
    const all = Array.from(list ?? [])
    if (!all.length) return
    const video = all.find(f => f.type.startsWith('video'))
    if (video) { if (all.length > 1) setError('A video goes on its own, so I took just the video. For a carousel, pick photos only.'); void accept(video); return }
    const photos = all.filter(f => f.type.startsWith('image'))
    if (!photos.length) { setError('That isn’t a photo or video.'); return }
    setFile(null); setHandoff(null); setPreview(''); setMediaUrl(''); setFrames([]); setRes(null); setPosted(false); setError('')
    const room = MAX_IMGS - imgs.length
    if (room <= 0) { setError(`That’s the most for one post (${MAX_IMGS} photos).`); return }
    if (photos.length > room) setError(`One post holds up to ${MAX_IMGS} photos, so I added the first ${room}.`)
    const added: Img[] = photos.slice(0, room).map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, name: f.name, preview: URL.createObjectURL(f), url: '', pct: 0 }))
    setImgs(v => [...v, ...added])
    added.forEach((it, i) => {
      const f = photos[i]
      uploadBig(f, 'media', p => setImgs(v => v.map(x => x.key === it.key ? { ...x, pct: p.pct } : x)))
        .then(({ publicUrl }) => setImgs(v => v.map(x => x.key === it.key ? { ...x, url: publicUrl, pct: null } : x)))
        .catch(() => setImgs(v => v.map(x => x.key === it.key ? { ...x, pct: null, err: true } : x)))
    })
  }
  const removeImg = (key: string) => setImgs(v => v.filter(x => x.key !== key))
  const accept = async (f: File) => {
    setImgs([]); setFile(f); setHandoff(null); setPreview(URL.createObjectURL(f)); setMediaUrl(''); setFrames([]); setError(''); setRes(null); setPosted(false)
    if (f.type.startsWith('video')) extractFrames(f).then(fr => setFrames(fr.slice(0, 8))).catch(() => {})
    setPct(0)
    try { const { publicUrl } = await uploadBig(f, 'media', p => setPct(p.pct)); setMediaUrl(publicUrl) }
    catch (e) { setError(`Upload didn’t finish: ${e instanceof Error ? e.message : 'failed'}. You can still write from your context.`) }
    finally { setPct(null) }
  }
  const clearMedia = () => { setImgs([]); setFile(null); setHandoff(null); setPreview(''); setMediaUrl(''); setFrames([]); if (inputRef.current) inputRef.current.value = '' }
  const clearEdit = () => { setOrig(null); setCheck(null); setReview(null); setSent(false); setSched(null); setHook(''); lastChecked.current = ''; seq.current++ }
  const reset = () => { clearMedia(); setContext(''); setRes(null); setError(''); setPosted(false); setStep(''); heard.current = ''; clearEdit() }

  const imgUrls = imgs.filter(x => x.url).map(x => x.url)
  const mType = imgs.length ? 'image/jpeg' : file?.type || handoff?.type || ''
  // fresh = "not this one": skip the calendar and have Cap brief Ed for a new one.
  const run = async (fresh = false) => {
    const noteId = fresh ? res?.note_id : undefined
    setError(''); setRes(null); setPosted(false); clearEdit()
    try {
      let transcript = fresh ? heard.current : ''
      if (!transcript && mType.startsWith('video') && mediaUrl) {
        setStep('Listening to your video…')
        const t = await fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audioUrl: mediaUrl }) }).then(r => r.json()).catch(() => ({}))
        transcript = typeof t?.transcript === 'string' ? t.transcript : ''
      }
      heard.current = transcript
      setStep(fresh ? 'Cap briefs Ed, Ed writes…' : 'Cap is checking the calendar…')
      const r = await fetch('/api/quick-caption', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ context, wants, mediaUrl: (imgs.length ? imgUrls[0] : mediaUrl) || undefined, mediaUrls: imgUrls.length ? imgUrls : undefined, mediaType: mType || undefined, frames: frames.length ? frames : undefined, transcript: transcript || undefined, accountId: accountId || undefined, fresh: fresh || undefined, note_id: noteId || undefined }) })
      const d = await r.json()
      if (!r.ok || d?.error) setError(d?.error || 'That didn’t work. Try again.')
      else { const f = fieldsOf(d.card); clearEdit(); setOrig(f); setEd(f); setMine(f); setHook(d.pieces?.hook ?? ''); setRes(d); window.dispatchEvent(new Event('rise-data-changed')) }
    } catch { setError('That didn’t work. Try again.') }
    finally { setStep('') }
  }

  const patch = async (body: Partial<ContentPiece>) => {
    if (!res) return
    const r = await fetch('/api/content', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: res.card.id, ...body }) }).then(x => x.json()).catch(() => null)
    if (r && !r.error) setRes(v => v ? { ...v, card: r } : v)
  }
  // Save whatever is in the boxes that the card doesn't have yet (on blur, and before Post / Send).
  const flush = async () => {
    if (!res) return
    const body: Partial<ContentPiece> = {}
    if (ed.onscreen_text !== (res.card.onscreen_text ?? '')) body.onscreen_text = ed.onscreen_text
    if (ed.description !== (res.card.description ?? '')) body.description = ed.description
    if (Object.keys(body).length) await patch(body)
  }
  const type = (k: FieldKey, v: string) => { setEd(x => ({ ...x, [k]: v })); setMine(x => ({ ...x, [k]: v })) }

  // The live check: after she pauses (2.5s), read her edit. Only the newest answer shows.
  useEffect(() => {
    if (!res || !orig) return
    if (same(ed, orig)) { setCheck(null); setChecking(false); return }
    const key = JSON.stringify(ed)
    if (key === lastChecked.current) return
    const t = setTimeout(async () => {
      const my = ++seq.current
      setChecking(true)
      const r = await fetch('/api/quick-caption/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: res.card.id, before: orig, after: ed }) }).then(x => x.json()).catch(() => null)
      if (my !== seq.current) return
      setChecking(false)
      if (r && !r.error) { lastChecked.current = key; setCheck(r) }
    }, 2500)
    return () => clearTimeout(t)
  }, [ed, orig, res])

  // "Show me": put the cursor on the exact tangled words.
  const showMe = (t: Tangle) => {
    const el = t.field === 'onscreen_text' ? onRef.current : capRef.current
    if (!el) return
    const i = el.value.toLowerCase().indexOf(t.quote.toLowerCase())
    if (i < 0) return
    el.focus({ preventScroll: true }); el.setSelectionRange(i, i + t.quote.length)
    const r = el.getBoundingClientRect()
    if (r.top < 70 || r.bottom > window.innerHeight - 90) el.scrollIntoView({ block: 'center' })
  }

  const runReview = async () => {
    if (!res) return
    setReviewing(true); setReview(null); setError('')
    const r = await fetch('/api/quick-caption/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'review', id: res.card.id, before: orig ?? ed, after: ed }) }).then(x => x.json()).catch(() => null)
    setReviewing(false)
    if (r && !r.error) setReview(r)
    else setError(r?.error || 'The review didn’t finish. Try again.')
  }
  const useRevision = async () => {
    if (!review) return
    const next: Fields = { onscreen_text: review.revision.onscreen_text ?? ed.onscreen_text, description: review.revision.description ?? ed.description }
    setEd(next); setReview(null); setCheck(null); lastChecked.current = JSON.stringify(next)
    await patch({ onscreen_text: next.onscreen_text, description: next.description })
  }
  const feedbackLine = useCallback(() => {
    const src = review ?? check
    if (!src) return ''
    return [src.changed && `Changed: ${src.changed}`, src.better && `Better: ${src.better}`, ...src.tangles.map(t => `Tangled at "${t.quote}": ${t.why}`)].filter(Boolean).join(' ')
  }, [review, check])

  // What she ticked, in posting order. A planned post shows ONLY those; CTA and hashtags get their own box
  // when the caption on screen doesn't already carry them.
  const showOn = !!res && (res.match ? res.pieces.onscreen !== undefined : (orig?.onscreen_text ?? '') !== '')
  const showCap = !!res && (res.match ? res.pieces.caption !== undefined : res.pieces.caption !== undefined && (orig?.description ?? '') !== '')
  const tagsInCap = /(^|\s)#\w/.test(ed.description)
  const ctaAlone = res?.pieces.cta && !(showCap && ed.description.includes(res.pieces.cta)) ? res.pieces.cta : ''
  const tagsAlone = res?.pieces.hashtags && !(showCap && tagsInCap) ? res.pieces.hashtags : ''
  const everything = [res?.pieces.hook !== undefined && hook && `HOOK\n${hook}`, showOn && ed.onscreen_text && `ON-SCREEN TEXT\n${ed.onscreen_text}`, showCap && ed.description && `CAPTION\n${ed.description}`, ctaAlone && `CTA\n${ctaAlone}`, tagsAlone && `HASHTAGS\n${tagsAlone}`].filter(Boolean).join('\n\n')
  const saveHook = async () => { if (res && hook.trim() !== (res.pieces.hook ?? '').trim()) await patch({ hook: hook.trim() }) }
  // The media she dropped goes on the planned card when she posts or schedules it (only if it has none).
  const media = () => res?.match ? { urls: imgUrls.length ? imgUrls : mediaUrl ? [mediaUrl] : [], transcript: heard.current || undefined } : undefined
  const postIt = async () => {
    if (!res) return
    await flush()
    const r = await fetch('/api/quick-caption', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'post', media: media(), id: res.card.id, original: orig, mine, note_id: res.note_id }) }).then(x => x.json()).catch(() => null)
    if (r?.card) { setRes(v => v ? { ...v, card: r.card } : v); setPosted(true); window.dispatchEvent(new Event('rise-data-changed')) }
    else setError(r?.error || 'Couldn’t mark it posted. Try again.')
  }
  const [sched, setSched] = useState<{ when: string; why: string } | null>(null)
  const schedule = async () => {
    if (!res) return
    setSending(true); setError('')
    await flush()
    const r = await fetch('/api/quick-caption', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'schedule', media: media(), id: res.card.id, original: orig, mine, note_id: res.note_id }) }).then(x => x.json()).catch(() => null)
    setSending(false)
    if (r?.ok) { setSched({ when: r.when, why: r.why }); setSent(true); setRes(v => v ? { ...v, card: r.card } : v); window.dispatchEvent(new Event('rise-data-changed')) }
    else setError(r?.error || 'Cap couldn’t schedule it. Try again.')
  }
  const sendToCap = async () => {
    if (!res) return
    setSending(true); setError('')
    await flush()
    const r = await fetch('/api/quick-caption', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'send', id: res.card.id, original: orig, mine, note_id: res.note_id, feedback: feedbackLine() }) }).then(x => x.json()).catch(() => null)
    setSending(false)
    if (r?.ok) setSent(true)
    else setError(r?.error || 'Couldn’t send it to Cap. Try again.')
  }

  const busy = !!step
  const uploading = imgs.some(x => x.pct !== null)
  const ready = (!!context.trim() || !!file || !!mediaUrl || imgUrls.length > 0) && Object.values(wants).some(Boolean) && pct === null && !uploading && !busy
  const isVideo = mType.startsWith('video')

  return (
    <section className="rp-card qc" aria-label="Quick Post">
      <div className="qc-head">
        <h2>Quick Post</h2>
        {res && <button type="button" className="rp-pill rp-quiet" onClick={reset}>Start over</button>}
      </div>

      {!res && (
        <>
          {/* 1. Media */}
          {imgs.length > 0 ? (
            <div className="qc-imgs" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); acceptMany(e.dataTransfer.files) }}>
              <p className="qc-sub">{imgs.length} photo{imgs.length === 1 ? '' : 's'}{imgs.length > 1 ? ' · one carousel post, in this order' : ''}{uploading ? ' · uploading…' : ''}</p>
              <div className="qc-grid">
                {imgs.map((x, i) => (
                  <div key={x.key} className={`qc-thumb${x.err ? ' bad' : ''}`}>
                    <img src={x.preview} alt={`Photo ${i + 1}`} />
                    <span className="qc-n">{i + 1}</span>
                    {x.pct !== null && <span className="qc-bar"><span style={{ width: `${x.pct}%` }} /></span>}
                    {x.err && <span className="qc-terr">Didn’t upload</span>}
                    <button type="button" className="qc-tx" aria-label={`Remove photo ${i + 1}`} onClick={() => removeImg(x.key)}><X size={14} /></button>
                  </div>
                ))}
                {imgs.length < MAX_IMGS && (
                  <label className="qc-thumb qc-add">
                    <UploadCloud size={20} aria-hidden /><span>Add more</span>
                    <input ref={moreRef} type="file" accept="image/*" multiple hidden onChange={e => { acceptMany(e.target.files); e.target.value = '' }} />
                  </label>
                )}
              </div>
            </div>
          ) : !file && !handoff ? (
            <label className="qc-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); acceptMany(e.dataTransfer.files) }}>
              <UploadCloud size={26} aria-hidden />
              <span className="qc-drop-main">Add your photos or video</span>
              <span className="qc-drop-sub">Tap to pick or record · pick up to {MAX_IMGS} photos at once for a carousel · a video gets transcribed</span>
              <input ref={inputRef} type="file" accept="image/*,video/*" multiple hidden onChange={e => { acceptMany(e.target.files); e.target.value = '' }} />
            </label>
          ) : (
            <div className="qc-media">
              {isVideo ? <video src={preview} muted playsInline controls /> : <img src={preview} alt="" />}
              <div className="qc-media-meta">
                <span>{file?.name ?? handoff?.name}</span>
                <span className="qc-sub">{pct !== null ? `Uploading ${Math.round(pct)}%` : mediaUrl ? 'Uploaded ✓' : 'Not uploaded'}{isVideo && frames.length ? ` · ${frames.length} frames read` : ''}</span>
                {pct !== null && <span className="qc-bar"><span style={{ width: `${pct}%` }} /></span>}
              </div>
              <button type="button" className="qc-x" aria-label="Remove media" onClick={clearMedia}><X size={16} /></button>
            </div>
          )}

          {/* 2. Context */}
          <textarea ref={taRef} className="qc-input" rows={2} value={context} onChange={e => setContext(e.target.value)}
            placeholder="What’s this about? A line or two in your words." aria-label="What's this about?" />

          {/* 3. What she needs */}
          <div className="qc-chips" role="group" aria-label="What do you need?">
            {CHIPS.map(c => (
              <label key={c.k} className={`qc-chip${wants[c.k] ? ' on' : ''}`}>
                <input type="checkbox" checked={wants[c.k]} onChange={e => setWants(w => ({ ...w, [c.k]: e.target.checked }))} />
                {wants[c.k] ? '✓ ' : ''}{c.label}
              </label>
            ))}
          </div>

          <div className="qc-row">
            <select className="qc-select" value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="Account">
              <option value="">Cap picks the account</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.handle}</option>)}
            </select>
          </div>

          <button type="button" className="qc-go" disabled={!ready} onClick={() => { void run() }}>
            {busy ? <><Loader2 size={16} className="qc-spin" /> {step}</> : 'Send to Cap'}
          </button>
        </>
      )}

      {busy && <div className="qc-skel" aria-hidden><span /><span /><span /></div>}
      {error && <p className="qc-err" role="alert">{error}</p>}

      {/* Result, in the same card. Already saved as a ready card. */}
      {res && (
        <div className="qc-result">
          <p className="qc-sub">For <b>{res.account.handle}</b>{res.account.why ? ` · ${res.account.why}` : ''}</p>
          {res.match && (
            <div className="qc-review">
              <p className="qc-label">Cap: this one’s already written</p>
              <p className="qc-p"><b>“{res.card.title}”</b> is on the calendar for {res.match.when}. {res.match.why}</p>
              {res.match.filled.length > 0 && <p className="qc-sub">It had no {res.match.filled.join(' or ')}, so Ed just wrote that part. Everything else is as it was on the card.</p>}
              {!posted && !sent && <div className="qc-actions"><button type="button" className="rp-pill rp-secondary" disabled={busy} onClick={() => { void run(true) }}>Not this one, write it new</button></div>}
            </div>
          )}
          {res.brief && (
            <div className="qc-review">
              <p className="qc-label">Cap’s call</p>
              <p className="qc-p"><b>Job:</b> {res.brief.job_label}. {res.brief.job_why}</p>
              <p className="qc-p"><b>Series:</b> {res.brief.series ? `“${res.brief.series}”. ` : 'None, it stands alone. '}{res.brief.series_why}</p>
              {res.brief.cta_purpose && <p className="qc-p"><b>The CTA is for:</b> {res.brief.cta_purpose}</p>}
            </div>
          )}
          {res.trend_hook && <p className="qc-sub">★ Ed filled in your starred hook for {res.account.handle}: “{res.trend_hook}”</p>}
          {res.pieces.hook !== undefined && (
            <div><div className="qc-lrow"><p className="qc-label">Hook</p><CopyBtn text={hook} label="hook" /></div>
              <textarea className="qc-input qc-strong" value={hook} rows={2} aria-label="Hook" placeholder="No hook came back. Type yours."
                onChange={e => setHook(e.target.value)} onBlur={() => { void saveHook() }} /></div>
          )}
          {showOn && (
            <div><div className="qc-lrow"><p className="qc-label">On-screen text</p><CopyBtn text={ed.onscreen_text} label="on-screen text" /></div>
              <textarea ref={onRef} className="qc-input qc-strong" value={ed.onscreen_text} rows={2}
                onChange={e => type('onscreen_text', e.target.value)} onBlur={() => { void flush() }} /></div>
          )}
          {showCap && (
            <div><div className="qc-lrow"><p className="qc-label">Caption{res.pieces.cta && !ctaAlone ? ' + CTA' : ''}{tagsInCap ? ' + hashtags' : ''}</p><CopyBtn text={ed.description} label="caption" /></div>
              <textarea ref={capRef} className="qc-input" value={ed.description} rows={6}
                onChange={e => type('description', e.target.value)} onBlur={() => { void flush() }} /></div>
          )}

          {ctaAlone && <div><div className="qc-lrow"><p className="qc-label">CTA</p><CopyBtn text={ctaAlone} label="CTA" /></div><p className="qc-rev">{ctaAlone}</p></div>}
          {tagsAlone && <div><div className="qc-lrow"><p className="qc-label">Hashtags</p><CopyBtn text={tagsAlone} label="hashtags" /></div><p className="qc-rev">{tagsAlone}</p></div>}

          {/* Live read of her edit. Its space is held so nothing above it moves. */}
          <div className={`qc-live${check?.tangled ? ' bad' : check ? ' ok' : ''}`} aria-live="polite">
            {!orig || same(ed, orig) ? <span className="qc-sub">Edit anything above. When you pause, RISE tells you what changed, what got better, and anywhere it tangles.</span>
              : checking && !check ? <span className="qc-sub"><Loader2 size={13} className="qc-spin" /> Reading your edit…</span>
              : check ? (
                <>
                  {check.tangled
                    ? <p className="qc-live-h"><AlertTriangle size={14} /> Tangled in {check.tangles.length === 1 ? 'one spot' : `${check.tangles.length} spots`}{checking ? ' · rechecking…' : ''}</p>
                    : <p className="qc-live-h"><CheckCircle2 size={14} /> Reads clean{checking ? ' · rechecking…' : ''}</p>}
                  {check.tangles.map((t, i) => (
                    <div key={i} className="qc-tangle">
                      <span><b>“{t.quote}”</b> {t.why}</span>
                      <button type="button" className="rp-pill rp-quiet" onClick={() => showMe(t)}>Show me</button>
                    </div>
                  ))}
                  {check.changed && <p className="qc-sub">Changed: {check.changed}</p>}
                  {check.better && <p className="qc-sub">Better: {check.better}</p>}
                </>
              ) : <span className="qc-sub">RISE reads your edit when you pause.</span>}
          </div>

          {review && (
            <div className="qc-review">
              <p className="qc-label">Ed’s review</p>
              {review.changed && <p className="qc-p"><b>What changed.</b> {review.changed}</p>}
              {review.better && <p className="qc-p"><b>How it got better.</b> {review.better}</p>}
              {review.tangles.length > 0
                ? review.tangles.map((t, i) => <div key={i} className="qc-tangle"><span><b>Tangled at “{t.quote}”</b> {t.why}</span><button type="button" className="rp-pill rp-quiet" onClick={() => showMe(t)}>Show me</button></div>)
                : <p className="qc-p"><b>Tangles.</b> None. It reads clean.</p>}
              {(review.revision.onscreen_text || review.revision.description) && (
                <>
                  <p className="qc-label" style={{ marginTop: 6 }}>Your revision, improved</p>
                  {review.why_revision && <p className="qc-sub">{review.why_revision}</p>}
                  {review.revision.onscreen_text && <p className="qc-rev qc-strong">{review.revision.onscreen_text}</p>}
                  {review.revision.description && <p className="qc-rev">{review.revision.description}</p>}
                  <div className="qc-actions">
                    <button type="button" className="rp-pill rp-primary" onClick={useRevision}>Use this</button>
                    <button type="button" className="rp-pill rp-quiet" onClick={() => setReview(null)}>Keep mine</button>
                  </div>
                </>
              )}
            </div>
          )}

          {wants.sound && <MusicLine p={res.card} onSaved={c => setRes(v => v ? { ...v, card: c } : v)} />}
          <div className="qc-actions">
            {everything && <CopyBtn text={everything} label="everything" say="Copy all" />}
            <button type="button" className="rp-pill rp-secondary" disabled={reviewing} onClick={runReview}>{reviewing ? <><Loader2 size={14} className="qc-spin" /> Reviewing…</> : <><Sparkles size={14} /> Review</>}</button>
          </div>
          <div className="qc-actions qc-two">
            <button type="button" className="qc-go qc-sched" disabled={sent || sending || posted || res.match?.status === 'scheduled'} onClick={schedule}>{sent || res.match?.status === 'scheduled' ? <><CheckCircle2 size={16} /> Scheduled</> : sending ? <><Loader2 size={16} className="qc-spin" /> Cap is finding the slot…</> : <><CalendarPlus size={16} /> Schedule</>}</button>
            <button type="button" className="qc-go" disabled={posted} onClick={postIt}>{posted ? <><CheckCircle2 size={16} /> Posted · on today’s calendar</> : <><Send size={16} /> Post it</>}</button>
          </div>
          {sched && <p className="qc-sched-msg" role="status"><b>Cap: it fits {sched.when}.</b> {sched.why} It’s on the calendar and the account as scheduled, no approval needed.</p>}
          <p className="qc-sub">{res.match ? 'This is card' : 'Saved as a ready card'} (#{res.card.id}){res.note_id ? ` · your words saved to Note #${res.note_id}` : ''}. <b>Review</b>: Ed’s read on your edit plus an improved version of yours. <b>Schedule</b>: Cap tells you the day and time and puts it there, no approval needed. <b>Post it</b>: you posted it now; it goes on today’s calendar. Both teach the writers from your edits.</p>
        </div>
      )}
    </section>
  )
}
