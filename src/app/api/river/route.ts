import { NextRequest, NextResponse } from 'next/server'
import { getAllBrandAccounts, getWatchContext, createContent, createNote, createTask, createEvent, audienceLine, getLoreContext } from '@/lib/db'
import { goalContext } from '@/lib/goalProgress'
import type { ContentType, EventKind, BrandAccount } from '@/lib/db'
import { CRAFT_RULES } from '@/lib/craft'
import { fableText } from '@/lib/fable'
import { capHashtags, withHashtags } from '@/lib/hashtags'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// If the user explicitly names an account in the input ("for @mandij0y",
// "For Mandij0y", "account sage"), that is LAW — the River must route there and
// never re-sort. Returns the matched account id, or null.
function detectNamedAccount(input: string, accounts: BrandAccount[]): string | null {
  const text = ` ${input.toLowerCase()} `
  for (const a of accounts) {
    const tokens = [a.handle.replace(/^@/, ''), a.id, a.brand_name ?? '']
      .map(t => t.toLowerCase().trim())
      .filter(t => t.length >= 3)
    for (const tok of tokens) {
      if (text.includes('@' + tok) || text.includes('for ' + tok) || text.includes('account ' + tok)) return a.id
    }
  }
  return null
}

type RiverVerdict = {
  kind: 'content' | 'task' | 'event'
  // task fields
  task_title?: string
  task_notes?: string
  task_priority?: 'urgent' | 'high' | 'medium' | 'low'
  task_due?: string | null
  // event fields
  event_title?: string
  event_date?: string
  event_time?: string
  event_kind?: string
  // content fields
  stands_alone: boolean
  account_id: string | null
  account_reason: string
  title: string
  body: string
  onscreen_text: string
  image_prompt: string
  hashtags: string
  content_type: string
  needs: ('media' | 'research' | 'answers')[]
  open_questions: string[]
  research_topic: string | null
}

// The River: every stream (capture, story, vision, podcast, avatars, projects)
// flows through here. It sorts raw input to the right account, decides whether
// it can stand alone, researches what it can, and composes a complete post-card
// — or parks it with the exact questions only Mandi can answer.
export async function POST(req: NextRequest) {
  const { input, source, mediaUrl, mediaType, accountId } = await req.json()
  if (!input?.trim() && !mediaUrl) return NextResponse.json({ error: 'input or media required' }, { status: 400 })
  const isStillImage = mediaUrl && (mediaType?.startsWith('image') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(mediaUrl))

  const accounts = getAllBrandAccounts().filter(a => a.status === 'active' || a.status === 'restricted')
  const watchContext = getWatchContext()

  const accountList = accounts.map(a =>
    `- id:"${a.id}" ${a.handle} (${a.platform}) — ${a.topic}. Mission: ${a.mission}. Tone: ${a.tone}.${a.content_format ? ` Format: ${a.content_format}.` : ''} ${a.offer ? `Offer: ${a.offer} (${a.offer_price})` : ''}${a.notes ? ` ⚠ RULES: ${a.notes}` : ''}${audienceLine(a.audience_id) ? ` 👤 ${audienceLine(a.audience_id)}` : ''}`
  ).join('\n')

  const goalList = await goalContext()

  // An account passed in directly (e.g. Notes "Send To") wins; otherwise detect one
  // she named in the text. Either way it overrides all sorting.
  const namedAccount = (typeof accountId === 'string' && accountId.trim())
    ? accountId.trim()
    : (input ? detectNamedAccount(String(input), accounts) : null)
  const directive = namedAccount
    ? `\n\n⚠ USER-DIRECTED ACCOUNT (LAW): the user explicitly routed this to "${namedAccount}". For kind:content you MUST set account_id to "${namedAccount}" and write in THAT account's voice. Do NOT choose any other account, no matter how well another fits.`
    : ''

  const triage = await fableText({ job: 'write_short',
    // 8000 (was 4000): a full carousel (8-9 slides of on-screen text + a rich
    // caption) as JSON overran 4000, truncating the JSON → parse fail → the card
    // came back as "couldn't compose." 8000 lets a full carousel finish.
    maxTokens: 8000,
    effort: 'medium',
    useClaude: true, // Opus writes the caption (text drops); image drops fall back to 4o vision
    imageUrl: isStillImage ? mediaUrl : undefined,
    instructions: `You are the RIVER — the sorting-hat brain of Mandi Beck's content command center. Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.
Raw ideas, stories, fragments, tasks, and images flow in from every tab. Your job:

0. CLASSIFY FIRST — is this input a TASK, an EVENT, or CONTENT?
   - TASK: a to-do directed at Mandi herself ("remind me to...", "I need to call...", "upload the podcast", "email the school"). Set kind:"task" and fill task_title (imperative, short), task_notes, task_priority (urgent/high/medium/low), task_due (YYYY-MM-DD if a date/day is mentioned, else null). Skip all content fields.
   - EVENT: a dated happening ("workshop goes live July 10", "twins' birthday on the 15th", "launch next Friday"). Set kind:"event" and fill event_title, event_date (YYYY-MM-DD — resolve relative dates from today's date above), event_time (HH:MM or ""), event_kind (launch/promo/holiday/personal/trend/other). Skip content fields.
   - CONTENT: everything else — an idea, story, observation, or fragment meant to become a post. Set kind:"content" and continue below.

For kind:"content" only:
1. SORT: pick the ONE best account for this input from the roster below (prioritize accounts tied to active goals). If an account lists ⚠ RULES, obey them — never sort content to an account whose rules exclude that topic (e.g. don't put avatar/monetization talk on a jobs-and-training podcast channel).
2. JUDGE: can this stand alone as a complete post, or does it need something?
   - "research": facts/stats/context you can supply yourself — supply them, don't flag them.
   - "media": it truly requires a photo/video only Mandi can capture (her kids, her face, her home). An AI image prompt does NOT count as needing media.
   - "answers": it's missing personal specifics ONLY Mandi knows (which kid, what happened next, real numbers, permission to share). Ask 1-3 sharp questions max.
3. COMPOSE: if it stands alone (or you researched the gaps), write the COMPLETE post in the account's voice.

CONTENT AUDIT RULES for composed posts: lead with HER (the reader's) specific problem, pass the 3-second cold-stranger test, end with the account's comment-keyword CTA. If the chosen account lists ⚠ RULES, obey them literally.

${CRAFT_RULES}
${getLoreContext(String(input))}
${watchContext}

Return ONLY valid JSON:
{
  "kind": "content" | "task" | "event",
  "task_title": "...", "task_notes": "...", "task_priority": "urgent|high|medium|low", "task_due": "YYYY-MM-DD" | null,
  "event_title": "...", "event_date": "YYYY-MM-DD", "event_time": "HH:MM" | "", "event_kind": "launch|promo|holiday|personal|trend|other",
  "stands_alone": boolean,
  "account_id": "id from roster" | null,
  "account_reason": "one sentence why this account",
  "title": "short internal title",
  "body": "full post caption, ready to paste-and-post. FORMAT WITH BREATHING ROOM using real line breaks (\\n): a punchy hook line on its own, then a blank line, then the body in SHORT 1-2 sentence paragraphs each separated by a blank line, then a blank line before the CTA on its own line. No wall of text. Do NOT put hashtags in here — they go in the hashtags field. Empty string if it can't stand alone.",
  "onscreen_text": "text overlay / opening on-screen line",
  "image_prompt": "detailed AI image/video prompt for the visual",
  "hashtags": "12-20 single-word hashtags, space-separated, NEVER a space inside a tag — camelCase any multi-word idea (e.g. #presenceOverPerfection #innerChild)",
  "content_type": "MATCH the chosen account's Format: video-first accounts (reels, talking-to-camera, personal shares) → 'video'; carousel/static-image accounts → 'image'; only use 'post' when the account is genuinely text-first. Never default everything to 'post'.",
  "needs": ["media" | "answers"],
  "open_questions": ["question only Mandi can answer", ...],
  "research_topic": "topic you researched and folded in, or null"
}`,
    input: isStillImage
      ? `ACCOUNT ROSTER:\n${accountList}\n\nACTIVE GOALS (weight sorting toward these):\n${goalList || 'none set'}\n\nSOURCE STREAM: ${source ?? 'capture'}\n\nAn IMAGE is attached — Mandi wants this actual image filed under the account it fits. LOOK at it, decide which account it belongs to, and write the post AROUND it (never describe the image; add value the picture can't). It stands alone (media is provided).${directive}\n\nHER NOTE:\n${input}`
      : `ACCOUNT ROSTER:\n${accountList}\n\nACTIVE GOALS (weight sorting toward these):\n${goalList || 'none set'}\n\nSOURCE STREAM: ${source ?? 'capture'}${directive}\n\nRAW MATERIAL TO TRANSFORM — this is what Mandi handed you to BUILD FROM, not to restate. Do NOT paraphrase or summarize it. Assess it, find the golden thread, and write an ELEVATED post with a real arc that adds a beat/image/turn she didn't spell out. If she included fixed pieces (on-screen text, a headline, a last line), keep those exact as anchors and write NEW richer body between them:\n${input}`,
  })

  let verdict: RiverVerdict
  try {
    const match = triage.match(/\{[\s\S]*\}/)
    verdict = JSON.parse(match![0])
  } catch {
    return NextResponse.json({ error: 'River could not parse this input', raw: triage }, { status: 502 })
  }

  // Safety net: if she named an account, force it — never let the sort override her.
  if (verdict.kind === 'content' && namedAccount && verdict.account_id !== namedAccount) {
    verdict.account_id = namedAccount
    verdict.account_reason = `You named ${namedAccount}, so it's routed there. (Your stated account is law.)`
  }

  // Phase 8 · B7: journal entries and stories never auto-become tasks or calendar events.
  // Writing from the Story tab (Full Send, Story Studio) only ever becomes a post, or nothing.
  if ((source === 'story' || source === 'journal') && (verdict.kind === 'task' || verdict.kind === 'event')) {
    return NextResponse.json({ error: 'That read like a to-do, so nothing was filed: story and journal writing never turns into a task. Process it again to make a post from it.' })
  }

  // Task capture: "remind me to..." → straight to the Tasks panel
  if (verdict.kind === 'task' && verdict.task_title) {
    const today = new Date().toISOString().split('T')[0]
    const task = createTask({
      title: verdict.task_title,
      notes: verdict.task_notes ?? '',
      priority: verdict.task_priority ?? 'medium',
      status: verdict.task_due && verdict.task_due <= today ? 'today' : verdict.task_due ? 'this_week' : 'today',
      due_date: verdict.task_due ?? null,
    })
    return NextResponse.json({ kind: 'task', task })
  }

  // Event capture: "workshop July 10" → onto the Goals calendar
  if (verdict.kind === 'event' && verdict.event_title && verdict.event_date) {
    const event = createEvent({
      title: verdict.event_title,
      date: verdict.event_date,
      time: verdict.event_time ?? '',
      kind: (verdict.event_kind as EventKind) ?? 'other',
      notes: `Captured via the river: "${String(input).slice(0, 200)}"`,
    })
    return NextResponse.json({ kind: 'event', event })
  }

  // Always keep a verbatim copy of direct captures in Notes — the raw-idea vault.
  // (Only for hand-typed capture sources; processed streams like story/podcast store their own way.)
  const rawSources = ['capture', 'quick-capture', 'kanban', 'daily', 'station-chat']
  if (rawSources.includes(source ?? 'capture')) {
    try {
      const words = String(input).trim()
      createNote({
        title: `💡 ${words.slice(0, 56)}${words.length > 56 ? '…' : ''}`,
        body: words,
        category: 'idea',
        tags: ['raw-capture', verdict.account_id ?? 'unsorted'],
      })
    } catch { /* vault write is best-effort */ }
  }

  // If the river researched something, store the research to Notes (storage, not the river)
  if (verdict.research_topic) {
    try {
      createNote({
        title: `Research: ${verdict.research_topic}`,
        body: `Auto-researched by the River while composing "${verdict.title}".\nSource input: ${String(input).slice(0, 300)}`,
        category: 'framework',
        tags: ['river-research', verdict.account_id ?? 'general'],
      })
    } catch { /* research note is best-effort */ }
  }

  // With a real image attached, the post stands alone (the visual IS the media)
  const complete = (verdict.stands_alone && !!verdict.body) || (!!mediaUrl && !!verdict.body)
  // YouTube only takes video — talking-head scripts (record or HeyGen) or faceless
  // shorts, never a still image or carousel.
  const acctPlatform = verdict.account_id ? accounts.find(a => a.id === verdict.account_id)?.platform : undefined
  const isYouTube = (acctPlatform ?? '').toLowerCase() === 'youtube'
  const rawType = (verdict.content_type as ContentType) || (mediaUrl ? 'image' : 'post')
  const finalType = isYouTube ? 'video' : rawType
  // SAFETY NET — never ship a hook-less card (the #1033 bug: composer returned a
  // caption but no on-screen text, so the card had empty slides). A talking-head /
  // avatar video legitimately has no on-screen text; every other format needs at
  // least a hook, so backfill it from the caption's first line when it's missing.
  let onscreen = verdict.onscreen_text || ''
  if (complete && !onscreen.trim() && finalType !== 'video' && !mediaUrl) {
    onscreen = (verdict.body || '').split('\n').map((s: string) => s.trim()).find(Boolean) || ''
  }
  const cappedTags = capHashtags(verdict.hashtags || '')
  const piece = createContent({
    title: verdict.title || 'River capture',
    // A parked item has no finished caption yet — keep the caption box EMPTY and
    // stash the raw brief in notes, so "this is what posts" never shows meta text.
    // When complete, the hashtags ride INSIDE the caption (caption box), not a hidden field.
    description: complete ? withHashtags(verdict.body || '', cappedTags) : '',
    status: complete ? 'ready' : 'idea',
    type: finalType,
    platforms: verdict.account_id ? [accounts.find(a => a.id === verdict.account_id)?.platform.toLowerCase() ?? 'instagram'] : [],
    tags: ['river', source ?? 'capture'],
    // Keep meta/analysis OUT of notes and the caption. The routing rationale is
    // internal reasoning, not creator notes; the raw original is preserved in
    // source_context (shown on the card as "the original" behind any questions).
    notes: '',
    account_id: verdict.account_id,
    // Real uploaded media beats a prompt — attach it; only keep a prompt when there's no image
    media_url: mediaUrl || '',
    media_urls: mediaUrl ? [mediaUrl] : [],
    image_prompt: mediaUrl ? '' : (verdict.image_prompt || ''),
    onscreen_text: onscreen,
    hashtags: cappedTags,
    open_questions: complete ? [] : (verdict.open_questions ?? []),
    river_source: source ?? 'capture',
    source_context: String(input ?? ''),
  })

  return NextResponse.json({
    kind: 'content',
    complete,
    piece,
    account: accounts.find(a => a.id === verdict.account_id) ?? null,
    needs: complete ? [] : verdict.needs,
    open_questions: complete ? [] : verdict.open_questions,
    researched: verdict.research_topic,
  })
}
