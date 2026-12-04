// The shoot list rule, shared by Content Day and Her's Brief ("one line to film today").
// A card is on the shoot list when it's scripted, not faceless, has no video yet and isn't filmed.
import type { ContentPiece } from './db'

export const isVideoUrl = (u?: string | null) => !!u && /\.(mp4|mov|m4v|webm|avi|mkv)(\?|$)/i.test(u)
export const hasVideo = (p: ContentPiece) => isVideoUrl(p.media_url) || (p.media_urls ?? []).some(isVideoUrl)

// Accounts Mandi never films for (Mandi, 2026-11-26): @sageaiworks (id 'sage') is retired from Content Day;
// if it continues it will be a faceless account that educates on AI for mindful brands.
// @aimomatwork is retired outright (Phase 8 A1).
export const NO_FILM_ACCOUNTS = new Set(['sage', 'aimomatwork'])

// Dec 4 (Mandi): Content Day is ONLY for image-based social media. Newsletters (Substack) and
// long-form (Medium) never show there and never get social-post cards from Cap's calendar fill:
// they're written in Create › Story / the Substack desk instead.
export const LONGFORM_PLATFORMS = /substack|medium|newsletter|blog/i
export const isLongformAccount = (a?: { id?: string | null; platform?: string | null } | null) =>
  !!a && (LONGFORM_PLATFORMS.test(a.platform ?? '') || a.id === 'substack' || a.id === 'medium')

// Faceless posts (trend clips, text on screen, b-roll, voiceover only) aren't filmed by Mandi.
export function isFaceless(p: ContentPiece): boolean {
  if (p.account_id && (NO_FILM_ACCOUNTS.has(p.account_id) || p.account_id === 'substack' || p.account_id === 'medium')) return true
  const blob = `${p.script ?? ''} ${p.frame_plan ?? ''} ${p.notes ?? ''} ${p.post_job ?? ''}`.toLowerCase()
  return /no[- ]?face|faceless|trend(ing)? clip|text[- ]on[- ]screen|b[- ]?roll only|voice[- ]?over only|no talking|don'?t show your face|do not show your face|on[- ]screen only|stock (clip|footage)|\bcapcut\b/.test(blob)
}

// Dec 4 (Mandi): a post is approved in its account FIRST; only then does it come to Content Day
// (search, decline, film, upload, then Scheduled / Posted). Scheduled cards stay until Posted.
export const inContentDay = (p: ContentPiece) => p.status === 'approved' || p.status === 'scheduled'

/** On the shoot list (ignoring "filmed just now" UI state). Approved, scripted, no video, not filmed. */
export function needsFilming(p: ContentPiece): boolean {
  return p.status === 'approved' && !!(p.script ?? '').trim() && !isFaceless(p) && !hasVideo(p) && !p.filmed_at && !p.film_hold
}
