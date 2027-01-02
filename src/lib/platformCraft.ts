// How each platform wants its caption written (checked against current guidance 2027-01-02).
// The same post, written natively for the people on that platform. Client-safe: no db import.
// Used by lib/nativeCaptions.ts (the boxes on the card) and lib/cap.ts (Ed's drafts).
import { capHashtags, stripBannedHashtags } from './hashtags'

/** The platforms Mandi posts to by hand alongside the Instagram post. */
export const NATIVE_PLATFORMS = ['Facebook', 'TikTok', 'YouTube'] as const

export const PLATFORM_CRAFT: Record<string, string> = {
  Facebook: `Facebook:
  WHO: people who know her or a friend who shared it, often older than her TikTok crowd. They read, they comment in full sentences, they share what says something for them.
  SHAPE: 40-120 words. Open with a complete, plain sentence that makes sense without the video. Then a small story or the thought behind it, in short paragraphs, like telling a friend.
  ENDING: one real question she'd want answered, or a line worth sharing. NEVER engagement bait ("comment YES", "tag a friend", "like if", "share if you agree"): Facebook shows those posts to fewer people.
  HASHTAGS: 0-3, specific, on the last line. Never say "link in bio".`,
  TikTok: `TikTok:
  WHO: mostly strangers, found through the feed or by searching. They have no history with her, so never assume it.
  SHAPE: 1-3 short lines, under 150 characters before the hashtags. Casual and immediate, like a text. The first line carries the plain words someone would type into TikTok search for this topic, inside a natural sentence, never a keyword list.
  ENDING: at most one light nudge, and only if it fits. No "link in bio" pitch, no polished Instagram poetry.
  HASHTAGS: 3-5, specific to the topic. Never #fyp, #foryou or #viral.`,
  YouTube: `YouTube (Shorts):
  WHO: people searching for an answer or swiping Shorts. They want to know what they'll get.
  SHAPE: LINE 1 IS THE TITLE: aim for 40 characters, never over 60, the topic and the hook up front, no hashtags, no clickbait the video doesn't pay off. Then a blank line, then THE DESCRIPTION: 1-3 plain sentences. The first says what she gets from watching, using words people search.
  ENDING: one clear next step at most (watch another, subscribe for a named reason). Don't put a link in it: links in Shorts descriptions can't be tapped.
  HASHTAGS: up to 3, at the end of the description, never in the title.`,
}

const TAG_MAX: Record<string, number> = { Facebook: 3, TikTok: 5, YouTube: 3 }
export const YT_TITLE_MAX = 100

/** YouTube's box is stored as title, blank line, description. Text with no title part reads as all description.
 *  Nothing is trimmed, so it is safe to split and join on every keystroke. */
export function splitYouTube(text: string): { title: string; description: string } {
  const t = text ?? ''
  const cut = t.indexOf('\n\n')
  if (cut < 0 || cut > YT_TITLE_MAX || t.slice(0, cut).includes('\n')) return { title: '', description: t }
  return { title: t.slice(0, cut), description: t.slice(cut + 2) }
}
export const joinYouTube = (title: string, description: string) => title || description ? `${title.replace(/\n/g, ' ')}\n\n${description}` : ''

/** The rules the writer can't be trusted to count: hashtag limits, banned tags, no tags in a YouTube title. */
export function fitPlatform(text: string, platform: string, accountId?: string | null): string {
  const max = TAG_MAX[platform]
  let t = stripBannedHashtags(String(text ?? '').replace(/\r/g, '').trim(), accountId)
  if (max === undefined) return t
  if (platform === 'YouTube') {
    // A writer sometimes labels the parts or leaves out the blank line after the title.
    t = t.replace(/^title:\s*/i, '').replace(/^([^\n]{1,100})\n(?!\n)/, '$1\n\n').replace(/\n\s*description:\s*/i, '\n\n').replace(/\n{3,}/g, '\n\n')
    const y = splitYouTube(t)
    if (y.title) t = joinYouTube(y.title.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim(), y.description.trim())
  }
  const tags = t.match(/#[\p{L}\p{N}_]+/gu) ?? []
  if (tags.length > max) {
    const keep = capHashtags(tags.join(' '), max, accountId)
    // Drop trailing tags, then put the allowed ones back on their own last line.
    t = t.replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, '').replace(/#([\p{L}\p{N}_]+)/gu, '$1').trim()
    t = `${t}\n\n${keep}`
  }
  return t.replace(/\n{3,}/g, '\n\n').trim()
}
