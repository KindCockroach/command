import { NextRequest, NextResponse, after } from 'next/server'
import { openHandoff } from '@/lib/handoffs'
import { runHandoff } from '@/lib/agentRun'
import { fableText } from '@/lib/fable'
import { CRAFT_RULES } from '@/lib/craft'
import {
  upsertBrandAccount, upsertAudience, createTask,
  getAllBrandAccounts, getAllAudiences, audienceLine,
  upsertAvatar, getAllAvatars, createGoal, createWatchAccount,
  createProject, createEvent, createNote, createContent, logActivity,
} from '@/lib/db'
import type { BrandAccount, Audience, AvatarRecord, EventKind, ContentType, ContentStatus } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// ── The CEO's hands: actions Quick Capture is allowed to execute ──────────────
// A new account isn't a row — it's a launch: audience, avatar (if video),
// account, posting goal, watch list, launch project, calendar date, research
// direction, and the brief archived as lore.
type PlannedAction =
  | { action: 'create_account'; payload: Partial<BrandAccount> & { id: string } }
  | { action: 'create_audience'; payload: Partial<Audience> & { id: string } }
  | { action: 'create_avatar'; payload: Partial<AvatarRecord> & { id: string } }
  | { action: 'create_goal'; payload: { title: string; account_id?: string | null; target_per_week?: number; deadline?: string | null; notes?: string } }
  | { action: 'create_watch'; payload: { handle: string; platform?: string; niche?: string; why_watching?: string } }
  | { action: 'create_project'; payload: { name: string; description?: string; label?: string } }
  | { action: 'create_event'; payload: { title: string; date: string; time?: string; kind?: string; account_id?: string | null } }
  | { action: 'create_note'; payload: { title: string; body: string; tags?: string[] } }
  | { action: 'research_dig'; payload: { topic: string; account_id?: string | null } }
  | { action: 'create_task'; payload: { title: string; notes?: string; priority?: 'urgent' | 'high' | 'medium' | 'low'; due_date?: string | null } }
  | { action: 'create_content'; payload: { account_id: string; title?: string; onscreen_text?: string; caption?: string; hashtags?: string; image_prompt?: string; content_type?: string; media_url?: string; status?: string } }

function executeActions(actions: PlannedAction[], origin: string, media?: { url?: string; type?: string }) {
  const results: string[] = []
  let createdAccounts = 0
  for (const a of actions) {
    try {
      if (a.action === 'create_audience') {
        if (getAllAudiences().some(x => x.id === a.payload.id)) {
          results.push(`⚠ Skipped audience "${a.payload.id}" — one with that id already exists (nothing overwritten)`)
          continue
        }
        const aud = upsertAudience(a.payload)
        results.push(`👤 Audience created: ${aud.name} (${aud.id})`)
      } else if (a.action === 'create_avatar') {
        if (getAllAvatars().some(x => x.id === a.payload.id)) {
          results.push(`⚠ Skipped avatar "${a.payload.id}" — one with that id already exists (nothing overwritten)`)
          continue
        }
        const av = upsertAvatar(a.payload)
        results.push(`🎭 Avatar created: ${av.name} — ${av.tagline || av.niche} (saved — the Avatars tab was retired, so it has no HeyGen photo or voice linked)`)
      } else if (a.action === 'create_account') {
        if (getAllBrandAccounts().some(x => x.id === a.payload.id)) {
          results.push(`⚠ Skipped account "${a.payload.id}" — one with that id already exists (nothing overwritten)`)
          continue
        }
        const acc = upsertBrandAccount({ status: 'planned', ...a.payload })
        createdAccounts++
        results.push(`📱 Account created: ${acc.handle} — ${acc.topic} (status: planned)`)
      } else if (a.action === 'create_goal') {
        const g = createGoal({ title: a.payload.title, account_id: a.payload.account_id ?? null, target_per_week: a.payload.target_per_week ?? 5, deadline: a.payload.deadline ?? null, notes: a.payload.notes ?? '', active: true })
        results.push(`🎯 Goal set: ${g.title} — ${g.target_per_week}/week`)
      } else if (a.action === 'create_watch') {
        const w = createWatchAccount({ handle: a.payload.handle, platform: a.payload.platform ?? 'instagram', niche: a.payload.niche ?? '', why_watching: a.payload.why_watching ?? '', formats: [], buzzwords: [], keywords: [], notes: '' })
        results.push(`📡 Watching: ${w.handle} — ${w.why_watching || w.niche}`)
      } else if (a.action === 'create_project') {
        const validLabels = ['series', 'biz_dev', 'new_account', 'launch', 'general']
        const label = validLabels.includes(String(a.payload.label)) ? a.payload.label : 'new_account'
        const p = createProject({ name: a.payload.name, description: a.payload.description ?? '', label: label as never })
        results.push(`📁 Project opened: ${p.name}`)
      } else if (a.action === 'create_event') {
        const ev = createEvent({ title: a.payload.title, date: a.payload.date, time: a.payload.time ?? '', kind: (a.payload.kind ?? 'launch') as EventKind, account_id: a.payload.account_id ?? null, notes: '' })
        results.push(`📅 On the calendar: ${ev.title} — ${ev.date}`)
      } else if (a.action === 'create_note') {
        const n = createNote({ title: a.payload.title, body: a.payload.body, category: 'idea', tags: a.payload.tags ?? ['brief'] })
        results.push(`📝 Brief archived to Notes: ${n.title}`)
      } else if (a.action === 'research_dig') {
        // Fire the research desk without blocking the build — findings land in the Research tab + Notes
        fetch(new URL('/api/research', origin), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'dig', topic: a.payload.topic, accountId: a.payload.account_id ?? undefined, save: true }),
        }).catch(() => {})
        results.push(`🔬 Research dig started: "${a.payload.topic}" — findings will land in the Research tab + Notes in a few minutes`)
      } else if (a.action === 'create_task') {
        const t = createTask({ title: a.payload.title, notes: a.payload.notes ?? '', priority: a.payload.priority ?? 'medium', due_date: a.payload.due_date ?? null })
        results.push(`✅ Task created: ${t.title}`)
      } else if (a.action === 'create_content') {
        // A dropped video/image or a briefed post becomes a REAL, approvable post-card —
        // with the media attached. Never let media fall back to just a task.
        const acct = getAllBrandAccounts().find(x => x.id === a.payload.account_id)
        const mediaUrl = a.payload.media_url || media?.url || ''
        const isVideo = /\.(mp4|mov|webm|m4v)(\?|$)/i.test(mediaUrl)
        const c = createContent({
          title: a.payload.title || a.payload.onscreen_text?.slice(0, 60) || 'Quick Capture post',
          description: a.payload.caption || '',
          status: (a.payload.status as ContentStatus) || 'ready',
          type: (a.payload.content_type as ContentType) || (isVideo ? 'video' : mediaUrl ? 'image' : 'post'),
          platforms: [acct?.platform?.toLowerCase() ?? 'instagram'],
          tags: ['quick-capture'],
          notes: 'Filed by Quick Capture "You do it".',
          account_id: a.payload.account_id ?? null,
          media_url: mediaUrl,
          media_urls: mediaUrl ? [mediaUrl] : [],
          image_prompt: mediaUrl ? '' : (a.payload.image_prompt || ''),
          onscreen_text: a.payload.onscreen_text || '',
          hashtags: a.payload.hashtags || '',
          open_questions: [],
          river_source: 'quick-capture',
        })
        results.push(`🎬 Post-card filed under ${acct?.handle ?? a.payload.account_id}${mediaUrl ? ' (with your media attached)' : ''} — approve it in Accounts (card "${c.title}")`)
      }
    } catch (e) {
      results.push(`⚠ Failed ${a.action}: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }
  // The CEO always leaves a paper trail: review task after building accounts
  if (createdAccounts > 0) {
    const t = createTask({
      title: `Review the ${createdAccounts} new account${createdAccounts > 1 ? 's' : ''} RISE built — approve specs, then set them up on-platform`,
      notes: 'Quick Capture created these from your brief. Check voice, rules, colors, audience, and goals. New accounts are status:planned until you flip them active. Create the actual social accounts wherever they live (IG/TikTok/YouTube per each account\'s content_format note), and for avatar accounts link the HeyGen photo + voice in the Avatars tab.',
      priority: 'high',
    })
    results.push(`📋 Follow-up task: ${t.title}`)
  }
  return results
}

export async function POST(req: NextRequest) {
  const body = await req.json()

  // ── EXECUTE MODE: Mandi said "You do it" ────────────────────────────────────
  if (Array.isArray(body.executeActions)) {
    const results = executeActions(
      body.executeActions as PlannedAction[],
      new URL(req.url).origin,
      body.fileUrl ? { url: body.fileUrl, type: body.fileType } : undefined,
    )
    // Teach the station what was decided (best-effort)
    try {
      const { rememberConversation } = await import('@/lib/memory')
      rememberConversation(String(body.originalInput ?? 'Quick Capture execute'), results.join('\n'), 'ceo').catch(() => {})
    } catch { /* non-fatal */ }
    logActivity({ type: 'capture', title: 'RISE built from your capture', detail: results.slice(0, 2).join(' · ').slice(0, 120), icon: '🏗️', source: 'capture' })
    return NextResponse.json({ executed: true, results })
  }

  // ── TO MAN (Phase 8 A4): Quick Capture goes to Man immediately, as it is ─────
  // No sorting, no questions, no batching here: her words are saved to Notes untouched and handed
  // to Man (Commander), who reads them three ways and sends each piece where it belongs.
  if (body.toMan) {
    const text = String(body.input ?? '').trim()
    const file = body.fileUrl ? `\n\n📎 ${body.fileName || 'file'} (${body.fileType || 'file'}): ${body.fileUrl}` : ''
    if (!text && !file) return NextResponse.json({ error: 'Nothing to send.' }, { status: 400 })
    const words = `${text}${file}`.trim()
    const first = (text || body.fileName || 'A drop').split('\n')[0].slice(0, 80)
    const note = createNote({ title: `Quick Capture · ${first}`.slice(0, 120), body: words, category: 'idea', source: 'mine', tags: ['capture'], pinned: false })
    const h = openHandoff({ kind: 'her_note', from: 'mandi', to: 'commander', what: `Quick Capture: ${first}`, ref: { type: 'note', id: note.id }, note: words })
    after(async () => { await runHandoff(h.id) })
    return NextResponse.json({ sent: true, note_id: note.id, handoff_id: h.id, received: 'Sent to Man as it is, and saved to Notes. He’ll read it and hand each piece on; the receipts show in Activity.' })
  }

  // ── PLAN MODE (older): classify, interview, and propose ─────────────────────
  // Quick Capture no longer calls this (it sends to Man). Kept for any older caller.
  const { input, fileUrl, fileType, fileName } = body
  const context = [
    input && `USER INPUT: ${input}`,
    fileUrl && `FILE: ${fileName} (${fileType}) at ${fileUrl}`,
  ].filter(Boolean).join('\n')

  const roster = getAllBrandAccounts().map(a => `- id:"${a.id}" ${a.handle} — ${a.topic} (${a.status})`).join('\n')
  const audiences = getAllAudiences().map(a => `- id:"${a.id}" ${a.name} — ${audienceLine(a.id)}`).join('\n')

  const raw = await fableText({
    job: 'write_short',
    maxTokens: 12000,
    effort: 'medium',
    imageUrl: fileType?.startsWith('image') ? fileUrl : undefined,
    instructions: `You are RISE Command Center — Mandi Beck's CEO-grade intake portal. Everything she drops here, you can act on: sort content, create tasks, AND build whole new brand accounts with audiences when she briefs you.

EXISTING ACCOUNTS:
${roster || 'none'}

EXISTING AUDIENCES:
${audiences || 'none'}

Return ONLY valid JSON — no explanation, no markdown.

Core fields (always):
1. "received" — one warm, specific line proving you read what she gave (echo a real detail, her voice). Her receipt.
2. "understood" — TRUE only if you can act confidently. FALSE if missing something that changes the outcome; then ask 1-3 SHARP "questions" (never filler).
   For NEW ACCOUNT briefs, the interview covers what's genuinely missing among: the feel/voice, the audience (who is she), the topic/mission, handle/name ideas, AND "where does this account live — mostly static images (carousels) or avatar video?" (static accounts skip YouTube; avatar-video accounts should also go to YouTube). If she already gave it, don't ask it.
3. Standard sort fields (type/title/summary/route/avatar/avatar_reason/suggested_action/tags/priority/content_angles) as below.

CEO POWERS — "actions": when the input calls for building things, propose a complete "actions" array. Mandi will either review it or say "You do it."
- create_audience: full Audience spec — { "action": "create_audience", "payload": { id (slug), name (e.g. "Overwhelmed Dana"), emoji, snapshot, life_stage, tuesday_reality (her 9pm Tuesday in scene detail), pains[], pain_side_effects[] (what the pain COSTS her), desires[], exact_language[] (words SHE uses), objections[], buying_triggers[], watering_holes[], tried_already[], notes } }
- create_avatar (ONLY for avatar-video accounts): { "action": "create_avatar", "payload": { id (slug), name, emoji, tagline, niche, personality, voiceStyle, targetAudience, instagramHandle, primaryPlatform, accentColor (hex), bgColor (hex, light), systemPrompt (full voice constitution for this avatar), hookFormulas[] (4+), ctaTemplate } }
- create_account: full BrandAccount spec — { "action": "create_account", "payload": { id (slug), handle (@...), platform, status: "planned", priority, color (hex — fits the brand feel), emoji, brand_name, topic, bio, mission, content_format ("static carousels" | "avatar video + static mix" | etc — INCLUDE whether it goes to YouTube), underlying_message, problem_message, solution_message, transformation ("from X to Y"), the_how, tone, beliefs[], hooks[] (5+ scroll-stopping, specific), notes (THE ACCOUNT RULES — non-negotiables the generators obey), audience_id (link the audience you created), avatar_id (link the avatar, if video) } }
- create_goal: { "action": "create_goal", "payload": { title, account_id, target_per_week (posting cadence — new accounts usually 5), deadline (YYYY-MM-DD or null), notes } }
- create_watch: 3-5 per new account — accounts winning in that niche worth studying — { "action": "create_watch", "payload": { handle (@...), platform, niche, why_watching (what they do well that we want to learn) } }
- create_project: { "action": "create_project", "payload": { name (e.g. "Launch @handle"), description (the launch checklist: bio live, profile visual, first 9 posts, ManyChat keyword if there's an offer), label: "new_account" } }
- create_event: { "action": "create_event", "payload": { title, date (YYYY-MM-DD), time, kind: "launch", account_id } } — only if a date was given or agreed.
- create_note: archive the ORIGINAL BRIEF as lore — { "action": "create_note", "payload": { title ("📋 Brief: ..."), body (her brief verbatim + your read of it), tags: ["brief", account id] } }
- research_dig: for fact-based accounts (history, science, news) — { "action": "research_dig", "payload": { topic (what to research first), account_id } } — runs the research desk so content starts from real sources.
- create_task: { "action": "create_task", "payload": { title, notes, priority, due_date (YYYY-MM-DD or null) } }
- create_content: { "action": "create_content", "payload": { account_id (existing account), title, onscreen_text, caption, hashtags, image_prompt, content_type ("video"|"image"|"post"), media_url, status: "ready" } } — makes a REAL, approvable post-card. Its onscreen_text (a statement HOOK, never a question), caption (headline first line, never repeating the hook), and image_prompt MUST obey the CRAFT LAWS below — do not be lazy about them:
${CRAFT_RULES}

MEDIA & READY POSTS — NON-NEGOTIABLE: when she drops a VIDEO or IMAGE, or briefs a specific post for an EXISTING account, you MUST propose create_content (never leave a dropped video with only a task — that's the failure we're fixing). Compose the post in that account's voice; set media_url to the dropped FILE url exactly so the actual media rides on the card. A dropped video always becomes a post-card under its account. FORMAT RULES: a dropped VIDEO is a talking-head/avatar video — leave onscreen_text EMPTY (never stamp text on a video of a person talking); the written hook goes in the caption's first line. If the target account posts to YouTube, write a captivating YouTube-style title + a description that hooks before the fold (not a recycled IG one-liner). A dropped IMAGE keeps a single on-screen hook line. Obey the CRAFT SHAPE + YOUTUBE laws exactly.

A NEW ACCOUNT IS A LAUNCH, NOT A ROW. For every new-account brief propose the full kit in this order: audience → avatar (only if video) → account → goal → 3-5 watches → launch project → event (if dated) → brief-archive note → research_dig (if fact-based). Skip what genuinely doesn't apply — never pad.
Order actions so referenced things exist first (audience/avatar before account). If understood is false, still sketch draft actions from what you have — they'll improve after her answers.

Return this JSON:
{
  "received": "...",
  "understood": true | false,
  "questions": ["..."],
  "type": "content_idea | podcast | social_post | task | project | note | media | research | question | account_brief",
  "title": "...",
  "summary": "...",
  "route": "pipeline | tasks | projects | notes | media | assistants | accounts",
  "avatar": "account/avatar id or null",
  "avatar_reason": "... or null",
  "suggested_action": "...",
  "tags": ["..."],
  "priority": "high | medium | low",
  "content_angles": ["..."],
  "actions": [ ...only when there is something to build... ]
}`,
    input: context,
  })

  try {
    const match = raw.match(/\{[\s\S]*\}/)
    const parsed = match ? JSON.parse(match[0]) : null
    if (parsed) {
      if (!Array.isArray(parsed.questions)) parsed.questions = []
      if (!Array.isArray(parsed.actions)) parsed.actions = []
    }
    // Quick Capture teaches the station too (best-effort, non-blocking)
    try {
      const { rememberConversation } = await import('@/lib/memory')
      if (parsed?.summary) rememberConversation(String(input ?? ''), `${parsed.received ?? ''}\n${parsed.summary}`, 'ceo').catch(() => {})
    } catch { /* non-fatal */ }
    logActivity({ type: 'capture', title: `Captured: ${(parsed?.title || String(input).slice(0, 50) || 'something')}`.slice(0, 100), detail: parsed?.route ? `sorted → ${parsed.route}` : undefined, icon: '✨', source: 'capture' })
    return NextResponse.json({ classification: parsed, raw })
  } catch {
    return NextResponse.json({ error: 'Could not classify input', raw })
  }
}
