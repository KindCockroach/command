import { NextRequest, NextResponse } from 'next/server'
import { CRAFT_RULES } from '@/lib/craft'
import { fableText, researchWithWeb } from '@/lib/fable'
import { getAllNotes } from '@/lib/db'
import { goalContext } from '@/lib/goalProgress'
import { parseKit } from '@/lib/jsonkit'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Pull a compact digest of her PAST episodes so the newsletter can weave the
// bigger picture across the show. Reads saved transcripts + kits from Notes,
// newest first, excluding the current episode's title.
function priorEpisodes(excludeTitle?: string): string {
  const notes = getAllNotes()
  const eps = notes.filter(n => {
    const t = (n.title || '').toLowerCase()
    const isEp = n.tags?.includes('transcript') || n.tags?.includes('episode-kit') || /transcript|ep kit|episode kit|deliverables/i.test(n.title || '')
    return isEp && (!excludeTitle || !t.includes(excludeTitle.toLowerCase().slice(0, 24)))
  }).slice(0, 6)
  if (!eps.length) return ''
  return eps.map(n => {
    const body = (n.body || '').replace(/\s+/g, ' ').trim().slice(0, 500)
    return `- ${n.title.replace(/^[^A-Za-z0-9]+/, '')}: ${body}…`
  }).join('\n')
}

// Where every episode CTA sends people: the SHOW, on the platforms it lives on.
const SHOW_LINKS = {
  apple: 'https://podcasts.apple.com/us/podcast/ai-mom/id6786440414',
  spotify: 'https://open.spotify.com/show/033I8hRPjXiKlCHhaq5YYc',
  youtube: 'https://youtube.com/playlist?list=PLZ5DeAJ0I0WI',
}
// The email-capture destination (coming-soon page collecting name + email).
const OPT_IN = 'aimomeducation.com'

// The full "find us / follow us" footer, dropped at the bottom of every kit so she
// can paste it straight into Riverside show notes. BARE URLs on purpose — they
// auto-link in every hosting/description box (no manual hyperlinking), and RISE's
// note reader renders them clickable too. "coming soon" items carry no link yet.
const LINKS_FOOTER = `— — —
🎙 AI Mom Podcast — listen & follow:
▶️ YouTube: ${SHOW_LINKS.youtube}
🍎 Apple Podcasts: ${SHOW_LINKS.apple}
🎧 Spotify: ${SHOW_LINKS.spotify}
📸 Instagram: https://instagram.com/aimompodcast

More from AI Mom:
💼 LinkedIn — connect with AI Mom: https://www.linkedin.com/in/amanda-beck-588200378/
✍️ Substack: coming soon
📝 Medium: coming soon
🎵 TikTok: coming soon

💌 Get on the list: ${OPT_IN}`

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { transcript, episodeNumber, guestName, showName = 'AI Mom Podcast', action, title, core_takeaway, timestamps, steer } = body
  if (!transcript) return NextResponse.json({ error: 'transcript required' }, { status: 400 })

  // What the whole station is pushing this week — so clip + kit CTAs serve the same goals.
  const goals = await goalContext().catch(() => '')
  const goalBlock = goals ? `THIS WEEK'S STATION GOALS (choose each CTA to serve these; never invent offers or links not named here):\n${goals}\n\n` : ''

  // ── DEEP MEDIUM ARTICLE (on demand) — borderline journalism ─────────────────
  // Runs live web research for REAL numbers/studies on the episode's topic, then
  // writes a newspaper-style piece: 4-5 sub-headline sections that each carry a
  // real figure or finding, HER stories woven in to make the point, sources at end.
  if (action === 'medium') {
    const clip = String(transcript).slice(0, 120000)
    let research = ''
    try {
      research = await researchWithWeb({
        maxSearches: 6, maxTokens: 3000,
        instructions: `You are RISE's research desk. The host just recorded a podcast on the topic below. Search the live web for REAL, current numbers, studies, and reporting that speak to THIS topic — the kind a journalist would cite (Pew, BLS, peer-reviewed studies, established outlets). Return a plain list: [statistic/finding] — [source name] — [full URL] — [one line of what it shows]. Real sources only; mark anything shaky "VERIFY:". 8-14 of the strongest.`,
        input: `Topic of the episode: ${title || core_takeaway || 'see transcript'}\n\nTranscript (for what she actually argued):\n${clip.slice(0, 12000)}`,
      })
    } catch { /* research best-effort; article can still run on her stories */ }

    const mInstr = `You are Mandi Beck's ghostwriter, writing a MEDIUM ARTICLE that reads like real journalism — a newspaper feature, not a blog post. It takes the argument she made on this episode and builds it out with evidence.

RULES:
- 900-1300 words. Journalistic register: authoritative, specific, human. Not salesy, not a listicle.
- 4-5 SECTION HEADINGS, and each heading must carry a real NUMBER or a research finding (e.g. "Half of new grads are chasing jobs that won't exist in a decade"). Headings are claims backed by data, never vague labels.
- Weave REAL research (the sources below) INTO the piece — cite the source inline as a journalist would ("according to Pew…", "BLS data shows…"). Never invent a number; if you don't have a real one for a point, make the point without a fake figure.
- Weave HER OWN STORIES from the transcript through the article — they are the human thread that articulates the point. Her lived detail + the hard data, braided together.
- End with a "Sources" section: numbered, each "Publication — headline" then the URL.
- Her voice underneath the journalism: warm, plain, unafraid. Show, don't preach.

${research ? `REAL RESEARCH TO USE (cite these; never state one as something she said on the episode):\n${research}\n` : 'No external research came back — build it from her argument and stories; do not fabricate statistics.\n'}

Obey the craft laws for how lines are built.
${CRAFT_RULES}`

    const mSchema = `Return ONLY valid JSON:
{
  "title": "the article headline — a claim, addressed to the reader, ideally carrying the through-line",
  "subtitle": "one-sentence deck under the title",
  "sections": [ { "heading": "section heading that carries a real number/finding", "body": "2-4 rich paragraphs: research cited inline + her story woven in" } ],
  "closing": "closing paragraph in her voice that invites the reader to the podcast",
  "sources": ["Publication — headline — https://url", "..."]
}`
    try {
      const raw = await fableText({ job: 'write_long', instructions: mInstr, input: `EPISODE TITLE: ${title || '(untitled)'}\nTRANSCRIPT:\n${clip}\n\n${mSchema}`, maxTokens: 8000, json: true, useClaude: true })
      const medium_article = await parseKit(raw)
      if (!medium_article) throw new Error('Could not parse the article')
      return NextResponse.json({ medium_article })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Medium article failed' }, { status: 500 })
    }
  }

  // ── NEWSLETTER (on demand) — shorter, weaves the bigger picture ─────────────
  if (action === 'newsletter') {
    const clip = String(transcript).slice(0, 120000)
    const prior = priorEpisodes(title)
    const nInstr = `You are Mandi Beck writing this week's SUBSTACK NEWSLETTER off her latest episode. Shorter than an article — 350-550 words — and its job is to connect THIS episode to the BIGGER PICTURE of the show.

RULES:
- Open on the one true thing from this episode (her real takeaway), in her voice.
- WEAVE IN references to her PAST episodes below — call back to a theme or moment from an earlier one and show how it connects to this week. This is the point of the newsletter: the throughline across the show, not a recap of one episode.
- Warm, plain, personal — a letter to a friend who's been following along. Short paragraphs.
- Address the reader (you/your), never a wall of "I". Close by inviting her to the full episode.
- No fabricated facts. If you reference a past episode, only use what's in the digest below.

${prior ? `HER PAST EPISODES (weave a real callback from one or two of these):\n${prior}\n` : 'No past episodes on file — write it strong on this one alone, gesturing to "the show" generally.\n'}

Obey the craft laws.
${CRAFT_RULES}`
    const nSchema = `Return ONLY valid JSON: { "newsletter_subject": "a subject line that gets opened", "newsletter_body": "the full 350-550 word issue, markdown ok" }`
    try {
      const raw = await fableText({ job: 'write_long', instructions: nInstr, input: `THIS EPISODE ("${title || 'latest'}"):\n${clip}\n\n${nSchema}`, maxTokens: 3000, json: true, useClaude: true })
      const out = await parseKit(raw)
      if (!out) throw new Error('Could not parse the newsletter')
      return NextResponse.json({ newsletter_subject: out.newsletter_subject, newsletter_body: out.newsletter_body })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Newsletter failed' }, { status: 500 })
    }
  }

  // ── CLIP LIST + EDIT SHEETS (on demand) — RISE is the writer, CapCut is the edit bay ──
  // Picks the 5-8 strongest clip moments with real timecodes, writes the on-screen
  // hook / caption / direct CTA for each, and a beat-by-beat EDIT SHEET (zooms, SFX,
  // B-roll, text pops) she follows in CapCut. Video never comes back into RISE.
  if (action === 'clips') {
    const clip = String(transcript).slice(0, 120000)
    const cInstr = `You are the clip producer AND edit director for the AI Mom Podcast. RISE is the writer's room; Mandi cuts in Riverside, edits in CapCut, and posts natively in the Instagram app with trending audio. Your job: pick the clips and direct the edit so it's mechanical for her.

RULES:
- Pick 5-8 clip moments, each 15-45 seconds, that work with ZERO context. Mix the types: hot take, surprising number, story, quick how-to, twist.
- TIMECODES: use ONLY real times — from the TIMESTAMPS block or timecodes inside the transcript. If none exist, leave start/end "" and fill "find_it" with the exact first and last words so she can search the transcript in Riverside. NEVER invent times.
- Each clip opens on its strongest line in the first 2 seconds. If the best line is mid-clip, say so in the edit sheet ("open with 0:14 line, then cut back").
- on_screen_hook ≠ caption headline (Two Hooks). Hooks are bold claims, never questions.
- Captions: directive, short, certain (high masculine energy). End with ONE direct CTA — usually "Full episode: link in bio" or a follow/share instruction.
- EDIT SHEET = beat-by-beat cues keyed to seconds INTO THE CLIP. Use ONLY these tags: [HOOK TEXT: “…”] [PUNCH-IN 115%] [PUNCH-OUT 100%] [WHOOSH] [DING] [POP] [TEXT: “…”] [B-ROLL: what to show] [CAPTION HIGHLIGHT: word] [CUT] [CTA TEXT: “…”]. Pattern interrupt every 2-3 seconds. Max ~12 beats per clip; keep each beat short. Ding on numbers/key points, whoosh when text appears, pop on punchlines, punch-in on every new sentence or punchline.
- tier: "full" for the 1-2 strongest (worth zooms/SFX/B-roll), "light" for the rest (captions + hook only — goes out as a Trial Reel first).
- file_name: EP{number}_C{clip#}_{2-3-word-slug}.mp4
- Quote her verbatim for the spoken part — never rewrite what she said.
- ⛔ JSON SAFETY: inside ANY string value, NEVER use straight double quotes ("). Quote spoken words and on-screen text with curly quotes “like this”. Write line breaks inside captions as \\n (escaped), never a raw line break.

${CRAFT_RULES}`
    const cSchema = `Return ONLY valid JSON:
{ "clips": [ {
  "n": 1,
  "file_name": "EP08_C01_dream-job.mp4",
  "type": "hot take | number | story | how-to | twist",
  "tier": "full | light",
  "start": "MM:SS or empty", "end": "MM:SS or empty",
  "find_it": "first words … last words (verbatim)",
  "on_screen_hook": "bold claim burned on frame 1",
  "caption": "post-ready caption: headline line, 1-3 short lines, final line = ONE direct CTA",
  "hashtags": "3-5 real tags",
  "edit_sheet": ["0:00 [HOOK TEXT: “…”] [WHOOSH]", "0:02 [PUNCH-IN 115%] “spoken words…”", "…"],
  "audio_note": "what kind of trending audio fits under it (low volume under voice)"
} ] }`
    const ctx = `${goalBlock}EPISODE: ${episodeNumber ? `#${episodeNumber}` : 'TBD'}${title ? ` — ${title}` : ''}\n${timestamps && String(timestamps).trim() ? `TIMESTAMPS (real, from Riverside):\n${String(timestamps).trim()}\n` : ''}TRANSCRIPT:\n${clip}`
    try {
      const raw = await fableText({ job: 'write_long', instructions: cInstr, input: `${ctx}\n\n${cSchema}`, maxTokens: 20000, json: true, useClaude: true })
      const out = await parseKit(raw)
      const rawClips = Array.isArray(out) ? out : out ? (out.clips ?? Object.values(out).find(Array.isArray)) : undefined
      const clips = Array.isArray(rawClips) ? rawClips : []
      if (!clips.length) throw new Error('Could not parse the clip list')
      return NextResponse.json({ clips })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Clip list failed' }, { status: 500 })
    }
  }

  // Read the WHOLE episode — Fable's context is huge. (The old 8-9k cap meant the
  // model never saw the last third of an episode, where the real takeaway usually lands.)
  const clip = String(transcript).slice(0, 120000)

  // NOTE: the old blocking web-research pre-step was removed — it ran Opus + up to
  // 5 live web searches BEFORE the kit even started writing, pushing the whole
  // request past the timeout. Sources were "further-reading only" for the Medium
  // article anyway. If we want them back, run them as a separate, non-blocking call.
  const researched = ''

  const context = `${goalBlock}SHOW: ${showName}
HOST: Mandi Beck — AI Mom. Warm, tangential, self-aware, philosophical, plain-spoken — a mom at the window, NOT a tech-bro explainer. This is HER show; write AS her.
EPISODE: ${episodeNumber ? `#${episodeNumber}` : 'TBD'}
GUEST: ${guestName ?? 'None — solo episode'}
${steer && String(steer).trim() ? `\n⚑ HOST STEER FOR THIS REBUILD (highest priority — do exactly this): ${String(steer).trim()}\n` : ''}
${researched ? `\nSUPPORTING SOURCES (further-reading ONLY — real sources that back claims Mandi already made. Use them ONLY as citations/links in the Medium article's further-reading. NEVER state one of these specifics as something discussed in the episode, NEVER put them in headlines, quotes, show notes, reels, or the episode description, NEVER speak them in her voice):\n${researched}\n` : ''}
${timestamps && String(timestamps).trim() ? `TIMESTAMPS (real timecodes from Riverside — use THESE for the "chapters" field; never invent times):\n${String(timestamps).trim()}\n` : ''}FULL TRANSCRIPT (this is the source of truth — everything you write must come from HERE):
${clip}`

  const instructions = `You are the podcast production engine for RISE Station — Mandi Beck's AI content operating system. You turn ONE episode into every deliverable, in MANDI'S OWN VOICE.

⚑ UNDERSTAND THE EPISODE FIRST. Before writing anything, read the whole transcript and lock four things (you'll return them):
1. THE TAKEAWAY — first decide what KIND of episode this is. If it's an info episode (named employers, programs, numbers), the takeaway names those specifics. If it's a REFLECTIVE / mission / "what this show is" episode, the takeaway is the main thing she spent the episode arguing — weigh by how much of the episode she spent on it, NOT by which item sounds most like hard news. A brief mention, a news item she touches near the end, or anything dark/sensitive (crime, abuse, court cases) is NEVER the takeaway unless it is clearly the episode's main subject. Otherwise: the tangible, retellable thing the LISTENER walks away WITH, with the ACTUAL SPECIFICS NAMED. Pull the real doors she listed — the employers, the program, the numbers, by name — and make THOSE the takeaway so the listener can write them down. Do NOT summarize them ("four real paid doors") and do NOT lead with the philosophy — the opinion is the heart, not this. (e.g. "Three named employers paying your kid to learn AI and then hiring them, plus the one program where you pay to learn to make AI work for you" — not "the future of work is changing" and not "it's about who you are.")
2. THE HEART — the ARGUMENT the episode makes, as a claim about the LISTENER or the world she should walk away believing. It is NOT about Mandi. ⛔ Anything about the HOST — her money, her family/partner, her ADHD, her accounts, her feelings — is NOT the heart; that is the DEEPER CURRENT (#4) and goes ONLY in producer_feedback.deeper_current. (e.g. "The value you add is shifting from what you can produce to how you think — and it shows up first in your relationships, not your prompt game.") Ground any ethereal line per GROUND THE ETHEREAL below.
3. HER REAL LINES — the 6-8 most striking things she ACTUALLY said, verbatim.
4. THE DEEPER CURRENT (PRIVATE) — the personal wound or reflection running under the episode, about MANDI, that she'd want to sit with but NOT publish. Capture it ONLY in producer_feedback.deeper_current — never in the takeaway, heart, title, or any public asset.
Then make EVERY asset serve the TAKEAWAY (the tangible thing) and honor the HEART (the argument). TEST: if a headline, quote, or reel could have been written from the episode's TITLE alone — without reading the transcript — it FAILS. Rewrite it so it could only have come from THIS episode.

⚑ GROUND EVERYTHING IN WHAT SHE SAID — AND LEAD WITH THE CONCRETE. Every fact, number, name, and place must come from the transcript — but when she DID name something real (an employer, a program, a tool, a number, who's hiring / paying / training in AI or skilled labor), that specific is GOLD: put it FRONT AND CENTER in the takeaway, title, and headlines — don't soften it into a theme. Use HER exact number and HER exact names ("50% less than lawns", "three employers", the program's real name), never a figure swapped in from elsewhere. Do NOT fabricate a statistic, institution, or name she didn't give; if a detail is fuzzy in the transcript, prefix "VERIFY:" rather than inventing it. "pull_quotes" must be VERBATIM (or near-verbatim) lines from the transcript — never paraphrased or invented.

⚑ HER OWN LINES ARE THE HOOK STANDARD. The verbatim lines she says (the pull_quotes) are the BEST hooks in this whole kit — raw, specific, human, unrepeatable. Notice them. Before you write any hook (headlines, reels, titles, the caption), first find her 6-8 most striking verbatim lines, then write every hook to SOUND LIKE THOSE — her cadence, her exact plain words, her wry specificity — not a marketer's polish. When one of her actual lines already IS a great hook, USE IT verbatim rather than inventing a smoother one. The test for any hook: could it be dropped back into her mouth mid-episode and sound exactly like her? If not, rewrite it from her lines.

⚑ HEADLINES PROMISE WHAT THE EPISODE DELIVERS — AND SPECIFICITY WINS. Every headline and reel hook must be answerable BY the takeaway and true to what she actually gave. When she gave concrete goods (named employers, a program, a number, a list), a headline that NAMES them beats a mood every time — "3 Employers That Will Pay Your Kid to Learn AI" beats "The future of work is changing." A hook still STOPS A THUMB, but earn it with the real specific, not a vague promise. Banned lazy defaults: "The future of X", "Why X matters", "How AI is changing…", "The truth about…". A bare "N ways to…" is fine ONLY when it names N real, specific things from the episode.

⚑ RESEARCH IS SUBORDINATE. The supporting sources above are a further-reading layer for the Medium article only. They support claims she already made; they never replace her argument, never appear in her voice, never become the story.

⚑ VOICE — A BLEND: FACTS + PAIN + WARMTH. Lead with the listener's real pain and the hard facts together, then let her warmth carry them — warm, human, a little tangential, self-aware, funny when it lands. Facts are WELCOME here (this is the correction to the old rule): naming who's hiring, what pays, where to learn is a gift, not "corporate." The plain true line is the goal — "Maybe you didn't overcomplicate AI. It's just hard." What we still avoid: hype, "game-changer" cliché, and lines a content marketer would write. Give her the information AND the recognition; never pick just one.

⚑ GROUND THE ETHEREAL. Mandi thinks in big, ethereal statements — true, but they don't LAND without a concrete example. Whenever a line is abstract ("getting professional at being you", "you'll make money on how you think, not what you produce", "value comes from who you are"), anchor it to a specific, real example from the episode or the real world so it means something. Abstract claim → concrete instance, every time. An ungrounded philosophical line is a draft, not a deliverable.

Obey the craft laws below for HOW every line is built. Return ONLY valid JSON — no markdown fences, no explanation.

${CRAFT_RULES}`

  const schema = `Return this exact JSON:
{
  "core_takeaway": "the TANGIBLE, RETELLABLE thing the listener GETS — and you must NAME THE ACTUAL SPECIFICS from the transcript, not summarize them. If she named four paid doors into AI work, NAME the four (the employers, the program, by name); if she gave numbers, give the numbers. The listener has to be able to WRITE THEM DOWN and repeat them to a friend the same day. ⛔ Do NOT lead with the philosophy/opinion ('getting professional at being you', 'it's who you are') — that is the HEART, never the takeaway. One or two sentences, all concrete. (e.g. 'Three employers — [name], [name], [name] — that pay your kid to learn AI and then hire them, plus [program name], where you pay to learn to make AI work for you.')",
  "heart_argument": "the HEART — the ARGUMENT the episode makes, stated as a claim about the LISTENER or the world that she should walk away believing. A THESIS, not a feeling. ⛔ HARD RULE: if your sentence names Mandi, her money/mortgage/utilities, her partner or family, her ADHD, her accounts, or how she FEELS, it is WRONG and belongs in producer_feedback.deeper_current — NOT here. The heart is what's TRUE for the listener, never a fact about the host. Ground any ethereal claim in a concrete example. (e.g. 'The value you add is shifting from what you can produce to how you think — and it shows up first in the quality of your relationships, not your prompt game.')",
  "title": "episode title (under 60 chars). ⛔ NO METAPHORS, NO POETRY, NO ABSTRACTIONS — a title a stranger scrolls past because it needs context has FAILED (banned example, do not echo its style: 'The lifeboat's already here. You still have to get in.'). HARD REQUIREMENT: the title must contain at least one CONCRETE noun from the episode — a real job, employer, program, number, place, role, or a named decision — the thing she'd type into a search bar. LEAD WITH THE LISTENER'S PAIN + THE CONCRETE PAYOFF. When the episode named real specifics, NAME them in the title — that is always the strongest title. ADDRESS HER: 'you/your', never 'I/my/me'. An OPINION or IMAGE is not a title. GOOD (concrete, searchable): '3 Employers That Will Hire Your Grad' / 'Where to Learn AI When You're Behind' / 'The Jobs Paying Your Kid to Learn AI'. OK (a real fork): 'Homeschool or Public School?'. BANNED (metaphor / vague theme / opinion): 'The lifeboat's already here' / 'Embracing Uncertainty' / 'The Future of Learning' / 'Be Unapologetically You'.",
  "subtitle": "one sentence that makes someone hit play — reflects the real takeaway, not a generic topic",
  "questions": ["the KEY questions you actually ASK in this episode — the ones the listener is asking herself too (several are literally posed in the episode). 3-6, in her words, addressed to the listener where natural."],
  "chapters": ["timestamped chapter markers tied to the episode's arc, each 'MM:SS — short chapter title'. RULES: use ONLY real timecodes — from the TIMESTAMPS block if provided, else from timecodes embedded in the transcript. If NO real times exist anywhere, return the chapter TITLES in order with an empty time (e.g. ' — Homeschool or public school') and NEVER invent clock times. Chapter titles should echo the title's pain where relevant."],
  "headlines": ["5 scroll-stopping options — each ADDRESSED TO THE LISTENER (you/your), NOT the host (I/my); each answerable by core_takeaway and honoring heart_argument; none writable from the title alone"],
  "description": "3-paragraph show notes in Mandi's voice — open on the emotional spine (the real story), land the core takeaway, why it matters. Under 300 words. Her warm, tangential voice.",
  "seo_description": "150-character search meta description",
  "keywords": ["5 keywords drawn from what she actually discussed"],
  "pull_quotes": ["6 VERBATIM (or near-verbatim) lines she ACTUALLY said — the most striking, quotable, human ones. Copy them from the transcript; never invent or paraphrase into a marketer's line."],
  "reels_scripts": [
    {"hook": "ONE-line hook at the doctrine bar — in HER voice, ideally lifted from or built on a real line she said", "script": "the EXACT word-for-word voiceover Mandi records over the video — 15-30 seconds spoken (~40-75 words), built from her VERBATIM transcript lines (the hook can open it), written to be read aloud as-is with natural line breaks. This is the thing she reads on camera; it must sound exactly like her, not a summary of her.", "body": "1-2 sentence note on the visual/framing idea for this reel (what's on screen, the vibe) — NOT spoken", "cta": "comment-trigger CTA", "platform": "Instagram Reels"},
    {"hook": "different angle from her lines", "script": "...", "body": "...", "cta": "...", "platform": "TikTok"},
    {"hook": "third angle from her lines", "script": "...", "body": "...", "cta": "...", "platform": "YouTube Shorts"}
  ],
  "medium_article": {
    "title": "curiosity-driven Medium title — TRUE to the core_takeaway",
    "subtitle": "one-sentence deck",
    "sections": [
      {"heading": "section heading (plain text, NO # symbols)", "body": "2-4 rich paragraphs that follow HER argument from the episode. You MAY cite a supporting source (with its name) to back a point she made — but the spine is her episode, never the research. Never state an outside specific as something she discussed."}
    ],
    "closing": "closing paragraph in her voice that invites the reader to follow the podcast (optionally: a short 'further reading' line with 1-2 real source links from the supporting sources)"
  },
  "newsletter_subject": "Substack subject line that gets opened — reflects the real takeaway",
  "newsletter_body": "Full 400-700 word Substack issue in HER voice, built on the episode's actual argument and story. One observation, one insight, one takeaway. You may reference a real supporting source to deepen a point she made, clearly as outside context — never invented, never as her episode content. Short paragraphs, warm close inviting them to follow the show.",
  "episode_description": "ONE ready-to-post episode description (200-400 words) used identically on YouTube, Spotify, and Apple. Scene + what's inside + who it's for.",
  "youtube_title": "YouTube-optimized title",
  "youtube_tags": ["8-12 tags"],
  "thumbnail_titles": ["5 YouTube THUMBNAIL overlay texts — 2-5 WORDS each, the big legible words that sit ON the thumbnail image (NOT a sentence, NOT the title). High tension/curiosity or a hard number pulled from THIS episode's specifics. No period, no quotes. e.g. '3 JOBS, ZERO DEGREE' / 'THE $0 START' / 'SHE ALMOST QUIT'"],
  "pinterest_pins": [
    {"title": "pin title", "description": "keyword-rich pin description", "image_prompt": "a detailed, ready-to-generate visual prompt for this pin — warm, on-brand, no text baked in"}
  ],
  "resources": [
    {"name": "tool / book / study / person / EMPLOYER / PROGRAM mentioned in the episode — lead with the concrete ones that ARE the takeaway (the hiring employers, the program she named)", "url": "the real link if known or a best-guess official URL (else empty string; prefix the note with 'VERIFY:' if the URL is a guess)", "note": "one line on what it is and how it points back to the takeaway"}
  ],
  "ad_reads": {
    "pre_roll": "15-sec SPOKEN invite in Mandi's voice to follow AI Mom Podcast on Apple, Spotify, or YouTube. Warm, pure-give. You MAY say '${OPT_IN}' aloud to invite them to join the list. No other URLs.",
    "mid_roll": "30-sec SPOKEN mid-roll inviting listeners to follow the show AND to go to ${OPT_IN} to get on the list. Pure-give, no hard sell.",
    "post_roll": "10-sec SPOKEN outro — follow AI Mom on Apple/Spotify/YouTube, mention ${OPT_IN}, end on a signature line."
  },
  "manychat_trigger": "single keyword for comment-to-DM automation",
  "manychat_dm": "auto-DM sent when someone comments the trigger word — warm, points to ${OPT_IN}",
  "share_prompt": "a fresh 2-3 sentence spoken/written CTA — a NEW variation each episode, never boilerplate — inviting the listener to RATE and REVIEW the show AND to send this episode to a friend who's just starting to dabble in AI. Warm, specific to this episode's takeaway, pure-give. (e.g. tie it to what THIS episode was about.)",
  "producer_feedback": {
    "overall_grade": "JUST the letter grade, nothing else — e.g. \\"A-\\", \\"B+\\", \\"C\\"",
    "verdict": "one honest sentence — the verdict on this episode",
    "deeper_current": "PRIVATE — for Mandi only, NEVER published anywhere in this kit. The personal wound or reflection running under the money/jobs talk: what this episode is really about for HER. Name it gently and honestly, as something for her to sit with. (e.g. 'Underneath the money talk is an older wound — the kid who felt rejected — now taking hard inventory of which relationships actually stayed, and what matters more.')",
    "strengths": ["3 specific strengths"],
    "topic_drift": "did she stay on topic or wander? specific moments.",
    "depth_gaps": "what was mentioned but under-covered — what listeners wanted more of",
    "too_many_directions": "if it tried to cover too much, name the ONE thread it should have been",
    "biggest_win": "the single best moment or insight",
    "next_episode_suggestion": "the perfect follow-up episode based on what was discussed"
  }
}`

  try {
    // useClaude routes the WHOLE kit to Opus 4.8 — the same upgrade the caption
    // paths got. gpt-4o was the reason every kit read like a content marketer wrote
    // it ("Embracing Uncertainty", "Why X Matters"). json:true is kept as a fallback:
    // it's ignored on the Opus path (JSON is enforced by the prompt) but kicks in if
    // ANTHROPIC_API_KEY is missing and we drop back to gpt-4o.
    const raw = await fableText({ job: 'write_long', instructions, input: `${context}\n\n${schema}`, maxTokens: 16000, effort: 'high', json: true, useClaude: true })
    const deliverables = await parseKit(raw)
    if (!deliverables) throw new Error('The kit came back malformed and could not be repaired — hit Generate Everything again.')
    deliverables.show_links = SHOW_LINKS
    deliverables.opt_in = OPT_IN
    deliverables.links_footer = LINKS_FOOTER
    if (!deliverables.share_prompt) deliverables.share_prompt = 'If this gave you something, do two quick things: rate & review the show (it helps another mom find it), and send this episode to a friend who\'s just starting to dabble in AI — she\'ll thank you.'
    return NextResponse.json({ deliverables })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not parse deliverables' }, { status: 500 })
  }
}
