import { NextRequest, NextResponse } from 'next/server'
import { fableText } from '@/lib/fable'
import { getAllContent, createContent, getBrandAccount, getWatchContext, getAudienceContext } from '@/lib/db'
import { craftFor } from '@/lib/craft'
import type { ContentType } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 300


// Duplicate a post. Original always stays put.
//   exact: true → the card's Copy button: a word-for-word clone (script, shoot plan, characters, media)
//                 on the same account or any other. No AI call.
//   otherwise   → a copy on ANOTHER account, re-voiced for it.
export async function POST(req: NextRequest) {
  const { contentId, exact, accountId: target } = await req.json()
  const piece = getAllContent().find(c => c.id === Number(contentId))
  if (!piece) return NextResponse.json({ error: 'content not found' }, { status: 404 })
  const accountId: string = target || (exact ? piece.account_id ?? '' : '')
  if (!accountId) return NextResponse.json({ error: 'accountId required' }, { status: 400 })
  const account = getBrandAccount(accountId)
  if (!account) return NextResponse.json({ error: 'account not found' }, { status: 404 })

  if (exact) {
    const sameAccount = accountId === piece.account_id
    const copy = createContent({
      title: piece.title,
      description: piece.description,
      status: piece.status === 'idea' ? 'idea' : 'ready',
      type: piece.type as ContentType,
      platforms: sameAccount ? piece.platforms : [account.platform.toLowerCase()],
      tags: [...(piece.tags ?? []).filter(t => t !== 'duplicate'), 'copy'],
      notes: `Copy of #${piece.id} (${piece.account_id ?? 'unassigned'})${piece.notes ? `\n${piece.notes}` : ''}`,
      account_id: accountId,
      script: piece.script,
      onscreen_text: piece.onscreen_text,
      hashtags: piece.hashtags,
      image_prompt: piece.image_prompt,
      media_urls: piece.media_urls,
      media_url: piece.media_url,
      audio_url: piece.audio_url,
      shoot_plan: piece.shoot_plan,
      shoot_format: piece.shoot_format,
      note_id: piece.note_id,
      source_context: piece.source_context,
      open_questions: piece.open_questions,
      characters: piece.characters,
      characters_by: piece.characters_by,
      quote: piece.quote ?? undefined,
      quote_format: piece.quote_format ?? undefined,
      river_source: 'copy',
    })
    return NextResponse.json({ duplicated: true, rewritten: false, content: copy, account })
  }
  if (accountId === piece.account_id) return NextResponse.json({ error: 'pick a different account to re-voice for' }, { status: 400 })

  const makeCopy = (fields: Partial<{ title: string; onscreen_text: string; caption: string; hashtags: string; image_prompt: string }>) =>
    createContent({
      title: fields.title || piece.title,
      description: fields.caption || piece.description,
      status: 'ready',
      type: piece.type as ContentType,
      platforms: [account.platform.toLowerCase()],
      tags: [...(piece.tags ?? []).filter(t => t !== 'variation'), 'duplicate'],
      notes: `Duplicated from #${piece.id} (${piece.account_id ?? 'unassigned'})`,
      account_id: accountId,
      onscreen_text: fields.onscreen_text ?? piece.onscreen_text,
      hashtags: fields.hashtags ?? piece.hashtags,
      image_prompt: fields.image_prompt ?? piece.image_prompt,
      media_urls: piece.media_urls,
      media_url: piece.media_url,
      river_source: 'duplicate',
    })

  try {
    const raw = await fableText({
      job: 'write_short',
      useClaude: true, json: true, maxTokens: 3000,
      instructions: `Re-voice this post for a different account. Keep the core idea; rewrite it in the new account's voice and rules.
NEW ACCOUNT: ${account.handle} (${account.brand_name}) — ${account.topic}. Tone: ${account.tone}. ${account.offer ? `Offer: ${account.offer}.` : ''}
${account.notes ? `NON-NEGOTIABLE RULES (obey exactly): ${account.notes}` : ''}
${getWatchContext()}

${craftFor(accountId)}

${getAudienceContext(account?.audience_id)}
CONTENT AUDIT RULES: lead with HER (reader's) problem, 3-second cold-stranger test, comment-keyword CTA for this account, no links in captions.
Return ONLY valid JSON: { "title": "...", "onscreen_text": "...", "caption": "full caption with CTA", "hashtags": "15-25 hashtags space-separated", "image_prompt": "visual prompt fitting the new account" }`,
      input: `ORIGINAL:\nTitle: ${piece.title}\nOn-screen: ${piece.onscreen_text}\nCaption: ${piece.description}\nHashtags: ${piece.hashtags}\nImage prompt: ${piece.image_prompt}`,
    })
    const parsed = JSON.parse(raw.match(/\{[\s\S]*\}/)![0])
    return NextResponse.json({ duplicated: true, content: makeCopy(parsed), account })
  } catch {
    // Re-voice failed — still duplicate verbatim so nothing is lost
    return NextResponse.json({ duplicated: true, rewritten: false, content: makeCopy({}), account })
  }
}
