// The one spelling of a platform's name ('ig', 'Reels', 'instagram' → 'Instagram').
// Lives on its own (no db import) so db.ts and cardMedia.ts can both use it.
export function normPlatform(p: string): string {
  const s = (p || '').trim().toLowerCase()
  if (!s) return ''
  if (/insta|^ig\b|reel/.test(s)) return 'Instagram'
  if (/tik ?tok/.test(s)) return 'TikTok'
  if (/youtube|^yt\b|shorts/.test(s)) return 'YouTube'
  if (/facebook|^fb\b/.test(s)) return 'Facebook'
  if (/linkedin/.test(s)) return 'LinkedIn'
  if (/pinterest/.test(s)) return 'Pinterest'
  if (/threads/.test(s)) return 'Threads'
  if (/medium/.test(s)) return 'Medium'
  if (/substack/.test(s)) return 'Substack'
  if (/podcast|spotify|apple/.test(s)) return 'Podcast'
  if (/email|newsletter/.test(s)) return 'Email'
  return p.trim().replace(/\b\w/g, c => c.toUpperCase())
}
