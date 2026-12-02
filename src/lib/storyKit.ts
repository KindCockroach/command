// The Full Send kit: one story → every piece (Medium article, captions, hooks, slides, stand-up bit…).
// Shared by the old /api/story route and Cora's Story Room (lib/storyRoom.ts).
import { CRAFT_RULES } from '@/lib/craft'
import { fableText } from '@/lib/fable'
import { extractJsonObject, escapeStringBreaks, looseJsonFix, parseKit } from '@/lib/jsonkit'

export type StoryKit = {
  summary: string
  core_bullets: string[]
  clarifying_reflection: string
  why_meaningful_to_mandi: string
  why_meaningful_to_others: string
  funny_angle: string
  final_summary: string
  standup_bit: string
  medium_article: { title: string; subtitle: string; body: string }
  instagram_caption_1: string
  instagram_caption_2: string
  instagram_caption_1_onscreen?: string   // the words on screen for caption 1's b-roll reel
  instagram_caption_1_broll?: string      // what to film for it (b-roll, no face needed)
  instagram_caption_2_script?: string     // caption 2's talking-to-camera script (goes to Content Day)
  tiktok_hook: string
  carousel_slides: string[]
  substack_subject: string
  threads_post: string
  reflection_questions: string[]
  account_tags: string[]
}

// extra = anything Cora adds on top of the free write (later chapters, interview answers, her take, the hooks to lead with)
export async function writeStoryKit(freeWrite: string, title?: string, extra?: string): Promise<StoryKit> {
  const prompt = `You are Mandi Beck's story editor and content director. Process this free write into content that could ONLY have come from THIS story.

MANDI'S VOICE: Direct, warm, zero fluff. Funny when it's real. Mom of 4, homeschooler, AI educator, stand-up dabbler, inner-child healing advocate. She does NOT perform emotions — she lives them and reports back. Honest before polished.

${CRAFT_RULES}

THE SPECIFICITY LAW — this overrides everything:
Every single line you write must contain a SPECIFIC detail from HER free write: a name, an object, a quote, a number, a place, a moment. If a line could be pasted onto anyone else's story, DELETE IT and write one that couldn't.

QUALITY BAR — study the difference:
❌ BANNED (theme labels, could be anyone's): "Navigating a Dallas wedding with the family chaos! 🎉" · "Balancing humor and responsibility one step at a time." · "The art of staying present when chaos calls." · "Join me in this beautiful mess of life!"
✅ REQUIRED (only THIS story): lines built from her actual details — the specific kid, the exact quote someone said, the object in her hand, the moment it turned. A carousel slide should read like a frame of the story, not a chapter title about it. Each slide must create a reason to swipe to the next (an unresolved beat, a question, a turn).

FREE WRITE${title ? ` (Title: ${title})` : ''}:
${freeWrite}
${extra ? `\n${extra}\n` : ''}
Return a JSON object with ALL of these fields:

{
  "summary": "2-3 sentences on what this piece is about emotionally — using her specifics, not abstractions",
  "core_bullets": ["3-5 insights — each anchored to a concrete moment from the piece"],
  "clarifying_reflection": "The one question a great editor/therapist would ask her about this",
  "why_meaningful_to_mandi": "Why this matters to HER specifically",
  "why_meaningful_to_others": "The universal truth — stated through her specifics, not instead of them",
  "funny_angle": "Where the humor actually lives — the collision of big idea + the ordinary detail in her story",
  "final_summary": "The 1-sentence distilled truth — a revelation, not a moral",
  "standup_bit": "3-5 minute stand-up bit from this story — real beats, pauses in [brackets], callbacks to her actual details",
  "medium_article": {
    "title": "Headline a stranger clicks — specific, not thematic",
    "subtitle": "Supporting sentence",
    "body": "700-900 words — opens INSIDE the scene (no throat-clearing), short paragraphs, ends on the revelation"
  },
  "instagram_caption_1": "Under 150 words. Opens mid-scene with a specific detail from the story. No preamble, no 'So this happened.' Ends with a line that reframes, then CTA",
  "instagram_caption_2": "200-300 words, story format: the scene → the turn → the truth. Every paragraph contains a specific from her free write",
  "instagram_caption_1_onscreen": "The on-screen text for a B-ROLL REEL that carries caption 1: 1-3 short lines over the footage, a hook that opens a gap the caption closes. NOT the caption's first line (the caption hook and the on-screen hook are two different doors)",
  "instagram_caption_1_broll": "The b-roll to film for that reel: 1-2 concrete, filmable shots from HER life that fit the story (hands, objects, places; never a child's face). Plain, e.g. 'Slow shot of your hands unrolling a yoga mat on the bedroom floor at night'",
  "instagram_caption_2_script": "A 30-45 second TALKING-TO-CAMERA script that goes with caption 2: what she says out loud, first person, conversational. It opens on a spoken hook, tells the scene and the turn, and lands one line. It does NOT read the caption aloud; it's the spoken layer of the same story. Short stage directions in [brackets] only if needed",
  "tiktok_hook": "First spoken line, under 5 seconds — a specific moment or quote from the story, not a topic ('My 4-year-old looked at me and said...' not 'Let's talk about presence')",
  "carousel_slides": ["5 slides that TELL the story in sequence — each a scene beat, her actual quote, or the turn; each pulls to the next; slide 5 lands the mic drop + CTA. ZERO theme labels."],
  "substack_subject": "Subject line with a specific from the story (curiosity via detail, not vagueness)",
  "threads_post": "Under 280 chars — the sharpest single observation from this story, in her voice",
  "reflection_questions": ["2 questions to take HER deeper into what this story revealed"],
  "account_tags": ["which of these accounts this fits: mandijoy, empoweredsupermom, philosophicalmom, homeschool4humans, aimompodcast, art4thefeminine"]
}`

  const response = await fableText({
    job: 'write_long',
    // This asks for a LOT (Medium article + 2 captions + 5 slides + stand-up bit + more).
    // 4000 tokens truncated the JSON mid-output; 16000 gives it room to finish.
    useClaude: true, json: true, maxTokens: 16000,
    instructions: 'You are a master storyteller and ruthless editor. Specific beats general every time. If a line could belong to anyone, it belongs to no one — cut it. Return only valid JSON.',
    input: prompt,
  })
  const candidate = extractJsonObject(response)
  for (const attempt of [candidate, escapeStringBreaks(candidate), looseJsonFix(escapeStringBreaks(candidate))]) {
    try { return JSON.parse(attempt) as StoryKit } catch { /* try the next repair */ }
  }
  const fixed = await parseKit(escapeStringBreaks(candidate))
  if (!fixed) throw new Error('the pieces came back in a shape RISE could not read (likely cut off). Try again')
  return fixed as unknown as StoryKit
}
