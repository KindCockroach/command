// 12-11: Approve's three buttons on a post (Mandi's design).
//   Approve → the card is approved (PATCH /api/content, same as in Accounts).
//   Decline → to Cap. The card leaves the queue (archived, kept), its date frees up and Cap refills it.
//   Improve → to Ed. He changes the card from her note while she watches; it stays in her queue to approve.
// Decline and Improve each leave an assessment for Cap (lib/capLessons.ts).
import { readDb, getBrandAccount, getAudienceContext, updateContent, logActivity, type ContentPiece } from './db'
import { cardLook, visualPatch, LOOK_LABEL, type CardLook, type LookKey } from './cardLook'
import { saveAssessment, updateAssessment, lastImprove } from './capLessons'
import { declineFromDeck } from './contentDayActions'
import { setPlatformPost } from './cardMedia'
import { directionsText } from './capPieces'
import { finishCaption, CAPTION_FORMAT } from './finishCaption'
import { slotJobText } from './capCampaign'
import { craftFor } from './craft'
import { fableText } from './fable'
import { cut, parseReply } from './jsonkit'
import { ROLE_LINES } from './roles'

const SAY_MAX = 8000
const WAITING = new Set(['ready', 'held'])
const find = (id: number) => readDb().content.find(c => c.id === id)

export type DeskPost = {
  id: number; look: CardLook; questions: string[]; media: string | null; job: string
  last: { said: string; changed: LookKey[]; before: Partial<CardLook>; assessment: string; lesson: string; at: string } | null
}
export function deskPost(id: number): DeskPost | { error: string } {
  const c = find(id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  const a = lastImprove(id)
  return { id, look: cardLook(c), questions: c.open_questions ?? [], media: c.thumbnail_url || c.media_url || c.media_urls?.[0] || null, job: c.job_why ?? '',
    last: a ? { said: a.said, changed: (a.changed ?? []) as LookKey[], before: (a.before ?? {}) as Partial<CardLook>, assessment: a.assessment, lesson: a.lesson, at: a.at } : null }
}

// Ed always gets the whole text (he writes fields back in full, so a shortened one would lose its ending).
const describe = (look: CardLook, max = Infinity) => (Object.keys(LOOK_LABEL) as LookKey[]).filter(k => look[k]).map(k => `${LOOK_LABEL[k].toUpperCase()}:\n${look[k].length > max ? cut(look[k], max) : look[k]}`).join('\n\n')

// ── Decline → Cap ──
export function declinePost(id: number, reason: string): { ok: true; handoff_id: string; assessment_id: string | null } | { error: string } {
  const said = reason.trim()
  if (said.length > SAY_MAX) return { error: 'That note is too long to send whole. Shorten it a little.' }
  const c = find(id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (!WAITING.has(c.status)) return { error: 'This post isn’t waiting on you any more. Refresh to see where it is.' }
  const r = declineFromDeck(id, said, 'in Approve')
  if ('error' in r) return r
  // Her own words are saved first, so Cap has them even if the read below never finishes.
  const a = said ? saveAssessment({ content_id: id, account_id: c.account_id ?? null, title: c.title, action: 'decline', said, assessment: '', lesson: said }) : null
  logActivity({ type: 'declined', icon: '↩️', source: 'mandi', account_id: c.account_id ?? null, content_id: id, title: `Declined: ${c.title}`.slice(0, 140), detail: said ? `You said: ${said}` : 'No reason given.' })
  return { ok: true, handoff_id: r.handoff_id, assessment_id: a?.id ?? null }
}

/** Cap reads why she said no and keeps what to do next time (runs after the reply, so she isn't waiting). */
export async function assessDecline(id: number, assessmentId: string, said: string) {
  const c = find(id)
  if (!c) return
  const acct = c.account_id ? getBrandAccount(c.account_id) : null
  const out = await parseReply<{ assessment?: string; lesson?: string }>(await fableText({ job: 'extract', json: true, maxTokens: 500,
    instructions: `You are Cap. ${ROLE_LINES.cap} Mandi declined a post in Approve. Work out why, from her words and the post.
- assessment: one or two plain sentences: what about THIS post missed.
- lesson: one line (under 30 words) to weigh next time you plan or brief a post for this account. Stay inside what she said: never widen one no into a ban, and never invent a reason.
Reply ONLY with JSON: {"assessment":"","lesson":""}`,
    input: `ACCOUNT: ${acct?.handle ?? c.account_id ?? '(none)'}\nPOST: ${c.title}\n\n${describe(cardLook(c), 1500)}\n\nSHE SAID: ${said}` }))
  const lesson = cut(String(out.lesson ?? '').trim(), 300)
  if (lesson) updateAssessment(assessmentId, { assessment: cut(String(out.assessment ?? '').trim(), 500), lesson })
}

// ── Improve → Ed ──
const busy = new Set<number>()
type EdOut = {
  onscreen_text?: string; hook?: string; caption?: string; hashtags?: string; visual?: string; direction?: string; script?: string
  other_captions?: Record<string, string>; article?: { title?: string; subtitle?: string; body?: string }
  open_questions?: string[]; reply?: string; assessment?: string; lesson?: string
}

export async function improvePost(id: number, note: string): Promise<{ ok: true; reply: string; post: DeskPost } | { error: string }> {
  const said = note.trim()
  if (!said) return { error: 'Tell Ed what to change first.' }
  if (said.length > SAY_MAX) return { error: 'That note is too long to send whole. Shorten it a little.' }
  const c = find(id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (!WAITING.has(c.status)) return { error: 'This post isn’t waiting on you any more. Refresh to see where it is.' }
  if (busy.has(id)) return { error: 'Ed is already working on this one.' }
  busy.add(id)
  try { return await improve(c, said) } finally { busy.delete(id) }
}

async function improve(c: ContentPiece, said: string): Promise<{ ok: true; reply: string; post: DeskPost } | { error: string }> {
  const acct = c.account_id ? getBrandAccount(c.account_id) : null
  const before = cardLook(c)
  // The main platform's caption IS the card's caption; the rest are the same post written for other places.
  const others = (c.platform_posts ?? []).filter(p => p.caption?.trim() && p.caption.trim() !== before.caption && p.status !== 'posted')
  const carousel = c.type === 'carousel'
  const raw = await fableText({ job: 'write_short', json: true, useClaude: true, maxTokens: c.long_draft ? 9000 : 6000,
    instructions: `You are Ed. ${ROLE_LINES.ed}
Mandi is reading this post in Approve and told you what to improve. Her note wins over everything else here. Change ONLY the parts her note is about. If she names the caption, the hook, visual and script stay word for word; if she names the visual, the words stay. Touch another part only when her change would make it untrue. Leave every part you didn't change out of your answer. Make the real change she asked for, never a light reword. Invent no facts about her life.
${acct ? `ACCOUNT: ${acct.handle} (${acct.brand_name}): ${acct.topic}. Tone: ${acct.tone}.${acct.notes ? `\nNON-NEGOTIABLE: ${acct.notes}` : ''}` : ''}
${craftFor(c.account_id)}
${getAudienceContext(acct?.audience_id)}
${CAPTION_FORMAT}

FIELDS (include a field ONLY if you changed it, and then write it out in full):
- onscreen_text: ${carousel ? 'ALL the slides in the same numbered shape; slide 1 is the hook' : 'the hook on the screen'}.
${c.hook?.trim() ? '- hook: the opening line she says out loud (SAY FIRST below).\n' : ''}- caption (and hashtags): the whole caption that posts. Its first line never repeats the hook.
- visual: the suggested visual: what to film or show, in one to three plain sentences she can act on today.
- direction: the director notes, only when they no longer match.
- script: only the words she says.
${others.length ? `- other_captions: {"platform": "caption"} for the OTHER PLATFORMS below, whenever her note changes what they should say too.\n` : ''}${c.long_draft ? `- article: {"title","subtitle","body"}, the article in full, when her note is about the article.\n` : ''}${c.quote?.text ? 'This is a QUOTE card: never reword the quote itself unless her note says to.\n' : ''}
ALWAYS include:
${c.open_questions?.length ? `- open_questions: go through QUESTIONS STILL OPEN one by one; list only the ones her note did NOT answer, word for word. [] when her note answered them all.\n` : ''}- reply: one short, plain sentence to her saying what you changed (or, if you changed nothing, why).
- assessment: one or two plain sentences for Cap: what was off in the draft and what the change fixed.
- lesson: one line (under 30 words) for Cap to weigh next time he briefs a post for THIS account. Stay inside what she said; never turn one note into a ban. Leave it "" when the note only fits this post.
Reply ONLY with JSON.`,
    input: `CARD #${c.id} (${c.type}): ${c.title}${c.post_job ? `\nThe one job of this post: ${c.post_job}${c.job_why ? ` (${c.job_why})` : ''}` : ''}

${describe(before)}
${c.direction && before.visual !== c.direction.trim() ? `\nDIRECTOR NOTES:\n${c.direction}\n` : ''}${c.hashtags ? `\nHASHTAGS: ${c.hashtags}\n` : ''}${others.length ? `\nOTHER PLATFORMS:\n${others.map(p => `[${p.platform}]\n${p.caption}`).join('\n\n')}\n` : ''}${c.source_context ? `\nHER OWN WORDS BEHIND IT:\n${cut(c.source_context, 1500)}\n` : ''}${c.open_questions?.length ? `\nQUESTIONS STILL OPEN:\n${c.open_questions.map(q => `- ${q}`).join('\n')}\n` : ''}
${[directionsText(c.account_id, undefined, { lessons: false }), slotJobText(c.id)].filter(Boolean).join('\n\n')}

MANDI'S NOTE (change only what this is about): ${said}` })
  const out = await parseReply<EdOut>(raw)
  const s = (x: unknown) => typeof x === 'string' ? x.trim() : ''

  // She may have touched the card while Ed wrote: work from how it is now.
  const now = find(c.id)
  if (!now || !WAITING.has(now.status)) return { error: 'This post moved while Ed was writing, so nothing was changed.' }
  const patch: Partial<ContentPiece> = {}
  if (s(out.onscreen_text)) patch.onscreen_text = s(out.onscreen_text)
  // Only a card that already has a spoken opener gets a new one; otherwise his "hook" is the on-screen hook.
  if (s(out.hook)) { if (now.hook?.trim()) patch.hook = s(out.hook); else if (!patch.onscreen_text && now.type !== 'carousel') patch.onscreen_text = s(out.hook) }
  if (s(out.script)) patch.script = s(out.script)
  if (s(out.direction)) patch.direction = s(out.direction)
  if (s(out.visual)) Object.assign(patch, visualPatch(now, s(out.visual)))
  if (s(out.caption) || s(out.hashtags)) {
    const cap = await finishCaption(s(out.caption) || (now.description ?? ''), s(out.hashtags) || now.hashtags, now.account_id)
    patch.description = cap.description; patch.hashtags = cap.hashtags
  }
  if (out.article && now.long_draft && s(out.article.body)) patch.long_draft = { ...now.long_draft, title: s(out.article.title) || now.long_draft.title, subtitle: s(out.article.subtitle) || now.long_draft.subtitle, body: s(out.article.body) }
  if (now.open_questions?.length && Array.isArray(out.open_questions)) patch.open_questions = out.open_questions.filter(q => typeof q === 'string' && q.trim())

  const otherCaps = Object.entries(out.other_captions ?? {}).filter(([p, text]) => s(text) && others.some(o => o.platform === p))
  if (!Object.keys(patch).length && !otherCaps.length) {
    return { error: s(out.reply) ? `Ed changed nothing: ${cut(s(out.reply), 300)}` : 'Ed came back without a change. Try saying it another way.' }
  }
  // by: 'mandi' → this is what she asked for, so no later pass (or fresh footage) writes over the caption.
  if (Object.keys(patch).length) updateContent(c.id, patch, { by: 'mandi' })
  for (const [p, text] of otherCaps) setPlatformPost(c.id, p, { caption: s(text) }, 'mandi')

  const after = cardLook(find(c.id)!)
  const changed = (Object.keys(LOOK_LABEL) as LookKey[]).filter(k => after[k] !== before[k])
  const reply = cut(s(out.reply) || 'Done.', 400)
  const assessment = cut(s(out.assessment), 500), lesson = cut(s(out.lesson), 300)
  saveAssessment({ content_id: c.id, account_id: c.account_id ?? null, title: c.title, action: 'improve', said, assessment, lesson, changed, before: Object.fromEntries(changed.map(k => [k, before[k]])) })
  logActivity({ type: 'fix', icon: '✏️', source: 'ed', account_id: c.account_id ?? null, content_id: c.id,
    title: `Ed improved #${c.id}: ${changed.map(k => LOOK_LABEL[k].toLowerCase()).join(', ') || 'other captions'}`.slice(0, 140),
    detail: `You said: ${said}\nFor Cap: ${lesson || assessment || '(nothing new to carry forward)'}` })
  return { ok: true, reply, post: deskPost(c.id) as DeskPost }
}
