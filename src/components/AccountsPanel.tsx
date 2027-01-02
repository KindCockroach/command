'use client'
import PostChat from './PostChat'
import CardOps from './CardOps'
import { setFocusCard } from '@/lib/focusCard'
import { openRecord } from '@/lib/openRecord'
import { OPEN_IN_ACCOUNT_EVENT } from '@/lib/openCard'
import MusicLine from './MusicLine'
import NativeCaptions from './NativeCaptions'
import { withHashtags } from '@/lib/hashtags'
import EditableSection, { rememberForUndo } from './EditableSection'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useDataChanged } from "@/lib/useDataChanged"
import { uploadBig } from '@/lib/uploadBig'
import { makeFormat, whatToFilm } from '@/lib/cardFormat'
import { suggestShots } from '@/lib/brollKit'
import { scriptHasDirection } from '@/lib/scriptSplit'
import { ExternalLink, CheckCircle2, AlertCircle, Clock, Lock, RefreshCw, Copy, Archive, Pencil, X, Save, Plus, CheckSquare, Eye, Heart, MessageCircle, Send, Bookmark, ChevronLeft, ChevronRight, ChevronDown, Rows3, LayoutGrid, GalleryHorizontal, Search, SlidersHorizontal } from 'lucide-react'
import { postPurpose, PURPOSE_META, type Purpose } from '@/lib/contentStatus'
import type { BrandAccount, ContentPiece } from '@/lib/db'
import InstantCompose from './InstantCompose'
import { ink } from '@/lib/ink'
import { isLongformAccount } from '@/lib/shootList'

// ── Platform theming: the flip side wears the platform's colors ───────────────
const PLATFORM_THEMES: Record<string, { color: string; gradient: string; fg: string }> = {
  Instagram: { color: '#E1306C', gradient: 'linear-gradient(90deg, #833AB4 0%, #E1306C 50%, #F77737 100%)', fg: '#fff' },
  TikTok:    { color: '#010101', gradient: 'linear-gradient(90deg, #010101 0%, #2b2b2b 60%, #EE1D52 100%)', fg: '#fff' },
  YouTube:   { color: '#FF0000', gradient: 'linear-gradient(90deg, #CC0000 0%, #FF0000 100%)', fg: '#fff' },
  Facebook:  { color: '#1877F2', gradient: 'linear-gradient(90deg, #1877F2 0%, #4293FB 100%)', fg: '#fff' },
  LinkedIn:  { color: '#0A66C2', gradient: 'linear-gradient(90deg, #0A66C2 0%, #378FE9 100%)', fg: '#fff' },
  Threads:   { color: '#101010', gradient: 'linear-gradient(90deg, #101010 0%, #333 100%)', fg: '#fff' },
  Pinterest: { color: '#E60023', gradient: 'linear-gradient(90deg, #BD081C 0%, #E60023 100%)', fg: '#fff' },
  Beehiiv:   { color: '#FF6719', gradient: 'linear-gradient(90deg, #E85A0C 0%, #FF6719 100%)', fg: '#fff' },
}
const themeFor = (platform: string) => PLATFORM_THEMES[platform] ?? { color: 'var(--purple)', gradient: 'var(--purple)', fg: '#fff' }

// ── Copy-ready caption: strip generator scaffolding, normalize hashtags ──────
function cleanCaption(post: ContentPiece): string {
  let body = post.description || ''
  // If the generator concatenated sections, extract just the caption
  const capMatch = body.match(/(?:^|\n)Caption:\s*([\s\S]*?)(?=\n\n(?:Hook|Script|Headline|Subject|Preview|Description):|$)/)
  if (capMatch) body = capMatch[1].trim()
  else body = body.replace(/^\s*(?:Hook|Script):.*$/gm, '').trim()
  return body
}

// Jan 2: hashtags live at the end of the caption. An older card that still keeps them only in the
// hashtags field shows (and copies) them there too, so none are lost.
const captionWithTags = (caption: string, post: ContentPiece) => caption.trim() ? withHashtags(caption, (post.hashtags || '').replace(/,/g, ' '), 5, post.account_id) : caption
const tagsIn = (caption: string) => (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).join(' ')
const pasteReady = (post: ContentPiece) => captionWithTags(cleanCaption(post), post)

// ── Platform preview: what the post will look like in the wild ───────────────
export function PlatformPreviewModal({ post, account, onClose }: { post: ContentPiece; account: BrandAccount; onClose: () => void }) {
  const theme = themeFor(account.platform)
  const caption = cleanCaption(post)
  // Shown in their own color only when the caption doesn't already end with them.
  const hashtags = tagsIn(caption) ? '' : tagsIn(pasteReady(post))
  const [copied, setCopied] = useState(false)
  const [slide, setSlide] = useState(0)
  const handle = account.handle.replace('@', '')
  const slides = post.media_urls?.length ? post.media_urls : (post.media_url ? [post.media_url] : [])
  const cur = slides[slide]
  const isCarousel = slides.length > 1
  const isVideo = post.type === 'video' || post.type.includes('reel') || post.platforms?.some(p => p.includes('reel') || p.includes('tiktok'))
  const isYouTube = account.platform === 'YouTube'
  const isThreads = account.platform === 'Threads'

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(28,31,59,0.6)', backdropFilter: 'blur(5px)' }} onClick={onClose} />
      <div style={{ position: 'relative', width: '100%', maxWidth: '420px', maxHeight: '92vh', overflowY: 'auto', borderRadius: '20px', background: 'var(--surface)', boxShadow: '0 30px 80px rgba(0,0,0,0.4)' }}>
        {/* Themed header */}
        <div style={{ background: theme.gradient, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: '20px 20px 0 0', position: 'sticky', top: 0, zIndex: 2 }}>
          <span style={{ fontSize: '12px', fontWeight: 800, color: theme.fg }}>{account.platform} preview</span>
          <button onClick={onClose} style={{ border: 'none', background: 'rgba(255,255,255,0.2)', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', color: theme.fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={13} /></button>
        </div>

        <div style={{ padding: '16px' }}>
          {/* Phone-style mock */}
          <div style={{ border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden', background: isThreads || account.platform === 'TikTok' ? '#101010' : '#fff' }}>
            {/* Post header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: theme.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '15px' }}>{account.emoji}</div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: '12px', fontWeight: 700, color: isThreads || account.platform === 'TikTok' ? '#fff' : '#111' }}>{handle}</p>
                {isYouTube && <p style={{ fontSize: '10px', color: '#666' }}>{account.brand_name}</p>}
              </div>
              <span style={{ color: isThreads || account.platform === 'TikTok' ? '#888' : '#999', fontSize: '16px', lineHeight: 0.4 }}>…</span>
            </div>

            {/* Media area */}
            <div style={{ aspectRatio: isYouTube ? '16 / 9' : isVideo ? '9 / 16' : '1 / 1', maxHeight: '380px', background: cur ? '#000' : 'linear-gradient(135deg, #1C1F3B 0%, #3a2d5c 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
              {cur ? (
                cur.match(/\.(mp4|mov|webm)/i)
                  ? <video src={cur} controls style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  : <img src={cur} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div style={{ padding: '20px', textAlign: 'center' }}>
                  <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(255,255,255,0.5)', marginBottom: '8px' }}>🎨 visual to create</p>
                  <p style={{ fontSize: '11px', color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>{post.image_prompt || 'No visual yet'}</p>
                </div>
              )}
              {/* Carousel controls */}
              {isCarousel && (
                <>
                  {slide > 0 && <button onClick={() => setSlide(s => s - 1)} style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', width: '28px', height: '28px', borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: '#111', cursor: 'pointer', fontWeight: 800, zIndex: 3 }}>‹</button>}
                  {slide < slides.length - 1 && <button onClick={() => setSlide(s => s + 1)} style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', width: '28px', height: '28px', borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: '#111', cursor: 'pointer', fontWeight: 800, zIndex: 3 }}>›</button>}
                  <span style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', zIndex: 3 }}>{slide + 1}/{slides.length}</span>
                  <div style={{ position: 'absolute', bottom: post.onscreen_text ? '44px' : '8px', left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: '5px', zIndex: 3 }}>
                    {slides.map((_, i) => <span key={i} style={{ width: '6px', height: '6px', borderRadius: '50%', background: i === slide ? '#fff' : 'rgba(255,255,255,0.5)' }} />)}
                  </div>
                </>
              )}
              {/* On-screen text overlay */}
              {post.onscreen_text && (
                <div style={{ position: 'absolute', bottom: '14px', left: '12px', right: '12px' }}>
                  <p style={{ fontSize: '13px', fontWeight: 900, color: '#fff', textShadow: '0 1px 6px rgba(0,0,0,0.9)', lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{post.onscreen_text.split('\n')[isCarousel ? Math.min(slide, post.onscreen_text.split('\n').length - 1) : 0]}</p>
                </div>
              )}
            </div>

            {/* Action row */}
            {!isYouTube && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '10px 12px', color: isThreads || account.platform === 'TikTok' ? '#fff' : '#111' }}>
                <Heart size={20} /> <MessageCircle size={20} /> <Send size={20} />
                <span style={{ marginLeft: 'auto' }}><Bookmark size={20} /></span>
              </div>
            )}

            {/* Caption */}
            <div style={{ padding: isYouTube ? '10px 12px 14px' : '0 12px 14px' }}>
              {isYouTube ? (
                <p style={{ fontSize: '14px', fontWeight: 800, color: '#111', lineHeight: 1.35 }}>{post.title}</p>
              ) : (
                <p style={{ fontSize: '12px', color: isThreads || account.platform === 'TikTok' ? '#eee' : '#222', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                  <strong>{handle}</strong> {caption.length > 240 ? caption.slice(0, 240) + '… more' : caption}
                </p>
              )}
              {hashtags && !isYouTube && <p style={{ fontSize: '11px', color: theme.color === '#010101' || theme.color === '#101010' ? '#7bb0ff' : '#3b5fa8', marginTop: '4px', lineHeight: 1.5 }}>{hashtags.split(' ').slice(0, 8).join(' ')}{hashtags.split(' ').length > 8 ? ' …' : ''}</p>}
            </div>
          </div>

          {/* Copy-ready block — paste without editing */}
          <div style={{ marginTop: '14px', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-raised, var(--bg))' }}>
              <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-subtle)' }}>Ready to paste — caption + hashtags</p>
              <button onClick={() => { navigator.clipboard.writeText(pasteReady(post)); setCopied(true); setTimeout(() => setCopied(false), 1800) }}
                style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 14px', borderRadius: '8px', border: 'none', background: copied ? '#3DAA7C' : theme.color, color: '#fff', fontWeight: 800, fontSize: '11px', cursor: 'pointer' }}>
                {copied ? <CheckCircle2 size={12} /> : <Copy size={12} />} {copied ? 'Copied!' : 'Copy all'}
              </button>
            </div>
            <p style={{ padding: '12px', fontSize: '12px', color: 'var(--text)', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '180px', overflowY: 'auto', margin: 0 }}>{pasteReady(post)}</p>
          </div>

          {post.hook && (
            <div style={{ marginTop: '10px', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-raised, var(--bg))' }}>
                <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-subtle)' }}>Hook</p>
                <button onClick={() => navigator.clipboard.writeText(post.hook!)}
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', fontWeight: 700, fontSize: '10px', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  <Copy size={11} /> Copy
                </button>
              </div>
              <p style={{ padding: '12px', fontSize: '12px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: 0 }}>{post.hook}</p>
            </div>
          )}

          {post.onscreen_text && (
            <div style={{ marginTop: '10px', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-raised, var(--bg))' }}>
                <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-subtle)' }}>On-screen text</p>
                <button onClick={() => navigator.clipboard.writeText(post.onscreen_text!)}
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', fontWeight: 700, fontSize: '10px', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  <Copy size={11} /> Copy
                </button>
              </div>
              <p style={{ padding: '12px', fontSize: '12px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: 0 }}>{post.onscreen_text}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const BLANK_ACCOUNT: Partial<BrandAccount> = {
  id: '', handle: '', platform: 'Instagram', status: 'planned', priority: 'medium', color: '#E8448A', emoji: '✨',
  brand_name: '', topic: '', bio: '', mission: '', content_format: '', underlying_message: '', problem_message: '',
  solution_message: '', transformation: '', the_how: '', tone: '', beliefs: [], hooks: [], offer: '', offer_price: '', url: '', notes: '', weekly_focus: '',
}

// ── Full account editor: every field of the brand DNA is editable in-station ──
function AccountEditorModal({ account, onSave, onDelete, onClose }: { account: Partial<BrandAccount>; onSave: (a: BrandAccount) => void; onDelete?: (id: string) => void; onClose: () => void }) {
  const [form, setForm] = useState<Partial<BrandAccount>>({ ...BLANK_ACCOUNT, ...account })
  const [saving, setSaving] = useState(false)
  const [audienceOpts, setAudienceOpts] = useState<{ id: string; name: string; emoji: string }[]>([])
  const [avatarOpts, setAvatarOpts] = useState<{ id: string; name: string; emoji: string }[]>([])
  useEffect(() => {
    fetch('/api/audiences').then(r => r.json()).then(setAudienceOpts).catch(() => {})
    fetch('/api/avatars').then(r => r.json()).then(setAvatarOpts).catch(() => {})
  }, [])
  const isNew = !account.id
  const set = (k: keyof BrandAccount, v: unknown) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.handle) return
    setSaving(true)
    const id = form.id || (form.handle ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
    const res = await fetch('/api/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, id }) })
    onSave(await res.json())
    setSaving(false)
  }

  const fld = { padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '13px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', outline: 'none', width: '100%', boxSizing: 'border-box' as const }
  const area = { ...fld, resize: 'vertical' as const }
  const lbl = (t: string) => <label style={{ display: 'block', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-subtle)', marginBottom: '4px' }}>{t}</label>

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(28,31,59,0.5)', backdropFilter: 'blur(4px)' }} onClick={onClose} />
      <div style={{ position: 'relative', width: '100%', maxWidth: '720px', maxHeight: '92vh', overflowY: 'auto', borderRadius: '20px', background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 24px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 20px 14px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 1 }}>
          <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text)' }}>{isNew ? 'New Account' : `Edit ${account.handle}`}</h3>
          <button onClick={onClose} style={{ padding: '6px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={16} /></button>
        </div>

        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '64px 1.5fr 1fr 1fr', gap: '10px' }}>
            <div>{lbl('Emoji')}<input value={form.emoji ?? ''} onChange={e => set('emoji', e.target.value)} style={{ ...fld, textAlign: 'center', fontSize: '20px' }} /></div>
            <div>{lbl('Handle')}<input value={form.handle ?? ''} onChange={e => set('handle', e.target.value)} placeholder="@handle" style={fld} /></div>
            <div>{lbl('Platform')}
              <select value={form.platform ?? 'Instagram'} onChange={e => set('platform', e.target.value)} style={{ ...fld, cursor: 'pointer' }}>
                {['Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Threads', 'Pinterest', 'Beehiiv', 'Facebook'].map(p => <option key={p}>{p}</option>)}
              </select>
            </div>
            <div>{lbl('Brand name')}<input value={form.brand_name ?? ''} onChange={e => set('brand_name', e.target.value)} style={fld} /></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
            <div>{lbl('Status')}
              <select value={form.status ?? 'planned'} onChange={e => set('status', e.target.value)} style={{ ...fld, cursor: 'pointer' }}>
                {['active', 'restricted', 'planned', 'paused'].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>{lbl('Priority')}
              <select value={form.priority ?? 'medium'} onChange={e => set('priority', e.target.value)} style={{ ...fld, cursor: 'pointer' }}>
                {['high', 'medium', 'low'].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>{lbl('Color')}
              <div style={{ display: 'flex', gap: '6px' }}>
                <input type="color" value={form.color ?? '#E8448A'} onChange={e => set('color', e.target.value)} style={{ width: '38px', height: '38px', borderRadius: '6px', border: '1px solid var(--border)', cursor: 'pointer', padding: '2px' }} />
                <input value={form.color ?? ''} onChange={e => set('color', e.target.value)} style={{ ...fld, fontSize: '11px' }} />
              </div>
            </div>
          </div>

          {/* The trinity: account ↔ audience ↔ avatar (single-select each) */}
          <div style={{ padding: '12px', background: 'var(--bg)', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              {lbl('👤 The ONE audience this account serves')}
              <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                <button onClick={() => set('audience_id', null)}
                  style={{ padding: '5px 11px', borderRadius: '20px', border: `2px solid ${!form.audience_id ? 'var(--text-muted)' : 'var(--border)'}`, background: 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: !form.audience_id ? 'var(--text)' : 'var(--text-subtle)', fontFamily: 'inherit' }}>
                  None
                </button>
                {audienceOpts.map(a => (
                  <button key={a.id} onClick={() => set('audience_id', form.audience_id === a.id ? null : a.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '5px 11px', borderRadius: '20px', border: `2px solid ${form.audience_id === a.id ? 'var(--hot-pink)' : 'var(--border)'}`, background: form.audience_id === a.id ? 'rgba(232,68,138,0.1)' : 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: form.audience_id === a.id ? 'var(--hot-pink)' : 'var(--text-muted)', fontFamily: 'inherit' }}>
                    {form.audience_id === a.id && <CheckCircle2 size={11} />}{a.emoji} {a.name}
                  </button>
                ))}
                {audienceOpts.length === 0 && <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>No audiences yet — build one in the Audience tab first.</span>}
              </div>
            </div>
            <div>
              {lbl('🎭 The ONE avatar who speaks here')}
              <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                <button onClick={() => set('avatar_id', null)}
                  style={{ padding: '5px 11px', borderRadius: '20px', border: `2px solid ${!form.avatar_id ? 'var(--text-muted)' : 'var(--border)'}`, background: 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: !form.avatar_id ? 'var(--text)' : 'var(--text-subtle)', fontFamily: 'inherit' }}>
                  None / Mandi herself
                </button>
                {avatarOpts.map(a => (
                  <button key={a.id} onClick={() => set('avatar_id', form.avatar_id === a.id ? null : a.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '5px 11px', borderRadius: '20px', border: `2px solid ${form.avatar_id === a.id ? 'var(--purple)' : 'var(--border)'}`, background: form.avatar_id === a.id ? 'rgba(107,45,110,0.1)' : 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: form.avatar_id === a.id ? 'var(--purple)' : 'var(--text-muted)', fontFamily: 'inherit' }}>
                    {form.avatar_id === a.id && <CheckCircle2 size={11} />}{a.emoji} {a.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>{lbl('Purpose / Mission — what is this account FOR')}<textarea value={form.mission ?? ''} onChange={e => set('mission', e.target.value)} rows={2} style={area} /></div>
          <div style={{ background: 'var(--purple-light)', borderRadius: '10px', padding: '10px 12px' }}>
            {lbl('⭐ This week’s focus — what to push right now (steers this account’s Lines)')}
            <textarea value={form.weekly_focus ?? ''} onChange={e => set('weekly_focus', e.target.value)} rows={2} style={area}
              placeholder={'e.g. Promoting the free cookbook — send them to the site to sign up + listen to the new podcast. Lighter, "invite a little more magic into your day" energy.'} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>{lbl('Topic / Niche')}<input value={form.topic ?? ''} onChange={e => set('topic', e.target.value)} style={fld} /></div>
            <div>{lbl('Content format')}<input value={form.content_format ?? ''} onChange={e => set('content_format', e.target.value)} style={fld} /></div>
          </div>
          <div>{lbl('Bio')}<textarea value={form.bio ?? ''} onChange={e => set('bio', e.target.value)} rows={2} style={area} /></div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>{lbl('Problem message')}<textarea value={form.problem_message ?? ''} onChange={e => set('problem_message', e.target.value)} rows={2} style={area} /></div>
            <div>{lbl('Solution message')}<textarea value={form.solution_message ?? ''} onChange={e => set('solution_message', e.target.value)} rows={2} style={area} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>{lbl('Underlying message')}<input value={form.underlying_message ?? ''} onChange={e => set('underlying_message', e.target.value)} style={fld} /></div>
            <div>{lbl('Transformation (from X to Y)')}<input value={form.transformation ?? ''} onChange={e => set('transformation', e.target.value)} style={fld} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>{lbl('Tone')}<input value={form.tone ?? ''} onChange={e => set('tone', e.target.value)} style={fld} /></div>
            <div>{lbl('The how')}<input value={form.the_how ?? ''} onChange={e => set('the_how', e.target.value)} style={fld} /></div>
          </div>

          <div>{lbl('Beliefs (one per line)')}
            <textarea value={(form.beliefs ?? []).join('\n')} onChange={e => set('beliefs', e.target.value.split('\n').filter(Boolean))} rows={3} style={area} />
          </div>
          <div>{lbl('Hook templates (one per line)')}
            <textarea value={(form.hooks ?? []).join('\n')} onChange={e => set('hooks', e.target.value.split('\n').filter(Boolean))} rows={4} style={area} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
            <div>{lbl('Offer')}<input value={form.offer ?? ''} onChange={e => set('offer', e.target.value)} style={fld} /></div>
            <div>{lbl('Offer price')}<input value={form.offer_price ?? ''} onChange={e => set('offer_price', e.target.value)} style={fld} /></div>
          </div>
          <div>{lbl('💰 Currently pushing — which business → product this account markets right now')}
            <input value={form.pushing ?? ''} onChange={e => set('pushing', e.target.value)} placeholder='e.g. "Joyful Media → The Reset ($33)" or "AI Mom → the podcast" or "Pure give — no offer yet"' style={fld} />
          </div>
          <div>{lbl('Profile URL')}<input value={form.url ?? ''} onChange={e => set('url', e.target.value)} placeholder="https://instagram.com/..." style={fld} /></div>
          <div>{lbl('Non-negotiable rules / notes (the generator obeys these)')}<textarea value={form.notes ?? ''} onChange={e => set('notes', e.target.value)} rows={3} style={area} /></div>
        </div>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', padding: '14px 20px', borderTop: '1px solid var(--border)', position: 'sticky', bottom: 0, background: 'var(--surface)' }}>
          {!isNew && onDelete ? (
            <button onClick={() => { if (confirm(`Delete ${account.handle}? Its content stays but loses its account link.`)) onDelete(account.id!) }}
              style={{ padding: '9px 14px', borderRadius: '10px', border: 'none', background: 'rgba(224,82,82,0.1)', color: '#E05252', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>Delete account</button>
          ) : <span />}
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={onClose} style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: 'var(--border)', color: 'var(--text)', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}>Cancel</button>
            <button onClick={handleSave} disabled={saving || !form.handle}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 20px', borderRadius: '10px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer', opacity: saving || !form.handle ? 0.6 : 1 }}>
              <Save size={13} /> {saving ? 'Saving…' : isNew ? 'Create Account' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

type AccountStatus = 'active' | 'restricted' | 'planned' | 'paused'

const STATUS_CONFIG: Record<AccountStatus, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  active:     { label: 'Active',      color: '#3DAA7C', bg: '#E8F7F1',   icon: <CheckCircle2 size={11} /> },
  restricted: { label: 'Restricted',  color: '#E05252', bg: '#FEF2F2',   icon: <AlertCircle size={11} /> },
  planned:    { label: 'Planned',     color: '#F2A65A', bg: '#FEF5EA',   icon: <Clock size={11} /> },
  paused:     { label: 'Paused',      color: '#9B8FA6', bg: '#F5F3F7',   icon: <Lock size={11} /> },
}

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 }

const PLATFORM_URLS: Record<string, (handle: string) => string> = {
  Instagram: h => `https://instagram.com/${h.replace('@', '').replace(/\s.*/, '')}`,
  TikTok: h => `https://tiktok.com/@${h.replace('@', '').replace(/\s.*/, '')}`,
  YouTube: h => `https://youtube.com/results?search_query=${encodeURIComponent(h)}`,
  LinkedIn: () => 'https://linkedin.com/feed',
  Beehiiv: () => 'https://app.beehiiv.com',
}

function profileUrl(acct: BrandAccount): string {
  if (acct.url) return acct.url
  const fn = PLATFORM_URLS[acct.platform]
  return fn ? fn(acct.handle) : '#'
}

// 🎙 Drop your real recording → HeyGen lip-syncs AI Mom Mandi to your exact voice,
// and the finished video lands as a post-card under this account.
// Dec 8: Medium/Substack cards that are still just a title. Pod writes each article into its
// card, Ed checks it, and it comes back here in To review with the full text (lib/longform.ts).
// Also runs by itself every morning (cron/longform-cards).
function LongformWriteBar({ accountId, accentColor, posts, onDone }: { accountId: string; accentColor: string; posts: ContentPiece[]; onDone: () => void }) {
  const [ids, setIds] = useState<number[]>([])
  const [state, setState] = useState<'idle' | 'starting' | 'writing' | 'error'>('idle')
  const check = useCallback(() => { fetch(`/api/longform-cards?account=${encodeURIComponent(accountId)}`).then(r => r.json()).then(d => setIds(Array.isArray(d?.ids) ? d.ids : [])).catch(() => {}) }, [accountId])
  // Re-check when the account's list reloads (a card got written or moved), so the count follows Pod.
  const sig = posts.map(p => `${p.id}:${p.status}:${(p.description ?? '').length}`).join(',')
  useEffect(() => { check() }, [check, sig])
  useEffect(() => {
    if (state !== 'writing') return
    const t = setInterval(() => { onDone(); check() }, 30000)
    return () => clearInterval(t)
  }, [state, onDone, check])
  if (!ids.length && state !== 'writing') return null
  const go = async () => {
    setState('starting')
    const d = await fetch('/api/longform-cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: accountId }) }).then(r => r.json()).catch(() => null)
    if (d && typeof d.started === 'number') { setState('writing'); setIds([]) } else setState('error')
  }
  return (
    <div style={{ padding: '9px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', background: `${accentColor}0d` }}>
      <p style={{ flex: 1, minWidth: '180px', fontSize: '12px', color: 'var(--text)', margin: 0, lineHeight: 1.45 }}>
        {state === 'writing'
          ? <>✍️ Pod is writing the articles; Ed checks each one. They land in <strong>To review</strong> with the full text as they pass (a few minutes each).</>
          : <>✍️ <strong>{ids.length}</strong> {ids.length === 1 ? 'card is' : 'cards are'} still just a title ({ids.map(i => `#${i}`).join(', ')}). Pod writes each article; Ed checks it before it comes to you.</>}
      </p>
      {state !== 'writing' && (
        <button onClick={go} disabled={state === 'starting'}
          style={{ padding: '7px 13px', borderRadius: '9px', border: 'none', background: accentColor, color: '#fff', fontWeight: 800, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit', opacity: state === 'starting' ? 0.7 : 1 }}>
          {state === 'starting' ? 'Starting…' : state === 'error' ? 'Try again' : 'Write the articles'}
        </button>
      )}
    </div>
  )
}

function PodcastAudioDrop({ accountId, accentColor, onDone }: { accountId: string; accentColor: string; onDone: () => void }) {
  const [state, setState] = useState<'idle' | 'uploading' | 'rendering' | 'done' | 'error'>('idle')
  const [msg, setMsg] = useState('')

  const run = async (file: File) => {
    try {
      setState('uploading'); setMsg(file.name)
      const uj = await uploadBig(file, 'post-media', p => setMsg(`${file.name} · ${p.pct}%`))

      const cr = await fetch('/api/content', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id: accountId, title: `Mandi video — ${new Date().toLocaleDateString()}`, type: 'video', status: 'ready', file_path: uj.publicUrl }),
      })
      const piece = await cr.json()
      if (!cr.ok || !piece.id) throw new Error('Could not create the card')

      setState('rendering'); setMsg('HeyGen is rendering Mandi in your voice…')
      const st = await fetch('/api/heygen/attach', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: piece.id, action: 'start', audioUrl: uj.publicUrl }),
      })
      const sj = await st.json()
      if (!st.ok || !sj.started) throw new Error(sj.error || 'HeyGen rejected the render')
      onDone()

      for (let n = 0; n < 75; n++) {
        await new Promise(r => setTimeout(r, 8000))
        const ck = await fetch('/api/heygen/attach', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contentId: piece.id, action: 'check' }),
        })
        const cj = await ck.json()
        if (cj.status === 'attached' || cj.status === 'completed_external') { setState('done'); setMsg('Video ready — on the card below ↓'); onDone(); return }
        if (cj.status === 'failed') throw new Error(cj.error || 'Render failed')
      }
      setState('done'); setMsg('Still rendering — it will appear on the card shortly.'); onDone()
    } catch (e) {
      setState('error'); setMsg(e instanceof Error ? e.message : 'Something went wrong')
    }
  }

  const busy = state === 'uploading' || state === 'rendering'
  return (
    <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '12px', border: `2px dashed ${accentColor}55`, background: `${accentColor}0d`, cursor: busy ? 'default' : 'pointer' }}>
        <input type="file" accept="audio/*" disabled={busy} style={{ display: 'none' }}
          onChange={e => { const f = e.target.files?.[0]; if (f) run(f); e.currentTarget.value = '' }} />
        <span style={{ fontSize: '20px' }}>🎙</span>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.35 }}>
          {state === 'idle' && <>Drop your voice recording → <span style={{ color: ink(accentColor) }}>AI Mom Mandi video in your exact voice</span></>}
          {state === 'uploading' && <>Uploading {msg}…</>}
          {state === 'rendering' && <>🎬 {msg}</>}
          {state === 'done' && <>✅ {msg}</>}
          {state === 'error' && <span style={{ color: '#E05252' }}>⚠ {msg} — tap to retry</span>}
        </span>
      </label>
    </div>
  )
}

// 🔊 Voice one card in Mandi's ElevenLabs clone → mp3 attaches to the card.
function CardVoicer({ post, onChanged }: { post: ContentPiece; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const voice = async () => {
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/elevenlabs/voice-card', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'failed')
      onChanged?.()
    } catch (e) { setErr(e instanceof Error ? e.message : 'failed') } finally { setBusy(false) }
  }
  return (
    <div>
      {post.audio_url && <audio controls src={post.audio_url} style={{ width: '100%', height: '34px', marginBottom: '6px' }} />}
      <button onClick={voice} disabled={busy} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
        {busy ? '🔊 Voicing in Mandi’s clone…' : post.audio_url ? '🔊 Re-voice (Mandi)' : '🔊 Voice this in Mandi’s clone'}
      </button>
      {err && <p style={{ fontSize: '10px', color: '#E05252', marginTop: '4px' }}>⚠ {err}</p>}
    </div>
  )
}

// 🔊 Batch: voice every un-voiced ready post in Mandi's clone — burns ElevenLabs credits into a library.
function VoiceAllButton({ posts, accentColor, onDone }: { posts: ContentPiece[]; accentColor: string; onDone: () => void }) {
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [err, setErr] = useState(0)
  const todo = posts.filter(p => !p.audio_url)
  const run = async () => {
    if (running || !todo.length) return
    setRunning(true); setDone(0); setErr(0)
    for (const p of todo) {
      try {
        const r = await fetch('/api/elevenlabs/voice-card', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: p.id }) })
        if (r.ok) setDone(d => d + 1); else setErr(e => e + 1)
      } catch { setErr(e => e + 1) }
      onDone()
    }
    setRunning(false); onDone()
  }
  if (!todo.length) return null
  return (
    <button onClick={run} disabled={running} style={{ padding: '6px 12px', borderRadius: '20px', border: `2px solid ${accentColor}`, background: `${accentColor}12`, color: ink(accentColor), fontSize: '11px', fontWeight: 700, cursor: running ? 'default' : 'pointer', fontFamily: 'inherit' }}>
      {running ? `🔊 Voicing… ${done}/${todo.length}${err ? ` · ${err} failed` : ''}` : `🔊 Voice ${todo.length} in Mandi’s clone (burn credits)`}
    </button>
  )
}

// ── Post card shown on the flip side ──────────────────────────────────────────
export function PostCard({ post, accentColor, onApprove, approving, approveNote, onChanged, onPreview, accounts, defaultOpen, due }: { post: ContentPiece; accentColor: string; onApprove: (p: ContentPiece) => void; approving: boolean; approveNote?: string; onChanged?: () => void; onPreview?: (p: ContentPiece) => void; accounts?: BrandAccount[]; defaultOpen?: boolean; due?: string | null }) {
  const [open, setOpen] = useState(defaultOpen ?? false)
  // Dec 4: an open card is what Cap means by "this one" in the chat bubble.
  useEffect(() => { if (open) setFocusCard(post.id, 'Accounts') }, [open, post.id])
  // THE ONE JOB — every post declares what it's FOR before it's written (rule #4).
  const POST_JOBS = [
    { id: 'reach', label: 'GET IN FRONT OF NEW WOMEN', hint: 'reach people who don’t follow you yet', color: '#2E8B60' },
    { id: 'authority', label: 'STOP BEING SEEN AS A PEER', hint: 'shift from peer to the one to learn from', color: '#7C3AED' },
    { id: 'dms', label: 'TURN WATCHERS INTO DMs', hint: 'convert the ones already watching', color: '#E8448A' },
  ]
  const [showTools, setShowTools] = useState(false)
  // The job is Cap's pick (lib/cardAudit.ts fills it); the card only shows it.
  const curJob = POST_JOBS.find(j => j.id === post.post_job)
  const [copied, setCopied] = useState(false)
  const [answers, setAnswers] = useState<string[]>([])
  const [completing, setCompleting] = useState(false)
  const hasQuestions = (post.open_questions?.length ?? 0) > 0

  const [marking, setMarking] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadPct, setUploadPct] = useState(0)
  const [uploadErr, setUploadErr] = useState('')

  // Pull existing files from the Media library onto this card.
  const [pickerOpen, setPickerOpen] = useState<false | 'add' | 'swap'>(false)
  const [mediaList, setMediaList] = useState<{ url: string; name: string; type: string }[]>([])
  const [mediaLoading, setMediaLoading] = useState(false)
  const openPicker = (mode: 'add' | 'swap') => {
    setPickerOpen(mode); setMediaLoading(true)
    fetch('/api/media/list').then(r => r.json())
      .then(d => setMediaList((d.files ?? []).filter((f: { type: string }) => f.type === 'image' || f.type === 'video')))
      .catch(() => setMediaList([]))
      .finally(() => setMediaLoading(false))
  }
  // Suggested Footage — real, capturable b-roll (faceless ≠ AI-generated).
  type Shot = { type: string; shot: string; why: string }
  const [footState, setFootState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [footConcept, setFootConcept] = useState('')
  const [shots, setShots] = useState<Shot[]>([])
  const [footErr, setFootErr] = useState('')
  const suggestFootage = async () => {
    setFootState('loading'); setFootErr('')
    const d = await fetch('/api/footage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentId: post.id }),
    }).then(r => r.json()).catch(() => ({ error: 'connection failed' }))
    if (Array.isArray(d.shots)) { setFootConcept(d.concept || ''); setShots(d.shots); setFootState('done') }
    else { setFootErr(d.error || 'Could not suggest footage'); setFootState('error') }
  }

  // 📌 Make Pinterest pins — turn this post into ready-to-post pins (title/desc/board/link).
  type Pin = { title: string; description: string; board?: string; link?: string }
  const [pinState, setPinState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [pins, setPins] = useState<Pin[]>([])
  const [pinErr, setPinErr] = useState('')
  const [pinCopied, setPinCopied] = useState<number | null>(null)
  const makePins = async () => {
    setPinState('loading'); setPinErr('')
    const d = await fetch('/api/pins', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentId: post.id }),
    }).then(r => r.json()).catch(() => ({ error: 'connection failed' }))
    if (Array.isArray(d.pins) && d.pins.length) { setPins(d.pins); setPinState('done') }
    else { setPinErr(d.error || 'Could not make pins'); setPinState('error') }
  }
  const SHOT_META: Record<string, { icon: string; label: string; color: string }> = {
    capture: { icon: '🎥', label: 'Capture now', color: 'var(--link)' },
    camera_roll: { icon: '📸', label: 'In your camera roll', color: '#E8448A' },
    talking_head: { icon: '🗣️', label: 'Talking head', color: '#3DAA7C' },
    compilation: { icon: '🎞️', label: 'Compilation', color: '#F2A65A' },
  }

  const attachFromMedia = async (url: string) => {
    const next = pickerOpen === 'swap' ? [url] : [...gallery, url]
    await fetch('/api/content', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      // Media-native post: the file IS the visual, so clear any image prompt.
      body: JSON.stringify({ id: post.id, media_urls: next, media_url: next[0], image_prompt: '' }),
    }).catch(() => {})
    setPickerOpen(false)
    onChanged?.()
  }

  // Jump to the linked draft/banked note in the Notes tab (uses post.note_id).
  const openLinkedNote = (noteId: number) => {
    openRecord('note', noteId)   // B3: one opener for every record (and a Back step)
  }

  // Dec 8: every section edits in place (EditableSection) — no big edit mode, no scrolling to a pencil.
  const isVideoPost = post.type === 'video' || post.type === 'podcast'
  const cardWords = () => ({ title: post.title, script: post.script ?? '', onscreen_text: post.onscreen_text ?? '', description: captionWithTags(post.description ?? '', post), hashtags: post.hashtags ?? '', image_prompt: post.image_prompt ?? '', notes: post.notes ?? '' })
  const sectionSaved = (fixes?: string) => { if (fixes) setCapFixes(fixes); onChanged?.() }

  // Revise — Fable integrates Mandi's edits (her words win) and re-aligns the rest to the Craft Laws
  // FIX THIS — the one door for changing a post's words (card buttons plan, step 1).
  // It replaced six buttons: Save & Adjust, Try Again, Another hook, Rework on-screen,
  // Another caption / Send feedback, Reshape. /api/content/fix picks the right rewrite
  // from what she chose and typed. Always snapshots first, so Undo brings the old one back.
  type FixScope = 'hook' | 'caption' | 'post'
  const [fixScope, setFixScope] = useState<FixScope>('caption')
  const [fixNote, setFixNote] = useState('')
  const [fixing, setFixing] = useState<'' | FixScope | 'tidy' | 'edits'>('')
  const [fixErr, setFixErr] = useState('')
  const [fixSaid, setFixSaid] = useState('')
  const fixThis = async (scope: FixScope, o: { note?: string; tidy?: boolean; withEdits?: boolean } = {}) => {
    setFixing(o.tidy ? 'tidy' : o.withEdits ? 'edits' : scope); setFixErr(''); setFixSaid('')
    try {
      // Each section's Undo brings back what was there before Cap rewrote it.
      const { notes: _n, ...rewritable } = cardWords(); void _n
      rememberForUndo(post.id, rewritable)
      const res = await fetch('/api/content/fix', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: post.id, scope, note: o.note ?? '', tidy: !!o.tidy, previousOnscreen: post.onscreen_text ?? '', ...(o.withEdits ? { edits: cardWords() } : {}) }),
      })
      const d = await res.json().catch(() => ({}))
      if (res.ok) {
        if (Array.isArray(d.learned) && d.learned.length) setLearnedRule(d.learned.join(' · '))
        if (d.reply) setFixSaid(d.reply)
        setFixNote(''); onChanged?.()
      } else setFixErr(d.error || `That didn't work (${res.status}). Nothing was changed.`)
    } catch { setFixErr('Connection error. Nothing was changed.') }
    finally { setFixing('') }
  }
  const [learnedRule, setLearnedRule] = useState('')
  const [capFixes, setCapFixes] = useState('')   // what Cap's spelling + punctuation sweep fixed on save

  const gallery = post.media_urls?.length ? post.media_urls : (post.media_url ? [post.media_url] : [])

  const uploadOne = async (file: File): Promise<string> => {
    // The one upload path (any size, retried, chunked for big videos).
    setUploadPct(0)
    const { publicUrl } = await uploadBig(file, 'post-media', p => setUploadPct(p.pct))
    return publicUrl
  }

  // Attach one or MANY images (carousel) — appends to the ordered gallery
  const attachMedia = async (files: FileList | File[]) => {
    setUploading(true)
    setUploadErr('')
    try {
      const list = Array.from(files)
      const uploaded: string[] = []
      for (const f of list) uploaded.push(await uploadOne(f))
      const next = [...gallery, ...uploaded]
      await fetch('/api/content', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id, media_urls: next, media_url: next[0] }),
      })
      onChanged?.()
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : 'upload failed')
    } finally {
      setUploading(false)
    }
  }

  const removeSlide = async (url: string) => {
    const next = gallery.filter(u => u !== url)
    await fetch('/api/content', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: post.id, media_urls: next, media_url: next[0] ?? '' }),
    })
    onChanged?.()
  }

  const moveSlide = async (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= gallery.length) return
    const next = [...gallery]
    ;[next[i], next[j]] = [next[j], next[i]]
    await fetch('/api/content', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: post.id, media_urls: next, media_url: next[0] }),
    })
    onChanged?.()
  }

  const [moving, setMoving] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [showContext, setShowContext] = useState(false)
  const [showShoot, setShowShoot] = useState(false)
  // The saved shoot plan (roles/beats + emotion + camera), parsed from the post.
  const shootPlan = (() => { try { return post.shoot_plan ? JSON.parse(post.shoot_plan) as { mode?: string; title?: string; sections?: { role: string; setup: string; lines: { text: string; emotion: string; camera: string }[] }[]; beats?: { label: string; cue: string; text: string; emotion: string; camera: string }[] } : null } catch { return null } })()
  const [showMove, setShowMove] = useState(false)
  const [showDup, setShowDup] = useState(false)
  const [duping, setDuping] = useState(false)
  const [spinning, setSpinning] = useState(false)
  const [showSpin, setShowSpin] = useState(false)
  const [spinCount, setSpinCount] = useState(5)
  const [spinCmd, setSpinCmd] = useState('')
  const [showDecline, setShowDecline] = useState(false)
  const [declineReason, setDeclineReason] = useState('')
  const [declining, setDeclining] = useState(false)
  const [genImg, setGenImg] = useState(false)
  const [framing, setFraming] = useState(false)

  // 🎞 Frame-by-frame trend plan — saved onto the card
  const framePlan = async () => {
    setFraming(true)
    try {
      const res = await fetch('/api/story/trendframe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id }) })
      if (res.ok) onChanged?.()
    } finally { setFraming(false) }
  }
  const [videoState, setVideoState] = useState<'idle' | 'starting' | 'rendering' | 'error'>(post.heygen_video_id && !post.heygen_video_url ? 'rendering' : 'idle')
  const [videoErr, setVideoErr] = useState('')
  const [scState, setScState] = useState<'idle' | 'starting' | 'rendering' | 'error'>(post.higgsfield_request_id && !post.higgsfield_url ? 'rendering' : 'idle')
  const [scErr, setScErr] = useState('')

  // 🎨 Generate the actual image from the prompt and attach it
  const generateImage = async () => {
    setGenImg(true)
    try {
      const res = await fetch('/api/image/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id }) })
      const d = await res.json()
      if (d.generated) onChanged?.()
      else setUploadErr(d.error || 'generation failed')
    } finally { setGenImg(false) }
  }

  // 🎬 Full loop: start the HeyGen render, poll until done, attach the MP4
  const pollVideo = async () => {
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 15000))
      const d = await fetch('/api/heygen/attach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, action: 'check' }) }).then(r => r.json()).catch(() => null)
      if (d?.status === 'attached' || d?.status === 'completed_external') { setVideoState('idle'); onChanged?.(); return }
      if (d?.status === 'failed') { setVideoState('error'); setVideoErr(d.error || 'render failed'); return }
    }
    setVideoState('error'); setVideoErr('Render is taking unusually long — check HeyGen, or retry later.')
  }

  const makeVideo = async () => {
    setVideoState('starting'); setVideoErr('')
    const d = await fetch('/api/heygen/attach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, action: 'start' }) }).then(r => r.json()).catch(() => ({ error: 'connection failed' }))
    if (d.started) { setVideoState('rendering'); pollVideo() }
    else { setVideoState('error'); setVideoErr(d.error || 'could not start render') }
  }
  // A render already in flight (e.g. from the one-drop clip pipeline) → resume
  // polling so the captioned MP4 lands on the card on its own.
  useEffect(() => {
    if (post.heygen_video_id && !post.heygen_video_url && !post.media_url) pollVideo()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id])

  // 🖥️ Full loop: start the Higgsfield Supercomputer render, poll, attach the frame
  const pollSupercomputer = async () => {
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 12000))
      const d = await fetch('/api/higgsfield', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, action: 'check' }) }).then(r => r.json()).catch(() => null)
      if (d?.status === 'attached' || d?.status === 'completed_external') { setScState('idle'); onChanged?.(); return }
      if (d?.status === 'failed') { setScState('error'); setScErr(d.error || 'render failed'); return }
    }
    setScState('error'); setScErr('Taking unusually long — check Higgsfield, or retry later.')
  }

  // 🎨 Canva Autofill — push this post's slide text into the brand template
  const [canvaState, setCanvaState] = useState<'idle' | 'working' | 'done' | 'error'>(post.canva_design_url ? 'done' : 'idle')
  const [canvaMsg, setCanvaMsg] = useState('')
  const sendToCanva = async () => {
    setCanvaState('working'); setCanvaMsg('Filling your Canva template…')
    const d = await fetch('/api/canva/autofill', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id }) }).then(r => r.json()).catch(() => ({ error: 'connection failed' }))
    if (d.setup) { setCanvaState('error'); setCanvaMsg(d.setup); return }
    if (!d.jobId) { setCanvaState('error'); setCanvaMsg(d.error || 'Could not start Canva autofill.'); return }
    // poll
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 4000))
      const p = await fetch('/api/canva/autofill', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, jobId: d.jobId }) }).then(r => r.json()).catch(() => ({}))
      if (p.status === 'success' && p.designUrl) { setCanvaState('done'); setCanvaMsg(''); onChanged?.(); return }
      if (p.status === 'failed') { setCanvaState('error'); setCanvaMsg('Canva couldn\'t fill the template.'); return }
    }
    setCanvaState('error'); setCanvaMsg('Canva is taking a while — check back.')
  }
  const sendToSupercomputer = async () => {
    setScState('starting'); setScErr('')
    const d = await fetch('/api/higgsfield', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, action: 'start' }) }).then(r => r.json()).catch(() => ({ error: 'connection failed' }))
    if (d.started) { setScState('rendering'); pollSupercomputer() }
    else { setScState('error'); setScErr(d.error || 'could not start render') }
  }

  const [writingScript, setWritingScript] = useState(false)
  const [scriptSecs, setScriptSecs] = useState(20)
  const writeScript = async () => {
    setWritingScript(true)
    try {
      const r = await fetch('/api/content/script', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, seconds: scriptSecs }) }).then(r => r.json()).catch(() => ({ error: 'failed' }))
      if (r.script) { setOpen(true); onChanged?.() }
    } finally { setWritingScript(false) }
  }

  const DECLINE_CHIPS = ['Off-brand voice', 'Wrong topic for this account', 'Too salesy', 'Not my story / didn\'t happen', 'Weak hook — doesn\'t stop the scroll', 'Tells instead of shows', 'Boundary violation']

  const decline = async () => {
    if (!declineReason.trim()) return
    setDeclining(true)
    try {
      await fetch('/api/content/decline', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: post.id, reason: declineReason }),
      })
      setShowDecline(false)
      onChanged?.()
    } finally { setDeclining(false) }
  }

  // Spin N variations → sibling cards under the same account
  const spinVariations = async () => {
    setSpinning(true)
    try {
      const res = await fetch('/api/content/variations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: post.id, count: spinCount, command: spinCmd || undefined }),
      })
      if (res.ok) { setShowSpin(false); setSpinCmd(''); onChanged?.() }
    } finally { setSpinning(false) }
  }

  // Duplicate this post to another account (re-voiced), original stays
  const duplicateTo = async (targetId: string) => {
    setDuping(true)
    try {
      await fetch('/api/content/duplicate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: post.id, accountId: targetId }),
      })
      setShowDup(false)
      onChanged?.()
    } finally { setDuping(false) }
  }

  // Card header actions: Move (exact), Copy (exact clone), Spin Another (same tone + characters, new script)
  const [quickMenu, setQuickMenu] = useState<'move' | 'copy' | null>(null)
  const [capChat, setCapChat] = useState(false)
  const [quickBusy, setQuickBusy] = useState<'move' | 'copy' | 'spin' | null>(null)
  const [quickNote, setQuickNote] = useState('')
  const flashNote = (t: string) => { setQuickNote(t); setTimeout(() => setQuickNote(''), 3500) }
  const quickMove = async (targetId: string) => {
    setQuickMenu(null); setQuickBusy('move')
    try {
      const r = await fetch('/api/content/reassign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, accountId: targetId, exact: true }) })
      if (r.ok) onChanged?.(); else flashNote('⚠ Move failed')
    } finally { setQuickBusy(null) }
  }
  const quickCopy = async (targetId: string) => {
    setQuickMenu(null); setQuickBusy('copy')
    try {
      const r = await fetch('/api/content/duplicate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, accountId: targetId, exact: true }) }).then(r => r.json()).catch(() => ({}))
      if (r.content) { flashNote(`⧉ Copied as #${r.content.id}`); onChanged?.() } else flashNote('⚠ Copy failed')
    } finally { setQuickBusy(null) }
  }
  const quickSpin = async () => {
    setQuickMenu(null); setQuickBusy('spin')
    try {
      const r = await fetch('/api/content/spin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id }) }).then(r => r.json()).catch(() => ({}))
      if (r.content) { flashNote(`✨ New card #${r.content.id}`); onChanged?.() } else flashNote(`⚠ ${r.error ?? 'Spin failed'}`)
    } finally { setQuickBusy(null) }
  }

  // Move a suggestion to a different account — the river recomposes it in that account's voice
  const moveTo = async (targetId: string) => {
    if (targetId === post.account_id) { setShowMove(false); return }
    setMoving(true)
    try {
      const res = await fetch('/api/content/reassign', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: post.id, accountId: targetId }),
      })
      if (!res.ok) {
        await fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, account_id: targetId }) })
      }
      setShowMove(false)
      onChanged?.()
    } finally {
      setMoving(false)
    }
  }

  // Manual-mode completion: Mandi posted it herself → published + archived, counts toward goals
  const markPosted = async () => {
    setMarking(true)
    try {
      await fetch('/api/content', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id, status: 'published' }),
      })
      await fetch('/api/content', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id, status: 'archived' }),
      })
      onChanged?.()
    } finally {
      setMarking(false)
    }
  }

  const completePost = async () => {
    setCompleting(true)
    try {
      const res = await fetch('/api/river/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId: post.id, answers }),
      })
      const d = await res.json()
      if (d.complete) onChanged?.()
    } finally {
      setCompleting(false)
    }
  }
  const isPending = post.status === 'ready' || post.status === 'held' || post.status === 'in_progress' || post.status === 'idea'
  const isApproved = post.status === 'approved'
  const isScheduled = post.status === 'scheduled'

  // Dec 9: what this card IS to make, said once, plainly, at the top.
  const fmt = makeFormat(post)
  const FMT_CHIP: Record<string, string> = { broll: '🎞 B-roll reel · no talking', carousel: '🖼 Carousel', talking_head: '🎤 Talking head', role_play: '🎭 Role play', other: post.type.replace(/_/g, ' ') }
  const slideLines = (post.onscreen_text ?? '').split('\n').map(l => l.replace(/^\s*Slide\s*\d+\s*[:.\-–]\s*/i, '').trim()).filter(Boolean)
  const slidesWanted = Number((post.notes ?? '').match(/(\d+)\s+(?:simple\s+|short\s+)?(?:quote|slide|gratitude|card)/i)?.[1] ?? 0) || 7
  const filmNote = whatToFilm(post)
  const [writingSlides, setWritingSlides] = useState(false)
  const [slidesErr, setSlidesErr] = useState('')
  const writeSlides = async () => {
    setWritingSlides(true); setSlidesErr('')
    try {
      rememberForUndo(post.id, { onscreen_text: post.onscreen_text ?? '', description: post.description ?? '', hashtags: post.hashtags ?? '' })
      const r = await fetch('/api/content/rework-onscreen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: post.id, slides: slidesWanted }) })
      if (r.ok) onChanged?.(); else setSlidesErr('Cap couldn’t write the slides just now. Nothing changed. Try again.')
    } catch { setSlidesErr('Connection error. Nothing changed.') }
    finally { setWritingSlides(false) }
  }
  // Old cards: director lines mixed into the script move out to their own box when the card opens.
  const tidiedRef = useRef(false)
  useEffect(() => {
    if (!open || tidiedRef.current || !scriptHasDirection(post.script)) return
    tidiedRef.current = true
    fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, splitScript: true }) }).then(r => { if (r.ok) onChanged?.() }).catch(() => {})
  }, [open, post.id, post.script, onChanged])
  const setMediaRole = async (role: 'post' | 'inspo') => {
    await fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, media_role: role }) }).catch(() => {})
    onChanged?.()
  }
  // Approving takes two taps on the little checkbox (one tap = "Approve?"), so clicking around never approves by accident.
  const [armApprove, setArmApprove] = useState(false)
  useEffect(() => { if (!armApprove) return; const t = setTimeout(() => setArmApprove(false), 3000); return () => clearTimeout(t) }, [armApprove])
  const [unapproving, setUnapproving] = useState(false)
  const unapprove = async () => {
    setUnapproving(true)
    try { await fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, status: 'ready' }) }); onChanged?.() }
    finally { setUnapproving(false) }
  }

  const copyAll = () => {
    navigator.clipboard.writeText(pasteReady(post))
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }

  // Per-section copy button with its own confirmation
  const SectionCopy = ({ text }: { text: string }) => {
    const [ok, setOk] = useState(false)
    return (
      <button onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500) }}
        style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer', fontSize: '10px', fontWeight: 700, color: ok ? '#3DAA7C' : 'var(--text-muted)', flexShrink: 0 }}>
        {ok ? <CheckCircle2 size={11} /> : <Copy size={11} />} {ok ? 'Copied' : 'Copy'}
      </button>
    )
  }

  const Section = ({ label, text, children, bold }: { label: string; text?: string; children?: React.ReactNode; bold?: boolean }) => (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-subtle)' }}>{label}</p>
        {text && <SectionCopy text={text} />}
      </div>
      {children ?? <p style={{ fontSize: bold ? '13px' : '12px', fontWeight: bold ? 700 : 400, color: bold ? 'var(--text)' : 'var(--text-muted)', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</p>}
    </div>
  )

  const statusChip = hasQuestions
    ? { label: '❓ Needs your answers', bg: 'rgba(224,82,82,0.1)', color: '#E05252' }
    : isApproved ? { label: 'Approved · post it, then tap Posted', bg: 'rgba(242,166,90,0.14)', color: '#C47A1A' }
    : isScheduled ? { label: `Scheduled${post.scheduled_at ? ` · ${new Date(post.scheduled_at).toLocaleDateString()}` : ''}`, bg: 'rgba(76,201,240,0.14)', color: '#2B9CC4' }
    : (post.status === 'published' || post.status === 'archived') ? { label: '✓ Posted', bg: 'rgba(61,170,124,0.14)', color: '#3DAA7C' }
    : { label: 'Ready for review', bg: 'var(--surface-raised, rgba(0,0,0,0.04))', color: 'var(--text-muted)' }

  return (
    <div style={{ border: `1px solid ${open ? accentColor : 'var(--border)'}`, borderRadius: '12px', background: 'var(--bg)', flexShrink: 0, transition: 'border-color 0.15s' }}>
      {capChat && <PostChat post={post} account={accounts?.find(a => a.id === post.account_id) ?? null} onClose={() => { setCapChat(false); onChanged?.() }} onChanged={() => { /* refreshed on close */ }} />}
      {/* Header row — click to expand */}
      <div onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '12px 14px', cursor: 'pointer' }}>
        {/* Approval checkbox */}
        <button
          onClick={e => { e.stopPropagation(); if (!isPending || approving || hasQuestions) return; if (armApprove) { setArmApprove(false); onApprove(post) } else setArmApprove(true) }}
          title={hasQuestions ? 'Answer its questions first' : isPending ? (armApprove ? 'Tap again to approve' : 'Approve (tap twice)') : isApproved ? 'Approved — post it, then mark it Posted' : isScheduled ? 'Scheduled' : 'Posted'}
          style={{
            width: '20px', height: '20px', borderRadius: '6px', flexShrink: 0, marginTop: '1px',
            border: isPending ? `2px solid ${hasQuestions ? '#E05252' : armApprove ? accentColor : 'var(--border)'}` : 'none',
            cursor: isPending && !hasQuestions ? 'pointer' : 'default',
            background: isPending ? 'transparent' : isApproved ? '#F2A65A' : isScheduled ? '#4CC9F0' : '#3DAA7C',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
          {approving ? <RefreshCw size={11} color="#999" style={{ animation: 'spin 1s linear infinite' }} />
            : !isPending ? <CheckCircle2 size={12} color="#fff" /> : armApprove ? <CheckCircle2 size={12} color={accentColor} /> : null}
        </button>
        {armApprove && <span onClick={e => e.stopPropagation()} style={{ fontSize: '10px', fontWeight: 800, color: ink(accentColor), marginTop: '3px', whiteSpace: 'nowrap' }}>Approve? tap again</span>}

        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.4, wordBreak: 'break-word' }}><span style={{ color: 'var(--text-subtle)', marginRight: '5px' }}>#{post.id}</span>{post.title}</p>
          <div style={{ display: 'flex', gap: '6px', marginTop: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
            {(() => { const pm = PURPOSE_META[postPurpose(post)]; return <span title={`${pm.label}-purpose post`} style={{ fontSize: '9px', fontWeight: 800, padding: '3px 8px', borderRadius: '10px', background: pm.bg, color: pm.color }}>{pm.emoji} {pm.label}</span> })()}
            <span title="What this card is to make" style={{ fontSize: '10px', fontWeight: 800, padding: '3px 9px', borderRadius: '10px', background: `${accentColor}22`, color: ink(accentColor) }}>{FMT_CHIP[fmt]}{fmt === 'carousel' ? ` · ${slideLines.length > 1 ? slideLines.length : slidesWanted} slides` : ''}</span>
            <span style={{ fontSize: '9px', fontWeight: 700, padding: '3px 8px', borderRadius: '10px', background: statusChip.bg, color: statusChip.color }}>{statusChip.label}</span>
            {gallery.length > 0 ? (post.media_role === 'inspo' ? <span style={{ fontSize: '9px', color: 'var(--text-subtle)', fontWeight: 700 }}>💡 inspo image</span> : <span style={{ fontSize: '9px', color: '#3DAA7C', fontWeight: 700 }}>📎 {gallery.length > 1 ? `${gallery.length} slides` : 'media'}</span>)
              : post.image_prompt ? <span style={{ fontSize: '9px', color: 'var(--text-subtle)' }}>🎨 prompt ready</span> : null}
            {post.note_id ? <button onClick={e => { e.stopPropagation(); openLinkedNote(post.note_id!) }} title={post.quote ? post.quote.label : 'Open the linked draft in Notes'} style={{ fontSize: '9px', fontWeight: 800, padding: '3px 8px', borderRadius: '10px', background: `${accentColor}18`, color: ink(accentColor), border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>{post.quote ? `📝 From Note #${post.note_id} →` : '📄 Draft note →'}</button> : null}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '55%', position: 'relative' }}>
          {quickNote && <span style={{ fontSize: '10px', fontWeight: 700, color: quickNote.startsWith('⚠') ? '#E05252' : '#3DAA7C', marginRight: '4px', whiteSpace: 'nowrap' }}>{quickNote}</span>}
          {accounts && accounts.length > 1 && (
            <button onClick={e => { e.stopPropagation(); setQuickMenu(m => m === 'move' ? null : 'move') }} disabled={!!quickBusy} title="Move this post to another account (word-for-word)"
              style={{ border: '1px solid var(--border)', background: quickMenu === 'move' ? `${accentColor}18` : 'transparent', borderRadius: '7px', cursor: 'pointer', color: 'var(--text-muted)', padding: '3px 7px', fontSize: '10px', fontWeight: 700, fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
              {quickBusy === 'move' ? <RefreshCw size={10} style={{ animation: 'spin 1s linear infinite' }} /> : '↔ Move'}
            </button>
          )}
          <button onClick={e => { e.stopPropagation(); setQuickMenu(null); setCapChat(true) }} title="Talk to Cap about this post. He answers and edits the card as you go"
            style={{ border: `1px solid ${accentColor}`, background: `${accentColor}14`, borderRadius: '7px', cursor: 'pointer', color: ink(accentColor), padding: '3px 7px', fontSize: '10px', fontWeight: 800, fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
            💬 Cap
          </button>
          <button onClick={e => { e.stopPropagation(); setQuickMenu(m => m === 'copy' ? null : 'copy') }} disabled={!!quickBusy} title="Duplicate this post exactly"
            style={{ border: '1px solid var(--border)', background: quickMenu === 'copy' ? `${accentColor}18` : 'transparent', borderRadius: '7px', cursor: 'pointer', color: 'var(--text-muted)', padding: '3px 7px', fontSize: '10px', fontWeight: 700, fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
            {quickBusy === 'copy' ? <RefreshCw size={10} style={{ animation: 'spin 1s linear infinite' }} /> : '⧉ Copy'}
          </button>
          <button onClick={e => { e.stopPropagation(); quickSpin() }} disabled={!!quickBusy} title="Spin another: same tone, same characters, a totally new script (new card)"
            style={{ border: '1px solid var(--border)', background: 'transparent', borderRadius: '7px', cursor: quickBusy ? 'default' : 'pointer', color: 'var(--text-muted)', padding: '3px 7px', fontSize: '10px', fontWeight: 700, fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
            {quickBusy === 'spin' ? <><RefreshCw size={10} style={{ animation: 'spin 1s linear infinite' }} /> Spinning…</> : '✨ Spin Another'}
          </button>
          {quickMenu && (
            <div onClick={e => e.stopPropagation()} style={{ position: 'absolute', top: 'calc(100% + 4px)', right: 0, minWidth: '200px', zIndex: 20, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', boxShadow: '0 10px 30px rgba(0,0,0,0.2)', maxHeight: '260px', overflowY: 'auto', padding: '4px' }}>
              <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-subtle)', padding: '6px 8px 4px' }}>{quickMenu === 'move' ? 'Move word-for-word to…' : 'Copy exactly to…'}</p>
              {(accounts ?? []).filter(a => quickMenu === 'copy' || a.id !== post.account_id)
                .sort((a, b) => (a.id === post.account_id ? -1 : b.id === post.account_id ? 1 : 0))
                .map(a => (
                  <button key={a.id} onClick={() => quickMenu === 'move' ? quickMove(a.id) : quickCopy(a.id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 10px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: '12px', color: 'var(--text)', fontFamily: 'inherit' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')} onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                    <span style={{ fontSize: '14px' }}>{a.emoji}</span><span style={{ fontWeight: 700 }}>{a.handle}</span>{a.id === post.account_id && <span style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>(this account)</span>}
                  </button>
                ))}
            </div>
          )}
          {onPreview && (
            <button onClick={e => { e.stopPropagation(); onPreview(post) }} title="Preview on platform" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)', padding: '4px', display: 'flex' }}>
              <Eye size={14} />
            </button>
          )}
          <button onClick={e => { e.stopPropagation(); copyAll() }} title="Copy paste-ready caption + hashtags" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: copied ? '#3DAA7C' : 'var(--text-subtle)', padding: '4px', display: 'flex' }}>
            {copied ? <CheckCircle2 size={14} /> : <Copy size={14} />}
          </button>
          <span style={{ color: 'var(--text-subtle)', fontSize: '10px', padding: '4px' }}>{open ? '▲' : '▼'}</span>
        </div>
      </div>

      {open && (
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <CardOps post={post} due={due} accent={accentColor} onChanged={onChanged} />
          {/* Dec 9: WHAT TO MAKE — the format and every piece it needs, in one box at the top. */}
          {(fmt === 'broll' || fmt === 'carousel') && (
            <div style={{ border: `2px solid ${accentColor}`, borderRadius: '12px', padding: '12px 14px', background: `${accentColor}0d`, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {fmt === 'broll' ? (<>
                <p style={{ margin: 0, fontSize: '13px', fontWeight: 900, color: 'var(--text)' }}>🎞 B-roll reel: you don’t talk</p>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>Film one quiet shot (or stack 2–3), put the on-screen line below over it, add a sound, post with the caption.</p>
                {filmNote && <p style={{ margin: 0, fontSize: '12px', color: 'var(--text)', lineHeight: 1.5 }}><b>The plan says:</b> {filmNote}</p>}
                <p style={{ margin: '2px 0 0', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)' }}>Suggested shots from your b-roll kit</p>
                <ol style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {suggestShots(`${post.onscreen_text ?? ''} ${post.description ?? ''} ${post.title}`).map(sh => (
                    <li key={sh.id} style={{ fontSize: '12px', color: 'var(--text)', lineHeight: 1.45 }}><b>{sh.name}.</b> <span style={{ color: 'var(--text-muted)' }}>{sh.how}</span></li>
                  ))}
                </ol>
                <p style={{ margin: 0, fontSize: '10px', color: 'var(--text-subtle)' }}>Hands, objects, your back: never the kids’ faces.</p>
              </>) : (<>
                <p style={{ margin: 0, fontSize: '13px', fontWeight: 900, color: 'var(--text)' }}>🖼 Carousel: {slideLines.length > 1 ? `${slideLines.length} slides` : `${slidesWanted} slides`} to design</p>
                {filmNote && <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}><b>Look:</b> {filmNote}</p>}
                {slideLines.length > 1 ? (
                  <ol style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {slideLines.map((l, i) => (
                      <li key={i} style={{ fontSize: '12px', color: 'var(--text)', lineHeight: 1.45 }}>
                        <span style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', justifyContent: 'space-between' }}><span>{i === 0 ? <b>{l}</b> : l}{i === 0 && <span style={{ color: 'var(--text-subtle)', fontSize: '10px' }}> (hook)</span>}</span><SectionCopy text={l} /></span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <p style={{ margin: 0, fontSize: '12px', fontWeight: 700, color: '#C0392B' }}>⚠ Only the hook is written. The other slides aren’t yet.</p>
                    <button onClick={writeSlides} disabled={writingSlides} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '999px', border: 'none', background: accentColor, color: '#fff', fontWeight: 800, fontSize: '12px', cursor: writingSlides ? 'default' : 'pointer', opacity: writingSlides ? 0.7 : 1 }}>
                      {writingSlides ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Writing {slidesWanted} slides…</> : <>✍️ Write all {slidesWanted} slides</>}
                    </button>
                    {slidesErr && <p style={{ margin: 0, fontSize: '11px', color: '#E05252' }}>{slidesErr}</p>}
                  </div>
                )}
              </>)}
            </div>
          )}
          {/* 12-11: the spoken hook from Quick Post (the opening line). Only when the card has one. */}
          {(post.hook ?? '').trim() && <EditableSection postId={post.id} field="hook" value={post.hook ?? ''} accent={accentColor} frame="plain" big onSaved={sectionSaved} label="🪝 Hook · the opening line" placeholder="Click to write it." />}
          {/* THE HOOK FIRST: every post has an on-screen hook (the line that opens the gap). Click it to edit. */}
          <EditableSection postId={post.id} field="onscreen_text" value={post.onscreen_text ?? ''} accent={accentColor} frame={(post.onscreen_text ?? '').trim() ? 'hook' : 'warn'} big={fmt !== 'carousel'} learn onSaved={sectionSaved}
            label={fmt === 'carousel' ? '📱 On-screen · slides (one per line, first line = the hook)' : fmt === 'broll' ? '📱 On-screen line · goes over the b-roll' : '📱 On-screen hook'}
            placeholder="⚠ No on-screen hook yet. Every post needs one. Click to write it.">
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              {!(post.onscreen_text ?? '').trim() && <button onClick={() => fixThis('hook')} disabled={!!fixing} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 12px', borderRadius: '999px', border: 'none', background: '#E05252', color: '#fff', fontWeight: 800, fontSize: '11px', cursor: 'pointer' }}>
                {fixing === 'hook' ? <RefreshCw size={11} style={{ animation: 'spin 1s linear infinite' }} /> : null}Have Cap write the hook
              </button>}
              {curJob && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '10px', fontWeight: 800, color: curJob.color }}>{post.job_by === 'mandi' ? 'Your pick:' : 'Cap’s pick:'}</span>
                  <select aria-label="This post's job" value={post.post_job ?? ''} title="Change the job (Cap keeps your pick)"
                    onChange={async e => { await fetch('/api/content', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, post_job: e.target.value, job_by: 'mandi', job_why: 'You chose it.' }) }); onChanged?.() }}
                    style={{ fontSize: '10px', fontWeight: 800, color: curJob.color, background: 'transparent', border: `1px solid ${curJob.color}55`, borderRadius: '999px', padding: '2px 6px', fontFamily: 'inherit', cursor: 'pointer' }}>
                    {POST_JOBS.map(j => <option key={j.id} value={j.id}>{j.label.toLowerCase()}</option>)}
                  </select>
                  {post.job_why && post.job_by !== 'mandi' && <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>· {post.job_why}</span>}
                </span>
              )}
            </div>
          </EditableSection>
          {/* A8: the song, right under the hook */}
          <MusicLine p={post} onSaved={() => onChanged?.()} />
          {/* Open questions — answer here, river finishes the post */}
          {hasQuestions && (
            <div style={{ padding: '12px', background: 'rgba(224,82,82,0.05)', borderRadius: '10px', border: '1px solid rgba(224,82,82,0.25)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#E05252' }}>Answer these — the river finishes the post</p>
              {post.open_questions!.map((q, i) => (
                <div key={i}>
                  <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text)', marginBottom: '4px' }}>{i + 1}. {q}</p>
                  <textarea value={answers[i] ?? ''} onChange={e => setAnswers(a => { const next = [...a]; next[i] = e.target.value; return next })}
                    rows={2} placeholder="Your answer…"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '12px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', resize: 'vertical', outline: 'none', boxSizing: 'border-box' }} />
                </div>
              ))}
              <button onClick={completePost} disabled={completing || answers.filter(a => a?.trim()).length === 0}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '10px', borderRadius: '8px', border: 'none', background: '#E05252', color: '#fff', fontWeight: 700, fontSize: '12px', cursor: 'pointer', opacity: completing || answers.filter(a => a?.trim()).length === 0 ? 0.6 : 1 }}>
                {completing ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Composing…</> : '🌊 Complete this post'}
              </button>
            </div>
          )}

          {(
            <>
              {capFixes && (
                <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: 'var(--text)' }}>
                  <strong>Cap’s sweep fixed:</strong> {capFixes}
                  <button onClick={() => setCapFixes('')} style={{ marginLeft: '8px', border: 'none', background: 'transparent', color: 'var(--text-subtle)', fontSize: '12px', cursor: 'pointer' }}>dismiss</button>
                </p>
              )}
              {learnedRule && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', padding: '9px 11px', borderRadius: '9px', background: 'rgba(124,58,237,0.08)', border: '1px solid rgba(124,58,237,0.25)', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px' }}>🧠</span>
                  <div style={{ fontSize: '11px', lineHeight: 1.5, color: 'var(--text)' }}>
                    <strong>RISE learned from your rewrite:</strong> {learnedRule}
                    <button onClick={() => setLearnedRule('')} style={{ marginLeft: '8px', border: 'none', background: 'transparent', color: 'var(--text-subtle)', fontSize: '10px', cursor: 'pointer', fontWeight: 700 }}>dismiss</button>
                  </div>
                </div>
              )}
              {((isVideoPost && fmt !== 'broll' && fmt !== 'carousel') || (post.script ?? '').trim()) && (
                <EditableSection postId={post.id} field="script" value={post.script ?? ''} accent={accentColor} learn onSaved={sectionSaved}
                  label={fmt === 'broll' ? '🎙 Voiceover · optional, only if you speak over it (does not post)' : '🎬 Script · only the words you say (does not post)'} placeholder="No script yet. Click to write one, or ask Cap." />
              )}
              {(post.direction ?? '').trim() && (
                <EditableSection postId={post.id} field="direction" value={post.direction ?? ''} accent={accentColor} proofread={false} copyable={false} onSaved={sectionSaved}
                  label="🎥 Director notes · shots, overlays, how to film (not said, not posted)" />
              )}

              {/* 🎬 Shoot plan — saved from Content Day's "Plan this shoot", collapsed so the card stays short */}
              {shootPlan && (
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden' }}>
                  <button onClick={() => setShowShoot(s => !s)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)' }}>
                    <span style={{ fontSize: '13px' }}>🎬</span>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)' }}>Shoot plan{shootPlan.mode === 'dialogue' && shootPlan.sections ? ` · ${shootPlan.sections.length} roles` : shootPlan.beats ? ` · ${shootPlan.beats.length} beats` : ''}</span>
                    <span style={{ marginLeft: 'auto', color: 'var(--text-subtle)', fontSize: '11px' }}>{showShoot ? '▲' : '▼'}</span>
                  </button>
                  {showShoot && (
                    <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: '11px' }}>
                      {shootPlan.mode === 'dialogue' && shootPlan.sections?.map((sec, si) => (
                        <div key={si} style={{ border: '1px solid var(--border)', borderRadius: '9px', overflow: 'hidden' }}>
                          <div style={{ padding: '7px 10px', background: 'var(--purple-light)', fontSize: '12px', fontWeight: 900, color: 'var(--purple)' }}>🎬 Film all as {sec.role}</div>
                          {sec.setup && <p style={{ padding: '7px 10px 0', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'ui-monospace, Menlo, monospace' }}>SET-UP · {sec.setup}</p>}
                          <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {sec.lines?.map((ln, li) => (
                              <div key={li} style={{ display: 'flex', gap: '9px', alignItems: 'flex-start' }}>
                                <span style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '10px', color: 'var(--text-subtle)', paddingTop: '3px', minWidth: '16px' }}>{String(li + 1).padStart(2, '0')}</span>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <p style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.4 }}>&ldquo;{ln.text}&rdquo;</p>
                                  <p style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '2px' }}>{ln.emotion ? `🎭 ${ln.emotion}` : ''}{ln.emotion && ln.camera ? '  ·  ' : ''}{ln.camera ? `🎥 ${ln.camera}` : ''}</p>
                                </div>
                                <SectionCopy text={ln.text} />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                      {shootPlan.mode !== 'dialogue' && shootPlan.beats?.map((b, i) => (
                        <div key={i} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                          <div style={{ flexShrink: 0, width: '66px' }}>
                            <p style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--purple)' }}>{b.label}</p>
                            <p style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '10px', color: 'var(--text-subtle)' }}>{b.cue}</p>
                          </div>
                          <div style={{ flex: 1, minWidth: 0, borderLeft: '2px solid var(--border)', paddingLeft: '10px' }}>
                            <p style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text)', lineHeight: 1.45 }}>{b.text}</p>
                            <p style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '2px' }}>{b.emotion ? `🎭 ${b.emotion}` : ''}{b.emotion && b.camera ? '  ·  ' : ''}{b.camera ? `🎥 ${b.camera}` : ''}</p>
                          </div>
                          <SectionCopy text={b.text} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <EditableSection postId={post.id} field="description" value={captionWithTags(post.description ?? '', post)} also={v => ({ hashtags: tagsIn(v) })} accent={accentColor} learn onSaved={sectionSaved}
                label="✅ Caption · this is what posts" placeholder="No caption yet. Click to write one, or use Fix this below." />
              <NativeCaptions post={post} mainPlatform={accounts?.find(a => a.id === post.account_id)?.platform} onChanged={onChanged} />
              {(post.description || post.onscreen_text) && (
                <div style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 11px', background: 'var(--surface)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-subtle)' }}>Fix this</p>
                  <div role="group" aria-label="What to fix" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {([['hook', 'The hook'], ['caption', 'The caption'], ['post', 'The whole post']] as [FixScope, string][]).map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={fixScope === k} onClick={() => setFixScope(k)} disabled={!!fixing}
                        style={{ padding: '6px 12px', borderRadius: '999px', border: `1px solid ${fixScope === k ? '#7C3AED' : 'var(--border)'}`, background: fixScope === k ? 'rgba(124,58,237,0.1)' : 'transparent', color: fixScope === k ? '#7C3AED' : 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <textarea value={fixNote} onChange={e => setFixNote(e.target.value)} rows={2} aria-label="What's wrong with it?"
                    placeholder="What's wrong with it? Leave this empty for a fresh take."
                    style={{ width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '12px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5 }} />
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button onClick={() => fixThis(fixScope, { note: fixNote })} disabled={!!fixing}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '9px', border: 'none', background: '#7C3AED', color: '#fff', fontWeight: 800, fontSize: '12px', cursor: fixing ? 'default' : 'pointer', opacity: fixing ? 0.7 : 1 }}>
                      {fixing && fixing !== 'tidy' ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Fixing…</>
                        : fixNote.trim() ? 'Fix this' : fixScope === 'post' ? 'Write a fresh one' : fixScope === 'hook' ? 'Give me another hook' : 'Give me another caption'}
                    </button>
                    <button onClick={() => fixThis('post', { withEdits: true })} disabled={!!fixing}
                      title="Keeps every word you changed and adjusts the rest of the post around it"
                      style={{ border: 'none', background: 'transparent', padding: 0, color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', textDecoration: 'underline', cursor: fixing ? 'default' : 'pointer' }}>
                      {fixing === 'edits' ? 'Fixing the rest…' : 'Keep my edits, fix the rest'}
                    </button>
                    {fixScope === 'post' && !fixNote.trim() && (
                      <button onClick={() => fixThis('post', { tidy: true })} disabled={!!fixing}
                        title="Same meaning and words where possible. Fixes the spacing, the first line and the flow."
                        style={{ border: 'none', background: 'transparent', padding: 0, color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', textDecoration: 'underline', cursor: fixing ? 'default' : 'pointer' }}>
                        {fixing === 'tidy' ? 'Tidying…' : 'Just tidy the layout'}
                      </button>
                    )}
                  </div>
                  {fixSaid && <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.5 }}>{fixSaid}</p>}
                  {fixErr && <p style={{ fontSize: '10px', color: '#E05252' }}>⚠ {fixErr}</p>}
                </div>
              )}
              {(
                <div>
                  <button onClick={() => setShowNotes(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', textAlign: 'left', padding: '8px 11px', borderRadius: '9px', border: '1px dashed var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                    {showNotes ? '▾' : '▸'} 🗒 Notes and title · for you, never posted
                  </button>
                  {showNotes && (
                    <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <EditableSection postId={post.id} field="title" value={post.title} accent={accentColor} copyable={false} onSaved={sectionSaved} label="Title · what this card is called in RISE" />
                      <EditableSection postId={post.id} field="notes" value={post.notes ?? ''} accent={accentColor} proofread={false} onSaved={sectionSaved} label="🗒 Notes · context and reminders" placeholder="No notes. Click to add one." />
                    </div>
                  )}
                </div>
              )}
              {post.source_context && (
                <div>
                  <button onClick={() => setShowContext(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', textAlign: 'left', padding: '8px 11px', borderRadius: '9px', border: '1px dashed var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                    {showContext ? '▾' : '▸'} 🌱 The original — your words behind this post
                  </button>
                  {showContext && <div style={{ marginTop: '6px' }}><Section label="🌱 The original" text={post.source_context} /></div>}
                </div>
              )}
            </>
          )}

          {/* Visual: carousel gallery or prompt */}
          {gallery.length > 0 ? (
            <div style={post.media_role === 'inspo' ? { opacity: 0.85 } : undefined}>
              {/* Dec 9: say whether the attached media posts, or is only a reference. */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: post.media_role ? 'var(--text-muted)' : '#C47A1A' }}>
                  {post.media_role === 'inspo' ? '💡 Inspo only: this doesn’t post' : post.media_role === 'post' ? '📎 This posts with the card' : `❓ Does ${gallery.length > 1 ? 'this media' : 'this image'} post, or is it inspo?`}
                </span>
                <button onClick={() => setMediaRole('post')} aria-pressed={post.media_role === 'post'} style={{ padding: '3px 10px', borderRadius: '999px', border: `1px solid ${post.media_role === 'post' ? '#3DAA7C' : 'var(--border)'}`, background: post.media_role === 'post' ? 'rgba(61,170,124,0.12)' : 'transparent', color: post.media_role === 'post' ? '#2E8B60' : 'var(--text-muted)', fontWeight: 700, fontSize: '10px', cursor: 'pointer' }}>It posts</button>
                <button onClick={() => setMediaRole('inspo')} aria-pressed={post.media_role === 'inspo'} style={{ padding: '3px 10px', borderRadius: '999px', border: `1px solid ${post.media_role === 'inspo' ? 'var(--purple)' : 'var(--border)'}`, background: post.media_role === 'inspo' ? 'var(--purple-light)' : 'transparent', color: post.media_role === 'inspo' ? 'var(--purple)' : 'var(--text-muted)', fontWeight: 700, fontSize: '10px', cursor: 'pointer' }}>Just inspo</button>
              </div>
              {gallery.length > 1 && (
                <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-subtle)', marginBottom: '6px' }}>Carousel · {gallery.length} slides (drag order with ◀ ▶)</p>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: gallery.length > 1 ? 'repeat(auto-fill, minmax(90px, 1fr))' : '1fr', gap: '8px' }}>
                {gallery.map((url, i) => {
                  const isVid = /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url)
                  return (
                    <div key={url} style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden', border: gallery.length > 1 ? '1px solid var(--border)' : 'none' }}>
                      {gallery.length > 1 && (
                        <span style={{ position: 'absolute', top: '4px', left: '4px', zIndex: 2, background: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: '9px', fontWeight: 800, padding: '2px 6px', borderRadius: '10px' }}>{i + 1}</span>
                      )}
                      {isVid
                        ? <video src={url} controls style={{ width: '100%', height: gallery.length > 1 ? '90px' : '160px', objectFit: 'cover', background: '#000', display: 'block' }} />
                        : <img src={url} alt={`slide ${i + 1}`} onClick={() => window.open(url, '_blank')} title="Click to view full size"
                            style={{ width: '100%', height: gallery.length > 1 ? '90px' : '160px', objectFit: 'cover', display: 'block', cursor: 'zoom-in' }} />}
                      {/* Slide controls */}
                      <div style={{ position: 'absolute', bottom: '3px', right: '3px', display: 'flex', gap: '2px', zIndex: 2 }}>
                        {gallery.length > 1 && (
                          <>
                            <button onClick={() => moveSlide(i, -1)} disabled={i === 0} title="Move left" style={{ width: '18px', height: '18px', borderRadius: '4px', border: 'none', background: 'rgba(0,0,0,0.6)', color: '#fff', cursor: i === 0 ? 'default' : 'pointer', fontSize: '10px', opacity: i === 0 ? 0.3 : 1 }}>◀</button>
                            <button onClick={() => moveSlide(i, 1)} disabled={i === gallery.length - 1} title="Move right" style={{ width: '18px', height: '18px', borderRadius: '4px', border: 'none', background: 'rgba(0,0,0,0.6)', color: '#fff', cursor: i === gallery.length - 1 ? 'default' : 'pointer', fontSize: '10px', opacity: i === gallery.length - 1 ? 0.3 : 1 }}>▶</button>
                          </>
                        )}
                        <a href={url} download target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title="Download this file" style={{ width: '18px', height: '18px', borderRadius: '4px', background: 'rgba(0,0,0,0.6)', color: '#fff', cursor: 'pointer', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>⬇</a>
                        <button onClick={() => removeSlide(url)} title="Remove slide" style={{ width: '18px', height: '18px', borderRadius: '4px', border: 'none', background: 'rgba(224,82,82,0.85)', color: '#fff', cursor: 'pointer', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '8px', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)', cursor: uploading ? 'default' : 'pointer' }}>
                  {uploading ? <><RefreshCw size={11} style={{ animation: 'spin 1s linear infinite' }} /> Uploading {uploadPct}%…</> : <>➕ Add slide(s)</>}
                  <input type="file" accept="image/*,video/*" multiple style={{ display: 'none' }} disabled={uploading} onChange={e => { if (e.target.files?.length) attachMedia(e.target.files); e.target.value = '' }} />
                </label>
                <button onClick={() => openPicker('add')} style={{ border: 'none', background: 'none', padding: 0, fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)', cursor: 'pointer' }}>📁 From Media</button>
                <button onClick={() => openPicker('swap')} style={{ border: 'none', background: 'none', padding: 0, fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)', cursor: 'pointer' }}>🔄 Swap</button>
              </div>
              {uploadErr && <p style={{ fontSize: '10px', color: '#E05252' }}>⚠ {uploadErr}</p>}
            </div>
          ) : (
            <>
              {post.image_prompt && <EditableSection postId={post.id} field="image_prompt" value={post.image_prompt} accent={accentColor} proofread={false} onSaved={sectionSaved} label={isVideoPost ? '🎬 Video prompt (motion & scene · no text on frame)' : '🎨 Image prompt (1:1 · hook on image)'} />}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {post.image_prompt && (
                  <button onClick={generateImage} disabled={genImg}
                    style={{ flex: 1, minWidth: '150px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 700, fontSize: '12px', cursor: 'pointer', opacity: genImg ? 0.7 : 1 }}>
                    {genImg ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Painting…</> : <>🎨 Generate image</>}
                  </button>
                )}
                <label style={{ flex: 1, minWidth: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: '2px dashed var(--border)', cursor: uploading ? 'default' : 'pointer', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--surface)' }}>
                  {uploading ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Uploading {uploadPct}%…</> : <>📎 Attach your own</>}
                  <input type="file" accept="image/*,video/*" multiple style={{ display: 'none' }} disabled={uploading} onChange={e => { if (e.target.files?.length) attachMedia(e.target.files); e.target.value = '' }} />
                </label>
                <button onClick={() => openPicker('add')} style={{ flex: 1, minWidth: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: '2px dashed var(--border)', cursor: 'pointer', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--surface)' }}>
                  📁 Attach from Media
                </button>
              </div>
              {uploadErr && <p style={{ fontSize: '10px', color: '#E05252' }}>⚠ {uploadErr}</p>}
            </>
          )}

          {/* Attach-from-Media picker */}
          {pickerOpen && (
            <div onClick={() => setPickerOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
              <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: '16px', padding: '18px', maxWidth: '620px', width: '100%', maxHeight: '80vh', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <p style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text)' }}>{pickerOpen === 'swap' ? 'Swap in a file from Media' : 'Attach from Media'}</p>
                  <button onClick={() => setPickerOpen(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-subtle)', fontSize: '16px' }}>✕</button>
                </div>
                {mediaLoading ? (
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '30px' }}><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Loading your Media…</p>
                ) : mediaList.length === 0 ? (
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '30px' }}>No images or videos in Media yet.</p>
                ) : (
                  <div style={{ overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '10px' }}>
                    {mediaList.map(f => (
                      <button key={f.url} onClick={() => attachFromMedia(f.url)} title={f.name}
                        style={{ border: '1px solid var(--border)', borderRadius: '10px', overflow: 'hidden', cursor: 'pointer', background: 'var(--surface-raised)', padding: 0, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ height: '90px', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {f.type === 'video'
                            ? <video src={f.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : <img src={f.url} alt={f.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                        </div>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)', padding: '5px 6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{f.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action bar — approve / posted (I did it natively) / decline */}
          {isPending && !hasQuestions && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => onApprove(post)} disabled={approving || marking}
                style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: 'none', background: accentColor, color: '#fff', fontWeight: 800, fontSize: '13px', cursor: 'pointer', opacity: approving ? 0.7 : 1 }}>
                {approving ? <><RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> Approving…</> : <><CheckCircle2 size={14} /> Approve</>}
              </button>
              <button onClick={markPosted} disabled={marking || approving}
                title="I already posted this natively — mark it posted and clear it from the queue"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '11px 14px', borderRadius: '10px', border: '1px solid #3DAA7C', background: 'transparent', color: '#3DAA7C', fontWeight: 800, fontSize: '13px', cursor: 'pointer', opacity: marking ? 0.7 : 1 }}>
                {marking ? <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> : '📤'} Posted
              </button>
              <button onClick={() => setShowDecline(v => !v)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '11px 14px', borderRadius: '10px', border: '1px solid #E05252', background: showDecline ? 'rgba(224,82,82,0.08)' : 'transparent', color: '#E05252', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>
                <X size={14} /> Decline
              </button>
            </div>
          )}
          {approveNote && (
            <p style={{ fontSize: '11px', fontWeight: 600, lineHeight: 1.45, padding: '9px 11px', borderRadius: '9px', background: approveNote.startsWith('✓') ? 'rgba(61,170,124,0.1)' : 'rgba(242,166,90,0.12)', color: approveNote.startsWith('✓') ? '#2E8B60' : '#C47A1A' }}>{approveNote}</p>
          )}
          {showDecline && (
            <div style={{ padding: '12px', background: 'rgba(224,82,82,0.05)', border: '1px solid rgba(224,82,82,0.25)', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <p style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#E05252' }}>Why isn&apos;t this a fit? (teaches this account)</p>
              <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                {DECLINE_CHIPS.map(c => (
                  <button key={c} onClick={() => setDeclineReason(r => r ? `${r}; ${c}` : c)}
                    style={{ padding: '4px 10px', borderRadius: '20px', border: '1px solid var(--border)', background: 'var(--surface)', fontSize: '10px', fontWeight: 700, cursor: 'pointer', color: 'var(--text-muted)' }}>
                    {c}
                  </button>
                ))}
              </div>
              <textarea value={declineReason} onChange={e => setDeclineReason(e.target.value)} rows={2}
                placeholder="Tap a reason above or write your own — this becomes a rule for this account…"
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '12px', fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--text)', resize: 'vertical', outline: 'none', boxSizing: 'border-box' }} />
              <button onClick={decline} disabled={declining || !declineReason.trim()}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '9px', borderRadius: '8px', border: 'none', background: '#E05252', color: '#fff', fontWeight: 800, fontSize: '12px', cursor: 'pointer', opacity: declining || !declineReason.trim() ? 0.6 : 1 }}>
                {declining ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Teaching the account…</> : <>Decline &amp; teach this account</>}
              </button>
            </div>
          )}
          {(isApproved || isScheduled) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {isApproved && (
                <p style={{ fontSize: '11px', color: '#C47A1A', background: 'rgba(242,166,90,0.1)', padding: '8px 10px', borderRadius: '8px', lineHeight: 1.5 }}>
                  Approved. Copy the post above, publish it on the platform yourself, then mark it posted below.
                </p>
              )}
              {/* Dec 9: changed your mind, or approved it by accident? Both stay one tap away. */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {isApproved && (
                  <button onClick={unapprove} disabled={unapproving}
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '9px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer', opacity: unapproving ? 0.6 : 1 }}>
                    {unapproving ? <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> : '↩'} Undo approval
                  </button>
                )}
                <button onClick={() => setShowDecline(v => !v)}
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '9px 12px', borderRadius: '10px', border: '1px solid #E05252', background: showDecline ? 'rgba(224,82,82,0.08)' : 'transparent', color: '#E05252', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                  <X size={13} /> Decline
                </button>
              </div>
              <button onClick={markPosted} disabled={marking}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: 'none', background: '#3DAA7C', color: '#fff', fontWeight: 800, fontSize: '13px', cursor: 'pointer', opacity: marking ? 0.7 : 1 }}>
                {marking ? <><RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> Archiving…</> : <>📤 I posted this — archive it</>}
              </button>
            </div>
          )}
          {/* Everything else, folded so the card stays about the post. */}
          <button onClick={() => setShowTools(v => !v)} style={{ alignSelf: 'flex-start', border: 'none', background: 'transparent', color: 'var(--text-subtle)', fontWeight: 800, fontSize: '11px', cursor: 'pointer', padding: '2px 0' }}>{showTools ? '▲ Fewer tools' : '▼ More tools'} (Canva, frame plan, footage ideas, pins, variations, move)</button>
          {showTools && (<>
          {/* ⬇ Canva Bulk Create export — on EVERY post: slide rows for carousels, one row for single posts */}
          {(() => {
            const slideLines = (post.onscreen_text ?? '').split('\n').map(l => l.replace(/^\s*Slide\s*\d+\s*[:.\-–]\s*/i, '').trim()).filter(Boolean)
            const isCarousel = slideLines.length >= 2
            const imgs = post.media_role === 'inspo' ? [] : (post.media_urls?.length ? post.media_urls : (post.media_url ? [post.media_url] : []))
              .filter(u => !/\.(mp4|mov|webm|m4v)(\?|$)/i.test(u))
            const exportCsv = async () => {
              const base = post.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40) || 'post'
              const esc = (v: string) => `"${(v ?? '').replace(/"/g, '""')}"`
              // Carousel → one row per slide (text + matching image if there is one).
              // Single post → one row with the post's fields, ready to map to a template.
              const csv = isCarousel
                ? ['slide,text,image_url', ...slideLines.map((l, idx) => `${idx + 1},${esc(l)},${esc(imgs[idx] ?? '')}`)].join('\n')
                : ['on_screen_text,caption,hashtags,image_url', [esc(post.onscreen_text ?? ''), esc(post.description ?? ''), esc(post.hashtags ?? ''), esc(imgs[0] ?? '')].join(',')].join('\n')
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
              a.download = `${base}-canva.csv`
              a.click()
              URL.revokeObjectURL(a.href)
              // Also pull down the generated image(s) as JPG so she has the art in hand
              for (let i = 0; i < imgs.length; i++) {
                try {
                  const blob = await (await fetch(imgs[i])).blob()
                  const link = document.createElement('a')
                  link.href = URL.createObjectURL(blob)
                  link.download = imgs.length > 1 ? `${base}-${i + 1}.jpg` : `${base}.jpg`
                  link.click()
                  URL.revokeObjectURL(link.href)
                } catch { /* skip an image that won't fetch */ }
              }
            }
            return (
              <button onClick={exportCsv} title="Download a Canva Bulk Create CSV (+ any generated images) for this post"
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--purple)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                ⬇ Export for Canva ({isCarousel ? `${slideLines.length} slides` : '1 row'}{imgs.length ? ` + ${imgs.length > 1 ? imgs.length + ' images' : 'image'}` : ''})
              </button>
            )
          })()}

          {/* 🎞 Frame plan: trend-aware, frame-by-frame production direction */}
          {post.frame_plan ? (
            <div style={{ background: 'rgba(76,201,240,0.06)', border: '1px solid rgba(76,201,240,0.3)', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#2B9CC4' }}>🎞 Frame plan — what it looks like, frame by frame</p>
                <button onClick={framePlan} disabled={framing} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)', fontSize: '10px', fontWeight: 700, textDecoration: 'underline' }}>{framing ? 'reframing…' : 'refresh'}</button>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{post.frame_plan}</p>
            </div>
          ) : (
            <button onClick={framePlan} disabled={framing}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', borderRadius: '10px', border: '1px solid rgba(76,201,240,0.5)', background: 'rgba(76,201,240,0.05)', color: '#2B9CC4', fontWeight: 700, fontSize: '12px', cursor: 'pointer', opacity: framing ? 0.7 : 1 }}>
              {framing ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Reading the trends…</> : <>🎞 Frame plan — trend-check what this should look like</>}
            </button>
          )}

          {/* 🎥 Suggested Footage — real capturable b-roll (faceless ≠ AI) */}
          <div style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div>
                <p style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text)' }}>🎥 Suggested Footage</p>
                <p style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>Real moments to film or find — not AI-generated.</p>
              </div>
              <button onClick={suggestFootage} disabled={footState === 'loading'}
                style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-raised)', color: 'var(--purple)', fontWeight: 700, fontSize: '11px', cursor: footState === 'loading' ? 'default' : 'pointer' }}>
                {footState === 'loading' ? <><RefreshCw size={11} style={{ animation: 'spin 1s linear infinite' }} /> Scouting…</> : footState === 'done' ? '↻ Again' : '🎬 Suggest footage'}
              </button>
            </div>
            {footErr && <p style={{ fontSize: '10px', color: '#E05252', marginTop: '6px' }}>⚠ {footErr}</p>}
            {footState === 'done' && (
              <div style={{ marginTop: '10px' }}>
                {footConcept && <p style={{ fontSize: '12px', fontStyle: 'italic', color: 'var(--text-muted)', marginBottom: '8px' }}>&ldquo;{footConcept}&rdquo;</p>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {shots.map((s, i) => {
                    const m = SHOT_META[s.type] ?? { icon: '🎥', label: s.type, color: 'var(--text-muted)' }
                    return (
                      <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg)' }}>
                        <span style={{ fontSize: '15px', flexShrink: 0 }}>{m.icon}</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)' }}>{s.shot}</span>
                            <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', background: `${m.color}18`, color: m.color, whiteSpace: 'nowrap' }}>{m.label}</span>
                          </div>
                          {s.why && <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.45 }}>{s.why}</p>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 📌 Pinterest pins — ready-to-post title · description · board · link */}
          <div style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div>
                <p style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text)' }}>📌 Pinterest pins</p>
                <p style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>Ready to post: title · description · board · link.</p>
              </div>
              <button onClick={makePins} disabled={pinState === 'loading'}
                style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-raised)', color: '#E60023', fontWeight: 700, fontSize: '11px', cursor: pinState === 'loading' ? 'default' : 'pointer' }}>
                {pinState === 'loading' ? <><RefreshCw size={11} style={{ animation: 'spin 1s linear infinite' }} /> Making…</> : pinState === 'done' ? '↻ Again' : '📌 Make pins'}
              </button>
            </div>
            {pinErr && <p style={{ fontSize: '10px', color: '#E05252', marginTop: '6px' }}>⚠ {pinErr}</p>}
            {pinState === 'done' && (
              <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {pins.map((p, i) => (
                  <div key={i} style={{ padding: '10px', borderRadius: '9px', background: 'var(--bg)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'flex-start' }}>
                      <p style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text)', lineHeight: 1.35 }}>{p.title}</p>
                      <button onClick={() => { navigator.clipboard.writeText([p.title, '', p.description, '', p.link].filter(Boolean).join('\n')); setPinCopied(i); setTimeout(() => setPinCopied(null), 1600) }}
                        title="Copy title + description + link" style={{ flexShrink: 0, border: 'none', background: 'transparent', cursor: 'pointer', color: pinCopied === i ? '#3DAA7C' : 'var(--text-subtle)', padding: '2px', display: 'flex' }}>
                        {pinCopied === i ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                      </button>
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{p.description}</p>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px', alignItems: 'center' }}>
                      {p.board && <span style={{ fontSize: '9px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px', background: '#E6002318', color: '#E60023', whiteSpace: 'nowrap' }}>📌 {p.board}</span>}
                      {p.link && <a href={p.link} target="_blank" rel="noreferrer" style={{ fontSize: '11px', color: 'var(--purple)', textDecoration: 'none', fontWeight: 700, wordBreak: 'break-all' }}>{p.link.replace(/^https?:\/\//, '')} ↗</a>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Spin variations */}
          <div style={{ position: 'relative' }}>
            <button onClick={() => setShowSpin(v => !v)} disabled={spinning}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', width: '100%', padding: '9px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
              {spinning ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Spinning variations…</> : <>✨ Spin variations of this post</>}
            </button>
            {showSpin && (
              <div style={{ marginTop: '6px', padding: '10px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>How many:</span>
                  {[3, 5, 10].map(n => (
                    <button key={n} onClick={() => setSpinCount(n)}
                      style={{ padding: '4px 12px', borderRadius: '8px', border: `2px solid ${spinCount === n ? accentColor : 'var(--border)'}`, background: spinCount === n ? `${accentColor}12` : 'transparent', fontSize: '12px', fontWeight: 800, cursor: 'pointer', color: spinCount === n ? accentColor : 'var(--text-muted)' }}>{n}</button>
                  ))}
                </div>
                <input value={spinCmd} onChange={e => setSpinCmd(e.target.value)}
                  placeholder='Optional command: "punchier hooks", "different pain points", "for cold audiences"…'
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '12px', fontFamily: 'inherit', background: 'var(--surface)', color: 'var(--text)', outline: 'none', boxSizing: 'border-box' }} />
                <button onClick={spinVariations} disabled={spinning}
                  style={{ padding: '9px', borderRadius: '9px', border: 'none', background: accentColor, color: '#fff', fontWeight: 800, fontSize: '12px', cursor: 'pointer' }}>
                  {spinning ? 'Spinning…' : `Generate ${spinCount} sibling posts`}
                </button>
              </div>
            )}
          </div>

          {/* Move / Duplicate to another account */}
          {accounts && accounts.length > 1 && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <button onClick={() => { setShowMove(v => !v); setShowDup(false) }} disabled={moving}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', width: '100%', padding: '9px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                  {moving ? <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <>↔ Move + rewrite</>}
                </button>
                {showMove && (
                  <div style={{ position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 5, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', boxShadow: '0 10px 30px rgba(0,0,0,0.2)', maxHeight: '220px', overflowY: 'auto', padding: '4px' }}>
                    <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-subtle)', padding: '6px 8px 4px' }}>Move (rewrite) to…</p>
                    {accounts.filter(a => a.id !== post.account_id).map(a => (
                      <button key={a.id} onClick={() => moveTo(a.id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 10px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: '12px', color: 'var(--text)' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')} onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                        <span style={{ fontSize: '14px' }}>{a.emoji}</span><span style={{ fontWeight: 700 }}>{a.handle}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ position: 'relative', flex: 1 }}>
                <button onClick={() => { setShowDup(v => !v); setShowMove(false) }} disabled={duping}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', width: '100%', padding: '9px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                  {duping ? <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <>⧉ Copy + rewrite</>}
                </button>
                {showDup && (
                  <div style={{ position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 5, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', boxShadow: '0 10px 30px rgba(0,0,0,0.2)', maxHeight: '220px', overflowY: 'auto', padding: '4px' }}>
                    <p style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-subtle)', padding: '6px 8px 4px' }}>Re-voiced copy for…</p>
                    {accounts.filter(a => a.id !== post.account_id).map(a => (
                      <button key={a.id} onClick={() => duplicateTo(a.id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 10px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: '12px', color: 'var(--text)' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')} onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                        <span style={{ fontSize: '14px' }}>{a.emoji}</span><span style={{ fontWeight: 700 }}>{a.handle}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 🔊 Mandi-clone voiceover for this card */}
          <CardVoicer post={post} onChanged={onChanged} />

          {/* 🖥️ Higgsfield Supercomputer: cinematic frame from the image prompt → lands back on this card */}
          <div>
            <button onClick={sendToSupercomputer} disabled={scState === 'starting' || scState === 'rendering' || !post.image_prompt}
              title={!post.image_prompt ? 'This post has no image prompt to render' : undefined}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: scState === 'rendering' ? 'rgba(90,79,207,0.08)' : 'var(--surface)', color: scState === 'rendering' ? '#5a4fcf' : 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: post.image_prompt ? 'pointer' : 'not-allowed', opacity: post.image_prompt ? 1 : 0.5 }}>
              {scState === 'starting' ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Sending to Supercomputer…</>
                : scState === 'rendering' ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Supercomputer is rendering… (attaches here automatically)</>
                : !post.image_prompt ? <>🖥️ Send to Supercomputer (needs an image prompt ↑)</>
                : <>🖥️ Send to Supercomputer</>}
            </button>
            {scState === 'error' && <p style={{ fontSize: '10px', color: '#E05252', marginTop: '4px' }}>⚠ {scErr} <button onClick={sendToSupercomputer} style={{ border: 'none', background: 'none', color: 'var(--link)', fontWeight: 700, cursor: 'pointer', fontSize: '10px', textDecoration: 'underline' }}>Retry</button></p>}
          </div>

          {/* 🎨 Canva Autofill — fill the brand template with this post's slides */}
          <div>
            <button onClick={post.canva_design_url ? undefined : sendToCanva} disabled={canvaState === 'working'}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: post.canva_design_url ? 'rgba(61,170,124,0.08)' : 'var(--surface)', color: post.canva_design_url ? '#2E8B60' : 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: canvaState === 'working' ? 'default' : 'pointer' }}>
              {canvaState === 'working' ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Filling Canva template…</>
                : post.canva_design_url ? <>✓ Canva design ready</>
                : <>🎨 Send to Canva template</>}
            </button>
            {post.canva_design_url && <a href={post.canva_design_url} target="_blank" rel="noreferrer" style={{ display: 'block', textAlign: 'center', fontSize: '11px', color: 'var(--purple)', fontWeight: 700, marginTop: '5px' }}>Open in Canva →</a>}
            {canvaState === 'error' && canvaMsg && <p style={{ fontSize: '10px', color: '#E05252', marginTop: '4px', lineHeight: 1.4 }}>⚠ {canvaMsg}</p>}
          </div>

          {/* ✍️ Write a spoken script for the avatar — turns this post into words to say to camera */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-subtle)' }}>Length:</span>
              {[10, 20, 30].map(sec => (
                <button key={sec} onClick={() => setScriptSecs(sec)}
                  style={{ fontSize: '11px', fontWeight: 700, padding: '4px 12px', borderRadius: '20px', cursor: 'pointer', border: `1px solid ${scriptSecs === sec ? '#5a4fcf' : 'var(--border)'}`, background: scriptSecs === sec ? 'rgba(90,79,207,0.1)' : 'var(--surface)', color: scriptSecs === sec ? '#5a4fcf' : 'var(--text-muted)' }}>
                  {sec}s
                </button>
              ))}
            </div>
            <button onClick={writeScript} disabled={writingScript}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '10px', borderRadius: '10px', border: '1px solid rgba(90,79,207,0.4)', background: 'rgba(90,79,207,0.05)', color: 'var(--link)', fontWeight: 700, fontSize: '12px', cursor: 'pointer', opacity: writingScript ? 0.7 : 1 }}>
              {writingScript ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Writing a {scriptSecs}s script…</> : <>✍️ {post.script ? `Rewrite the ${scriptSecs}s script` : `Write me a ${scriptSecs}s script`}</>}
            </button>
          </div>

          {/* 🎬 Avatar video: needs a script first, then HeyGen render → MP4 lands back on this card */}
          <div>
            <button onClick={makeVideo} disabled={videoState === 'starting' || videoState === 'rendering' || !post.script}
              title={!post.script ? 'Write a spoken script first' : undefined}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: videoState === 'rendering' ? 'rgba(90,79,207,0.08)' : 'var(--surface)', color: videoState === 'rendering' ? '#5a4fcf' : 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: post.script ? 'pointer' : 'not-allowed', opacity: post.script ? 1 : 0.5 }}>
              {videoState === 'starting' ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Launching render…</>
                : videoState === 'rendering' ? <><RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Avatar is filming… (2-6 min, video attaches here automatically)</>
                : !post.script ? <>🎬 Make avatar video (write a script first ↑)</>
                : <>🎬 Make avatar video from the script</>}
            </button>
            {videoState === 'error' && <p style={{ fontSize: '10px', color: '#E05252', marginTop: '4px' }}>⚠ {videoErr} <button onClick={makeVideo} style={{ border: 'none', background: 'none', color: 'var(--link)', fontWeight: 700, cursor: 'pointer', fontSize: '10px', textDecoration: 'underline' }}>Retry</button></p>}
          </div>

          </>)}
        </div>
      )}
    </div>
  )
}

// ── Main panel ────────────────────────────────────────────────────────────────
// Local calendar day, offset by n days, as 'YYYY-MM-DD' (matches calendar_items dates).
function localDay(n: number): string {
  const d = new Date(); d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function AccountsPanel() {
  const [filter, setFilter] = useState<AccountStatus | 'all'>('all')
  const [accounts, setAccounts] = useState<BrandAccount[]>([])
  const [audienceNames, setAudienceNames] = useState<Record<string, string>>({})
  const [content, setContent] = useState<ContentPiece[]>([])
  const [flipped, setFlipped] = useState<string | null>(null)
  const [focusMode, setFocusMode] = useState(true)   // one account at a time (default) vs full grid
  const [focusIdx, setFocusIdx] = useState(0)
  const acctSwipeRef = useRef<HTMLDivElement>(null)   // swipe between accounts (focus mode)
  const [reordering, setReordering] = useState(false)   // grid + up/down arrows to set custom scroll order
  // Dec 9: drag a card by its grip to reorder (pointer events, so finger and mouse both work).
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragOrder, setDragOrder] = useState<string[] | null>(null)
  const [approvingId, setApprovingId] = useState<number | null>(null)
  const [approveNotes, setApproveNotes] = useState<Record<number, string>>({})
  const [showArchive, setShowArchive] = useState(false)
  const [queueFilter, setQueueFilter] = useState('all')
  const [postSearch, setPostSearch] = useState('')   // keyword search within the open account
  // On a phone the filters fold away behind one button so the post gets the screen (Dec 4).
  const [controlsOpen, setControlsOpen] = useState(false)
  const [seriesPick, setSeriesPick] = useState('')   // Dec 4: show one series, in part order
  // How the account's posts are shown: swipe = one at a time (finger/trackpad),
  // list = stacked, grid = tiles. Plus a PURPOSE sorter (follower/conversion/trust).
  const [postView, setPostView] = useState<'swipe' | 'list' | 'grid'>('swipe')
  // Inside an account: order posts by due date (the calendar's day, else the scheduled time) or by
  // when they were made, and narrow to a window of days (11-30: "show posts by due date… or filter").
  const [postSort, setPostSort] = useState<'due' | 'newest' | 'oldest'>('due')
  const [dueFilter, setDueFilter] = useState<'any' | 'overdue' | 'week' | 'next' | 'none'>('any')
  const [planDates, setPlanDates] = useState<Record<number, string>>({})   // card id → 'YYYY-MM-DD[ HH:MM]' from the calendar
  const [purposeFilter, setPurposeFilter] = useState<'all' | Purpose>('all')
  useEffect(() => { try { const v = localStorage.getItem('rise-account-postview'); if (v === 'swipe' || v === 'list' || v === 'grid') setPostView(v) } catch { /* ok */ } }, [])
  const chooseView = (v: 'swipe' | 'list' | 'grid') => { setPostView(v); try { localStorage.setItem('rise-account-postview', v) } catch { /* ok */ } }
  // Series chips can be rolled up behind an arrow; remembered across visits.
  const [seriesOpen, setSeriesOpen] = useState(true)
  useEffect(() => { try { if (localStorage.getItem('rise-account-series-open') === '0') setSeriesOpen(false) } catch { /* ok */ } }, [])
  const toggleSeries = () => setSeriesOpen(o => { try { localStorage.setItem('rise-account-series-open', o ? '0' : '1') } catch { /* ok */ } return !o })
  const [editing, setEditing] = useState<Partial<BrandAccount> | null>(null)
  const [composeFor, setComposeFor] = useState<BrandAccount | null>(null)
  const [previewPost, setPreviewPost] = useState<ContentPiece | null>(null)
  // Bulk edit
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<{ status: string; priority: string; color: string }>({ status: '', priority: '', color: '' })
  const [bulkSaving, setBulkSaving] = useState(false)

  const toggleSelect = (id: string) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  const applyBulk = async () => {
    if (selected.size === 0) return
    setBulkSaving(true)
    try {
      const updates: Partial<BrandAccount> = {}
      if (bulk.status) updates.status = bulk.status as BrandAccount['status']
      if (bulk.priority) updates.priority = bulk.priority as BrandAccount['priority']
      if (bulk.color) updates.color = bulk.color
      if (!Object.keys(updates).length) return
      for (const id of selected) {
        await fetch('/api/accounts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...updates }) })
      }
      const fresh = await fetch('/api/accounts').then(r => r.json())
      setAccounts(fresh)
      setSelected(new Set())
      setSelectMode(false)
      setBulk({ status: '', priority: '', color: '' })
    } finally {
      setBulkSaving(false)
    }
  }

  const handleAccountSaved = (saved: BrandAccount) => {
    setAccounts(prev => prev.find(a => a.id === saved.id) ? prev.map(a => a.id === saved.id ? saved : a) : [...prev, saved])
    setEditing(null)
  }

  const handleAccountDeleted = async (id: string) => {
    await fetch(`/api/accounts?id=${id}`, { method: 'DELETE' })
    setAccounts(prev => prev.filter(a => a.id !== id))
    setEditing(null)
  }

  const loadContent = useCallback(() => {
    // Fetch everything including held/archived so account stats are complete
    Promise.all([
      fetch('/api/content').then(r => r.json()),
      fetch('/api/content?status=held').then(r => r.json()),
      fetch('/api/content?status=archived').then(r => r.json()),
    ]).then(([main, held, arch]: ContentPiece[][]) => {
      const seen = new Set<number>()
      const all = [...main, ...held, ...arch].filter(c => !seen.has(c.id) && seen.add(c.id))
      setContent(all)
    }).catch(() => {})
    // Due dates live on the calendar: read from a month back to two months ahead.
    const from = localDay(-30)
    fetch(`/api/plan?from=${from}&to=${localDay(62)}`).then(r => r.json()).then((d: { calendar?: { content_id: number; date: string; time?: string | null }[] }) => {
      const m: Record<number, string> = {}
      for (const i of d?.calendar ?? []) { const v = i.time ? `${i.date} ${i.time}` : i.date; if (!m[i.content_id] || v < m[i.content_id]) m[i.content_id] = v }
      setPlanDates(m)
    }).catch(() => {})
  }, [])

  // A post's due date: its calendar day, else the earliest platform schedule, else the card's schedule.
  const dueOf = (p: ContentPiece): string | null => {
    if (planDates[p.id]) return planDates[p.id]
    const ps = (p.platform_posts ?? []).map(x => x.scheduled_at).filter((x): x is string => !!x).sort()[0]
    const v = ps || p.scheduled_at || null
    return v ? v.replace('T', ' ').slice(0, 16) : null
  }

  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ id?: number; search?: string; account: string; bucket?: string }>).detail
      if (!d?.account) return
      try { localStorage.removeItem('station-flip-account'); localStorage.removeItem('station-flip-search'); localStorage.removeItem('station-flip-bucket') } catch { /* ok */ }
      setFlipped(d.account); setShowArchive(false); setQueueFilter((d.bucket ?? 'all') as typeof queueFilter); setPurposeFilter('all'); setPostSearch(d.search || (d.id ? `#${d.id}` : '')); setSeriesPick(''); setDueFilter('any')
      // Dec 8: this tab stays mounted in the background, so its list can predate the card she
      // tapped (made or moved since). Fetch fresh, or the account opens on "no posts match #1399".
      fetch('/api/accounts').then(r => r.json()).then(setAccounts).catch(() => {})
      loadContent()
    }
    window.addEventListener(OPEN_IN_ACCOUNT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_IN_ACCOUNT_EVENT, onOpen)
  }, [loadContent])

  useEffect(() => {
    // Arrived via a "Publish now" link? Open flipped to that account's queue
    const handoff = localStorage.getItem('station-flip-account')
    if (handoff !== null) {
      localStorage.removeItem('station-flip-account')
      const bucket = localStorage.getItem('station-flip-bucket')   // Dec 4: from Approve → its To review list
      localStorage.removeItem('station-flip-bucket')
      if (handoff) { setFlipped(handoff); setQueueFilter((bucket || 'all') as typeof queueFilter) }
    }
    // Arrived from a card's number in Content Day? Show just that card.
    const want = localStorage.getItem('station-flip-search')
    if (want !== null) { localStorage.removeItem('station-flip-search'); setPostSearch(want) }
    fetch('/api/accounts').then(r => r.json()).then(setAccounts).catch(() => {})
    fetch('/api/audiences').then(r => r.json()).then((list: { id: string; name: string; emoji: string }[]) => {
      const map: Record<string, string> = {}
      for (const a of (Array.isArray(list) ? list : [])) map[a.id] = `${a.emoji} ${a.name}`
      setAudienceNames(map)
    }).catch(() => {})
    loadContent()
  }, [loadContent])
  useDataChanged(loadContent)

  // Approve = mark it approved. Nothing is pushed anywhere; she posts it herself
  // and taps Posted (GoHighLevel publishing was removed).
  const approve = async (post: ContentPiece) => {
    setApprovingId(post.id)
    try {
      const res = await fetch('/api/content', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id, status: 'approved' }),
      }).catch(() => null)
      const msg = res?.ok
        ? '✓ Approved. It’s on Content Day now: film, upload, then Scheduled or Posted.'
        : `⚠ Couldn't save the approval${res ? ` (error ${res.status})` : ' (network error)'}. Try again.`
      setApproveNotes(n => ({ ...n, [post.id]: msg }))
      loadContent()
    } finally {
      setApprovingId(null)
    }
  }

  const postsFor = (acctId: string) => content.filter(c => c.account_id === acctId)

  const baseSorted = [...accounts]
    .filter(a => filter === 'all' || a.status === filter)
    // Mandi's custom order first (sort_order), then priority as the fallback.
    .sort((a, b) => (a.sort_order ?? 9999) - (b.sort_order ?? 9999) || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
  // While a card is being dragged, show the live order.
  const sorted = dragOrder
    ? [...baseSorted].sort((a, b) => dragOrder.indexOf(a.id) - dragOrder.indexOf(b.id))
    : baseSorted

  // Save an order: only the accounts whose position changed get PATCHed.
  const persistOrder = async (cur: BrandAccount[]) => {
    const changed = cur.map((a, idx) => ({ a, idx })).filter(({ a, idx }) => a.sort_order !== idx)
    setAccounts(prev => prev.map(a => { const k = cur.findIndex(o => o.id === a.id); return k >= 0 ? { ...a, sort_order: k } : a }))
    await Promise.all(changed.map(({ a, idx }) => fetch('/api/accounts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id, sort_order: idx }) }))).catch(() => {})
  }

  const dragStart = (e: React.PointerEvent, acctId: string) => {
    e.preventDefault(); e.stopPropagation()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
    setDragId(acctId); setDragOrder(baseSorted.map(a => a.id))
  }
  const dragMove = (e: React.PointerEvent) => {
    if (!dragId) return
    if (e.clientY < 70) window.scrollBy(0, -14)
    else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14)
    const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-acct-id]') as HTMLElement | null
    const overId = over?.dataset.acctId
    if (!overId || overId === dragId) return
    setDragOrder(prev => {
      if (!prev) return prev
      const from = prev.indexOf(dragId), to = prev.indexOf(overId)
      if (from < 0 || to < 0) return prev
      const next = [...prev]; next.splice(from, 1); next.splice(to, 0, dragId)
      return next
    })
  }
  const dragEnd = () => {
    if (!dragId) return
    const final = sorted
    setDragId(null); setDragOrder(null)
    persistOrder(final)
  }

  // Reorder: swap an account with its neighbor and persist the new order (only the
  // accounts whose position changed get PATCHed).
  const moveAcct = async (acctId: string, dir: -1 | 1) => {
    const cur = [...sorted]
    const i = cur.findIndex(a => a.id === acctId); const j = i + dir
    if (i < 0 || j < 0 || j >= cur.length) return
    ;[cur[i], cur[j]] = [cur[j], cur[i]]
    await persistOrder(cur)
  }

  const counts = {
    all: accounts.length,
    active: accounts.filter(a => a.status === 'active').length,
    restricted: accounts.filter(a => a.status === 'restricted').length,
    planned: accounts.filter(a => a.status === 'planned').length,
    paused: accounts.filter(a => a.status === 'paused').length,
  }

  return (
    <div className="space-y-4">
      {editing && (
        <AccountEditorModal account={editing} onSave={handleAccountSaved} onDelete={editing.id ? handleAccountDeleted : undefined} onClose={() => setEditing(null)} />
      )}

      {composeFor && composeFor.id && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '40px 16px' }}>
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(28,31,59,0.5)', backdropFilter: 'blur(4px)' }} onClick={() => setComposeFor(null)} />
          <div style={{ position: 'relative', width: '100%', maxWidth: '640px', zIndex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
              <button onClick={() => setComposeFor(null)} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', borderRadius: '8px', border: 'none', background: 'var(--surface)', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '12px', fontWeight: 700 }}><X size={13} /> Close</button>
            </div>
            <InstantCompose lockedAccount={{ id: composeFor.id, handle: composeFor.handle, emoji: composeFor.emoji, color: composeFor.color }} />
          </div>
        </div>
      )}

      {/* ── FLIP SIDE: layered overlay wearing the platform's colors ── */}
      {(() => {
        const acct = accounts.find(a => a.id === flipped)
        if (!acct) return null
        const theme = themeFor(acct.platform)
        const posts = postsFor(acct.id)
        const queued = posts.filter(p => ['idea', 'in_progress', 'ready', 'held'].includes(p.status))
        // Dec 10: the stages she works by. Approved (or scheduled) splits on whether it's complete:
        // waiting for footage, or complete (footage + caption) and waiting to post. Long-form text
        // accounts (Medium, Substack, email) need no footage, only the writing.
        const textOnly = /medium|substack|email|newsletter/i.test(acct.platform ?? '')
        const complete = (p: ContentPiece) => (textOnly || !!(p.media_url || p.media_urls?.length)) && !!((p.description ?? '').trim() || (p.platform_posts ?? []).some(x => x.caption.trim()))
        const approved = posts.filter(p => p.status === 'approved')
        const scheduled = posts.filter(p => p.status === 'scheduled')
        const waitingContent = [...approved, ...scheduled].filter(p => !complete(p))
        const readyToPost = [...approved, ...scheduled].filter(complete)
        const posted = posts.filter(p => p.status === 'published' || p.status === 'archived')
        const needsAnswers = queued.filter(p => (p.open_questions?.length ?? 0) > 0)
        const reviewable = queued.filter(p => !(p.open_questions?.length ?? 0))
        const buckets = [
          { key: 'all', label: 'All active', count: queued.length + approved.length + scheduled.length, posts: [...needsAnswers, ...reviewable, ...approved, ...scheduled] },
          { key: 'answers', label: '❓ Needs answers', count: needsAnswers.length, posts: needsAnswers },
          { key: 'review', label: 'Needs approval', count: reviewable.length, posts: reviewable },
          { key: 'approved', label: 'Approved · waiting for footage', count: waitingContent.length, posts: waitingContent },
          { key: 'ready', label: 'Complete · waiting to post', count: readyToPost.length, posts: readyToPost },
        ]
        const active = buckets.find(b => b.key === queueFilter) ?? buckets[0]
        const shownAll = showArchive ? posted : active.posts
        // Purpose counts across the current bucket, then filter to the chosen purpose.
        const purposeCounts = shownAll.reduce((m, p) => { const k = postPurpose(p); m[k] = (m[k] ?? 0) + 1; return m }, {} as Record<Purpose, number>)
        // Keyword search spans EVERY post in this account (all buckets + archive), so she
        // can find any piece — it overrides the bucket/purpose filters while typing.
        const q = postSearch.trim().toLowerCase()
        const terms = q.split(/\s+/).filter(Boolean)
        // "#123" or "123" alone finds that card by its number (Content Day shows it on every card).
        const idOnly = terms.length === 1 && /^#?\d+$/.test(terms[0]) ? Number(terms[0].replace('#', '')) : null
        // "#12 #15" finds exactly those cards (the Trends tab opens a hook's posts this way).
        const idList = terms.length > 1 && terms.every(t => /^#\d+$/.test(t)) ? terms.map(t => Number(t.slice(1))) : null
        const matchSearch = (p: ContentPiece) => {
          if (idList) return idList.includes(p.id)
          if (idOnly !== null) return p.id === idOnly
          const blob = `${p.title} ${p.description} ${p.script ?? ''} ${p.onscreen_text ?? ''} ${p.hashtags ?? ''} ${p.notes ?? ''} ${(p.tags ?? []).join(' ')}`.toLowerCase()
          return terms.every(t => blob.includes(t))
        }
        const today = localDay(0), wk = localDay(7), wk2 = localDay(14)
        const inWindow = (p: ContentPiece) => {
          if (dueFilter === 'any') return true
          const d = dueOf(p)?.slice(0, 10) ?? null
          if (dueFilter === 'none') return !d
          if (!d) return false
          if (dueFilter === 'overdue') return d < today
          if (dueFilter === 'week') return d >= today && d < wk
          return d >= wk && d < wk2
        }
        const made = (p: ContentPiece) => p.created_at ?? ''
        const order = (a: ContentPiece, b: ContentPiece) => {
          if (postSort === 'newest') return made(b).localeCompare(made(a))
          if (postSort === 'oldest') return made(a).localeCompare(made(b))
          const da = dueOf(a), dbb = dueOf(b)   // soonest due first; undated last, newest of those first
          if (da && dbb) return da.localeCompare(dbb)
          if (da || dbb) return da ? -1 : 1
          return made(b).localeCompare(made(a))
        }
        const seriesHere = Object.entries(posts.reduce((m, p) => { if (p.series?.name) m[p.series.name] = (m[p.series.name] ?? 0) + 1; return m }, {} as Record<string, number>)).sort((a, b) => a[0].localeCompare(b[0]))
        const shown = seriesPick && !terms.length
          ? posts.filter(p => p.series?.name === seriesPick).sort((a, b) => (a.series?.part ?? 999) - (b.series?.part ?? 999))
          : (terms.length
          ? posts.filter(matchSearch)
          : (purposeFilter === 'all' ? shownAll : shownAll.filter(p => postPurpose(p) === purposeFilter)).filter(inWindow)
        ).sort(order)
        const dueLabel = (p: ContentPiece) => {
          const d = dueOf(p); if (!d) return 'No due date'
          const [day, time] = d.split(' ')
          const dt = new Date(`${day}T12:00:00`)
          const t = time ? ` · ${new Date(`${day}T${time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''
          return `${day < today && !['published', 'archived'].includes(p.status) ? 'Overdue · ' : 'Due '}${dt.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}${t}`
        }
        const DueTag = ({ p }: { p: ContentPiece }) => <p style={{ fontSize: '10.5px', fontWeight: 800, color: dueLabel(p).startsWith('Overdue') ? '#E05252' : dueOf(p) ? theme.color : 'var(--text-subtle)', margin: '0 0 5px', letterSpacing: '0.02em' }}>📅 {dueLabel(p)}</p>
        const close = () => { setFlipped(null); setShowArchive(false); setQueueFilter('all'); setPurposeFilter('all'); setPostSearch(''); setDueFilter('any'); setSeriesPick(''); setControlsOpen(false) }
        const filtersOn = queueFilter !== 'all' || showArchive || purposeFilter !== 'all' || dueFilter !== 'any' || !!seriesPick || !!postSearch.trim()
        return (
          <div className="acct-modal-wrap" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(28,31,59,0.55)', backdropFilter: 'blur(5px)' }} onClick={close} />
            <div className="acct-modal" style={{ position: 'relative', width: '100%', maxWidth: '880px', maxHeight: '90vh', minWidth: 0, display: 'flex', flexDirection: 'column', borderRadius: '20px', background: 'var(--surface)', boxShadow: '0 30px 80px rgba(0,0,0,0.45)', overflow: 'hidden' }}>
              {/* Platform-branded header */}
              <div className="acct-head" style={{ background: theme.gradient, padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <div style={{ width: '38px', height: '38px', borderRadius: '12px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', flexShrink: 0 }}>{acct.emoji}</div>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: '16px', fontWeight: 900, color: theme.fg }}>{acct.handle}</p>
                    <p className="acct-head-sub" style={{ fontSize: '11px', color: theme.fg, opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{acct.platform} · {acct.mission || acct.topic}</p>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  <button onClick={() => setEditing(acct)} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '7px 12px', borderRadius: '9px', border: 'none', background: 'rgba(255,255,255,0.2)', cursor: 'pointer', fontSize: '11px', fontWeight: 700, color: theme.fg }}>
                    <Pencil size={11} /><span className="acct-head-lbl"> Edit</span>
                  </button>
                  <a href={profileUrl(acct)} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '7px 12px', borderRadius: '9px', background: 'rgba(255,255,255,0.2)', fontSize: '11px', fontWeight: 700, color: theme.fg, textDecoration: 'none' }}>
                    <ExternalLink size={11} /><span className="acct-head-lbl"> Open</span>
                  </a>
                  <button className="acct-filters-btn" onClick={() => setControlsOpen(o => !o)} aria-expanded={controlsOpen} title="Filters, search & view"
                    style={{ alignItems: 'center', gap: '4px', padding: '7px 12px', borderRadius: '9px', border: 'none', background: controlsOpen || filtersOn ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.2)', cursor: 'pointer', fontSize: '11px', fontWeight: 700, color: theme.fg, fontFamily: 'inherit' }}>
                    <SlidersHorizontal size={12} /> {filtersOn ? 'Filtered' : 'Filters'}
                  </button>
                  <button onClick={close} style={{ width: '30px', height: '30px', borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.25)', cursor: 'pointer', color: theme.fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <X size={15} />
                  </button>
                </div>
              </div>

              <div className={`acct-controls${controlsOpen ? ' open' : ''}`}>
              {/* Queue filter chips */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                {buckets.filter(b => b.key !== 'answers' || b.count > 0).map(b => (
                  <button key={b.key} onClick={() => { setQueueFilter(b.key); setShowArchive(false) }}
                    style={{ padding: '5px 11px', borderRadius: '20px', border: `2px solid ${!showArchive && queueFilter === b.key ? theme.color : 'var(--border)'}`, background: !showArchive && queueFilter === b.key ? `${theme.color}12` : 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: !showArchive && queueFilter === b.key ? theme.color : 'var(--text-muted)', fontFamily: 'inherit' }}>
                    {b.label} · {b.count}
                  </button>
                ))}
                {posted.length > 0 && (
                  <button onClick={() => setShowArchive(v => !v)}
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '5px 11px', borderRadius: '20px', border: `2px solid ${showArchive ? '#3DAA7C' : 'var(--border)'}`, background: showArchive ? 'rgba(61,170,124,0.1)' : 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: showArchive ? '#3DAA7C' : 'var(--text-subtle)', fontFamily: 'inherit', marginLeft: 'auto' }}>
                    <Archive size={11} /> Archive · {posted.length}
                  </button>
                )}
              </div>

              {/* Keyword search — spans every post in this account (all buckets + archive) */}
              <div style={{ padding: '8px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', border: `1px solid ${postSearch.trim() ? theme.color : 'var(--border)'}`, borderRadius: '10px', padding: '7px 11px', background: 'var(--surface-raised, var(--bg))' }}>
                  <Search size={14} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                  <input value={postSearch} onChange={e => setPostSearch(e.target.value)} placeholder={`Search ${acct.handle} by keyword or card number (#123)…`}
                    style={{ flex: 1, border: 'none', background: 'transparent', color: 'var(--text)', fontSize: '13px', outline: 'none', fontFamily: 'inherit', minWidth: 0 }} />
                  {postSearch.trim() && <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>{shown.length} found</span>}
                  {postSearch && <button onClick={() => setPostSearch('')} title="Clear" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)', display: 'flex', flexShrink: 0, padding: 0 }}><X size={14} /></button>}
                </div>
                {seriesHere.length > 0 && (
                  <div role="group" aria-label="Series" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '7px' }}>
                    <button onClick={toggleSeries} aria-expanded={seriesOpen} title={seriesOpen ? 'Roll up series' : 'Show series'}
                      style={{ display: 'flex', alignItems: 'center', gap: '3px', padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-subtle)' }}>
                      {seriesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Series{!seriesOpen && ` (${seriesHere.length})`}
                    </button>
                    {seriesHere.filter(([name]) => seriesOpen || seriesPick === name).map(([name, n]) => {
                      const on = seriesPick === name
                      return <button key={name} onClick={() => { setSeriesPick(on ? '' : name); setPostSearch('') }} aria-pressed={on}
                        style={{ padding: '4px 10px', borderRadius: '999px', border: `1px solid ${on ? theme.color : 'var(--border)'}`, background: on ? `${theme.color}18` : 'transparent', color: on ? theme.color : 'var(--text-muted)', fontSize: '11px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{name} ({n})</button>
                    })}
                  </div>
                )}
              </div>

              {/* View toggle (swipe / list / grid) + PURPOSE sorter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 16px', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                <div style={{ display: 'flex', gap: '2px', padding: '2px', borderRadius: '10px', background: 'var(--surface-raised, var(--bg))', border: '1px solid var(--border)' }}>
                  {([['swipe', GalleryHorizontal, 'Swipe'], ['list', Rows3, 'List'], ['grid', LayoutGrid, 'Grid']] as const).map(([v, Icon, label]) => (
                    <button key={v} onClick={() => chooseView(v)} title={`${label} view`}
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 10px', borderRadius: '8px', border: 'none', background: postView === v ? theme.color : 'transparent', color: postView === v ? '#fff' : 'var(--text-muted)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
                      <Icon size={13} /> {label}
                    </button>
                  ))}
                </div>
                <select value={postSort} onChange={e => setPostSort(e.target.value as typeof postSort)} title="Order the posts"
                  style={{ padding: '5px 8px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: '11px', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
                  <option value="due">Due soonest</option>
                  <option value="newest">Newest made</option>
                  <option value="oldest">Oldest made</option>
                </select>
                <select value={dueFilter} onChange={e => setDueFilter(e.target.value as typeof dueFilter)} title="Only posts due in this window"
                  style={{ padding: '5px 8px', borderRadius: '9px', border: `1px solid ${dueFilter !== 'any' ? theme.color : 'var(--border)'}`, background: dueFilter !== 'any' ? `${theme.color}12` : 'var(--surface)', color: dueFilter !== 'any' ? theme.color : 'var(--text)', fontSize: '11px', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
                  <option value="any">Any day</option>
                  <option value="overdue">Overdue</option>
                  <option value="week">Due next 7 days</option>
                  <option value="next">Due 8–14 days out</option>
                  <option value="none">No due date</option>
                </select>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginLeft: 'auto' }}>
                  {(['all', 'follower', 'engage', 'trust', 'conversion'] as const).map(pk => {
                    const on = purposeFilter === pk
                    const meta = pk === 'all' ? { label: 'All', emoji: '', color: theme.color, bg: `${theme.color}12` } : PURPOSE_META[pk]
                    const count = pk === 'all' ? shownAll.length : (purposeCounts[pk] ?? 0)
                    if (pk !== 'all' && count === 0) return null
                    return (
                      <button key={pk} onClick={() => setPurposeFilter(pk)} title={pk === 'all' ? 'All purposes' : `${meta.label}-purpose posts`}
                        style={{ padding: '5px 11px', borderRadius: '20px', border: `2px solid ${on ? meta.color : 'var(--border)'}`, background: on ? meta.bg : 'transparent', fontSize: '11px', fontWeight: 700, cursor: 'pointer', color: on ? meta.color : 'var(--text-muted)', fontFamily: 'inherit' }}>
                        {'emoji' in meta && meta.emoji ? `${meta.emoji} ` : ''}{meta.label} · {count}
                      </button>
                    )
                  })}
                </div>
              </div>

              </div>

              {/* Avatar video + voice-clone tools: avatars are retired (real video only), so they stay off the queue. Code kept. */}
              {isLongformAccount(acct) && <LongformWriteBar accountId={acct.id} accentColor={theme.color} posts={posts} onDone={loadContent} />}
              {acct.id === 'aimompodcast' && <PodcastAudioDrop accountId={acct.id} accentColor={theme.color} onDone={loadContent} />}

              {false && reviewable.length > 0 && (
                <div style={{ padding: '8px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                  <VoiceAllButton posts={reviewable} accentColor={theme.color} onDone={loadContent} />
                </div>
              )}

              {/* Empty state */}
              {shown.length === 0 && (
                <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
                  <p style={{ fontSize: '12px', textAlign: 'center', padding: '40px 0', color: 'var(--text-subtle)' }}>
                    {terms.length ? <>No posts in <strong>{acct.handle}</strong> match &ldquo;{postSearch.trim()}&rdquo;.</>
                      : purposeFilter !== 'all' ? <>No {PURPOSE_META[purposeFilter as Purpose].label.toLowerCase()}-purpose posts here — tap <strong>All</strong> to see the rest.</>
                      : showArchive ? 'Nothing posted yet.' : <>Nothing here yet. Generate content and pick <strong>{acct.handle}</strong> as the account — or drop an idea in Quick Capture.</>}
                  </p>
                </div>
              )}

              {/* SWIPE — one post at a time; swipe with your finger/trackpad, or ‹ › */}
              {shown.length > 0 && postView === 'swipe' && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '7px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                    <button onClick={() => { const el = document.getElementById('acct-swipe-scroll'); el?.scrollBy({ left: -el.clientWidth, behavior: 'smooth' }) }}
                      style={{ display: 'flex', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: '8px', padding: '5px', cursor: 'pointer', color: 'var(--text-muted)' }}><ChevronLeft size={16} /></button>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-subtle)', fontFamily: 'ui-monospace, Menlo, monospace' }}>swipe · {shown.length} {shown.length === 1 ? 'post' : 'posts'}</span>
                    <button onClick={() => { const el = document.getElementById('acct-swipe-scroll'); el?.scrollBy({ left: el.clientWidth, behavior: 'smooth' }) }}
                      style={{ display: 'flex', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: '8px', padding: '5px', cursor: 'pointer', color: 'var(--text-muted)' }}><ChevronRight size={16} /></button>
                  </div>
                  <div id="acct-swipe-scroll" style={{ flex: 1, display: 'flex', overflowX: 'auto', overflowY: 'hidden', scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch' }}>
                    {shown.map(p => (
                      <div key={p.id} id={`swipecard-${p.id}`} style={{ flex: '0 0 100%', width: '100%', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere', scrollSnapAlign: 'center', overflowY: 'auto', padding: '14px 16px' }}>
                        <DueTag p={p} />
                        <PostCard key={`${p.id}:${idOnly === p.id}`} post={p} accentColor={theme.color} onApprove={approve} approving={approvingId === p.id} approveNote={approveNotes[p.id]} onChanged={loadContent} onPreview={setPreviewPost} accounts={accounts} defaultOpen={idOnly === p.id} due={dueOf(p)} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* LIST — stacked */}
              {shown.length > 0 && (postView === 'list' || (postView === 'grid' && idOnly !== null)) && (
                <div className="acct-scroll" style={{ padding: '14px 16px', overflowY: 'auto', flex: 1 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {shown.map(p => (
                      <div key={p.id}><DueTag p={p} /><PostCard key={`${p.id}:${idOnly === p.id}`} post={p} accentColor={theme.color} onApprove={approve} approving={approvingId === p.id} approveNote={approveNotes[p.id]} onChanged={loadContent} onPreview={setPreviewPost} accounts={accounts} defaultOpen={idOnly === p.id} due={dueOf(p)} /></div>
                    ))}
                  </div>
                </div>
              )}

              {/* GRID — tiles at a glance; tap one to swipe to it */}
              {shown.length > 0 && postView === 'grid' && idOnly === null && (
                <div className="acct-scroll" style={{ padding: '14px 16px', overflowY: 'auto', flex: 1 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '10px' }}>
                    {shown.map(p => {
                      const thumb = p.media_urls?.[0] || p.media_url || ''
                      const isVid = /\.(mp4|mov|webm)/i.test(thumb)
                      const pm = PURPOSE_META[postPurpose(p)]
                      return (
                        <button key={p.id} onClick={() => { chooseView('swipe'); setTimeout(() => document.getElementById(`swipecard-${p.id}`)?.scrollIntoView({ inline: 'center', block: 'nearest' }), 60) }}
                          style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', padding: 0, borderRadius: '11px', overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--surface)', cursor: 'pointer' }}>
                          <div style={{ aspectRatio: '1 / 1', background: thumb ? '#000' : `linear-gradient(135deg, ${theme.color}22, ${theme.color}08)`, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                            {thumb ? (isVid ? <video src={thumb} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />)
                              : <span style={{ fontSize: '22px', opacity: 0.5 }}>{p.type === 'video' || p.type === 'podcast' ? '🎬' : '🎨'}</span>}
                            <span style={{ position: 'absolute', top: '6px', left: '6px', fontSize: '9px', fontWeight: 800, padding: '2px 7px', borderRadius: '20px', background: pm.bg, color: pm.color, backdropFilter: 'blur(4px)' }}>{pm.emoji}</span>
                          </div>
                          <div style={{ padding: '8px 9px' }}>
                            <p style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.title}</p>
                            <p style={{ fontSize: '9.5px', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em', marginTop: '3px' }}>{p.status}</p>
                            <p style={{ fontSize: '9.5px', fontWeight: 700, color: dueLabel(p).startsWith('Overdue') ? '#E05252' : 'var(--text-subtle)', marginTop: '2px' }}>{dueLabel(p)}</p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* Platform preview modal */}
      {previewPost && (() => {
        const acct = accounts.find(a => a.id === previewPost.account_id) ?? accounts.find(a => a.id === flipped)
        return acct ? <PlatformPreviewModal post={previewPost} account={acct} onClose={() => setPreviewPost(null)} /> : null
      })()}
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h1 className="font-display" style={{ fontSize: '30px', fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.1, background: 'linear-gradient(115deg, var(--purple), var(--hot-pink))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>Your Accounts</h1>
          <p className="mt-1" style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
            One woman, many rooms. Tap a card to flip it and work its queue.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setSelectMode(m => !m); setSelected(new Set()) }}
            className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-2 rounded-lg"
            style={{ background: selectMode ? 'var(--purple)' : 'var(--surface)', color: selectMode ? '#fff' : 'var(--text-muted)', border: '1px solid var(--border)', cursor: 'pointer' }}>
            <CheckSquare size={12} /> {selectMode ? 'Done selecting' : 'Bulk Edit'}
          </button>
          <button onClick={() => setEditing({ ...BLANK_ACCOUNT })}
            className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-2 rounded-lg"
            style={{ background: 'var(--cosmic-midnight)', color: 'var(--soft-light)', border: 'none', cursor: 'pointer' }}>
            <Plus size={12} /> Add Account
          </button>
        </div>
      </div>

      {/* Bulk edit bar */}
      {selectMode && (
        <div className="rounded-xl border p-3 flex items-center gap-3 flex-wrap" style={{ background: 'var(--surface)', borderColor: 'var(--purple)', borderWidth: '2px' }}>
          <span className="text-[12px] font-bold" style={{ color: 'var(--purple)' }}>
            {selected.size} selected — click cards to add/remove
          </span>
          <select value={bulk.status} onChange={e => setBulk(b => ({ ...b, status: e.target.value }))}
            style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '12px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', cursor: 'pointer' }}>
            <option value="">Status: keep as-is</option>
            {['active', 'restricted', 'planned', 'paused'].map(s => <option key={s} value={s}>Status → {s}</option>)}
          </select>
          <select value={bulk.priority} onChange={e => setBulk(b => ({ ...b, priority: e.target.value }))}
            style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '12px', fontFamily: 'inherit', background: 'var(--bg)', color: 'var(--text)', cursor: 'pointer' }}>
            <option value="">Priority: keep as-is</option>
            {['high', 'medium', 'low'].map(s => <option key={s} value={s}>Priority → {s}</option>)}
          </select>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Color:</span>
            <input type="color" value={bulk.color || '#E8448A'} onChange={e => setBulk(b => ({ ...b, color: e.target.value }))}
              style={{ width: '30px', height: '30px', borderRadius: '6px', border: '1px solid var(--border)', cursor: 'pointer', padding: '2px' }} />
            {bulk.color && <button onClick={() => setBulk(b => ({ ...b, color: '' }))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)', fontSize: '10px' }}>keep as-is ✕</button>}
          </div>
          <button onClick={applyBulk} disabled={bulkSaving || selected.size === 0 || (!bulk.status && !bulk.priority && !bulk.color)}
            className="ml-auto flex items-center gap-1.5 text-[12px] font-extrabold px-4 py-2 rounded-lg"
            style={{ background: 'var(--purple)', color: '#fff', border: 'none', cursor: 'pointer', opacity: bulkSaving || selected.size === 0 || (!bulk.status && !bulk.priority && !bulk.color) ? 0.5 : 1 }}>
            {bulkSaving ? <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={12} />}
            Apply to {selected.size}
          </button>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {(['all', 'active', 'restricted', 'planned', 'paused'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className="text-[11px] px-3 py-1.5 rounded-full font-medium capitalize transition-all"
            style={filter === f
              ? { background: 'var(--cosmic-midnight)', color: 'var(--soft-light)' }
              : { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }
            }>
            {f === 'all' ? 'All' : f} · {counts[f]}
          </button>
        ))}
      </div>

      {/* One-at-a-time pager (default) vs full grid */}
      {sorted.length > 0 && (() => {
        const idx = Math.min(focusIdx, sorted.length - 1)
        const cur = sorted[idx]
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {reordering ? (
              <>
                <span style={{ flex: 1, fontSize: '12px', fontWeight: 700, color: 'var(--purple)' }}>↕ Set your order — drag a card by its ⠿ grip, or use ↑ ↓</span>
                <button onClick={() => setReordering(false)} className="rise-tactile"
                  style={{ padding: '8px 14px', borderRadius: '10px', border: 'none', background: 'var(--purple)', color: '#fff', fontWeight: 800, fontSize: '12px', cursor: 'pointer' }}>✓ Done</button>
              </>
            ) : focusMode ? (
              <>
                <button onClick={() => { const el = acctSwipeRef.current; if (el) el.scrollBy({ left: -el.clientWidth, behavior: 'smooth' }); else setFocusIdx(i => (i - 1 + sorted.length) % sorted.length) }} title="Previous account"
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 800, fontSize: '13px', cursor: 'pointer' }}>‹ Prev</button>
                <div style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
                  <span style={{ fontSize: '13px', fontWeight: 900, color: cur.color || 'var(--text)' }}>{cur.emoji} {cur.handle}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-subtle)', marginLeft: '8px' }}>{idx + 1} of {sorted.length} · swipe →</span>
                </div>
                <button onClick={() => { const el = acctSwipeRef.current; if (el) el.scrollBy({ left: el.clientWidth, behavior: 'smooth' }); else setFocusIdx(i => (i + 1) % sorted.length) }} title="Next account"
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 800, fontSize: '13px', cursor: 'pointer' }}>Next ›</button>
                <button onClick={() => { setReordering(true); setFocusMode(false) }} title="Reorder how they scroll"
                  style={{ padding: '8px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-subtle)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>↕ Reorder</button>
                <button onClick={() => setFocusMode(false)} title="See all accounts at once"
                  style={{ padding: '8px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-subtle)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>⊞ Grid</button>
              </>
            ) : (
              <>
                <button onClick={() => { setReordering(true) }} title="Reorder how they scroll"
                  style={{ padding: '8px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-subtle)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>↕ Reorder</button>
                <button onClick={() => setFocusMode(true)} title="Focus one account at a time"
                  style={{ marginLeft: 'auto', padding: '8px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-subtle)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>◱ Focus one at a time</button>
              </>
            )}
          </div>
        )
      })()}

      {/* Account cards — focus mode is a swipe carousel (finger/trackpad), grid shows all */}
      <div
        ref={focusMode ? acctSwipeRef : undefined}
        onScroll={focusMode ? (e => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / el.clientWidth); if (i !== focusIdx && i >= 0 && i < sorted.length) setFocusIdx(i) }) : undefined}
        className={focusMode ? '' : 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3'}
        style={focusMode ? { display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch', gap: '12px', paddingBottom: '4px' } : undefined}>
        {(focusMode ? sorted : sorted).map(acct => {
          const s = STATUS_CONFIG[acct.status]
          const posts = postsFor(acct.id)
          const queued = posts.filter(p => ['idea', 'in_progress', 'ready', 'held'].includes(p.status))
          const approved = posts.filter(p => p.status === 'approved')
          const scheduled = posts.filter(p => p.status === 'scheduled')
          const posted = posts.filter(p => p.status === 'published' || p.status === 'archived')
          const isFlipped = flipped === acct.id

          // ── FRONT of card (flip side renders as a layered overlay below) ──
          return (
            <div key={acct.id} data-acct-id={acct.id} onClick={() => { if (reordering || dragId) return; selectMode ? toggleSelect(acct.id) : setFlipped(acct.id) }}
              className="rise-float rounded-xl border p-4 flex flex-col gap-3"
              style={{ background: 'var(--surface)', borderColor: reordering ? 'var(--purple)' : selectMode && selected.has(acct.id) ? 'var(--purple)' : 'var(--border)', borderWidth: (reordering || (selectMode && selected.has(acct.id))) ? '2px' : '1px', boxShadow: dragId === acct.id ? '0 18px 40px rgba(107,45,110,0.35)' : 'var(--shadow-float)', opacity: dragId === acct.id ? 0.75 : 1, transform: dragId === acct.id ? 'scale(1.02)' : undefined, transition: 'transform .12s, box-shadow .12s', position: 'relative', cursor: reordering ? 'default' : 'pointer', ...(focusMode ? { flex: '0 0 100%', width: '100%', minWidth: 0, maxWidth: '100%', scrollSnapAlign: 'center', boxSizing: 'border-box' as const, overflowWrap: 'anywhere' as const } : {}) }}>
              {!focusMode && !selectMode && (
                <button type="button" aria-label={`Drag to reorder ${acct.handle}`} title="Drag to reorder"
                  onPointerDown={e => dragStart(e, acct.id)} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}
                  onClick={e => e.stopPropagation()}
                  style={{ position: 'absolute', top: '6px', left: '50%', transform: 'translateX(-50%)', width: '44px', height: '22px', borderRadius: '8px', border: 'none', background: dragId === acct.id ? 'var(--purple-light)' : 'transparent', color: 'var(--text-subtle)', fontSize: '14px', lineHeight: 1, letterSpacing: '1px', cursor: dragId === acct.id ? 'grabbing' : 'grab', touchAction: 'none', userSelect: 'none', zIndex: 3, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>⠿⠿</button>
              )}
              {reordering && (
                <div style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 3 }}>
                  <button onClick={e => { e.stopPropagation(); moveAcct(acct.id, -1) }} title="Move up"
                    style={{ width: '30px', height: '30px', borderRadius: '8px', border: '1px solid var(--purple)', background: 'var(--surface)', color: 'var(--purple)', fontWeight: 900, fontSize: '15px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↑</button>
                  <button onClick={e => { e.stopPropagation(); moveAcct(acct.id, 1) }} title="Move down"
                    style={{ width: '30px', height: '30px', borderRadius: '8px', border: '1px solid var(--purple)', background: 'var(--surface)', color: 'var(--purple)', fontWeight: 900, fontSize: '15px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↓</button>
                </div>
              )}
              {selectMode && (
                <div style={{ position: 'absolute', top: '10px', right: '10px', width: '20px', height: '20px', borderRadius: '6px', border: selected.has(acct.id) ? 'none' : '2px solid var(--border)', background: selected.has(acct.id) ? 'var(--purple)' : 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
                  {selected.has(acct.id) && <CheckCircle2 size={13} color="#fff" />}
                </div>
              )}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0" style={{ background: acct.color + '18' }}>
                    {acct.emoji}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold leading-tight" style={{ color: 'var(--cosmic-midnight)' }}>{acct.handle}</p>
                    <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{acct.platform}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <div className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: s.bg, color: ink(s.color) }}>
                    {s.icon} {s.label}
                  </div>
                  <button onClick={e => { e.stopPropagation(); setEditing(acct) }} title="Edit purpose & brand DNA"
                    style={{ padding: '4px', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-subtle)', display: 'flex' }}>
                    <Pencil size={12} />
                  </button>
                </div>
              </div>

              <div>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-medium uppercase tracking-wide" style={{ background: 'var(--nebula-light)', color: 'var(--electric-nebula)' }}>
                  {acct.brand_name}
                </span>
              </div>

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {acct.mission || acct.topic}
              </p>

              {/* At-a-glance focus: what this account is pushing + who it speaks to */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1.5 rounded-lg px-2 py-1.5" style={{ background: acct.pushing ? 'rgba(242,166,90,0.1)' : 'var(--surface-raised, var(--nebula-light))' }}>
                  <span className="text-[11px]">💰</span>
                  <p className="text-[10px] font-bold leading-tight" style={{ color: acct.pushing ? '#C97B2C' : 'var(--text-subtle)' }}>
                    {acct.pushing || (acct.offer ? `${acct.offer}${acct.offer_price ? ` (${acct.offer_price})` : ''}` : 'Nothing set — pure give (click ✏️ to set what this pushes)')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 rounded-lg px-2 py-1.5" style={{ background: 'var(--surface-raised, var(--nebula-light))' }}>
                  <span className="text-[11px]">👤</span>
                  <p className="text-[10px] font-bold leading-tight" style={{ color: acct.audience_id ? 'var(--text-muted)' : 'var(--text-subtle)' }}>
                    {acct.audience_id ? (audienceNames[acct.audience_id] ?? acct.audience_id) : 'No audience linked yet'}
                  </p>
                </div>
              </div>

              {/* Station stats */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Queued', n: queued.length, color: 'var(--text-muted)' },
                  { label: 'Approved', n: approved.length, color: '#F2A65A' },
                  { label: 'Scheduled', n: scheduled.length, color: '#4CC9F0' },
                  { label: 'Posted', n: posted.length, color: '#3DAA7C' },
                ].map(st => (
                  <div key={st.label} className="rounded-lg px-1 py-1.5 text-center" style={{ background: 'var(--surface-raised, var(--nebula-light))' }}>
                    <p className="text-[14px] font-extrabold leading-none" style={{ color: ink(st.color) }}>{st.n}</p>
                    <p className="text-[8px] font-bold uppercase tracking-wide mt-0.5" style={{ color: 'var(--text-subtle)' }}>{st.label}</p>
                  </div>
                ))}
              </div>

              {/* Drop a photo/video and compose a post locked to THIS account */}
              <button onClick={e => { e.stopPropagation(); setComposeFor(acct) }}
                title={`Compose a post for ${acct.handle} from a photo or video`}
                className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-bold w-full"
                style={{ background: acct.color + '15', color: ink(acct.color), border: 'none', cursor: 'pointer' }}>
                <Plus size={12} /> Add Post
              </button>

              <div className="flex items-center justify-between mt-auto pt-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: acct.priority === 'high' ? 'var(--aurora-pink)' : 'var(--text-subtle)' }}>
                  {acct.priority} priority
                </span>
                <a href={profileUrl(acct)} target="_blank" rel="noopener noreferrer"
                  onClick={e => e.stopPropagation()}
                  className="flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--electric-nebula)' }}>
                  <ExternalLink size={10} /> Open account
                </a>
              </div>
            </div>
          )
        })}
      </div>

      {/* Security — a quiet footnote, not a billboard */}
      <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontSize: '10.5px', color: 'var(--text-subtle)', opacity: 0.75, marginTop: '4px' }}>
        <Lock size={10} /> Passwords never live here — approving never posts for you.
      </p>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
