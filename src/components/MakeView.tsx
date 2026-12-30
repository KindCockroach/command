'use client'
import { useEffect, useMemo, useState } from 'react'
import { Copy, Check, Loader2, Clapperboard, PenLine, ArrowDownToLine } from 'lucide-react'
import SwipeRow from './SwipeRow'
import CardMedia from './CardMedia'
import type { ContentPiece, BrandAccount } from '@/lib/db'
import MusicLine from './MusicLine'
import { cardNumbers } from '@/lib/cardNumbers'
import { hasVideo, byDeckOrder } from '@/lib/shootList'
import { ink } from '@/lib/ink'
import { suggestShots } from '@/lib/brollKit'
import { makeFormat, MAKE_FORMATS, whatToFilm, planFormat, captionOf, objectiveOf, type MakeFormat } from '@/lib/cardFormat'

// CONTENT DAY · MAKE: when she sits down with time, she picks what kind of thing she wants to make
// (talking head, role play, b-roll, carousel) or searches, and every card shows what she needs to
// get to work: the objective, the visual, the song, and the copy already written.

const MONO = 'ui-monospace, "IBM Plex Mono", Menlo, monospace'
const PAGE = 40
const todayLocal = () => new Date().toLocaleDateString('en-CA')

type Props = {
  posts: ContentPiece[]
  accounts: BrandAccount[]
  dates: Record<number, string>
  resetIds: Set<number>
  openId: number | null
  onOpened: () => void
  onSaved: (p: ContentPiece) => void
  onReload: () => void
  onFilm: (p: ContentPiece) => void
  canFilm: (p: ContentPiece) => boolean
  // Dec 4: the search bar lives at the top of Content Day (it searches Shoot and Make alike).
  q: string
  onClearSearch: () => void
  onlyIds?: Set<number> | null                       // opened from Approve: only these cards
  onHold: (p: ContentPiece, kind: 'decline' | 'rewrite') => void   // swipe left → Decline / Rewrite
  holding?: number | null
  onBottom: (p: ContentPiece, list: ContentPiece[]) => void   // Dec 14: not ready → last in this list, later date
  canBottom: (p: ContentPiece) => boolean
  onStatus: (p: ContentPiece, status: 'scheduled' | 'published') => void   // Dec 4: Scheduled / Posted
  cardNo: (p: ContentPiece) => React.ReactNode   // Dec 21: the tappable #number (opens the card in its account)
}

const hasCopy = (p: ContentPiece) => !!captionOf(p)
const missingOf = (p: ContentPiece) => [
  !(p.onscreen_text ?? '').trim() && 'hook',
  !hasCopy(p) && 'caption',
  !p.post_job && 'objective',
].filter(Boolean) as string[]

export default function MakeView({ posts, accounts, dates, resetIds, openId, onOpened, onSaved, onReload, onFilm, canFilm, q, onClearSearch, onlyIds, onHold, holding, onStatus, onBottom, canBottom, cardNo }: Props) {
  const [fmt, setFmt] = useState<MakeFormat | 'all'>(() => { try { return (localStorage.getItem('rise-make-format') as MakeFormat) || 'all' } catch { return 'all' } })
  const [acctF, setAcctF] = useState('')
  const [onlyReset, setOnlyReset] = useState(false)
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [onlyFilmed, setOnlyFilmed] = useState(false)   // filmed on Content Day, footage not on the card yet = still to put together
  const [open, setOpen] = useState<number | null>(null)
  const [shown, setShown] = useState(PAGE)
  const [writing, setWriting] = useState<Record<string, boolean>>({})
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState('')

  const pickFmt = (f: MakeFormat | 'all') => { setFmt(f); setShown(PAGE); try { localStorage.setItem('rise-make-format', f) } catch { /* ok */ } }
  const acct = (id?: string | null) => accounts.find(a => a.id === id)

  // Everything she could still make: not published or archived, not the Reset/episode events themselves.
  const pool = useMemo(() => posts.filter(p => !['published', 'archived'].includes(p.status) && p.type !== 'workshop' && p.type !== 'podcast' && (!onlyIds || onlyIds.has(p.id))), [posts, onlyIds])
  useEffect(() => { setShown(PAGE) }, [q])
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: pool.length }
    for (const p of pool) { const f = makeFormat(p); m[f] = (m[f] ?? 0) + 1 }
    return m
  }, [pool])
  const filmedCount = useMemo(() => pool.filter(p => p.filmed_at && !hasVideo(p)).length, [pool])
  const halfFormed = useMemo(() => pool.filter(p => (p.onscreen_text ?? '').trim() && !hasCopy(p)), [pool])

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const ids = cardNumbers(q)
    if (ids) return pool.filter(p => ids.includes(p.id))
    return pool.filter(p => {
      // From Approve (onlyIds): exactly that list. Her remembered format/filters never hide one of them.
      if (!onlyIds) {
      if (fmt !== 'all' && makeFormat(p) !== fmt) return false
      if (acctF && p.account_id !== acctF) return false
      if (onlyReset && !resetIds.has(p.id) && !/\breset\b/i.test(`${p.title} ${p.post_job ?? ''} ${(p.tags ?? []).join(' ')}`)) return false
      if (onlyMissing && !missingOf(p).length) return false
      if (onlyFilmed && !(p.filmed_at && !hasVideo(p))) return false
      }
      if (!words.length) return true
      const hay = `${p.title} ${p.onscreen_text ?? ''} ${p.script ?? ''} ${captionOf(p)} ${p.post_job ?? ''} ${(p.tags ?? []).join(' ')} ${p.notes ?? ''} ${acct(p.account_id)?.handle ?? ''} #${p.id}`.toLowerCase()
      return words.every(w => hay.includes(w))
    }).sort((a, b) => byDeckOrder(todayLocal(), dates)(a, b) || b.id - a.id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, q, fmt, acctF, onlyReset, onlyMissing, onlyFilmed, dates, resetIds, onlyIds])

  // A card handed over (calendar, Cap's "card #123"): clear the filters so it shows, and open it.
  useEffect(() => {
    if (openId == null) return
    const p = posts.find(x => x.id === openId)
    if (p) {
      onClearSearch(); setAcctF(''); setOnlyReset(false); setOnlyMissing(false); setOnlyFilmed(false); setFmt('all'); setOpen(p.id)
      const i = [...pool].sort((a, b) => byDeckOrder(todayLocal(), dates)(a, b) || b.id - a.id).findIndex(x => x.id === p.id)
      if (i >= PAGE) setShown(i + 5)
      setTimeout(() => document.getElementById(`make-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    }
    onOpened()
  }, [openId, posts, pool, dates, onOpened]) // eslint-disable-line react-hooks/exhaustive-deps

  const write = async (ids: number[] | null, key: string) => {
    setWriting(w => ({ ...w, [key]: true })); setMsg('')
    try {
      const r = await fetch('/api/cards/prewrite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids ? { ids } : {}) })
      const d = await r.json().catch(() => ({}))
      if (d.started) {
        setMsg(`Ed is writing ${d.started} card${d.started > 1 ? 's' : ''} now (captions with the call to action, and a song for videos). About 15 seconds each; tap refresh to see them land.`)
        if (ids?.length === 1) setTimeout(onReload, 25000)
      } else if (d.error) setMsg(d.error.replace(/^💸 RISE budget:\s*/, ''))
    } catch { setMsg('Connection error. Try again.') } finally { setWriting(w => ({ ...w, [key]: false })) }
  }

  const copy = (t: string, k: string) => { navigator.clipboard?.writeText(t).then(() => { setCopied(k); setTimeout(() => setCopied(''), 1400) }).catch(() => {}) }

  const label: React.CSSProperties = { fontFamily: MONO, fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--purple)' }
  const chip = (on: boolean): React.CSSProperties => ({ flexShrink: 0, padding: '7px 13px', borderRadius: '99px', border: `2px solid ${on ? 'var(--purple)' : 'var(--border)'}`, background: on ? 'var(--purple-light)' : 'transparent', color: on ? 'var(--purple)' : 'var(--text-muted)', fontSize: '13px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' })
  const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 800, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }
  const fmtLabel = (f: MakeFormat) => MAKE_FORMATS.find(x => x.key === f)?.label ?? f

  const Section = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingBottom: '11px', borderBottom: '1px dashed var(--border)' }}>
      <span style={label}>{k}</span>
      <div style={{ fontSize: '14px', color: 'var(--text)', lineHeight: 1.5 }}>{children}</div>
    </div>
  )
  const CopyBtn = ({ t, k }: { t: string; k: string }) => (
    <button onClick={() => copy(t, k)} title="Copy" style={{ ...btn, padding: '4px 8px', fontSize: '11px', marginLeft: 'auto' }}>{copied === k ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Copy</>}</button>
  )
  const none = <span style={{ color: 'var(--text-subtle)' }}>Not written yet</span>

  const Detail = ({ p }: { p: ContentPiece }) => {
    const isBroll = makeFormat(p) === 'broll'
    const shots = isBroll ? suggestShots(`${p.onscreen_text ?? ''} ${captionOf(p)} ${p.title}`).map(sh => `Shot idea: ${sh.name}. ${sh.how}`) : []
    const visual = [whatToFilm(p), ...shots, p.direction?.trim() && `Director notes:\n${p.direction}`, p.frame_plan?.trim() && p.frame_plan.slice(0, 600), p.image_prompt?.trim() && `Image idea: ${p.image_prompt}`, p.cover_note && `Cover: ${p.cover_note}`].filter(Boolean) as string[]
    const miss = missingOf(p)
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '11px', padding: '14px', marginTop: '8px', borderRadius: '14px', background: 'var(--surface-raised, rgba(124,77,219,0.04))', border: '1px solid var(--border)' }}>
        <Section k="Objective">{p.post_job ? <><p>{objectiveOf(p)}{resetIds.has(p.id) ? '. Its call to action: the next Reset.' : ''}</p>{p.job_why && <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: 3 }}>Why: {p.job_why}</p>}</> : none}{planFormat(p) && <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: 3 }}>Format: {planFormat(p)}</p>}</Section>
        <Section k="Visual">{visual.length ? visual.map((v, i) => <p key={i} style={{ whiteSpace: 'pre-wrap' }}>{v}</p>) : <span style={{ color: 'var(--text-subtle)' }}>Your call</span>}</Section>
        <Section k="Song"><MusicLine p={p} compact onSaved={onSaved} /></Section>
        {p.hook?.trim() && <Section k="Hook (opening line)"><p style={{ fontWeight: 800, fontSize: '16px' }}>{p.hook}</p></Section>}
        <Section k="On-screen hook">{p.onscreen_text?.trim() ? <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><p style={{ fontWeight: 800, fontSize: '16px' }}>{p.onscreen_text}</p><CopyBtn t={p.onscreen_text} k={`h${p.id}`} /></div> : none}</Section>
        {(p.script ?? '').trim() && <Section k={isBroll ? 'Voiceover (optional)' : 'Script · the words you say'}><div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><p style={{ whiteSpace: 'pre-wrap' }}>{p.script}</p><CopyBtn t={p.script!} k={`s${p.id}`} /></div></Section>}
        {/* Dec 10: Content Day is scripts for filming. Captions live on the card (Accounts, calendar). */}
        {/* Dec 4: upload here. It attaches to this same card (Accounts and the calendar show it too). */}
        <Section k="Upload">{hasVideo(p) ? <span style={{ color: '#2E8B60', fontWeight: 700 }}>Footage is on the card ✓</span> : <span style={{ color: 'var(--text-muted)' }}>Drop your footage or photos below.</span>}</Section>
        <CardMedia contentId={p.id} onChanged={onReload} showPlatforms={false} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {canFilm(p) && <button style={{ ...btn, border: 0, background: 'var(--purple)', color: '#fff' }} onClick={() => onFilm(p)}><Clapperboard size={13} /> Film it (director’s chair)</button>}
          {miss.includes('caption') && (
            <button style={btn} disabled={!!writing[`c${p.id}`]} onClick={() => write([p.id], `c${p.id}`)}>
              {writing[`c${p.id}`] ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <PenLine size={13} />} Have Ed write the caption
            </button>
          )}
          {(p.script ?? '').trim() && !p.film_hold && <button style={btn} disabled={holding === p.id} onClick={() => onHold(p, 'rewrite')}>Rewrite</button>}
          <button style={btn} disabled={holding === p.id || p.status === 'scheduled'} onClick={() => onStatus(p, 'scheduled')}>{p.status === 'scheduled' ? 'Scheduled ✓' : 'Scheduled'}</button>
          <button style={{ ...btn, color: '#2E8B60' }} disabled={holding === p.id} onClick={() => onStatus(p, 'published')}>Posted</button>
          <button style={{ ...btn, color: 'var(--needs, #B3125A)' }} disabled={holding === p.id} onClick={() => onHold(p, 'decline')}>Decline</button>
          <span style={{ fontFamily: MONO, fontSize: '11px', color: 'var(--text-subtle)' }}>card {cardNo(p)}· {p.status}{p.film_hold?.kind === 'rewrite' ? ' · out for a rewrite' : ''}</span>
        </div>
      </div>
    )
  }

  return (
    <div>
      {/* What kind of thing she wants to make (the search bar is at the top of Content Day) */}
      {!onlyIds && <>
      <div style={{ display: 'flex', gap: 7, overflowX: 'auto', paddingBottom: 8 }} role="group" aria-label="What to make">
        <button style={chip(fmt === 'all')} onClick={() => pickFmt('all')} aria-pressed={fmt === 'all'}>All ({counts.all ?? 0})</button>
        {MAKE_FORMATS.map(f => <button key={f.key} style={chip(fmt === f.key)} onClick={() => pickFmt(f.key)} aria-pressed={fmt === f.key}>{f.label} ({counts[f.key] ?? 0})</button>)}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 13 }}>
        <select value={acctF} onChange={e => setAcctF(e.target.value)} aria-label="Account" style={{ padding: '6px 9px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit' }}>
          <option value="">Every account</option>
          {accounts.filter(a => pool.some(p => p.account_id === a.id)).map(a => <option key={a.id} value={a.id}>{a.handle}</option>)}
        </select>
        <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}><input type="checkbox" checked={onlyFilmed} onChange={e => setOnlyFilmed(e.target.checked)} /> Filmed, not put together ({filmedCount})</label>
        <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}><input type="checkbox" checked={onlyReset} onChange={e => setOnlyReset(e.target.checked)} /> Reset promo</label>
        <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', cursor: 'pointer', color: 'var(--text)' }}><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> Missing copy</label>
        <span style={{ marginLeft: 'auto', fontFamily: MONO, fontSize: 11.5, color: 'var(--text-subtle)' }}>{list.length} card{list.length === 1 ? '' : 's'}</span>
      </div>
      </>}

      {!onlyIds && halfFormed.length > 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-raised, var(--surface))', marginBottom: 10, fontSize: 13, color: 'var(--text)' }}>
          <span style={{ flex: 1, minWidth: 200 }}>{halfFormed.length} card{halfFormed.length > 1 ? 's have' : ' has'} a hook but no caption or call to action yet.</span>
          <button style={btn} disabled={!!writing.all} onClick={() => write(null, 'all')}>{writing.all ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <PenLine size={13} />} Have Ed write them all</button>
        </div>
      )}
      {msg && <p role="status" style={{ fontSize: 13, color: 'var(--text)', marginBottom: 10, lineHeight: 1.5 }}>{msg}</p>}

      {!list.length && <p style={{ fontSize: 13, color: 'var(--text-subtle)', padding: '24px 10px', textAlign: 'center' }}>{onlyIds && !q ? 'All done here. Nothing left in this list.' : 'Nothing matches. Try another word or format.'}</p>}
      {list.length > 0 && <p style={{ fontSize: 11.5, color: 'var(--text-subtle)', margin: '0 0 6px' }}>Swipe a card left for Decline{list.some(p => (p.script ?? '').trim()) ? ' or Rewrite' : ''}. Tap it to open.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.slice(0, shown).map(p => {
          const a = acct(p.account_id)
          const miss = missingOf(p)
          const isOpen = open === p.id
          return (
            <SwipeRow key={p.id} actions={[
              ...((p.script ?? '').trim() && !p.film_hold ? [{ label: 'Rewrite', bg: 'var(--purple)', onClick: () => onHold(p, 'rewrite'), disabled: holding === p.id }] : []),
              { label: holding === p.id ? '…' : 'Decline', bg: 'var(--needs, #B3125A)', onClick: () => onHold(p, 'decline'), disabled: holding === p.id },
            ]}>
            <div id={`make-${p.id}`} style={{ borderRadius: 12, border: `1px solid ${isOpen ? 'var(--purple)' : 'var(--border)'}`, padding: '10px 12px', background: 'var(--surface)' }}>
              {/* The number is its own button (opens the card in its account); the rest of the header expands it here. */}
              <div onClick={() => setOpen(isOpen ? null : p.id)} style={{ cursor: 'pointer' }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', marginBottom: 3 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, background: 'var(--purple-light)', color: 'var(--purple)' }}>{fmtLabel(makeFormat(p))}</span>
                  {resetIds.has(p.id) && <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, background: 'rgba(242,166,90,0.18)', color: '#B96A1E' }}>Reset promo</span>}
                  {a && <span style={{ fontSize: 12, fontWeight: 800, color: ink(a.color) || 'var(--text-muted)' }}>{a.handle}</span>}
                  <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--text-subtle)' }}>{dates[p.id] ?? 'not on the calendar'}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 11.5, fontWeight: 700, color: miss.length ? '#B96A1E' : '#2E8B60' }}>{miss.length ? `needs ${miss.join(', ')}` : 'copy ready'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', fontSize: 15, fontWeight: 800, color: 'var(--text)', lineHeight: 1.3 }}>
                  {cardNo(p)}
                  <button type="button" onClick={e => { e.stopPropagation(); setOpen(isOpen ? null : p.id) }} aria-expanded={isOpen}
                    style={{ flex: 1, minWidth: 0, border: 0, padding: 0, background: 'transparent', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>{p.title || 'Untitled'}</button>
                </div>
                {p.onscreen_text && !isOpen && <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{p.onscreen_text}</p>}
              </div>
              {canBottom(p) && <button style={{ ...btn, padding: '6px 10px', marginTop: 8 }} disabled={holding === p.id} aria-label={`Move #${p.id} to the bottom`} title="Not ready to make it: it goes last and gets a later date"
                onClick={() => { if (isOpen) setOpen(null); onBottom(p, list) }}>
                {holding === p.id ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <ArrowDownToLine size={13} />} Move to bottom
              </button>}
              {isOpen && Detail({ p })}
            </div>
            </SwipeRow>
          )
        })}
      </div>
      {list.length > shown && <button style={{ ...btn, marginTop: 10, width: '100%', justifyContent: 'center' }} onClick={() => setShown(s => s + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>}
    </div>
  )
}
