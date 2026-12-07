import { finishCaption, CAPTION_FORMAT } from '@/lib/finishCaption'
import { NextRequest, NextResponse } from 'next/server'
import { getAllContent, updateContent, getBrandAccount, getAudienceContext, readDb } from '@/lib/db'
import { ROLE_LINES } from '@/lib/roles'
import { capPlanFor } from '@/lib/quickCaption'
import { seriesPurpose } from '@/lib/cardOps'
import { craftFor } from '@/lib/craft'
import { fableText } from '@/lib/fable'
import { learnFromFeedback } from '@/lib/learn'
import { cut, escapeStringBreaks, extractJsonObject, parseKit } from '@/lib/jsonkit'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Recaption — rewrite ONLY the caption of an existing post, in place. Two modes:
//   • feedback given  → follow it exactly AND learn a durable rule from it (training)
//   • no feedback     → a meaningfully different caption ("🔁 another"), fresh angle
// Leaves the on-screen hook, script, and media untouched — she never has to delete
// the post to try again, and the previous version is recoverable via the card's undo.
export async function POST(req: NextRequest) {
  const { contentId, feedback } = await req.json().catch(() => ({}))
  if (!contentId) return NextResponse.json({ error: 'contentId required' }, { status: 400 })

  const piece = getAllContent().find(c => c.id === Number(contentId))
  if (!piece) return NextResponse.json({ error: 'content not found' }, { status: 404 })

  const account = piece.account_id ? getBrandAccount(piece.account_id) : null
  const voice = account
    ? `ACCOUNT: ${account.handle} (${account.brand_name}) — ${account.topic}. Tone: ${account.tone}. ${account.offer ? `Offer: ${account.offer}.` : ''}\n${account.notes ? `NON-NEGOTIABLE RULES (obey exactly): ${account.notes}` : ''}`
    : 'VOICE: Mandi Beck — warm, direct, no fluff.'
  const fb = String(feedback ?? '').trim()

  // Cap's brief for Ed: what this post is FOR. The campaign week + the account's weekly arc
  // (capPlanFor), and the series it belongs to with the other parts around it.
  let plan = ''
  try { plan = piece.account_id ? capPlanFor(piece.account_id) : '' } catch { plan = '' }
  const seriesName = piece.series?.name ?? ''
  const parts = seriesName
    ? readDb().content.filter(c => c.id !== piece.id && c.series?.name.toLowerCase() === seriesName.toLowerCase() && c.status !== 'archived')
        .sort((a, b) => (a.series?.part ?? 999) - (b.series?.part ?? 999)).slice(0, 8)
    : []
  const purpose = seriesPurpose(seriesName)
  const seriesBlock = seriesName
    ? `SERIES: "${seriesName}"${piece.series?.part ? ` — this is part ${piece.series.part}` : ''}.${purpose ? ` WHAT THIS SERIES IS FOR (her words — the caption serves this): ${purpose}.` : ''} The caption carries the series' purpose and reads as one part of the run (continuity with the parts around it, never a repeat of them).
${parts.length ? `Other parts:\n${parts.map(c => `- Part ${c.series?.part ?? '?'}: ${cut(c.title, 80)}${c.onscreen_text ? ` | hook: ${cut(c.onscreen_text, 120)}` : ''}${c.post_job ? ` | job: ${c.post_job}` : ''}`).join('\n')}` : ''}`
    : ''

  const prompt = `${voice}

${craftFor(piece.account_id)}

${getAudienceContext(account?.audience_id)}

Rewrite ONLY the caption for this existing post — same media, same moment. Do NOT change the on-screen hook.
CAP'S BRIEF — what this post is for (the caption serves this purpose, and its CTA falls in line with the campaign):
${plan || '(no campaign plan on this account: point the CTA to following or saving)'}
${piece.post_job ? `This post's one job: ${piece.post_job}` : ''}
${seriesBlock}

THE CAPTION SERVES THIS POST'S MESSAGE. Its message is what the on-screen hook, her words and the script below actually say. The caption picks up that exact thought and takes it further (the why, the turn, what it means for the reader). Never drift to a generic topic, a generic mom-life vibe, or anything the post isn't about.
Its first line is a DIFFERENT door into the SAME message than the on-screen hook (two-hooks rule): never repeat the hook's words. Never invent facts about her life; if a detail is missing, write around it.

THE POST:
On-screen hook (do NOT repeat it as the caption's first line): ${piece.onscreen_text ?? '(none)'}
${piece.source_context ? `Her original words behind this post: ${cut(piece.source_context, 3000)}\n` : ''}${piece.script ? `Script (what she says): ${cut(piece.script, 2500)}\n` : ''}${piece.transcript ? `What she actually says in the final: ${cut(piece.transcript, 3000)}\n` : ''}${fb ? 'Current caption' : 'Current caption (what she is replacing — do not reuse its angle or lines; it may be off-message)'}:
${piece.description ?? '(none)'}

${fb
  ? `MANDI'S FEEDBACK — follow it EXACTLY, it overrides everything else: ${fb}`
  : `Mandi wants ANOTHER option — write a meaningfully DIFFERENT caption: new angle, fresh first line, a different emotional door. Not a light reword of the current one.`}

${CAPTION_FORMAT}

Return ONLY valid JSON: { "caption": "the full ready-to-post caption with real line breaks, ending with ONE direct CTA that serves Cap's brief (the campaign or series), not a generic one", "hashtags": "3-5 single-word hashtags space-separated (keep the post's existing ones if they still fit)" }`

  try {
    const output = await fableText({
      job: 'write_short',
      instructions: `You are Ed. ${ROLE_LINES.ed} Mandi asked for another caption on one of her posts. Write it from Cap's brief: it serves this post's on-screen text and script AND the purpose of its series and campaign, in the account's voice, obeying her feedback and the craft laws. Return only valid JSON.`,
      useClaude: true,
      json: true,
      input: prompt,
      maxTokens: 2000,
      effort: 'medium',
    })
    // Captions are multi-line: real line breaks inside the JSON strings used to fail the parse.
    let parsed: { caption?: string; hashtags?: string } | null = null
    try { parsed = JSON.parse(escapeStringBreaks(extractJsonObject(output))) }
    catch { parsed = await parseKit(escapeStringBreaks(output)) as typeof parsed }
    if (!parsed?.caption?.trim()) throw new Error('Ed’s caption didn’t come back in a shape RISE can read. Nothing was changed. Try again.')
    const before = piece.description ?? ''
    const done = await finishCaption(parsed.caption, parsed.hashtags ?? piece.hashtags, piece.account_id)
    const nextCaption = done.description
    const updated = updateContent(piece.id, { description: done.description, hashtags: done.hashtags })
    // Feedback is a taste signal — turn it into durable voice lessons (training).
    const learned = fb
      ? await learnFromFeedback({ title: piece.title, accountId: piece.account_id, feedback: fb, before, after: nextCaption }).catch(() => [])
      : []
    return NextResponse.json({ recaptioned: true, content: updated, learned })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'recaption failed' }, { status: 502 })
  }
}
