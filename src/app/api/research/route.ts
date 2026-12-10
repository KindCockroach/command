import { NextRequest, NextResponse } from 'next/server'
import { researchWithWeb } from '@/lib/fable'
import {
  getResearchBriefs, getTodaysBrief, saveResearchBrief, getResearchBrief, setResearchBriefNote,
  getBrandAccount, getAudienceContext, createNote,
} from '@/lib/db'
import type { ResearchItem, ResearchBrief } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const ITEM_SHAPE = `Each item: { "headline": "the story in one line", "source": "publication name", "url": "link", "why_it_matters": "why Mandi specifically should care — one sharp sentence", "talk_track": "the angle if she speaks to it on AI Mom Podcast — a hook, not a summary" }`

function parseItems(raw: string): { items: ResearchItem[]; summary: string; deep_dive: string } {
  const match = raw.match(/\{[\s\S]*\}/)
  const parsed = match ? JSON.parse(match[0]) : {}
  return {
    items: Array.isArray(parsed.items) ? parsed.items : [],
    summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    deep_dive: typeof parsed.deep_dive === 'string' ? parsed.deep_dive : '',
  }
}

// Build the readable note body for a dig: KEY TAKEAWAY up top, RISE's in-depth
// write-up in the middle, real SOURCES with links at the bottom. Falls back to a
// clean assembly if the model didn't return a deep_dive.
function digNoteBody(topic: string, summary: string, deep_dive: string, items: ResearchItem[]): string {
  const sources = items.length
    ? '\n\n## Sources\n' + items.map((i, n) => `${n + 1}. [${i.source}] ${i.headline}\n   ${i.url}`).join('\n')
    : ''
  if (deep_dive && deep_dive.length > 400) {
    // Model already wrote the takeaway + body; just guarantee sources are appended.
    return /##\s*sources/i.test(deep_dive) ? deep_dive : deep_dive + sources
  }
  // Fallback assembly (older/short responses)
  return `## Key takeaway\n${summary}\n\n## What RISE found\n${items.map(i => `**${i.headline}** — ${i.why_it_matters} Angle for the podcast: ${i.talk_track}`).join('\n\n')}${sources}`
}

// The dig itself, callable from multiple actions
async function runDig(topic: string, accountId?: string | null, save?: boolean) {
  const account = accountId ? getBrandAccount(accountId) : null
  const accountCtx = account
    ? `\nThis research feeds the account ${account.handle} (${account.brand_name}) — ${account.topic}. Mission: ${account.mission}. ${getAudienceContext(account.audience_id)}\nPrioritize findings that become CONTENT for this account: real names, real numbers, real studies — never invent, and note anything uncertain with "VERIFY:".`
    : ''

  const raw = await researchWithWeb({
    // 6 (was 10): 10 web searches + adaptive thinking could push the run past the
    // 300s platform cap, killing it with no result ("nothing came up"). 6 keeps it
    // deep enough while finishing in time.
    maxSearches: 6,
    maxTokens: 4000,
    instructions: `You are RISE's research desk — a rigorous, intelligent researcher for Mandi Beck. Search the live web deeply on the topic given. Prefer primary sources: peer-reviewed research, .gov/.edu, established journalism — over blogs and content farms. Real facts only; flag anything uncertain with "VERIFY:".${accountCtx}

You will write a real briefing she can READ to educate herself — not a list of links. It must:
- open with a one-line **KEY TAKEAWAY** (the single most important thing she should walk away knowing);
- run at least 500 words of substance in her registers — plain, intelligent, specific: what's actually happening, the real numbers/names/dates, why sources disagree, and what it means for a mom raising kids into this economy;
- weave in the evidence as she reads (name the source inline, e.g. "according to Pew…") — never hand-wave;
- close with the concrete SOURCES (every claim traceable to a real link).

Return ONLY valid JSON:
{
  "summary": "one-paragraph synthesis (this is the KEY TAKEAWAY, expanded to ~3 sentences)",
  "deep_dive": "the full markdown briefing (500+ words). Start with '## Key takeaway' then one sharp line. Then '## The full picture' with several rich paragraphs (use ### sub-heads where it helps). Then '## What this means for you' — 2-4 sentences making it personal to Mandi. Then '## Sources' — a numbered list, each as 'Publication — headline' on one line and the full URL on the next. Real markdown, real links.",
  "items": [ ...3 to 6 of the strongest findings/articles... ]
}
${ITEM_SHAPE}`,
    input: `Dig into: ${topic}`,
  })
  const { items, summary, deep_dive } = parseItems(raw)
  if (!items.length) return null
  const brief = saveResearchBrief({
    date: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }),
    kind: 'dig', topic: topic.trim(), account_id: account?.id ?? null, items, summary,
  })
  if (save) {
    try {
      createNote({
        title: `🔬 Research: ${topic.trim().slice(0, 60)}`,
        body: digNoteBody(topic, summary, deep_dive, items),
        category: 'idea',
        source: 'rise',
        tags: ['research', account?.id ?? 'general'],
      })
    } catch { /* best-effort */ }
  }
  return brief
}

// Every daily brief is filed as a Note so the headlines and links are kept for good and
// searchable with the rest of her notes. Safe to call twice: a brief files once.
function fileBriefAsNote(brief: ResearchBrief): number | null {
  if (brief.note_id) return brief.note_id
  try {
    const day = new Date(brief.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    const body = [
      brief.summary ? `## Today's read\n${brief.summary}` : '',
      '## Must-reads',
      ...brief.items.map((it, n) => `${n + 1}. **${it.headline}** (${it.source})\n   ${it.url}\n   Why it matters: ${it.why_it_matters}\n   🎙 Angle: ${it.talk_track}`),
    ].filter(Boolean).join('\n\n')
    const note = createNote({ title: `🔬 Research brief: ${day}`, body, category: 'idea', source: 'rise', tags: ['research', 'research-brief'] })
    setResearchBriefNote(brief.id, note.id)
    brief.note_id = note.id
    return note.id
  } catch { return null }
}

// The daily brief takes ~3 minutes (live web search). Holding one HTTP request open that long
// failed whenever the connection dropped (phone sleeps, tab switches, proxy limits), so it runs
// in the background: POST starts it, the button polls GET until today's brief is there.
let briefJob: Promise<unknown> | null = null
let briefError: { message: string; at: number } | null = null

async function generateDailyBrief() {
  const raw = await researchWithWeb({
    maxSearches: 6, // was 10 — keep the daily brief under the 300s platform cap so it doesn't time out to nothing
    instructions: `You are RISE's research desk — a very intelligent reader curating for Mandi Beck: mom of four, AI educator, host of AI Mom Podcast, building AI-powered content businesses. Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' })}.

Search the live web and pick the 3-5 articles she MUST be aware of today across: (1) AI news — real developments, not hype cycles; (2) the job market — especially how AI is reshaping work; (3) nationwide trends in education relevant to report on. The bar: does this inform her economic awareness, or is it something she'd speak to on the podcast? Skip press releases, listicles, and anything a week stale unless it's still the story.

Return ONLY valid JSON: { "summary": "one-paragraph read of today's landscape in plain English", "items": [ ...3 to 5 items... ] }
${ITEM_SHAPE}`,
    input: 'Curate today\'s must-read brief.',
  })
  const { items, summary } = parseItems(raw)
  if (!items.length) throw new Error('Research came back empty — try again in a minute')
  const brief = saveResearchBrief({
    date: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }),
    kind: 'daily', topic: 'daily brief', account_id: null, items, summary,
  })
  fileBriefAsNote(brief)
  return brief
}

function startDailyBrief() {
  if (briefJob) return
  briefError = null
  briefJob = generateDailyBrief()
    .catch(e => { briefError = { message: e instanceof Error ? e.message : 'research failed', at: Date.now() } })
    .finally(() => { briefJob = null })
}

// GET → today's daily brief (or latest) + recent digs + suggested searches
export async function GET() {
  const recent = getResearchBriefs(undefined, 12)
  // Suggested searches: recent dig topics + strongest headlines from recent briefs
  const suggestions: string[] = []
  for (const b of recent) {
    if (b.kind === 'dig' && b.topic && !suggestions.includes(b.topic)) suggestions.push(`Deeper: ${b.topic}`)
    for (const it of b.items.slice(0, 2)) {
      if (it.talk_track && suggestions.length < 12) suggestions.push(it.talk_track)
    }
    if (suggestions.length >= 12) break
  }
  return NextResponse.json({
    today: getTodaysBrief(),
    pending: !!briefJob,
    pastDaily: getResearchBriefs('daily', 30),
    briefError: briefError?.message ?? null,
    recent,
    suggestions: suggestions.slice(0, 8),
  })
}

// POST { action: 'brief' } → generate today's 3-5 must-reads
// POST { action: 'dig', topic, accountId?, save? } → deep-dig a topic (optionally for an account)
export async function POST(req: NextRequest) {
  const body = await req.json()
  const { action, topic, accountId, save } = body

  try {
    if (action === 'brief') {
      const existing = getTodaysBrief()
      if (existing) return NextResponse.json({ brief: existing, cached: true })
      startDailyBrief()
      return NextResponse.json({ pending: true })
    }

    // POST { action: 'note', id } → file a past daily brief into Notes (if it isn't already)
    if (action === 'note') {
      const b = getResearchBrief(Number(body.id))
      if (!b) return NextResponse.json({ error: 'brief not found' }, { status: 404 })
      const noteId = fileBriefAsNote(b)
      if (!noteId) return NextResponse.json({ error: 'could not save the note' }, { status: 500 })
      return NextResponse.json({ ok: true, note_id: noteId })
    }

    if (action === 'dig') {
      if (!topic?.trim()) return NextResponse.json({ error: 'topic required' }, { status: 400 })
      const brief = await runDig(topic, accountId, save)
      if (!brief) return NextResponse.json({ error: 'Nothing solid found — try rewording the topic' }, { status: 502 })
      return NextResponse.json({ brief })
    }

    // Every episode deepens the next: extract the ONE topic worth researching
    // from a transcript, then dig it — findings land in Research + Notes.
    if (action === 'from_transcript') {
      const transcript = String(body.transcript ?? '').trim()
      if (!transcript) return NextResponse.json({ error: 'transcript required' }, { status: 400 })
      const { fableText } = await import('@/lib/fable')
      const topicRaw = await fableText({
        job: 'extract',
        maxTokens: 300,
        effort: 'low',
        instructions: 'From this podcast transcript, name the SINGLE topic most worth researching to deepen the next episode — the claim that needs evidence, the thread left dangling, or the question the audience will ask next. Return only the research topic as one plain sentence (a searchable phrase, not a title).',
        input: transcript.slice(0, 8000),
      })
      const extracted = topicRaw.replace(/^["']|["']$/g, '').trim()
      if (!extracted) return NextResponse.json({ error: 'could not extract a topic' }, { status: 502 })
      const brief = await runDig(extracted, accountId ?? 'aimompodcast', true)
      return NextResponse.json({ brief, topic: extracted })
    }

    return NextResponse.json({ error: 'unknown action' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'research failed' }, { status: 502 })
  }
}
