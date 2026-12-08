// Phase 8 · B5: QUICK CAPTION (Mandi, Nov 27).
// Her media (a video is transcribed + a few frames) + ONE context box + five checkboxes:
// caption, hashtags, on-screen text, CTA, sound. RISE writes only what she ticked.
// Cap gives the outside view (which account, today's goal, the campaign week); Ed writes in that
// account's own voice (craftFor, per account). The CTA follows Cap's plan: the campaign week for the
// account's branch, and what Cap has on that account's calendar today/this week. Never the other branch.
// Sound = a song only when ticked, from the A8 music field ("trending" only with the scout's source + date).
// Always creates a normal card (status ready). "Post it" marks it published AND puts it on today's
// calendar for that account, so Cap counts it toward the week and assesses it with the winners.
import { readDb, writeDb, createContent, updateContent, branchOfAccount, createNote, updateNote, logActivity, type ContentPiece, type BranchId } from './db'
import { openHandoff } from './handoffs'
import { learnFromEdits } from './learn'
import { fableText } from './fable'
import { extractJsonObject, cut } from './jsonkit'
import { craftFor, NO_CROSS_PROMOTION } from './craft'
import { ROLE_LINES } from './roles'
import { campaignWeek } from './trendPick'
import { weekStart } from './capacity'
import { withHashtags } from './hashtags'
import { isBlankCapSlot } from './herPosts'

export type QuickWants = { caption: boolean; hashtags: boolean; onscreen: boolean; cta: boolean; sound: boolean }
export type QuickInput = { context: string; wants: QuickWants; mediaUrl?: string; mediaUrls?: string[]; mediaType?: string; frames?: string[]; transcript?: string; accountId?: string }
export type QuickResult = { card: ContentPiece; account: { id: string; handle: string; why: string }; cta_basis: string; note_id: number | null }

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
    `Today on Cap's calendar for this account: ${line(today).join('; ') || 'nothing planned'}.`,
    week?.weekly ? `This week's arc for the account: ${cut(week.weekly.arc, 300)} Campaign balance: ${cut(week.weekly.campaign_balance, 200)}` : '',
  ].filter(Boolean).join('\n')
}
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

export async function quickCaption(inp: QuickInput): Promise<QuickResult | { error: string }> {
  const context = (inp.context ?? '').trim()
  const w = inp.wants
  if (!context && !inp.transcript?.trim() && !inp.mediaUrl && !inp.mediaUrls?.length) return { error: 'Add the media or a line of context first.' }
  if (!w.caption && !w.hashtags && !w.onscreen && !w.cta && !w.sound) return { error: 'Tick at least one thing you need.' }

  // Her raw context is ALWAYS banked in Notes first (Dec 2), even if the writing fails after.
  const noteId = saveRawContext(context, inp.transcript)

  const db = readDb()
  const live = (db.brand_accounts ?? []).filter(a => a.status === 'active' && !a.mirrors_account_id)
  const fixed = inp.accountId ? live.find(a => a.id === inp.accountId) ?? (db.brand_accounts ?? []).find(a => a.id === inp.accountId) : null
  const isVideo = (inp.mediaType ?? '').startsWith('video')
  // Dec 2: one photo or several (a carousel, in her order).
  const photos = (inp.mediaUrls?.length ? inp.mediaUrls : inp.mediaUrl ? [inp.mediaUrl] : []).filter(Boolean).slice(0, 10)
  const isImage = (inp.mediaType ?? '').startsWith('image') && photos.length > 0
  const isCarousel = isImage && photos.length > 1
  const frames = Array.isArray(inp.frames) ? inp.frames.slice(0, 8) : []

  // Step 1 (Cap, only when she didn't choose): the one account this belongs on. Cheap, text only.
  let acct = fixed, why = fixed ? 'You chose it.' : ''
  if (!acct) {
    try {
      const raw = await fableText({ job: 'sort', cheap: true, json: true, maxTokens: 200,
        instructions: `You are Cap. ${ROLE_LINES.cap}\nPick the ONE account this post belongs on. Reply ONLY with JSON: {"account_id":"","why":"one plain line"}`,
        input: `ACCOUNTS:\n${live.map(a => `- ${a.id} (${a.handle}): ${cut(a.topic ?? '', 140)}`).join('\n')}\n\nHER CONTEXT: ${cut(context, 800)}\n${inp.transcript ? `WHAT SHE SAYS IN THE VIDEO: ${cut(inp.transcript, 1200)}` : ''}` })
      const p = JSON.parse(extractJsonObject(raw)) as { account_id?: string; why?: string }
      acct = live.find(a => a.id === p.account_id) ?? null; why = (p.why ?? '').trim()
    } catch { /* falls through */ }
    if (!acct) return { error: 'Cap couldn’t tell which account this is for. Pick one and try again.' }
  }
  const plan = capPlanFor(acct.id)

  // Step 2 (Ed): only the ticked pieces, in this account's voice. Her words are kept.
  const fields = [
    w.onscreen && '"onscreen_text": the on-screen text (the hook that stops the scroll; a few short lines at most)',
    w.caption && '"caption": the caption, post-ready (no hashtags in it; no CTA line in it, the CTA is separate)',
    w.cta && '"cta": ONE direct call to action line that serves Cap\'s plan below',
    w.hashtags && '"hashtags": 5–10 relevant hashtags, space separated',
  ].filter(Boolean)
  let out: { onscreen_text?: string; caption?: string; cta?: string; hashtags?: string } = {}
  if (fields.length) {
    try {
      const raw = await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 1500, imageUrls: [...(isImage ? photos : []), ...frames],
        instructions: `You are Ed. ${ROLE_LINES.ed}
Mandi made this herself (a one-off from her own brain). Write ONLY what she asked for. Keep her words where she gave them; don't invent a story she didn't tell.
${craftFor(acct.id)}

CAP'S PLAN (the CTA falls in line with this, even for a one-off):
${plan}
${NO_CROSS_PROMOTION}
Reply ONLY with JSON containing exactly these keys: {${fields.join(', ')}}`,
        input: `ACCOUNT: ${acct.handle} (${acct.platform})\nHER CONTEXT: ${context || '(none, read the media)'}\n${inp.transcript ? `\nWHAT SHE SAYS IN THE VIDEO (transcript):\n${cut(inp.transcript, 4000)}` : ''}${frames.length ? `\n\nThe ${frames.length} images are frames from her video, in order.` : ''}${isCarousel ? `\n\nThis is a CAROUSEL: the ${photos.length} images are its slides, in her order. Write for the whole set (the on-screen text is for slide 1).` : ''}` })
      out = JSON.parse(extractJsonObject(raw))
    } catch (e) { return { error: `Ed couldn’t write it: ${e instanceof Error ? e.message : 'no answer'}. Try again.` } }
  }
  const caption = [(out.caption ?? '').trim(), (out.cta ?? '').trim()].filter(Boolean).join('\n\n')
  const hashtags = (out.hashtags ?? '').trim()
  const card = createContent({
    title: cut((out.onscreen_text || context || 'Quick caption').split('\n')[0], 70),
    description: hashtags ? withHashtags(caption, hashtags) : caption,
    status: 'ready',
    type: isVideo ? 'video' : isCarousel ? 'carousel' : isImage ? 'image' : 'post',
    platforms: [acct.platform].filter(Boolean),
    account_id: acct.id,
    onscreen_text: (out.onscreen_text ?? '').trim(),
    hashtags,
    transcript: inp.transcript ?? '',
    ...(isImage ? { media_url: photos[0], media_urls: photos } : inp.mediaUrl ? { media_url: inp.mediaUrl, media_urls: [inp.mediaUrl] } : {}),
    river_source: 'quick-caption',
    source_context: cut(context, 1200),
    notes: `Quick Caption.${noteId ? ` Her raw context: Note #${noteId}.` : ''} Asked for: ${Object.entries(w).filter(([, v]) => v).map(([k]) => k).join(', ')}.${out.cta ? ` CTA: ${out.cta.trim()}` : ''}\nCap's plan used: ${plan.replace(/\n/g, ' ')}`,
    tags: ['quick-caption', acct.id],
  })
  if (w.sound) await (await import('./music')).fillMusic(card.id, { force: true }).catch(() => null)
  const fresh = readDb().content.find(c => c.id === card.id) ?? card
  if (noteId) { try { updateNote(noteId, { tags: ['quick-caption', 'raw-context', acct.id], body: `${rawBody(context, inp.transcript)}\n\n(For ${acct.handle} · card #${card.id})` }) } catch { /* banked already */ } }
  return { card: fresh, account: { id: acct.id, handle: acct.handle, why }, cta_basis: plan.split('\n')[0], note_id: noteId }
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
  if (!item) {
    const plan = (db.plans ?? []).find(p => p.level === 'weekly' && p.status === 'approved' && p.weekly?.account_id === c.account_id && p.period_start <= today && p.period_end >= today)
    item = { id: `cal_${db.next_calendar_id++}`, date: today, branch_id: (branch ?? 'joyful_media') as BranchId, account_id: c.account_id, content_id: id, plan_id: plan?.id ?? null, slot: 'post', time: null, created_at: new Date().toISOString() } as NonNullable<typeof db.calendar_items>[number]
    db.calendar_items.push(item)
  }
  writeDb(db)
  const card = updateContent(id, { status: 'published', published_at: new Date().toISOString(), notes: `${c.notes ?? ''}\nPosted by Mandi ${today} (Quick Caption → today's calendar).`.trim() })!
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
    const first = (context.trim() || transcript?.trim() || 'Quick Caption').split('\n')[0]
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
    what: cut(`Quick Caption card #${id}: “${c.title}”. Place it on the map and schedule it${c.account_id ? ` for ${c.account_id}` : ''}.`, 300),
    ref: { type: 'card', id, label: c.title },
    note: [
      edited ? 'Mandi edited this caption herself. Her words stand: schedule it as it is, don’t rewrite it.' : 'Mandi kept this caption as RISE wrote it.',
      opts.note_id ? `Her raw context is Note #${opts.note_id}.` : '',
      opts.feedback ? `Ed’s read on her edit: ${cut(opts.feedback, 400)}` : '',
      `On-screen: ${cut(c.onscreen_text ?? '', 200)}`,
      `Caption: ${cut(c.description ?? '', 600)}`,
    ].filter(Boolean).join('\n') })
  updateContent(id, { notes: `${c.notes ?? ''}\nSent to Cap from Quick Caption (${todayCT()}).`.trim() })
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
    const slot = mine.filter(i => i.slot === 'post' && i.date >= today && i.date <= addDays(today, 21)).sort((a, b) => a.date.localeCompare(b.date))
      .find(i => { const x = byId.get(i.content_id); return x && x.id !== id && isBlankCapSlot(x) })
    if (slot) {
      const blank = byId.get(slot.content_id)!
      blank.status = 'archived'; blank.notes = `${blank.notes ?? ''}\nCap gave this slot to Mandi's Quick Caption card #${id}.`.trim()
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
  const card = updateContent(id, { status: 'scheduled', scheduled_at: `${item.date}T${time}`, notes: `${c.notes ?? ''}\nScheduled from Quick Caption (skips approval: Mandi made it): ${item.date} ${time}.`.trim() })!
  const when = `${nice(item.date)} at ${niceTime(time)}`
  logActivity({ type: 'plan', title: `Cap scheduled “${cut(c.title, 60)}”`, detail: `${when} on ${handle}. ${why}`, icon: '🗓️', source: 'cap', account_id: c.account_id, content_id: id })
  return { ok: true, date: item.date, time, when, why: `${why}${timeWhy}`.trim(), calendar_id: item.id, card }
}
