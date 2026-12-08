import { NextRequest, NextResponse } from 'next/server'
import { getAllContent, createContent, getBrandAccount, getWatchContext, getAudienceContext } from '@/lib/db'
import { craftFor } from '@/lib/craft'
import { fableText } from '@/lib/fable'
import type { ContentType } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

// Spin Another: ONE new card on the same account. Same tone, same characters, same format,
// a totally new script (new situation, new hook, new lines). The original is left alone.
export async function POST(req: NextRequest) {
  const { contentId, won } = await req.json()
  // From the Winner Loop: how the posted version did, so the new one keeps what worked.
  const wonLine = typeof won === 'string' && won.trim() ? `\nHOW THE ORIGINAL DID (it beat this account's typical post, so keep what made it work): ${won.trim().slice(0, 300)}` : ''
  const piece = getAllContent().find(c => c.id === Number(contentId))
  if (!piece) return NextResponse.json({ error: 'content not found' }, { status: 404 })

  const account = piece.account_id ? getBrandAccount(piece.account_id) : null
  const voice = account
    ? `ACCOUNT: ${account.handle} (${account.brand_name}) — ${account.topic}. Tone: ${account.tone}. ${account.offer ? `Offer: ${account.offer}.` : ''}\n${account.notes ? `NON-NEGOTIABLE RULES (obey exactly): ${account.notes}` : ''}`
    : 'VOICE: Mandi Beck — warm, direct, no fluff.'
  const chars = piece.characters ?? []

  try {
    const raw = await fableText({
      job: 'write_short',
      useClaude: true, json: true, maxTokens: 3000,
      instructions: `Write ONE brand-new post that is a sibling of the original: SAME tone, SAME energy and humor, SAME format${chars.length ? `, SAME characters (${chars.join(', ')}) — use exactly these, no new ones` : ''}.
Everything else is NEW: a different situation, a different hook, a different script, different lines. It must not reuse or paraphrase the original's hook, on-screen text, script or caption. Someone who saw both should feel "same show, new episode."
If the original script labels who speaks (e.g. "NAME: line"), label the new script the same way.
${voice}
${getWatchContext()}

${craftFor(piece.account_id)}

${getAudienceContext(account?.audience_id)}
CONTENT AUDIT RULES: lead with HER (reader's) problem, 3-second cold-stranger test, comment-keyword CTA matching the account, no links in captions.

Return ONLY valid JSON: { "title": "...", "onscreen_text": "...", "script": "the spoken/filmed script${piece.script ? '' : ' (empty string if this format has no script)'}", "caption": "full caption with CTA", "hashtags": "15-25 hashtags space-separated", "image_prompt": "visual prompt" }`,
      input: `ORIGINAL POST (#${piece.id}, ${piece.type.replace(/_/g, ' ')}):\nTitle: ${piece.title}\nOn-screen: ${piece.onscreen_text ?? ''}\nScript: ${piece.script ?? ''}\nCaption: ${piece.description}\nHashtags: ${piece.hashtags ?? ''}\nImage prompt: ${piece.image_prompt ?? ''}${wonLine}`,
    })
    const v = JSON.parse(raw.match(/\{[\s\S]*\}/)![0]) as Record<string, string>
    const card = createContent({
      title: v.title || `${piece.title} — another`,
      description: v.caption || '',
      status: 'ready',
      type: piece.type as ContentType,
      platforms: piece.platforms,
      tags: [...(piece.tags ?? []).filter(t => !['variation', 'copy', 'duplicate'].includes(t)), 'spin', `spin-of-${piece.id}`],
      notes: `Spun from #${piece.id}: same tone + characters, new script`,
      account_id: piece.account_id,
      script: v.script ?? '',
      onscreen_text: v.onscreen_text ?? '',
      hashtags: v.hashtags ?? piece.hashtags,
      image_prompt: v.image_prompt ?? piece.image_prompt,
      shoot_format: piece.shoot_format,
      characters: chars.length ? chars : undefined,
      characters_by: chars.length ? 'cap' : undefined,
      // no media/shoot-plan copy: a new script needs its own footage
      river_source: 'spin',
    })
    return NextResponse.json({ created: true, content: card })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not spin another' }, { status: 502 })
  }
}
