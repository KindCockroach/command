// Defensive JSON parsing for LLM output. A big generated kit is one JSON object,
// and a single unescaped quote or raw newline inside a verbatim quote used to nuke
// the ENTIRE result (JSON.parse throws on char N). parseKit degrades gracefully:
// raw → fenced/outermost-object extraction → a loose local fix (trailing commas,
// stray control chars) → and only if all fail, ONE self-heal pass through gpt-4o's
// guaranteed-valid JSON mode. Returns null only when truly hopeless.
import { fableText } from './fable'

export function extractJsonObject(raw: string): string {
  let s = (raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const first = s.indexOf('{'); const last = s.lastIndexOf('}')
  if (first !== -1 && last > first) s = s.slice(first, last + 1)
  return s
}

export function looseJsonFix(s: string): string {
  return s
    .replace(/,\s*([}\]])/g, '$1')                                  // trailing commas
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')       // stray control chars
}

// Long writing (a Medium article) often comes back with REAL line breaks inside JSON strings, which
// JSON.parse rejects ("Bad control character"). Escape them inside strings only, so paragraphs survive.
export function escapeStringBreaks(s: string): string {
  let out = '', inStr = false, esc = false
  for (const ch of s) {
    if (inStr) {
      if (esc) { out += ch; esc = false; continue }
      if (ch === '\\') { out += ch; esc = true; continue }
      if (ch === '"') { inStr = false; out += ch; continue }
      if (ch === '\n') { out += '\\n'; continue }
      if (ch === '\r') { continue }
      if (ch === '\t') { out += '\\t'; continue }
      out += ch
    } else {
      if (ch === '"') inStr = true
      out += ch
    }
  }
  return out
}

export async function parseKit(raw: string): Promise<Record<string, unknown> | null> {
  const candidate = extractJsonObject(raw)
  for (const attempt of [raw, candidate, looseJsonFix(candidate)]) {
    try { return JSON.parse(attempt) } catch { /* try the next repair */ }
  }
  // Last resort: gpt-4o JSON mode is syntactically guaranteed — hand it the broken
  // text and ask ONLY for a structural repair (content unchanged). Best-effort.
  try {
    const fixed = await fableText({
      job: 'extract',
      instructions: 'You are a JSON repair tool. The input is a single invalid JSON object. Return ONLY a corrected, valid JSON object with the SAME content and keys — escape stray double-quotes and newlines inside string values, add any missing commas, drop trailing commas. No commentary, no code fences.',
      input: candidate, maxTokens: 16000, json: true, useClaude: false,
    })
    return JSON.parse(extractJsonObject(fixed))
  } catch { return null }
}

// Cut text by whole characters (never splits an emoji in half: the Phase 5 half-emoji bug).
// Use this for any string that goes to an AI or into JSON.
export function cut(s: string | null | undefined, n: number): string {
  return Array.from(s ?? '').slice(0, n).join('')
}

// Models sometimes return list items as objects ({beat:"…"}) instead of strings. Flatten to text.
export function asLines(v: unknown, max = 10, each = 300): string[] {
  if (!Array.isArray(v)) return []
  return v.map(x => typeof x === 'string' ? x : x && typeof x === 'object' ? Object.values(x as Record<string, unknown>).filter(y => typeof y === 'string' || typeof y === 'number').join(': ') : String(x ?? ''))
    .map(x => cut(x.trim(), each)).filter(Boolean).slice(0, max)
}

// A JSON request body with any half-emoji (a lone UTF-16 surrogate, left when a string was cut
// mid-character somewhere) taken out. JSON.stringify writes those as \udXXX escapes, and the
// OpenAI and Anthropic APIs reject the whole request ("400 Invalid body: failed to parse JSON").
export function cleanJsonBody(body: string): string {
  if (!/\\ud[89a-f]/i.test(body)) return body
  return body
    .replace(/(?<!\\)\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f][0-9a-f]{2})/gi, '')
    .replace(/(?<!\\ud[89ab][0-9a-f]{2})(?<!\\)\\ud[c-f][0-9a-f]{2}/gi, '')
}
export const safeJson = (v: unknown) => cleanJsonBody(JSON.stringify(v))

// One model reply → one object. Escapes real line breaks inside strings (multi-line captions),
// then falls back to parseKit's repairs. Throws a plain-English error when it truly can't read it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function parseReply<T = any>(raw: string): Promise<T> {
  try { return JSON.parse(escapeStringBreaks(extractJsonObject(raw))) as T } catch { /* repair below */ }
  const fixed = await parseKit(escapeStringBreaks(raw))
  if (!fixed) throw new Error('The answer didn’t come back in a shape RISE can read. Nothing was changed. Try again.')
  return fixed as T
}

// Dec 8: captions are full of quotes ("I have not slept."), apostrophes and line breaks, which
// broke JSON replies ("Ed's caption didn't come back in a shape RISE can read"). Writers now answer
// in tags: <caption>…</caption> <hashtags>…</hashtags>. This reads that, and still reads a JSON
// reply (strict, then a forgiving pull of the field even when inner quotes weren't escaped).
export function readTagged(raw: string, tag: string): string | null {
  const m = (raw || '').match(new RegExp(`<${tag}>([\\s\\S]*?)(?:</${tag}>|$)`, 'i'))
  return m ? m[1].trim() : null
}
export function readCaptionReply(raw: string): { caption: string; hashtags?: string } | null {
  const tagged = readTagged(raw, 'caption')
  if (tagged) return { caption: tagged, hashtags: readTagged(raw, 'hashtags') ?? undefined }
  try {
    const j = JSON.parse(escapeStringBreaks(extractJsonObject(raw)))
    if (typeof j?.caption === 'string' && j.caption.trim()) return { caption: j.caption, hashtags: typeof j.hashtags === 'string' ? j.hashtags : undefined }
  } catch { /* forgiving pull below */ }
  const s = raw || ''
  const start = s.search(/"caption"\s*:\s*"/)
  if (start < 0) return null
  const from = s.indexOf('"', s.indexOf(':', start)) + 1
  const endH = s.search(/"\s*,\s*"hashtags"\s*:/)
  const end = endH > from ? endH : s.lastIndexOf('"')
  if (end <= from) return null
  const caption = s.slice(from, end).replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim()
  const h = endH > from ? s.slice(endH).match(/"hashtags"\s*:\s*"([^"]*)"/)?.[1] : undefined
  return caption ? { caption, hashtags: h } : null
}
