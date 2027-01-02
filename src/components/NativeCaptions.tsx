'use client'
// The same post on Facebook, TikTok and YouTube, each with its own caption to copy and post by hand
// (Jan 2 2027). Ed writes them for that platform's people (lib/platformCraft.ts); typing in a box makes
// it hers and no one writes over it. The same captions show on Content Day and the calendar.
import { useState } from 'react'
import { Check, Copy, RefreshCw, Sparkles, Undo2 } from 'lucide-react'
import type { ContentPiece, PlatformPost } from '@/lib/db'
import { normPlatform } from '@/lib/platformName'
import { NATIVE_PLATFORMS, YT_TITLE_MAX, joinYouTube, splitYouTube } from '@/lib/platformCraft'
import { PlatformBadge } from './PlatformBadge'

const HINT: Record<string, string> = {
  Facebook: 'People who know you. A little more story, a real question.',
  TikTok: 'Mostly strangers. Short, with the words people search.',
  YouTube: 'People looking for something. A clear title, then what they get.',
}
const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }
const field: React.CSSProperties = { width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '14px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', boxSizing: 'border-box', lineHeight: 1.5, outline: 'none' }
const small: React.CSSProperties = { fontSize: '11px', color: 'var(--text-subtle)', margin: 0 }

export default function NativeCaptions({ post, mainPlatform, onChanged }: { post: ContentPiece; mainPlatform?: string; onChanged?: () => void }) {
  const main = normPlatform(mainPlatform ?? '')
  const [fresh, setFresh] = useState<{ from: ContentPiece['platform_posts']; posts: PlatformPost[] } | null>(null)   // what the server just sent back, until the card reloads
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [before, setBefore] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState('')
  const posts = fresh && fresh.from === post.platform_posts ? fresh.posts : post.platform_posts ?? []
  const plats = NATIVE_PLATFORMS.filter(p => p !== main)
  // Articles and emails aren't the same post on another platform.
  if (main && !['Instagram', 'Facebook', 'TikTok', 'YouTube', 'Threads'].includes(main)) return null

  const saved = (p: string) => posts.find(x => x.platform === p)
  const textOf = (p: string) => drafts[p] ?? saved(p)?.caption ?? ''
  const call = async (body: Record<string, unknown>) => {
    setErr('')
    const d = await fetch('/api/content/media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, ...body }) }).then(r => r.json()).catch(() => ({ error: 'Connection hiccup. Try again.' }))
    if (d.error) { setErr(d.error); return false }
    setFresh({ from: post.platform_posts, posts: d.view?.platform_posts ?? [] }); onChanged?.()
    return true
  }
  const clear = (p: string, was: string) => setDrafts(d => { if (d[p] !== was) return d; const n = { ...d }; delete n[p]; return n })
  const save = async (p: string, text = drafts[p]) => {
    if (text === undefined) return true
    if (text === (saved(p)?.caption ?? '')) { clear(p, text); return true }
    const ok = await call({ action: 'platform', platform: p, patch: { caption: text, native: true } })
    if (ok) clear(p, text)
    return ok
  }
  const write = async (p?: string) => {
    setBusy(p ?? 'all')
    const was = Object.fromEntries(plats.map(x => [x, textOf(x)]))
    for (const x of plats) if (!(await save(x))) { setBusy(''); return }
    if (await call({ action: 'native_captions', platform: p })) setBefore(b => ({ ...b, ...(p ? { [p]: was[p] } : was) }))
    setBusy('')
  }
  const undo = async (p: string) => { if (await save(p, before[p])) setBefore(b => { const n = { ...b }; delete n[p]; return n }) }
  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 1600) } catch { setErr('Copy didn’t work here. Select the text and copy it.') }
  }
  const CopyBtn = (k: string, text: string, label: string) => (
    <button type="button" onClick={() => copy(k, text)} disabled={!text.trim()} style={{ ...btn, opacity: text.trim() ? 1 : 0.45, color: copied === k ? '#2F7D5B' : 'var(--text-muted)' }}>
      {copied === k ? <Check size={13} /> : <Copy size={13} />} {copied === k ? 'Copied' : label}
    </button>
  )
  const canWrite = !!(post.description ?? '').trim()

  return (
    <section aria-label="Captions for other platforms" style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '11px 12px', background: 'var(--surface)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text)', margin: 0 }}>Same post, other platforms</p>
        <button type="button" onClick={() => write()} disabled={!!busy || !canWrite} title="Writes any box that isn’t already your own words"
          style={{ ...btn, border: 'none', background: '#7C3AED', color: '#fff', opacity: busy || !canWrite ? 0.6 : 1 }}>
          {busy === 'all' ? <><RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> Ed is writing…</> : <><Sparkles size={13} /> Write all {plats.length}</>}
        </button>
      </div>
      {!canWrite && <p style={small}>Write the main caption first. Ed works from it.</p>}
      {plats.map(p => {
        const pp = saved(p), text = textOf(p), yt = splitYouTube(text), locked = !!pp && pp.status !== 'draft'
        const type = (v: string) => setDrafts(d => ({ ...d, [p]: v }))
        return (
          <div key={p} style={{ display: 'flex', flexDirection: 'column', gap: '7px', borderTop: '1px solid var(--border)', paddingTop: '11px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'baseline' }}>
              <PlatformBadge platform={p} />
              <p style={small}>{HINT[p]}</p>
            </div>
            {p === 'YouTube' ? (
              <>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input aria-label="YouTube title" value={yt.title} maxLength={YT_TITLE_MAX} disabled={!!busy} placeholder="Title"
                    onChange={e => type(joinYouTube(e.target.value, yt.description))} onBlur={() => save(p)} style={{ ...field, fontWeight: 700 }} />
                  <span style={{ ...small, color: yt.title.length > 60 ? '#B23A48' : 'var(--text-subtle)', whiteSpace: 'nowrap' }} title="Long titles get cut off on phones">{yt.title.length}/60</span>
                </div>
                <textarea aria-label="YouTube description" value={yt.description} rows={5} disabled={!!busy} placeholder="Description"
                  onChange={e => type(joinYouTube(yt.title, e.target.value))} onBlur={() => save(p)} style={{ ...field, resize: 'vertical' }} />
              </>
            ) : (
              <textarea aria-label={`${p} caption`} value={text} rows={p === 'Facebook' ? 9 : 5} disabled={!!busy} placeholder={`The ${p} caption. Write it, or let Ed.`}
                onChange={e => type(e.target.value)} onBlur={() => save(p)} style={{ ...field, resize: 'vertical' }} />
            )}
            {pp?.ed?.verdict === 'sent_back' && drafts[p] === undefined && <p style={{ ...small, color: '#B23A48' }}>Cap says check this: {pp.ed.reasons.join(' ')}</p>}
            <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap', alignItems: 'center' }}>
              {p === 'YouTube' ? <>{CopyBtn('yt-t', yt.title, 'Copy title')}{CopyBtn('yt-d', yt.description, 'Copy description')}</> : CopyBtn(p, text, 'Copy')}
              {!locked && <button type="button" onClick={() => write(p)} disabled={!!busy || !canWrite} style={{ ...btn, opacity: busy || !canWrite ? 0.6 : 1 }}>
                <RefreshCw size={13} style={busy === p ? { animation: 'spin 1s linear infinite' } : undefined} /> {busy === p ? 'Writing…' : text.trim() ? 'Another one' : 'Write this one'}
              </button>}
              {before[p]?.trim() && before[p] !== text && !busy && !locked && <button type="button" onClick={() => undo(p)} style={btn}><Undo2 size={13} /> Undo</button>}
              {text.trim() && <button type="button" disabled={!!busy} aria-pressed={pp?.status === 'posted'}
                onClick={async () => { if (await save(p)) call({ action: 'platform', platform: p, patch: { status: pp?.status === 'posted' ? 'draft' : 'posted' } }) }}
                style={{ ...btn, ...(pp?.status === 'posted' ? { background: '#2F7D5B', borderColor: '#2F7D5B', color: '#fff' } : {}) }}>{pp?.status === 'posted' ? <><Check size={13} /> Posted</> : 'Mark posted'}</button>}
            </div>
          </div>
        )
      })}
      {err && <p role="alert" style={{ fontSize: '12px', color: '#B23A48', margin: 0 }}>{err}</p>}
    </section>
  )
}
