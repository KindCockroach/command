// Every caption a Fix This button writes goes through here before it saves, so what posts is
// always formatted, proofread and hashtagged — not only when she presses "Just tidy the layout".
//   1. Hashtags come out of the body (wherever the writer put them) and join the hashtag list.
//   2. Layout: real paragraphs, one blank line between them, no stray spaces.
//   3. Cap's proofread: spelling, punctuation, capital letters at sentence starts. Never rewrites.
//   4. Up to 5 clean hashtags go back on the end, after a blank line.
import { proofread } from './proofread'
import { capHashtags, withHashtags } from './hashtags'

/** The layout + editing bar, for the writer's prompt. */
export const CAPTION_FORMAT = `CAPTION FORMAT (required — this is exactly what posts):
- First line: a short standalone headline line (the second hook). Then a blank line.
- Short paragraphs of 1–3 sentences, with ONE blank line between each. Never one long block.
- Proper capitalization and punctuation: capital letter at the start of every sentence, apostrophes, no run-ons. (Lowercase only if the account's rules ask for it.)
- Last line: ONE direct CTA, on its own line.
- No hashtags in the caption body. Put 3–5 specific, relevant hashtags in "hashtags".`

export async function finishCaption(caption: string, hashtags: string | null | undefined, accountId?: string | null): Promise<{ description: string; hashtags: string }> {
  let body = String(caption ?? '').replace(/\r/g, '')
  const inBody = body.match(/(^|\s)#[A-Za-z0-9_]+/g)?.map(t => t.trim()) ?? []
  body = body
    .split('\n').filter(l => !/^\s*(#[A-Za-z0-9_]+\s*)+$/.test(l)).join('\n')   // hashtag-only lines
    .replace(/[ \t]+$/gm, '').replace(/^[ \t]+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const swept = await proofread({ caption: body }).catch(() => ({ fields: { caption: body } }))
  body = swept.fields.caption || body
  const tags = capHashtags([String(hashtags ?? ''), ...inBody].join(' '), 5, accountId)
  return { description: withHashtags(body, tags, 5, accountId), hashtags: tags }
}
