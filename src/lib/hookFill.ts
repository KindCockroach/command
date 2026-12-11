// Hooks come back FINISHED (12-11, Mandi: "I shouldn't be trying to fill out the template of a hook").
// A template's [gaps] are the writer's job: filled for the account's reader, the subject and the niche.
// Three parts: FILL_LAW goes in the prompt, closeGaps repairs anything that still comes back with a gap
// (and never lets one through), fillHook turns one template into finished hooks for Create › Script.
import { readDb, getAudienceContext, type BrandAccount } from './db'
import { CRAFT_RULES, craftFor, HOOK_RULES } from './craft'
import { fableText } from './fable'
import { parseReply, cut } from './jsonkit'

// [hard truth], {moment}, ____ . Not a markdown link. Only for hooks, on-screen text, captions and CTAs:
// scripts keep their [stage directions].
const GAP = /\[[^\]\n]{1,120}\](?!\()|\{[^}\n]{1,120}\}|_{3,}/
export const hasGaps = (s?: string | null) => GAP.test(s ?? '')

export const FILL_LAW = `HOOKS GO OUT FINISHED. The [gaps] in a template are yours to fill, never Mandi's: no brackets, blanks or placeholders may be left in anything you write. Fill every gap from three things together: the READER (something she lives, in words she'd use), the SUBJECT of this exact post, and the account's NICHE. Make each one concrete and specific, never generic ("success", "your goals", "this one thing"). Fill with a thing she can picture (an object, a place, a time of day, the exact words somebody says), never a slogan or a moral: "and she asked who was going to check" beats "and she said perfect is a myth". When a gap is somebody talking, they sound like that person: a child answers like a child, short, literal and a little too honest. Bend the template's grammar so it reads like something Mandi would say out loud. If a gap calls for a number, a result or a fact you weren't given, reword around it; never invent one. A finished hook is still a hook: one breath, about 15 words at most unless the template itself is longer.`

/** Who reads this account and what it's about, for filling a hook. */
export function nicheFor(accountId?: string | null): string {
  const a: BrandAccount | undefined = accountId ? (readDb().brand_accounts ?? []).find(x => x.id === accountId) : undefined
  if (!a) return ''
  return [
    `THE NICHE (${a.handle}, ${a.platform}): ${a.topic}`,
    a.mission && `What it's for: ${cut(a.mission, 300)}`,
    a.problem_message && `The reader's problem: ${cut(a.problem_message, 250)}`,
    a.transformation && `Where she wants to get to: ${cut(a.transformation, 250)}`,
    a.beliefs?.length && `What this account believes: ${a.beliefs.slice(0, 5).map(b => cut(b, 160)).join(' · ')}`,
    getAudienceContext(a.audience_id),
  ].filter(Boolean).join('\n')
}

/** Any field that still has a gap goes back to Ed once (twice if needed). One that can't be finished comes back
 *  '' so it shows as missing instead of handing her a blank to fill in. No gap = no call, no cost. */
export async function closeGaps<T extends Record<string, string | undefined>>(fields: T, accountId: string | null | undefined, subject: string): Promise<T> {
  const out: Record<string, string | undefined> = { ...fields }
  for (let i = 0; i < 2; i++) {
    const open = Object.keys(out).filter(k => hasGaps(out[k]))
    if (!open.length) return out as T
    try {
      const got = await parseReply<Record<string, unknown>>(await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 1500,
        instructions: `You are Ed. These lines still have unfilled gaps. Finish them and change nothing else.
${FILL_LAW}
${nicheFor(accountId)}
Reply ONLY with JSON with these keys: ${open.map(k => `"${k}"`).join(', ')}.`,
        input: `THE SUBJECT OF THE POST:\n${cut(subject, 2500) || '(use the lines themselves)'}\n\nTHE LINES:\n${JSON.stringify(Object.fromEntries(open.map(k => [k, out[k]])), null, 1)}` }))
      for (const k of open) { const v = String(got[k] ?? '').trim(); if (v) out[k] = v }
    } catch { /* try once more */ }
  }
  for (const k of Object.keys(out)) if (hasGaps(out[k])) out[k] = ''
  return out as T
}

/** One template → three finished hooks for the script on her desk. */
export async function fillHook(x: { template: string; from?: string; belief?: string; script?: string; avoid?: string[] }): Promise<{ hooks: string[] } | { error: string }> {
  const template = cut(x.template.trim(), 400)
  const bare = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '')
  // The account that keeps this template on its own hook list tells us the niche.
  const acct = (readDb().brand_accounts ?? []).find(a => (a.hooks ?? []).some(h => bare(h) === bare(template)))
  let why = ''
  for (let i = 0; i < 2; i++) {
    try {
      const got = await parseReply<{ hooks?: unknown[] }>(await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 1500,
        instructions: `You are Ed. Mandi picked a hook template for a script. Give her THREE finished versions, each ready to say out loud as the script's first line.
${FILL_LAW}
Keep the template's shape and rhythm in all three, but fill the gaps with a genuinely different moment each time. One or two short sentences. If it is a skit, invented everyday details and made-up names are fine; never name a real person or Mandi's children.
${acct ? nicheFor(acct.id) : x.from ? `THE NICHE: these templates are from her list “${cut(x.from, 120)}”.` : ''}
${HOOK_RULES}
${acct ? craftFor(acct.id) : CRAFT_RULES}
Reply ONLY with JSON: {"hooks":["","",""]}`,
        input: `THE TEMPLATE: ${template}
WHAT THE SCRIPT IS ABOUT (its belief): ${x.belief?.trim() || '(not picked yet: choose something this reader is living right now)'}
THE SCRIPT SO FAR:\n${cut(x.script?.trim() ?? '', 4000) || '(empty: the hook opens it)'}${x.avoid?.length ? `\n\nSHE HAS SEEN THESE. Go somewhere different:\n${x.avoid.slice(-12).map(a => `- ${cut(a, 300)}`).join('\n')}` : ''}` }))
      const hooks = [...new Set((got.hooks ?? []).map(h => String(h ?? '').trim()).filter(h => h && !hasGaps(h)))].slice(0, 3)
      if (hooks.length) return { hooks }
    } catch (e) { why = e instanceof Error ? e.message : '' }
  }
  return { error: `Ed couldn’t finish that hook${why ? ` (${why})` : ''}. Try again.` }
}
