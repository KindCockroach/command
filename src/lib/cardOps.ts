// Dec 4: what Mandi does to a card from inside an account, and what Cap does for her from chat.
// - Reschedule: move the card's calendar day (and time). A post moved to another week keeps counting
//   for the week it came from, so Cap's refill never adds a second post there.
// - Series: group cards into a named run (part 1, 2, 3…). Free text; the same name = the same series.
// - Realign (handoff 'realign', Mandi → Cap): she changed things ad hoc while making it. Cap hears the
//   final (Tan transcribes the video), Ed matches the on-screen text and every caption to what is
//   actually in it. Her note wins. The runner is runRealign below (agentRun.ts), per the RISE rule.
import { readDb, writeDb, updateContent, logActivity, type ContentPiece, type Handoff } from './db'
import { openHandoff, startAttempt, completeHandoff, failHandoff } from './handoffs'
import { ownPlatforms, setPlatformPost } from './cardMedia'
import { isVideoUrl } from './shootList'
import { fableText } from './fable'
import { craftFor } from './craft'
import { ROLE_LINES } from './roles'
import { cut, extractJsonObject, escapeStringBreaks, parseKit } from './jsonkit'

const nowIso = () => new Date().toISOString()
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const weekOf = (d: string) => { const x = new Date(`${d}T12:00:00Z`); const dow = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - dow); return x.toISOString().slice(0, 10) }

// ── Reschedule ────────────────────────────────────────────────────────────────
export function rescheduleCard(id: number, date: string, time?: string | null): { ok: true; date: string; time: string | null; from: string | null } | { error: string } {
  if (!DAY_RE.test(date)) return { error: 'Pick a day (YYYY-MM-DD).' }
  const t = time ? String(time).slice(0, 5) : null
  if (t && !TIME_RE.test(t)) return { error: 'Pick a time like 09:30.' }
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (c.status === 'archived') return { error: 'That card is archived (declined). Bring it back first.' }
  db.calendar_items ??= []
  const today = nowIso().slice(0, 10)
  const mine = db.calendar_items.filter(i => i.content_id === id).sort((a, b) => a.date.localeCompare(b.date))
  // The slot to move: the next one coming up, else the latest one.
  const it = mine.find(i => i.date >= today) ?? mine[mine.length - 1]
  let from: string | null = null
  if (it) {
    from = it.date
    if (weekOf(it.date) !== weekOf(date)) it.bumped_from ??= it.date
    it.date = date; it.time = t
  } else {
    const plan = (db.plans ?? []).find(p => p.level === 'weekly' && p.status === 'approved' && p.weekly?.account_id === c.account_id && p.period_start <= date && p.period_end >= date)
    const acct = (db.brand_accounts ?? []).find(a => a.id === c.account_id)
    db.next_calendar_id ??= 1
    db.calendar_items.push({ id: `cal_${db.next_calendar_id++}`, date, time: t, branch_id: (plan?.branch_id ?? (acct as { branch_id?: string } | undefined)?.branch_id ?? 'joyful_media') as never,
      account_id: c.account_id ?? null, content_id: id, plan_id: plan?.id ?? '', slot: 'post', created_at: nowIso() })
  }
  // Platforms already set to Scheduled follow the new time.
  const when = `${date}T${t ?? '09:00'}`
  for (const pp of c.platform_posts ?? []) if (pp.status === 'scheduled') { pp.scheduled_at = when; pp.updated_at = nowIso() }
  if (c.scheduled_at) c.scheduled_at = when
  c.updated_at = nowIso()
  writeDb(db)
  logActivity({ type: 'scheduled', icon: '🗓', source: 'mandi', account_id: c.account_id ?? null, content_id: id,
    title: `Moved to ${date}${t ? ` ${t}` : ''}: ${c.title}`.slice(0, 140), detail: from ? `was ${from}` : 'was not on the calendar' })
  return { ok: true, date, time: t, from }
}

// ── Change account (word for word) ────────────────────────────────────────────
/** Move a card to another account, her words untouched. Its calendar slot follows, its platforms become
 *  the new account's, and drafts for platforms the new account doesn't use are dropped (posted ones stay). */
export function moveCardToAccount(id: number, accountId: string): { ok: true; from: string | null; to: string; handle: string } | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  const want = accountId.trim().replace(/^@/, '').toLowerCase()
  const acct = (db.brand_accounts ?? []).find(a => a.id.toLowerCase() === want || (a.handle ?? '').replace(/^@/, '').toLowerCase() === want)
  if (!acct) return { error: `No account “${accountId}”.` }
  if (c.account_id === acct.id) return { error: `It’s already on ${acct.handle}.` }
  const from = c.account_id ?? null
  const plat = (acct.platform || '').toLowerCase()
  c.account_id = acct.id
  if (plat) {
    c.platforms = [plat]
    c.platform_posts = (c.platform_posts ?? []).filter(pp => pp.status === 'posted' || pp.platform.toLowerCase() === plat)
  }
  for (const it of db.calendar_items ?? []) if (it.content_id === id) it.account_id = acct.id
  c.notes = `${c.notes ?? ''}\nMoved from ${from ?? 'unassigned'} to ${acct.handle} on ${nowIso().slice(0, 10)} (word for word).`.trim()
  c.updated_at = nowIso()
  writeDb(db)
  logActivity({ type: 'moved', icon: '↔', source: 'mandi', account_id: acct.id, content_id: id, title: `Moved to ${acct.handle}: ${c.title}`.slice(0, 140), detail: from ? `was ${from}` : undefined })
  return { ok: true, from, to: acct.id, handle: acct.handle }
}

// ── Series ────────────────────────────────────────────────────────────────────
/** Put cards in a series, in the order given (part 1, 2, 3…), after any parts already in it.
 *  An empty name takes them out of their series. */
export function setSeries(ids: number[], name: string, opts: { renumber?: boolean } = {}): { ok: true; name: string | null; cards: { id: number; part: number | null }[] } | { error: string } {
  const clean = name.trim().slice(0, 80)
  const db = readDb()
  const cards = ids.map(id => db.content.find(x => x.id === id))
  const missing = ids.filter((_, i) => !cards[i])
  if (missing.length) return { error: `No card ${missing.map(x => `#${x}`).join(', ')} in RISE.` }
  const out: { id: number; part: number | null }[] = []
  if (!clean) {
    for (const c of cards as ContentPiece[]) { c.series = null; c.updated_at = nowIso(); out.push({ id: c.id, part: null }) }
  } else {
    const key = clean.toLowerCase()
    const already = db.content.filter(x => x.series?.name.toLowerCase() === key && !ids.includes(x.id))
    let n = opts.renumber ? 0 : already.reduce((m, x) => Math.max(m, x.series?.part ?? 0), 0)
    const canon = already[0]?.series?.name ?? clean   // keep the spelling the series already has
    for (const c of cards as ContentPiece[]) { c.series = { name: canon, part: ++n }; c.updated_at = nowIso(); out.push({ id: c.id, part: n }) }
  }
  writeDb(db)
  return { ok: true, name: clean || null, cards: out }
}

// ── Series purpose ────────────────────────────────────────────────────────────
// One line, in her words: what the series is FOR. Ed writes every caption in the series to it.
export function seriesPurpose(name?: string | null): string {
  if (!name?.trim()) return ''
  return readDb().series_info?.[name.trim().toLowerCase()]?.purpose ?? ''
}
export function setSeriesPurpose(name: string, purpose: string): { ok: true; name: string; purpose: string } | { error: string } {
  const key = name.trim().toLowerCase()
  if (!key) return { error: 'Which series?' }
  const db = readDb()
  const canon = db.content.find(c => c.series?.name.toLowerCase() === key)?.series?.name
  if (!canon) return { error: `No series called “${name.trim()}”.` }
  const clean = purpose.trim().slice(0, 500)
  db.series_info ??= {}
  if (clean) db.series_info[key] = { name: canon, purpose: clean, updated_at: nowIso() }
  else delete db.series_info[key]
  writeDb(db)
  return { ok: true, name: canon, purpose: clean }
}

export function listSeries(accountId?: string | null): { name: string; purpose: string; count: number; account_ids: string[]; cards: { id: number; part: number | null; title: string; status: string }[] }[] {
  const by = new Map<string, { name: string; cards: ContentPiece[] }>()
  for (const c of readDb().content) {
    if (!c.series?.name || (accountId && c.account_id !== accountId)) continue
    const k = c.series.name.toLowerCase()
    if (!by.has(k)) by.set(k, { name: c.series.name, cards: [] })
    by.get(k)!.cards.push(c)
  }
  const info = readDb().series_info ?? {}
  return [...by.values()].map(s => ({
    name: s.name, purpose: info[s.name.toLowerCase()]?.purpose ?? '', count: s.cards.length,
    account_ids: [...new Set(s.cards.map(c => c.account_id).filter(Boolean) as string[])],
    cards: s.cards.sort((a, b) => (a.series?.part ?? 999) - (b.series?.part ?? 999)).map(c => ({ id: c.id, part: c.series?.part ?? null, title: c.title, status: c.status })),
  })).sort((a, b) => a.name.localeCompare(b.name))
}

// ── Realign to the final ──────────────────────────────────────────────────────
export function openRealign(id: number, note?: string, from: 'mandi' | 'cap' = 'mandi'): { ok: true; handoff_id: string } | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if ((db.handoffs ?? []).some(h => h.content_id === id && h.kind === 'realign' && h.status === 'open')) return { error: 'Cap is already matching this card to the final.' }
  const said = (note ?? '').trim()
  const h = openHandoff({ kind: 'realign', from, to: 'cap', content_id: id, account_id: c.account_id ?? null,
    what: `Match card #${id}’s on-screen text and captions to the final${said ? '' : ' (no note: go by what’s in the video)'}.`, note: said || undefined })
  return { ok: true, handoff_id: h.id }
}

// Tan hears the final through the transcribe route (ffmpeg streams it from storage). Same box, her key.
async function hearFinal(url: string): Promise<string> {
  const key = process.env.STATION_KEY
  const r = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/transcribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { cookie: `station_auth=${key}` } : {}) },
    body: JSON.stringify({ audioUrl: url }),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || typeof d.transcript !== 'string') throw new Error(d.error || `transcribe answered ${r.status}`)
  return d.transcript
}

/** realign → Cap hears the final, Ed matches the on-screen text + captions to it. */
export async function runRealign(h: Handoff) {
  if (!h.content_id) return failHandoff(h.id, 'This isn’t tied to a card.')
  startAttempt(h.id)
  let c = readDb().content.find(x => x.id === h.content_id)
  if (!c) return failHandoff(h.id, 'That card isn’t in RISE any more.')
  const note = (h.note ?? '').trim()
  const media = [c.media_url, ...(c.media_urls ?? [])].filter(Boolean) as string[]
  const video = media.find(isVideoUrl) ?? null
  // A photo / carousel final has no speech: Ed reads the words on the images instead.
  const photos = video ? [] : media.filter(u => !isVideoUrl(u)).slice(0, 10)

  // 1. What's actually in the final.
  let heard = (c.transcript ?? '').trim()
  let heardNow = false
  if (video && (!heard || c.transcript_of !== video)) {
    try { heard = (await hearFinal(video)).trim(); heardNow = true; updateContent(c.id, { transcript: heard, transcript_of: video }) }
    catch (e) { if (!note) return failHandoff(h.id, `Tan couldn’t hear the final (${e instanceof Error ? e.message : 'no answer'}). Say what changed in a note and run it again.`) }
  }
  if (!heard && !note && !photos.length) return failHandoff(h.id, media.length ? 'There’s no speech in the final to go by. Say what changed in a note and run it again.' : 'There’s no final on the card yet. Drop it on the card, or say what changed in a note.')

  // 2. Ed matches the words to it.
  c = readDb().content.find(x => x.id === h.content_id)!
  const db = readDb()
  const acct = (db.brand_accounts ?? []).find(a => a.id === c!.account_id)
  const plats = ownPlatforms(db, c, acct)
  const caps = plats.map(p => { const pp = (c!.platform_posts ?? []).find(x => x.platform === p); return { platform: p, caption: pp?.caption ?? '', hers: pp?.written_by === 'mandi' } })
  let out: { onscreen_text?: string; captions?: Record<string, string>; changed?: string[] } | null = null
  try {
    const raw = await fableText({ job: 'write_short', useClaude: true, json: true, maxTokens: 3000, ...(photos.length ? { imageUrls: photos } : {}),
      instructions: `You are Ed. ${ROLE_LINES.ed}
Cap's brief: Mandi made this post and changed things on the fly while making it.${c.series?.name ? `\nThis post is part ${c.series.part ?? '?'} of the series "${c.series.name}".${seriesPurpose(c.series.name) ? ` What the series is for (the captions keep serving it): ${seriesPurpose(c.series.name)}` : ''}` : ''} The card's on-screen text and captions were written for the PLAN; they must match the FINAL that is actually posting.
${note ? `Her note on what changed (it wins over everything): "${note}"` : 'She left no note: go by what is said in the final.'}
Rules:
- Change only what the final contradicts or leaves out. Keep everything that is still true, word for word.
${photos.length ? `- The final is ${photos.length > 1 ? `a ${photos.length}-slide carousel (the images attached, in order)` : 'the photo attached'}. Read the words written on ${photos.length > 1 ? 'the slides' : 'it'}: that is what is posting.
` : ''}- The on-screen text must match what is on screen / said at the start of the final. One line, a statement, never a question.
- Each caption must fit what she actually says and shows. Same account voice, same job, same length range, same hashtags unless they no longer fit.
- A caption marked HER WORDS: keep her wording; fix only facts the final contradicts.
- Never invent anything that is not in the final or her note.
${craftFor(c.account_id ?? null)}
Reply with ONLY JSON: {"onscreen_text": "...", "captions": {"<platform>": "..."}, "changed": ["one short line per thing you changed"]}. Put every platform listed in captions. If nothing needs to change, return the same text and "changed": [].`,
      input: `CARD #${c.id}: ${cut(c.title, 120)}
Job: ${c.post_job ?? '(not set)'}
WHAT THE FINAL SAYS (transcript): ${heard ? cut(heard, 6000) : photos.length ? '(photos, no speech: read the attached images)' : '(no speech heard; go by her note)'}
PLANNED SCRIPT: ${cut(c.script ?? '', 2500) || '(none)'}
ON-SCREEN TEXT NOW: ${c.onscreen_text || '(none)'}
CAPTIONS NOW:
${caps.map(x => `[${x.platform}]${x.hers ? ' (HER WORDS)' : ''}\n${x.caption || '(empty)'}`).join('\n\n') || '(no platforms)'}
${plats.length ? '' : `CARD CAPTION NOW: ${c.description || '(none)'}`}` })
    // Captions are multi-line: real line breaks inside the JSON strings used to fail the parse.
    try { out = JSON.parse(escapeStringBreaks(extractJsonObject(raw))) }
    catch { out = await parseKit(escapeStringBreaks(raw)) as typeof out }
  } catch (e) { return failHandoff(h.id, `Ed couldn’t match it: ${e instanceof Error ? e.message : 'no answer'}.`) }
  if (!out) return failHandoff(h.id, 'Ed’s answer didn’t come back in a shape RISE can read. Retry it from Activity.')

  // 3. Save what changed.
  const now = readDb().content.find(x => x.id === h.content_id)
  if (!now) return failHandoff(h.id, 'That card isn’t in RISE any more.')
  const patch: Partial<ContentPiece> = {}
  const ost = (out.onscreen_text ?? '').trim()
  if (ost && ost !== (now.onscreen_text ?? '').trim()) patch.onscreen_text = ost
  if (!plats.length) { const d = (out.captions && Object.values(out.captions)[0] || '').trim(); if (d && d !== (now.description ?? '').trim()) patch.description = d }
  const changed = (out.changed ?? []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()).slice(0, 8)
  if (Object.keys(patch).length || changed.length) patch.notes = `${now.notes ?? ''}\nMatched to the final ${nowIso().slice(0, 10)}${note ? ` (“${cut(note, 120)}”)` : ''}${changed.length ? `: ${changed.join('; ')}` : ''}.`.trim()
  if (Object.keys(patch).length) updateContent(now.id, patch)
  const touched: string[] = []
  for (const x of caps) {
    const next = (out.captions?.[x.platform] ?? '').trim()
    if (next && next !== x.caption.trim()) { setPlatformPost(now.id, x.platform, { caption: next, ed: null }, x.hers ? 'mandi' : 'ed'); touched.push(x.platform) }
  }
  const what = [patch.onscreen_text && 'the on-screen text', touched.length && `the ${touched.join(', ')} caption${touched.length > 1 ? 's' : ''}`, patch.description && 'the caption'].filter(Boolean).join(' and ')
  const receipt = what
    ? `Matched card #${now.id} to the final: changed ${what}.${changed.length ? ` ${changed.join(' ')}` : ''}${heardNow ? ' (Tan listened to the final.)' : ''}`
    : `Card #${now.id} already matches the final. Nothing changed.${heardNow ? ' (Tan listened to the final.)' : ''}`
  return completeHandoff(h.id, 'cap', receipt, [{ type: 'card', id: now.id }])
}
