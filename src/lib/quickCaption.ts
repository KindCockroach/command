// QUICK POST (12-11, her words; was "Quick Caption", so this file, the route and the card tag keep that name).
// Cap gets the request first and glances at the calendar. Already written and it fits → he hands her those
// pieces, ready to copy. Nothing fits → he decides the post's job, its series (if any) and what the CTA is
// for, and Ed writes it from that brief right away, in the same request.
// Phase 8 · B5 (Mandi, Nov 27):
// Her media (a video is transcribed + a few frames) + ONE context box + five checkboxes:
// caption, hashtags, on-screen text, CTA, sound. RISE writes only what she ticked.
// Cap gives the outside view (which account, today's goal, the campaign week); Ed writes in that
// account's own voice (craftFor, per account). The CTA follows Cap's plan: the campaign week for the
// account's branch, and what Cap has on that account's calendar today/this week. Never the other branch.
// Sound = a song only when ticked, from the A8 music field ("trending" only with the scout's source + date).
// Always creates a normal card (status ready). "Post it" marks it published AND puts it on today's
// calendar for that account, so Cap counts it toward the week and assesses it with the winners.
import { monthFocus } from './planBrief'
import { readDb, writeDb, createContent, updateContent, branchOfAccount, createNote, updateNote, logActivity, type ContentPiece, type BranchId } from './db'
import { openHandoff } from './handoffs'
import { learnFromEdits } from './learn'
import { fableText } from './fable'
import { extractJsonObject, cut, parseReply } from './jsonkit'
import { listSeries, setSeries } from './cardOps'
import { craftFor, NO_CROSS_PROMOTION } from './craft'
import { ROLE_LINES } from './roles'
import { campaignWeek } from './trendPick'
import { weekStart } from './capacity'
import { withHashtags } from './hashtags'
import { trendPicksForWriter } from './trendPicks'
import { closeGaps } from './hookFill'
import { isBlankCapSlot } from './herPosts'

export type QuickWants = { hook: boolean; caption: boolean; hashtags: boolean; onscreen: boolean; cta: boolean; sound: boolean }
export type QuickInput = { context: string; wants: QuickWants; mediaUrl?: string; mediaUrls?: string[]; mediaType?: string; frames?: string[]; transcript?: string; accountId?: string; fresh?: boolean; noteId?: number | null }   // fresh: "not this one, write it new" (skip the calendar check)
/** Each ticked piece on its own, ready to copy. `filled` = what Ed had to add because the planned post didn't have it. */
export type QuickPieces = { hook?: string; onscreen?: string; caption?: string; cta?: string; hashtags?: string }
export type QuickMatch = { why: string; date: string; when: string; status: string; filled: string[] }
export type QuickBrief = { job: string; job_label: string; job_why: string; series: string | null; series_why: string; cta_purpose: string }
export type QuickResult = { card: ContentPiece; account: { id: string; handle: string; why: string }; cta_basis: string; note_id: number | null; pieces: QuickPieces; trend_hook: string | null; match: QuickMatch | null; brief: QuickBrief | null }

const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)

/** What Cap has going for this account: the campaign week for its branch + today's and this week's planned posts. */
export function capPlanFor(accountId: string, today = todayCT()): string {
  const db = readDb()
  const acct = (db.brand_accounts ?? []).find(a => a.id === accountId)
  const branch = branchOfAccount(acct) as BranchId | null
  const ws = weekStart(today)
  const camp = campaignWeek(ws)
  const content = new Map(db.content.map(c => [c.id, c]))
  const items = (db.calendar_items ?? []).filter(i => i.account_id === accountId && i.date >= ws && i.date <= addDays(ws, 6))
  const line = (d: string) => items.filter(i => i.date === d).map(i => content.get(i.content_id)).filter(Boolean).map(c => `${cut(c!.title, 60)}${c!.post_job ? ` (job: ${c!.post_job})` : ''}`)
  const week = (db.plans ?? []).find(p => p.level === 'weekly' && p.status === 'approved' && p.weekly?.account_id === accountId && p.period_start <= today && p.period_end >= today)
  return [
    branch === 'wfh' ? camp.wfh : branch === 'joyful_media' ? camp.joyful_media : 'No branch on this account: point the CTA to following or saving.',
    monthFocus(branch, today),
    `Today on Cap's calendar for this account: ${line(today).join('; ') || 'nothing planned'}.`,
    week?.weekly ? `This week's arc for the account: ${cut(week.weekly.arc, 300)} Campaign balance: ${cut(week.weekly.campaign_balance, 200)}` : '',
  ].filter(Boolean).join('\n')
}
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

// The jobs Cap picks from (same three as the calendar: lib/capJobs.ts), in her words on screen.
const JOB_LABEL: Record<string, string> = { reach: 'Reach new women', authority: 'Build trust', dms: 'Start conversations' }
const toJob = (v: unknown) => {
  const t = String(v ?? '').toLowerCase()
  return /follow|reach|grow|discover/.test(t) ? 'reach' : /dm|convert|sell|offer|message/.test(t) ? 'dms' : 'authority'
}

/** What's already written and still to come (plus the last week's unposted ones), soonest first. */
function writtenOnCalendar(accountId?: string | null): { c: ContentPiece; date: string }[] {
  const db = readDb(), today = todayCT()
  const cards = new Map(db.content.map(c => [c.id, c]))
  const seen = new Map<number, { c: ContentPiece; date: string }>()
  for (const i of (db.calendar_items ?? []).filter(i => i.date >= addDays(today, -7) && i.date <= addDays(today, 60)).sort((x, y) => x.date.localeCompare(y.date))) {
    const c = cards.get(i.content_id)
    if (!c || !c.account_id || (accountId && c.account_id !== accountId)) continue
    if (!['idea', 'in_progress', 'ready', 'approved', 'scheduled'].includes(c.status) || c.published_at) continue
    if ((c.platform_posts ?? []).some(p => p.status === 'posted')) continue
    if (![c.description, c.onscreen_text, c.script].some(x => (x ?? '').trim())) continue
    const was = seen.get(c.id)
    if (!was || (was.date < today && i.date >= today)) seen.set(c.id, { c, date: i.date })
  }
  return [...seen.values()].sort((x, y) => x.date.localeCompare(y.date)).slice(0, 60)
}

type CapCall = { match_id?: number | string | null; match_why?: string; account_id?: string; account_why?: string; job?: string; job_why?: string; series?: string | null; series_why?: string; cta_purpose?: string; angle?: string }

export async function quickCaption(inp: QuickInput): Promise<QuickResult | { error: string }> {
  const context = (inp.context ?? '').trim()
  const w = inp.wants
  if (!context && !inp.transcript?.trim() && !inp.mediaUrl && !inp.mediaUrls?.length) return { error: 'Add the media or a line of context first.' }
  if (!w.hook && !w.caption && !w.hashtags && !w.onscreen && !w.cta && !w.sound) return { error: 'Tick at least one thing you need.' }

  // Her raw context is ALWAYS banked in Notes first (Dec 2), even if the writing fails after.
  const noteId = inp.noteId ?? saveRawContext(context, inp.transcript)

  const db = readDb()
  const live = (db.brand_accounts ?? []).filter(a => a.status === 'active' && !a.mirrors_account_id)
  const fixed = inp.accountId ? live.find(a => a.id === inp.accountId) ?? (db.brand_accounts ?? []).find(a => a.id === inp.accountId) : null
  if (inp.accountId && !fixed) return { error: 'That account isn’t in RISE any more. Pick another one.' }
  const isVideo = (inp.mediaType ?? '').startsWith('video')
  // Dec 2: one photo or several (a carousel, in her order).
  const photos = (inp.mediaUrls?.length ? inp.mediaUrls : inp.mediaUrl ? [inp.mediaUrl] : []).filter(Boolean).slice(0, 10)
  const isImage = (inp.mediaType ?? '').startsWith('image') && photos.length > 0
  const isCarousel = isImage && photos.length > 1
  const frames = Array.isArray(inp.frames) ? inp.frames.slice(0, 8) : []
  const said = inp.transcript?.trim() ? `\nWHAT SHE SAYS IN THE VIDEO (transcript):\n${cut(inp.transcript, 4000)}` : ''
  const mediaNote = `${frames.length ? `\n\nThe ${frames.length} images are frames from her video, in order.` : ''}${isCarousel ? `\n\nThis is a CAROUSEL: the ${photos.length} images are its slides, in her order. Write for the whole set (the on-screen text is for slide 1).` : ''}`

  // Step 1 · Cap, one call: is it already written on the calendar? If not, the brief for Ed.
  const planned = inp.fresh ? [] : writtenOnCalendar(fixed?.id)
  const accts = fixed ? [fixed] : live
  const { growthProfile } = await import('./capJobs')
  const series = listSeries(fixed?.id)
  const results = fixed ? growthProfile(fixed.id).text
    : accts.map(a => { const top = growthProfile(a.id).text.split('\n').filter(l => l.startsWith('- ')).slice(0, 2); return top.length ? `${a.handle}:\n${top.join('\n')}` : '' }).filter(Boolean).join('\n')
  const camp = campaignWeek(weekStart(todayCT()))
  const noWords = !context && !inp.transcript?.trim()
  let call: CapCall
  try {
    const raw = await fableText({ job: 'read_route', json: true, maxTokens: 900,
      ...(noWords ? { imageUrls: [...(isImage ? photos : []), ...frames].slice(0, 4) } : {}),   // only the picture to go on: Cap looks at it
      instructions: `You are Cap. ${ROLE_LINES.cap}
Mandi is posting something right now and needs the words for it.
${planned.length ? `FIRST, glance at your calendar below. Is one of those posts ALREADY the post she is describing? It fits only when it makes the same point about the same subject, so its words would be true for what she has in her hand. Sharing a broad theme (motherhood, intuition, AI), a mood or an account is NOT a fit. If you are unsure, it is not a fit. When several fit, take the soonest.
- It fits: set "match_id" to that card's number and "match_why" to one plain line to her. Leave the rest empty.
- Nothing fits: "match_id": null, and brief Ed:` : 'Brief Ed ("match_id" is always null here):'}
- "account_id": ${fixed ? `"${fixed.id}" (she chose it)` : 'the ONE account this belongs on, by id; "account_why": one plain line'}.
- "job": exactly one. "reach" (a bold relatable truth that travels to women who don't follow her yet), "authority" (the one to learn from: a belief, a story or teaching only she would say) or "dms" (moves the ones already watching to message, save or sign up). "job_why": one plain line, from her results or the campaign.
- "series": the exact name of an EXISTING series on that account, only if this post truly belongs in that run. Most posts stand alone: then null. Never invent a series. "series_why": one plain line either way.
- "cta_purpose": what the call to action is FOR, in one line (what she wants the reader to do and why it helps this job and the campaign). Not the CTA itself.
- "angle": one or two lines telling Ed what the post must say, from what she gave you only. Don't invent facts or a story.
Talk plainly, to her ("you"). Reply ONLY with JSON: {"match_id":null,"match_why":"","account_id":"","account_why":"","job":"","job_why":"","series":null,"series_why":"","cta_purpose":"","angle":""}`,
      input: `TODAY: ${todayCT()}
WHAT SHE IS POSTING: ${isVideo ? 'a video' : isCarousel ? `${photos.length} photos (a carousel)` : isImage ? 'a photo' : 'no media yet'}
HER CONTEXT: ${cut(context, 1500) || '(none)'}${said}

${planned.length ? `YOUR CALENDAR (already written):\n${planned.map(({ c, date }) => `#${c.id} · ${date} · ${c.account_id} · "${cut(c.title, 80)}"${c.onscreen_text ? ` · on-screen: ${cut(c.onscreen_text, 120)}` : ''}${c.script ? ` · script: ${cut(c.script, 200)}` : ''}${c.description ? ` · caption: ${cut(c.description, 220)}` : ''}`.replace(/\n+/g, ' ')).join('\n')}\n\n` : ''}ACCOUNTS:
${accts.map(a => `- ${a.id} (${a.handle}, ${branchOfAccount(a) === 'wfh' ? 'AI Mom' : branchOfAccount(a) === 'joyful_media' ? 'Joyful Media' : 'no branch'}): ${cut(a.topic ?? '', 140)}`).join('\n')}

THE CAMPAIGN THIS WEEK (never cross them):
Joyful Media: ${camp.joyful_media}
AI Mom: ${camp.wfh}
${fixed ? `\nYOUR PLAN FOR ${fixed.handle}:\n${capPlanFor(fixed.id)}\n` : ''}
EXISTING SERIES:
${series.map(x => `- "${x.name}" on ${x.account_ids.join(', ')}${x.purpose ? `: ${cut(x.purpose, 160)}` : ''}`).join('\n') || '(none)'}

HER RESULTS:
${results || '(not enough yet)'}` })
    call = await parseReply<CapCall>(raw)
  } catch (e) { return { error: `Cap couldn’t read it: ${e instanceof Error ? e.message : 'no answer'}. Try again.` } }

  // Already written → hand her those pieces.
  const matchId = Number(String(call.match_id ?? '').replace(/\D/g, '')) || 0
  const hit = matchId ? planned.find(p => p.c.id === matchId) : undefined
  if (hit) return handOver(hit.c, hit.date, String(call.match_why ?? '').trim(), w, { context, said, noteId, images: [...(isImage ? photos : []), ...frames], mediaNote })

  // Nothing fits → Cap's brief.
  const acct = fixed ?? live.find(a => a.id === String(call.account_id ?? '').trim()) ?? null
  if (!acct) return { error: 'Cap couldn’t tell which account this is for. Pick one and try again.' }
  const why = fixed ? 'You chose it.' : String(call.account_why ?? '').trim()
  const wanted = String(call.series ?? '').trim().toLowerCase()
  const run = wanted ? series.find(x => x.name.toLowerCase() === wanted && x.account_ids.includes(acct.id)) ?? null : null
  const job = toJob(call.job)
  const brief: QuickBrief = { job, job_label: JOB_LABEL[job], job_why: cut(String(call.job_why ?? '').trim(), 240), series: run?.name ?? null,
    series_why: run || !wanted ? String(call.series_why ?? '').trim() : '', cta_purpose: cut(String(call.cta_purpose ?? '').trim(), 300) }
  const plan = capPlanFor(acct.id)

  // Step 2 · Ed, from that brief: only the ticked pieces, in this account's voice. Her words are kept.
  const fields = [
    w.hook && HOOK_FIELD,
    w.onscreen && '"onscreen_text": the on-screen text (the words on the video or photo that stop the scroll; a few short lines at most)',
    w.caption && '"caption": the caption, post-ready (no hashtags in it; no CTA line in it, the CTA is separate)',
    w.cta && '"cta": ONE direct call to action line that does exactly what Cap says the CTA is for',
    w.hashtags && '"hashtags": 5–10 relevant hashtags, space separated',
  ].filter(Boolean)
  // Her starred hooks, words and notes from the Trends tab. Ed says which hook he used, so it shows there as written.
  const opens = w.hook || w.onscreen || w.caption
  const trends = trendPicksForWriter(acct.id)
  if (opens && trends.ask) fields.push(trendField(trends.ask))
  let out: { hook?: string; onscreen_text?: string; caption?: string; cta?: string; hashtags?: string; trend_hook?: string } = {}
  if (fields.length) {
    try {
      const raw = await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 1700, imageUrls: [...(isImage ? photos : []), ...frames],
        instructions: `You are Ed. ${ROLE_LINES.ed}
Mandi made this herself (a one-off from her own brain). Write ONLY what she asked for. Keep her words where she gave them; don't invent a story she didn't tell.
${craftFor(acct.id)}

CAP'S BRIEF (write to it):
Job: ${brief.job_label}. ${brief.job_why}
${brief.series ? `Series: “${brief.series}”.${run?.purpose ? ` What the series is for: ${run.purpose}` : ''} It has to feel like part of that run.` : 'Series: none, it stands alone.'}
What the CTA is for: ${brief.cta_purpose || 'follow or save, whichever serves the job'}
${call.angle ? `Angle: ${cut(String(call.angle), 500)}` : ''}

CAP'S PLAN (the CTA falls in line with this, even for a one-off):
${plan}
${NO_CROSS_PROMOTION}
${opens && trends.text ? `\n${trends.text}\n${OWN_HOOK_WINS}\n` : ''}
The hook, the on-screen text and the caption's first line are never the same line twice: each is a different door into the same idea.
Reply ONLY with JSON containing exactly these keys: {${fields.join(', ')}}`,
        input: `ACCOUNT: ${acct.handle} (${acct.platform})\nHER CONTEXT: ${context || '(none, read the media)'}\n${said}${mediaNote}` })
      out = await parseReply(raw)
      out = { ...out, ...await closeGaps({ hook: out.hook, onscreen_text: out.onscreen_text, caption: out.caption, cta: out.cta }, acct.id, `${context}\n${inp.transcript ?? ''}\n${String(call.angle ?? '')}`) }
    } catch (e) { return { error: `Ed couldn’t write it: ${e instanceof Error ? e.message : 'no answer'}. Try again.` } }
  }
  const t = (v: unknown) => String(v ?? '').trim()
  const caption = [t(out.caption), t(out.cta)].filter(Boolean).join('\n\n')
  const hashtags = t(out.hashtags)
  const starred = opens ? trends.hookFor(out.trend_hook, out.hook, out.onscreen_text, out.caption) : undefined
  const card = createContent({
    title: cut((t(out.onscreen_text) || t(out.hook) || context || 'Quick Post').split('\n')[0], 70),
    description: hashtags ? withHashtags(caption, hashtags) : caption,
    status: 'ready',
    type: isVideo ? 'video' : isCarousel ? 'carousel' : isImage ? 'image' : 'post',
    platforms: [acct.platform].filter(Boolean),
    account_id: acct.id,
    onscreen_text: t(out.onscreen_text),
    hashtags,
    transcript: inp.transcript ?? '',
    ...(isImage ? { media_url: photos[0], media_urls: photos } : inp.mediaUrl ? { media_url: inp.mediaUrl, media_urls: [inp.mediaUrl] } : {}),
    river_source: 'quick-caption',
    source_context: cut(context, 1200),
    notes: `Quick Post.${noteId ? ` Her raw context: Note #${noteId}.` : ''} Asked for: ${Object.entries(w).filter(([, v]) => v).map(([k]) => k).join(', ')}.${t(out.cta) ? ` CTA: ${t(out.cta)}` : ''}\nCap's brief: ${brief.job_label}. ${brief.job_why} CTA is for: ${brief.cta_purpose}\nCap's plan used: ${plan.replace(/\n/g, ' ')}`,
    tags: ['quick-caption', acct.id],
  })
  updateContent(card.id, { post_job: job, job_why: brief.job_why, job_by: 'cap', ...(t(out.hook) ? { hook: t(out.hook) } : {}), ...(t(out.cta) ? { cta: t(out.cta) } : {}),
    ...(starred ? { trend_hooks: w.hook || w.onscreen ? { hook: starred } : { caption: starred } } : {}) })
  if (run) setSeries([card.id], run.name)
  logActivity({ type: 'plan', icon: '✍️', source: 'cap', account_id: acct.id, content_id: card.id, title: `Cap briefed Ed on your Quick Post “${cut(card.title, 60)}”`,
    detail: `${brief.job_label}${brief.series ? ` · series “${brief.series}”` : ''} · CTA is for: ${brief.cta_purpose}` })
  if (w.sound) await (await import('./music')).fillMusic(card.id, { force: true }).catch(() => null)
  const fresh = readDb().content.find(c => c.id === card.id) ?? card
  if (noteId) { try { updateNote(noteId, { tags: ['quick-caption', 'raw-context', acct.id], body: `${rawBody(context, inp.transcript)}\n\n(For ${acct.handle} · card #${card.id})` }) } catch { /* banked already */ } }
  return { card: fresh, account: { id: acct.id, handle: acct.handle, why }, cta_basis: brief.cta_purpose || plan.split('\n')[0], note_id: noteId,
    pieces: { ...(w.hook ? { hook: t(out.hook) } : {}), ...(w.onscreen ? { onscreen: fresh.onscreen_text ?? '' } : {}), ...(w.caption ? { caption: fresh.description } : {}), ...(w.cta ? { cta: t(out.cta) } : {}), ...(w.hashtags ? { hashtags: fresh.hashtags ?? '' } : {}) },
    trend_hook: starred ?? null, match: null, brief }
}

const trendField = (ask: string) => ask.replace(/^trend_hook:/, '"trend_hook":')
const OWN_HOOK_WINS = 'If she already gave you the hook or opening line in her own words, keep hers and leave the hook templates alone.'

const HOOK_FIELD = '"hook": the hook: ONE opening line, the first thing she says on camera (or, with no video, the line that opens the post). A bold, specific claim in her voice, under 15 words'

/** The post is already on the calendar: give her its pieces as written. Ed fills ONLY a ticked piece the card
 *  doesn't have; nothing already written on the card is changed. */
async function handOver(c: ContentPiece, date: string, why: string, w: QuickWants, x: { context: string; said: string; noteId: number | null; images: string[]; mediaNote: string }): Promise<QuickResult | { error: string }> {
  const acct = (readDb().brand_accounts ?? []).find(a => a.id === c.account_id)
  const t = (v: unknown) => String(v ?? '').trim()
  const body = t(c.description)
  const inline = (body.match(/(?:^|\s)#[\p{L}\p{N}_]+/gu) ?? []).map(h => h.trim()).join(' ')
  const scriptLine = t(c.script).split('\n').map(l => l.trim()).find(l => l && !/^[[(].*[\])]$/.test(l)) ?? ''
  const have = { hook: t(c.hook) || (scriptLine.length <= 160 ? scriptLine : ''), onscreen_text: t(c.onscreen_text), caption: body, cta: t(c.cta), hashtags: t(c.hashtags) || inline }
  const need = [
    w.hook && !have.hook && HOOK_FIELD,
    w.onscreen && !have.onscreen_text && '"onscreen_text": the on-screen text (a few short lines at most)',
    w.caption && !have.caption && '"caption": the caption, post-ready (no hashtags in it, no CTA line)',
    w.cta && !have.cta && '"cta": the call to action. If the caption below already has one, copy that line EXACTLY. Only if it has none, write ONE direct line that serves Cap\'s plan',
    w.hashtags && !have.hashtags && '"hashtags": 5–10 relevant hashtags, space separated',
  ].filter(Boolean)
  const filled: string[] = []
  const trends = trendPicksForWriter(c.account_id)
  const opens = (w.hook && !have.hook) || (w.onscreen && !have.onscreen_text) || (w.caption && !have.caption)
  if (opens && trends.ask) need.push(trendField(trends.ask))
  let starred: string | undefined
  if (need.length) {
    try {
      const raw = await parseReply<Partial<typeof have> & { trend_hook?: string }>(await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 1500, imageUrls: x.images,
        instructions: `You are Ed. ${ROLE_LINES.ed}
This post is already written and on the calendar. Mandi is posting it now and needs the pieces it is missing. Match what is already written; don't invent facts.
${craftFor(c.account_id)}

CAP'S PLAN:
${capPlanFor(c.account_id!)}
${NO_CROSS_PROMOTION}
${opens && trends.text ? `\n${trends.text}\n${OWN_HOOK_WINS}\n` : ''}
The hook, the on-screen text and the caption's first line are never the same line twice.
Reply ONLY with JSON containing exactly these keys: {${need.join(', ')}}`,
        input: `THE POST (#${c.id}): ${c.title}\nOn-screen: ${have.onscreen_text || '(none)'}\nScript: ${cut(t(c.script), 2500) || '(none)'}\nCaption: ${have.caption || '(none)'}\n\nWHAT SHE IS POSTING: ${x.context || '(see the media)'}${x.said}${x.mediaNote}` }))
      const got = { ...raw, ...await closeGaps({ hook: raw.hook, onscreen_text: raw.onscreen_text, caption: raw.caption, cta: raw.cta }, c.account_id, `${c.title}\n${t(c.script)}\n${body}\n${x.context}`) }
      const save: Partial<ContentPiece> = {}
      const LABELS = { hook: 'hook', onscreen_text: 'on-screen text', caption: 'caption', cta: 'CTA', hashtags: 'hashtags' } as const
      for (const k of Object.keys(LABELS) as (keyof typeof have)[]) {
        const v = t(got[k]); if (have[k] || !v || !need.some(n => String(n).startsWith(`"${k}"`))) continue
        have[k] = v
        if (k === 'cta' && body.includes(v)) { save.cta = v; continue }   // it was in the caption all along
        filled.push(LABELS[k])
        if (k === 'caption') save.description = v; else save[k] = v
      }
      starred = opens ? trends.hookFor(got.trend_hook, got.hook, got.onscreen_text, got.caption) : undefined
      if (starred && (save.hook || save.onscreen_text)) save.trend_hooks = { ...c.trend_hooks, hook: starred }
      else if (starred && save.description) save.trend_hooks = { ...c.trend_hooks, caption: starred }
      else starred = undefined
      if (Object.keys(save).length) updateContent(c.id, save)
    } catch { /* she still gets everything that was written; the missing piece just isn't there */ }
  }
  if (w.sound && !c.music) await (await import('./music')).fillMusic(c.id, { force: true }).catch(() => null)
  const card = readDb().content.find(y => y.id === c.id) ?? c
  if (x.noteId) { try { updateNote(x.noteId, { tags: ['quick-caption', 'raw-context', c.account_id!] }) } catch { /* banked already */ } }
  logActivity({ type: 'plan', icon: '🗓️', source: 'cap', account_id: c.account_id, content_id: c.id, title: `Cap found your Quick Post already written: “${cut(c.title, 60)}”`, detail: `${nice(date)}. ${why}` })
  return { card, account: { id: c.account_id!, handle: acct?.handle ?? c.account_id!, why: '' }, cta_basis: '', note_id: x.noteId,
    pieces: { ...(w.hook ? { hook: have.hook } : {}), ...(w.onscreen ? { onscreen: card.onscreen_text ?? '' } : {}), ...(w.caption ? { caption: card.description } : {}), ...(w.cta ? { cta: have.cta } : {}), ...(w.hashtags ? { hashtags: card.hashtags || have.hashtags } : {}) },
    trend_hook: starred ?? null, match: { why, date, when: nice(date), status: c.status, filled }, brief: null }
}

/** She posted or scheduled a post Cap found: the media she dropped in Quick Post goes on that card, if it has none. */
export function attachQuickMedia(id: number, m: { urls?: string[]; transcript?: string } | undefined) {
  const c = readDb().content.find(x => x.id === id)
  const urls = (m?.urls ?? []).filter(u => typeof u === 'string' && u).slice(0, 10)
  if (!c || !urls.length || c.media_url || (c.media_urls ?? []).length) return
  updateContent(id, { media_url: urls[0], media_urls: urls, ...(m?.transcript && !c.transcript ? { transcript: m.transcript } : {}) })
}

/** "Post it": published now + on today's calendar for that account (counted by Cap, assessed with the winners). */
export function postIt(id: number): { card: ContentPiece; calendar_id: string } | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (!c.account_id) return { error: 'Pick the account first.' }
  const acct = (db.brand_accounts ?? []).find(a => a.id === c.account_id)
  const branch = branchOfAccount(acct) as BranchId | null
  const today = todayCT()
  db.calendar_items ??= []; db.next_calendar_id ??= 1
  let item = db.calendar_items.find(i => i.content_id === id && i.date === today)
  // A planned post she posts early (or late) moves to today; it never shows on two days.
  const planned = item ? undefined : db.calendar_items.filter(i => i.content_id === id).sort((a, b) => b.date.localeCompare(a.date))[0]
  if (planned) { planned.bumped_from ??= planned.date; planned.date = today; planned.time = null; item = planned }
  if (!item) {
    const plan = (db.plans ?? []).find(p => p.level === 'weekly' && p.status === 'approved' && p.weekly?.account_id === c.account_id && p.period_start <= today && p.period_end >= today)
    item = { id: `cal_${db.next_calendar_id++}`, date: today, branch_id: (branch ?? 'joyful_media') as BranchId, account_id: c.account_id, content_id: id, plan_id: plan?.id ?? null, slot: 'post', time: null, created_at: new Date().toISOString() } as NonNullable<typeof db.calendar_items>[number]
    db.calendar_items.push(item)
  }
  writeDb(db)
  const card = updateContent(id, { status: 'published', published_at: new Date().toISOString(), notes: `${c.notes ?? ''}\nPosted by Mandi ${today} (Quick Post → today's calendar).`.trim() })!
  return { card, calendar_id: item.id }
}

// ── Dec 2: her raw context → Notes; her edits → live check, Review, learning, Send to Cap ──────

const rawBody = (context: string, transcript?: string) =>
  [context.trim(), transcript?.trim() ? `What I say in the video:\n${transcript.trim()}` : ''].filter(Boolean).join('\n\n')

/** Bank her raw words (context + what she says on camera) as her own note. Returns the note id. */
export function saveRawContext(context: string, transcript?: string): number | null {
  const body = rawBody(context, transcript)
  if (!body) return null
  try {
    const first = (context.trim() || transcript?.trim() || 'Quick Post').split('\n')[0]
    return createNote({ title: `✍️ ${cut(first, 70)}`, body, category: 'idea', source: 'mine', tags: ['quick-caption', 'raw-context'] }).id
  } catch { return null }
}

export type Fields = { onscreen_text?: string; description?: string }
export type Tangle = { field: 'onscreen_text' | 'description'; quote: string; why: string }
export type EditCheck = { tangled: boolean; changed: string; better: string; tangles: Tangle[] }

const LABEL: Record<keyof Fields, string> = { onscreen_text: 'ON-SCREEN TEXT', description: 'CAPTION' }
const changedFields = (before: Fields, after: Fields) =>
  (Object.keys(LABEL) as (keyof Fields)[]).filter(k => (after[k] ?? '').trim() !== (before[k] ?? '').trim())
const diffText = (before: Fields, after: Fields, keys: (keyof Fields)[]) =>
  keys.map(k => `### ${LABEL[k]} (field "${k}")\nRISE WROTE:\n${before[k] ?? ''}\n\nMANDI CHANGED IT TO:\n${after[k] ?? ''}`).join('\n\n')

/** The live check while she types (cheap): what changed, how it got better, and exactly where it got tangled. */
export async function checkEdit(id: number, before: Fields, after: Fields): Promise<EditCheck | { error: string }> {
  const c = readDb().content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  const keys = changedFields(before, after)
  if (!keys.length) return { tangled: false, changed: '', better: '', tangles: [] }
  try {
    const raw = await fableText({ job: 'verify', cheap: true, json: true, maxTokens: 500,
      instructions: `Mandi is editing a caption RISE wrote for her. Her edits are creative direction: never judge her taste, her slang, her humor or her voice. Read her version and report three things, short and plain, talking TO her ("you"):
- "changed": one line on what she changed.
- "better": one line on how her change made it better (be specific; "" if it didn't).
- "tangles": ONLY places a reader would trip: a sentence that loses its subject, two ideas knotted into one line, a broken or half-finished thought, a word repeated by accident, a line that contradicts another, a hook that no longer lands. Each one: "field" ("onscreen_text" or "description"), "quote" = the EXACT words copied from her version (5–15 words, so she can find them), "why" = one plain line on what trips the reader. Fragments, run-ons on purpose, emojis and casual grammar that sound like her are NOT tangles. If it reads clean, "tangles" is [].
Reply ONLY with JSON: {"changed":"","better":"","tangles":[{"field":"","quote":"","why":""}]}`,
      input: diffText(before, after, keys) })
    const p = JSON.parse(extractJsonObject(raw)) as Partial<EditCheck>
    const text = (k: string) => k === 'onscreen_text' ? after.onscreen_text ?? '' : after.description ?? ''
    // Keep only tangles she can actually find: the quote must be in her version.
    const tangles = (Array.isArray(p.tangles) ? p.tangles : [])
      .map(t => ({ field: (t?.field === 'onscreen_text' ? 'onscreen_text' : 'description') as Tangle['field'], quote: String(t?.quote ?? '').trim(), why: String(t?.why ?? '').trim() }))
      .filter(t => t.quote && t.why && text(t.field).toLowerCase().includes(t.quote.toLowerCase()))
      .slice(0, 3)
    return { tangled: tangles.length > 0, changed: String(p.changed ?? '').trim(), better: String(p.better ?? '').trim(), tangles }
  } catch (e) { return { error: `The check didn’t finish: ${e instanceof Error ? e.message : 'no answer'}.` } }
}

export type EditReview = { changed: string; better: string; tangles: Tangle[]; revision: Fields; why_revision: string }

/** "Review": the full read on her edit + an improved revision OF HER revision (her words kept). */
export async function reviewEdit(id: number, before: Fields, after: Fields): Promise<EditReview | { error: string }> {
  const c = readDb().content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  const keys = (Object.keys(LABEL) as (keyof Fields)[]).filter(k => (after[k] ?? '').trim())
  if (!keys.length) return { error: 'There’s nothing to review yet.' }
  const edited = changedFields(before, after)
  try {
    const raw = await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 2000,
      instructions: `You are Ed, Mandi's editor. ${ROLE_LINES.ed}
Mandi edited a caption RISE wrote. Her edits are CREATIVE DIRECTION: every idea, phrase, word choice and joke she added stays. Talk TO her ("you"), plain and short.
1. "changed": what she changed (one or two lines).
2. "better": how her edit improved it, specifically (or "" if it didn't).
3. "tangles": exactly where it got tangled, if anywhere: "field" ("onscreen_text" or "description"), "quote" = the EXACT words from her version (5–15 words), "why" = one line on what trips the reader. [] if it reads clean. Her casual grammar, fragments and humor are not tangles.
4. "revision": an improved version OF HER VERSION, same keys as she has (${keys.map(k => `"${k}"`).join(', ')}). Untangle the knots, tighten, keep her rhythm, her words and her order wherever they work. Polish around her edits, never over them. Don't add a story she didn't tell. Keep any hashtags she kept.
5. "why_revision": one line on what you did in the revision.
${craftFor(c.account_id)}
Reply ONLY with JSON: {"changed":"","better":"","tangles":[{"field":"","quote":"","why":""}],"revision":{${keys.map(k => `"${k}":""`).join(',')}},"why_revision":""}`,
      input: `ACCOUNT: ${c.account_id ?? '(none)'}\n\n${edited.length ? diffText(before, after, edited) : 'She hasn’t changed anything yet; review what is there.'}\n\nHER FULL VERSION NOW:\n${keys.map(k => `### ${LABEL[k]}\n${after[k]}`).join('\n\n')}` })
    const p = JSON.parse(extractJsonObject(raw)) as Partial<EditReview>
    const text = (k: string) => k === 'onscreen_text' ? after.onscreen_text ?? '' : after.description ?? ''
    const tangles = (Array.isArray(p.tangles) ? p.tangles : [])
      .map(t => ({ field: (t?.field === 'onscreen_text' ? 'onscreen_text' : 'description') as Tangle['field'], quote: String(t?.quote ?? '').trim(), why: String(t?.why ?? '').trim() }))
      .filter(t => t.quote && t.why && text(t.field).toLowerCase().includes(t.quote.toLowerCase()))
    const revision: Fields = {}
    for (const k of keys) { const v = String((p.revision as Fields | undefined)?.[k] ?? '').trim(); if (v) revision[k] = v }
    return { changed: String(p.changed ?? '').trim(), better: String(p.better ?? '').trim(), tangles, revision, why_revision: String(p.why_revision ?? '').trim() }
  } catch (e) { return { error: `Ed couldn’t finish the review: ${e instanceof Error ? e.message : 'no answer'}. Try again.` } }
}

/** Her edits teach every writer (voice lessons → craftFor), and her final words join her raw-context note. */
export function learnFromHerEdit(id: number, original: Fields | undefined, mine: Fields | undefined, noteId?: number | null) {
  const c = readDb().content.find(x => x.id === id)
  if (!c || !original || !mine) return
  const keys = changedFields(original, mine)
  if (!keys.length) return
  void learnFromEdits({ title: c.title, accountId: c.account_id, before: original, after: mine }).catch(() => [])
  if (noteId) {
    try {
      const n = (readDb().notes ?? []).find(x => x.id === noteId)
      const marker = '\n\n— My edit —\n'
      if (n) updateNote(noteId, { body: `${n.body.split(marker)[0]}${marker}${keys.map(k => `${k === 'onscreen_text' ? 'On-screen' : 'Caption'}: ${mine[k]}`).join('\n\n')}` })
    } catch { /* best effort */ }
  }
}

/** "Send to Cap": Cap places it on the map and calendar (he schedules it; RISE never posts). */
export function sendQuickToCap(id: number, opts: { original?: Fields; mine?: Fields; note_id?: number | null; feedback?: string } = {}): { ok: true; handoff_id: string } | { error: string } {
  const c = readDb().content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  const edited = opts.original && opts.mine ? changedFields(opts.original, opts.mine).length > 0 : false
  learnFromHerEdit(id, opts.original, opts.mine, opts.note_id)
  const h = openHandoff({ kind: 'piece', from: 'mandi', to: 'cap', content_id: id, account_id: c.account_id ?? null,
    what: cut(`Quick Post card #${id}: “${c.title}”. Place it on the map and schedule it${c.account_id ? ` for ${c.account_id}` : ''}.`, 300),
    ref: { type: 'card', id, label: c.title },
    note: [
      edited ? 'Mandi edited this caption herself. Her words stand: schedule it as it is, don’t rewrite it.' : 'Mandi kept this caption as RISE wrote it.',
      opts.note_id ? `Her raw context is Note #${opts.note_id}.` : '',
      opts.feedback ? `Ed’s read on her edit: ${cut(opts.feedback, 400)}` : '',
      `On-screen: ${cut(c.onscreen_text ?? '', 200)}`,
      `Caption: ${cut(c.description ?? '', 600)}`,
    ].filter(Boolean).join('\n') })
  updateContent(id, { notes: `${c.notes ?? ''}\nSent to Cap from Quick Post (${todayCT()}).`.trim() })
  return { ok: true, handoff_id: h.id }
}

// ── Dec 4: "Schedule" — Cap answers right away with the day and time it fits, and puts it there. ──
// She made it herself, so it skips approval: the card goes straight to scheduled, on that account's
// calendar. Day: the account's next empty planned slot (Cap's placeholder) in the next 3 weeks, else the
// next day that account has nothing on the calendar. Time: that slot's time, else the time this account
// usually goes out on the calendar, else the hour she usually posts on it, else 7 PM (said so).
const nice = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const niceTime = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const mode = (xs: string[]) => { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }

export function scheduleQuick(id: number, opts: { original?: Fields; mine?: Fields; note_id?: number | null } = {}):
  { ok: true; date: string; time: string; when: string; why: string; calendar_id: string; card: ContentPiece } | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (!c.account_id) return { error: 'Pick the account first.' }
  c.mandi_requested = true   // Dec 8 · Decision 3: her Quick Caption post stays on the schedule
  const acct = (db.brand_accounts ?? []).find(a => a.id === c.account_id)
  const handle = acct?.handle ?? c.account_id
  const today = todayCT()
  db.calendar_items ??= []; db.next_calendar_id ??= 1
  const mine = db.calendar_items.filter(i => i.account_id === c.account_id)
  // Time she usually posts here: calendar times first, then the hour of her published posts (Central).
  const calTime = mode(mine.map(i => i.time).filter((t): t is string => !!t && /^\d{2}:\d{2}$/.test(t)))
  const pubHour = mode(db.content.filter(x => x.account_id === c.account_id && x.published_at && x.id !== id)
    .map(x => String(new Date(Date.parse(x.published_at!) - 6 * 3600000).getUTCHours()).padStart(2, '0') + ':00'))
  const byId = new Map(db.content.map(x => [x.id, x]))
  let item = mine.find(i => i.content_id === id && i.date >= today)
  let why = ''
  if (item) why = 'It was already on the calendar.'
  if (!item) {
    db.calendar_items = db.calendar_items.filter(i => i.content_id !== id)   // a day that already passed: it gets a new one, not two
    const slot = mine.filter(i => i.slot === 'post' && i.date >= today && i.date <= addDays(today, 21)).sort((a, b) => a.date.localeCompare(b.date))
      .find(i => { const x = byId.get(i.content_id); return x && x.id !== id && isBlankCapSlot(x) })
    if (slot) {
      const blank = byId.get(slot.content_id)!
      blank.status = 'archived'; blank.notes = `${blank.notes ?? ''}\nCap gave this slot to Mandi's Quick Post card #${id}.`.trim()
      slot.content_id = id; item = slot
      why = `It takes the next empty planned ${handle} slot.`
    } else {
      const taken = new Set(mine.map(i => i.date))
      let d = addDays(today, 1)
      for (let k = 0; k < 21 && taken.has(d); k++) d = addDays(d, 1)
      const plan = (db.plans ?? []).find(p => p.level === 'weekly' && p.status === 'approved' && p.weekly?.account_id === c.account_id && p.period_start <= d && p.period_end >= d)
      item = { id: `cal_${db.next_calendar_id++}`, date: d, branch_id: (branchOfAccount(acct) ?? 'joyful_media') as BranchId, account_id: c.account_id, content_id: id, plan_id: plan?.id ?? null, slot: 'post', time: null, created_at: new Date().toISOString() } as NonNullable<typeof db.calendar_items>[number]
      db.calendar_items.push(item)
      why = `No empty planned slot, so it goes on the next day ${handle} has nothing posting.`
    }
  }
  const time = item.time && /^\d{2}:\d{2}$/.test(item.time) ? item.time : calTime ?? pubHour ?? '19:00'
  const timeWhy = item.time ? '' : calTime ? ` ${niceTime(time)} is when ${handle} usually goes out.` : pubHour ? ` ${niceTime(time)} is when you usually post on ${handle}.` : ' No usual time for this account yet, so 7:00 PM.'
  item.time = time
  writeDb(db)
  learnFromHerEdit(id, opts.original, opts.mine, opts.note_id)
  const card = updateContent(id, { status: 'scheduled', scheduled_at: `${item.date}T${time}`, notes: `${c.notes ?? ''}\nScheduled from Quick Post (skips approval: Mandi made it): ${item.date} ${time}.`.trim() })!
  const when = `${nice(item.date)} at ${niceTime(time)}`
  logActivity({ type: 'plan', title: `Cap scheduled “${cut(c.title, 60)}”`, detail: `${when} on ${handle}. ${why}`, icon: '🗓️', source: 'cap', account_id: c.account_id, content_id: id })
  return { ok: true, date: item.date, time, when, why: `${why}${timeWhy}`.trim(), calendar_id: item.id, card }
}
