import fs from 'fs'
import path from 'path'
import { getAllContent, updateContent } from './db'

// THE WINNER LOOP — retroactive results. Mandi posts natively (trending audio is
// easier in-app), so RISE learns AFTER the fact: a weekly export of each
// account's reels (or, later, the Meta insights pull) is imported here, scored
// against that account's own typical post, and matched back to the RISE idea
// card it came from. Kept in its own file so it never touches db.json's shape.

const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'db.json')
const RESULTS_PATH = path.join(path.dirname(DB_PATH), 'post_results.json')

export type PostResult = {
  id: number
  account_id: string
  platform: string                 // 'instagram' (default)
  media_id: string                 // IG reel id — the upsert key with platform
  posted_at: string | null
  onscreen_text: string
  visual: string                   // what's on screen (clip, set, outfit)
  views: number                    // total views
  views_7d: number | null          // grid badge, if the export had it
  reach: number | null
  likes: number
  comments: number
  saves: number
  shares: number
  follows: number
  pct_from_followers: number | null // 0 = shown only to non-followers (Trial Reel)
  fb_views: number | null
  content_id: number | null        // matched RISE card, if any
  linked_by?: 'mandi' | null       // she linked (or unlinked) it by hand: re-imports never re-guess it
  her_read?: HerRead | null        // what only she can tell: the real on-screen text, what was on screen, why it worked
  permalink?: string | null        // the live post link (Instagram exports carry it)
  imported_at: string
  updated_at: string
}

// The export carries the caption, not what was on screen, and no human read of why it landed.
// She fills this in while looking at the post. Re-imports never touch it.
export type HerRead = { onscreen?: string; visual?: string; why?: string; change?: string; at?: string }

export function saveHerRead(id: number, read: HerRead): PostResult | { error: string } {
  const store = readStore()
  const r = store.results.find(x => x.id === id)
  if (!r) return { error: 'result not found' }
  const clean = (v: unknown) => String(v ?? '').trim().slice(0, 1500)
  r.her_read = { onscreen: clean(read.onscreen), visual: clean(read.visual), why: clean(read.why), change: clean(read.change), at: new Date().toISOString() }
  r.updated_at = r.her_read.at!
  writeStore(store)
  return r
}

/** One line for any writer or Cap: her read of a post, or '' when she hasn't given one. */
export function herReadLine(r: Pick<PostResult, 'her_read'>): string {
  const h = r.her_read
  if (!h || !(h.onscreen || h.visual || h.why || h.change)) return ''
  return [h.onscreen && `on-screen text: "${h.onscreen}"`, h.visual && `what was on screen: ${h.visual}`, h.why && `why she thinks it worked: ${h.why}`, h.change && `what she'd change: ${h.change}`].filter(Boolean).join(' · ')
}

export type Verdict = 'make_more' | 'rehook' | 'neutral' | 'retire' | 'reupload'

export type ScoredResult = PostResult & {
  verdict: Verdict
  reasons: string[]
  engagement_rate: number          // (likes+comments+saves+shares) ÷ views
  keep_per_1k: number              // (saves+shares) per 1K views — the "worth keeping" signal
  views_vs_median: number          // 2 = twice this account's typical reel (Instagram views)
  ig_views: number                 // total views minus Facebook views
}

type Store = { results: PostResult[]; next_id: number }

function readStore(): Store {
  try {
    if (!fs.existsSync(RESULTS_PATH)) return { results: [], next_id: 1 }
    return JSON.parse(fs.readFileSync(RESULTS_PATH, 'utf-8')) as Store
  } catch {
    return { results: [], next_id: 1 }
  }
}

function writeStore(s: Store) {
  const dir = path.dirname(RESULTS_PATH)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(s, null, 2))
}

const num = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const s = String(v ?? '').trim().replace(/,/g, '')
  if (!s || s === '--') return 0
  if (s.endsWith('%')) return (parseFloat(s) || 0) / 100
  const m = s.match(/^([\d.]+)\s*([kKmM])?$/)
  if (!m) return Number(s) || 0
  const n = parseFloat(m[1])
  return m[2] ? Math.round(n * (/[kK]/.test(m[2]) ? 1_000 : 1_000_000)) : n
}
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || String(v).trim() === '' || String(v).trim() === '--' ? null : num(v))

// Word-overlap match of a reel's on-screen text to a RISE card (on-screen text or
// title). Needs ≥60% of the reel's meaningful words to land on the card.
const words = (s: string) => new Set(String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 3))
// The authoritative match: the post link she pasted when she marked the card Posted.
const shortcode = (u: string) => u.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels)\/([A-Za-z0-9_-]+)/)?.[1] ?? null
function matchContent(accountId: string, text: string, permalink?: string | null): number | null {
  const code = permalink ? shortcode(permalink) : null
  if (code) for (const c of getAllContent()) if ((c.platform_posts ?? []).some(p => p.posted_url && shortcode(p.posted_url) === code)) return c.id
  const want = words(text)
  if (want.size < 3) return null
  let best: { id: number; score: number } | null = null
  for (const c of getAllContent()) {
    if (c.account_id && c.account_id !== accountId) continue
    const have = words(`${c.onscreen_text ?? ''} ${c.title ?? ''} ${c.description ?? ''} ${(c.platform_posts ?? []).map(p => p.caption).join(' ')}`)
    let hit = 0
    want.forEach(w => { if (have.has(w)) hit++ })
    const score = hit / want.size
    if (score >= 0.6 && (!best || score > best.score)) best = { id: c.id, score }
  }
  return best?.id ?? null
}

export type ImportRow = Partial<Record<keyof PostResult, unknown>> & { media_id: unknown }

// Upsert rows for one account (keyed by platform + media_id). Returns counts.
export function importResults(accountId: string, rows: ImportRow[], platform = 'instagram') {
  const store = readStore()
  const now = new Date().toISOString()
  let added = 0, updated = 0, skipped = 0
  for (const r of rows) {
    const mediaId = String(r.media_id ?? '').trim()
    if (!mediaId) { skipped++; continue }
    const onscreen = String(r.onscreen_text ?? '').trim()
    const fields = {
      account_id: accountId,
      platform,
      media_id: mediaId,
      posted_at: r.posted_at ? String(r.posted_at) : null,
      onscreen_text: onscreen,
      visual: String(r.visual ?? '').trim(),
      views: num(r.views),
      views_7d: numOrNull(r.views_7d),
      reach: numOrNull(r.reach),
      likes: num(r.likes),
      comments: num(r.comments),
      saves: num(r.saves),
      shares: num(r.shares),
      follows: num(r.follows),
      pct_from_followers: numOrNull(r.pct_from_followers),
      fb_views: numOrNull(r.fb_views),
      permalink: r.permalink ? String(r.permalink) : null,
    }
    const idx = store.results.findIndex(x => x.platform === platform && x.media_id === mediaId)
    if (idx >= 0) {
      const prev = store.results[idx]
      const content_id = prev.linked_by === 'mandi' ? prev.content_id : prev.content_id ?? matchContent(accountId, onscreen, fields.permalink)
      store.results[idx] = { ...prev, ...fields, content_id, updated_at: now }
      updated++
    } else {
      store.results.push({ id: store.next_id++, ...fields, content_id: matchContent(accountId, onscreen, fields.permalink), imported_at: now, updated_at: now })
      added++
    }
  }
  writeStore(store)
  return { added, updated, skipped }
}

// She links an imported post to the card it came from (or clears a wrong guess). A hand link
// is final: re-imports keep it. Linking also saves the post's live link onto the card, so the
// next import matches by link, not by guessing at words.
export function linkResult(id: number, contentId: number | null): PostResult | { error: string } {
  const store = readStore()
  const r = store.results.find(x => x.id === id)
  if (!r) return { error: 'result not found' }
  if (contentId !== null) {
    const card = getAllContent().find(c => c.id === contentId)
    if (!card) return { error: `card #${contentId} not found` }
    if (r.permalink) {
      const label = r.platform === 'facebook' ? 'Facebook' : 'Instagram'
      const posts = [...(card.platform_posts ?? [])]
      const i = posts.findIndex(p => p.platform === label)
      if (i >= 0) { if (!posts[i].posted_url) posts[i] = { ...posts[i], posted_url: r.permalink, posted_at: posts[i].posted_at ?? r.posted_at } }
      else posts.push({ platform: label, caption: '', status: 'posted', posted_url: r.permalink, posted_at: r.posted_at, updated_at: new Date().toISOString() })
      updateContent(card.id, { platform_posts: posts })
    }
  }
  r.content_id = contentId
  r.linked_by = 'mandi'
  r.updated_at = new Date().toISOString()
  writeStore(store)
  return r
}

// Placeholder text ("None on cover…", "couldn't play…") isn't a real hook, so it
// never marks a reel as a re-upload.
const isRealText = (key: string) => key.length > 10 && !/^none\b|couldn.t play/i.test(key)

const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// Score each reel against ITS OWN account's typical reel. Rules (tunable):
// • make_more — views ≥ 2× the account median (and ≥ 300), or it earned follows
// • rehook    — strong keep signal (≥ 3 saves+shares per 1K views) but ordinary
//               reach: the idea landed, the hook didn't — re-test the line
// • reupload  — same on-screen text as an earlier reel; exact re-posts get buried
// • retire    — under 0.75× median views AND under median engagement
export function scoreResults(accountId?: string | null): ScoredResult[] {
  const all = readStore().results.filter(r => !accountId || r.account_id === accountId)
  const byAccount = new Map<string, PostResult[]>()
  // Score each platform against itself: a Facebook video's "typical" is other
  // Facebook videos, never the Instagram median (or vice versa).
  for (const r of all) { const k = `${r.account_id}|${r.platform}`; byAccount.set(k, [...(byAccount.get(k) ?? []), r]) }

  const out: ScoredResult[] = []
  byAccount.forEach(rows => {
    // Score on Instagram views only: "total views" includes the Facebook cross-post,
    // which favors a different kind of video and would crown FB hits as IG winners.
    const ig = (r: PostResult) => Math.max(0, r.views - (r.fb_views ?? 0))
    const eng = (r: PostResult) => (ig(r) ? (r.likes + r.comments + r.saves + r.shares) / ig(r) : 0)
    const medViews = median(rows.map(ig))
    const fbRows = rows.filter(r => (r.fb_views ?? 0) > 0)
    const medFb = median(fbRows.map(r => r.fb_views ?? 0))
    const medEng = median(rows.map(eng))
    const firstByText = new Map<string, PostResult>()
    // A re-upload is the same words on the same video. Same words on a NEW clip is
    // a deliberate visual test (Mandi posts each line 3× with different footage).
    const textKey = (r: PostResult) => r.onscreen_text.toLowerCase().replace(/\s+/g, ' ').trim()
    const vis = (r: PostResult) => r.visual.toLowerCase().replace(/\s+/g, ' ').trim()
    const saysRepost = (r: PostResult) => /second version|re-?upload|repost|same (footage|clip|video)/i.test(r.visual)
    for (const r of [...rows].sort((a, b) => a.id - b.id)) {
      if (isRealText(textKey(r)) && !firstByText.has(textKey(r))) firstByText.set(textKey(r), r)
    }
    for (const r of rows) {
      const e = eng(r)
      const igv = ig(r)
      const keep = igv ? ((r.saves + r.shares) / igv) * 1000 : 0
      const ratio = medViews ? igv / medViews : 0
      const reasons: string[] = []
      let verdict: Verdict = 'neutral'
      const first = isRealText(textKey(r)) ? firstByText.get(textKey(r)) : undefined
      if (first && first.id !== r.id && (saysRepost(r) || (!!vis(r) && vis(r) === vis(first)))) {
        verdict = 'reupload'
        reasons.push('Same text on the same video as an earlier reel. Exact re-posts get buried; use a new clip or new words.')
      } else if ((ratio >= 2 && igv >= 300) || r.follows > 0) {
        verdict = 'make_more'
        if (ratio >= 2) reasons.push(`${ratio.toFixed(1)}× this account's typical views`)
        if (r.follows > 0) reasons.push(`Earned ${r.follows} follow${r.follows === 1 ? '' : 's'}`)
      } else if (keep >= 3 && igv >= 150) {
        verdict = 'rehook'
        reasons.push(`${keep.toFixed(1)} saves+shares per 1K views, but ordinary reach. The idea landed; test a new hook.`)
      } else if (ratio < 0.75 && e < medEng) {
        verdict = 'retire'
        reasons.push('Below typical on both views and engagement')
      }
      if (r.pct_from_followers === 0) reasons.push('Shown only to non-followers (Trial Reel)')
      if (fbRows.length >= 3 && (r.fb_views ?? 0) >= 2 * medFb) reasons.push(`Facebook hit: ${r.fb_views} FB views (${((r.fb_views ?? 0) / medFb).toFixed(1)}× typical). Worth a Facebook-first version.`)
      out.push({ ...r, verdict, reasons, engagement_rate: e, keep_per_1k: keep, views_vs_median: ratio, ig_views: igv })
    }
  })
  const rank: Record<Verdict, number> = { make_more: 0, rehook: 1, neutral: 2, retire: 3, reupload: 4 }
  return out.sort((a, b) => rank[a.verdict] - rank[b.verdict] || b.ig_views - a.ig_views)
}
