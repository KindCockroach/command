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
