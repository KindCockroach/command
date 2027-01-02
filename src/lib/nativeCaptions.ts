// The same post, captioned natively for Facebook, TikTok and YouTube (Jan 2 2027).
// Mandi posts these by hand (Instagram often can't pass a post on, e.g. more than one sound), so each
// gets its own words. They live in the card's platform_posts, marked `native`: they never hold up or
// change the card's own status. Her own words, and anything scheduled or posted, are never written
// over unless she asks for that one box.
import { readDb, getAudienceContext, getBrandAccount, type EdVerdict } from './db'
import { setPlatformPost, normPlatform, cardMediaView } from './cardMedia'
import { NATIVE_PLATFORMS, PLATFORM_CRAFT, fitPlatform, joinYouTube } from './platformCraft'
import { craftFor } from './craft'
import { fableText } from './fable'
import { readTagged, cut } from './jsonkit'
import { ROLE_LINES } from './roles'
import { capReview } from './review'
import { closeGaps } from './hookFill'
import { slotJobText } from './capCampaign'
import { trendPicksForWriter } from './trendPicks'

const busy = new Set<number>()

export async function writeNativeCaptions(id: number, opts: { platform?: string; note?: string } = {}) {
  if (busy.has(id)) return { error: 'Ed is already writing these.' }
  busy.add(id)
  try { return await write(id, opts) } finally { busy.delete(id) }
}

async function write(id: number, opts: { platform?: string; note?: string }) {
  const find = () => readDb().content.find(x => x.id === id)
  const c = find()
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  const caption = (c.description ?? '').trim()
  if (!caption) return { error: 'Write the main caption first, so Ed knows what this post says.' }
  const acct = c.account_id ? getBrandAccount(c.account_id) : null
  const main = normPlatform(acct?.platform ?? '')
  const one = opts.platform ? normPlatform(opts.platform) : ''
  if (one && !(NATIVE_PLATFORMS as readonly string[]).includes(one)) return { error: 'Ed writes Facebook, TikTok and YouTube here.' }
  const open = (p: string) => {
    const pp = (find()?.platform_posts ?? []).find(x => x.platform === p)
    if (pp && pp.status !== 'draft') return false
    return one ? true : !(pp?.written_by === 'mandi' && pp.caption.trim())
  }
  const targets = (one ? [one] : [...NATIVE_PLATFORMS]).filter(p => p !== main && open(p))
  if (!targets.length) return { error: one ? `${one} is already scheduled or posted, so its caption stays.` : 'Nothing to write: these are your own words, or already posted.' }

  const note = (opts.note ?? '').trim().slice(0, 1000)
  const now = (p: string) => (c.platform_posts ?? []).find(x => x.platform === p)?.caption?.trim() ?? ''
  const instructions = `${craftFor(c.account_id)}

${getAudienceContext(acct?.audience_id)}

You are Ed. ${ROLE_LINES.ed} The ${main || 'main'} caption for this post is done. Mandi posts the same video or images by hand on the platforms below. Write each one natively: the SAME message and facts, but a different opening line, length and rhythm, for how that platform's people read. Someone who follows her in two places should never see the same caption twice. Don't trim or reword the ${main || 'main'} caption; start again from the message.
These platform rules win over the general length and hashtag rules above:
${targets.map(p => `- ${PLATFORM_CRAFT[p]}`).join('\n')}
Every first line is a different door from the on-screen text. Keep her voice and the account's rules. Never invent facts about her life or the video. Never mention another platform.
Answer in exactly this shape and nothing else, with real line breaks inside the tags:
${targets.map(p => p === 'YouTube' ? '<youtube_title>the title</youtube_title>\n<youtube_description>the description, then its hashtags</youtube_description>' : `<${p.toLowerCase()}>the ${p} caption, then its hashtags</${p.toLowerCase()}>`).join('\n')}`
  const facts = [
    acct && `ACCOUNT: ${acct.handle} (${acct.brand_name}): ${acct.topic}. Tone: ${acct.tone}.${acct.notes ? `\nNON-NEGOTIABLE: ${acct.notes}` : ''}`,
    `POST: ${c.title} (${c.type})${c.post_job ? `\nIts one job: ${c.post_job}` : ''}`,
    c.onscreen_text && `ON-SCREEN TEXT: ${cut(c.onscreen_text, 1500)}`,
    (c.transcript || c.script) && `WHAT SHE SAYS:\n${cut((c.transcript || c.script)!, 3000)}`,
    `THE ${(main || 'main').toUpperCase()} CAPTION:\n${cut(caption, 3000)}`,
    c.source_context && `HER OWN WORDS BEHIND IT:\n${cut(c.source_context, 1500)}`,
    slotJobText(id),
    trendPicksForWriter(c.account_id).text,
    note && `MANDI'S NOTE (wins over everything else):\n${note}${one && now(one) ? `\nThe ${one} caption she is talking about:\n${now(one)}` : ''}`,
    one && !note && now(one) && `She wants a fresh ${one} caption. Don't reuse this one's angle:\n${now(one)}`,
  ].filter(Boolean).join('\n\n')

  const ask = async (extra = '') => {
    // Tags, not JSON: quotes and line breaks in a caption can't break them.
    const out = await fableText({ job: 'write_short', useClaude: true, maxTokens: 2500, instructions, input: facts + extra })
    const raw = Object.fromEntries(targets.map(p => [p, p === 'YouTube'
      ? joinYouTube(readTagged(out, 'youtube_title') ?? '', readTagged(out, 'youtube_description') ?? '')
      : readTagged(out, p.toLowerCase()) ?? '']))
    const filled = await closeGaps(raw, c.account_id, c.title)
    return Object.fromEntries(targets.map(p => [p, fitPlatform(filled[p] ?? '', p, c.account_id)])) as Record<string, string>
  }
  const check = (text: string, p: string) => capReview(c, { platform: p, caption: text })

  let captions: Record<string, string>
  try {
    captions = await ask()
    // Cap's check; anything he sends back gets one rewrite.
    const back = targets.filter(p => captions[p] && check(captions[p], p).verdict === 'sent_back')
    if (back.length) {
      const again = await ask(`\n\nCAP SENT THESE BACK. Fix exactly this:\n${back.map(p => `- ${p}: ${check(captions[p], p).reasons.join(' ')}\n  Your draft: ${captions[p]}`).join('\n')}`).catch(() => null)
      if (again) for (const p of back) if (again[p]) captions[p] = again[p]
    }
  } catch (e) { return { error: `Ed couldn’t write these: ${e instanceof Error ? e.message : 'no answer'}. Nothing was changed.` } }

  const written: string[] = []
  for (const p of targets) {
    // She may have typed or posted while Ed wrote.
    if (!captions[p] || !open(p) || ((find()?.platform_posts ?? []).find(x => x.platform === p)?.caption?.trim() ?? '') !== now(p)) continue
    const v = check(captions[p], p)
    const ed: EdVerdict = { verdict: v.verdict, reasons: v.reasons, round: 1, checked_at: new Date().toISOString(), ...(v.verdict === 'sent_back' ? { needs_you: true } : {}) }
    const r = setPlatformPost(id, p, { caption: captions[p], ed, native: true }, 'ed')
    if (!('error' in r)) written.push(p)
  }
  if (!written.length) return { error: 'Ed came back empty, or you changed these while he was writing. Nothing was changed.' }
  return { written, view: cardMediaView(id) }
}
