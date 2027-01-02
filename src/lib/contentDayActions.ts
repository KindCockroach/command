// Phase 8 · B4: Content Day's actions beyond "Filmed".
// - Skip: client only (next card; it stays in the deck).
// - Decline: the card leaves the deck (archived, kept with a note why), its calendar slot is freed,
//   and Cap refills the gap from the plan (fill_gap). Nothing is deleted.
// - Rewrite: the card leaves the deck until it comes back. Her optional note goes to Cap, Cap briefs
//   Ed, Ed writes a new script (script_rewrite). Then the card returns to the deck on its same date.
// - Posted: she already put it up herself. Every platform it goes to is marked Posted, the card is
//   published and any open handoff on it closes. No handoff opens, so there is nothing to run.
// - Move to bottom (Dec 14): not ready to make it, so it goes last and gets a later date (lib/notReady.ts).
//   She never picks the date here; RISE does.
import { readDb, writeDb, updateContent, backupDb, logActivity, type Handoff } from './db'
import { isNative, ownPlatforms } from './cardMedia'
import { openHandoff, startAttempt, completeHandoff, failHandoff } from './handoffs'
import { fableText } from './fable'
import { craftFor } from './craft'
import { ROLE_LINES } from './roles'
import { cut } from './jsonkit'

const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)

export function declineFromDeck(id: number, reason?: string, where = 'on Content Day'): { ok: true; handoff_id: string; freed: string[] } | { error: string } {
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  backupDb('contentday-decline', { oncePerDay: true })
  const today = todayCT()
  const freed = (db.calendar_items ?? []).filter(i => i.content_id === id && i.date >= today).map(i => i.date)
  db.calendar_items = (db.calendar_items ?? []).filter(i => !(i.content_id === id && i.date >= today))
  writeDb(db)
  const why = (reason ?? '').trim()
  const h = openHandoff({ kind: 'fill_gap', from: 'mandi', to: 'cap', content_id: id, account_id: c.account_id ?? null,
    what: `Mandi declined card #${id} ${where}${freed.length ? ` (was on ${freed.join(', ')})` : ''}. Fill the gap from the plan.`,
    note: why || undefined })
  updateContent(id, { status: 'archived', film_hold: { kind: 'declined', at: new Date().toISOString(), note: why || undefined, handoff_id: h.id },
    notes: `${c.notes ?? ''}\nDeclined ${where} ${today}${why ? `: ${why}` : ''}.`.trim() })
  return { ok: true, handoff_id: h.id, freed }
}

export function markPostedFromDeck(id: number, url?: string): { ok: true; platforms: string[] } | { error: string } {
  const link = (url ?? '').trim()
  if (link && !/^https?:\/\//.test(link)) return { error: 'The post link should start with https://' }
  const db = readDb()
  const c = db.content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (c.status === 'published') return { error: 'It’s already marked posted.' }
  backupDb('contentday-posted', { oncePerDay: true })
  const now = new Date().toISOString()
  const acct = (db.brand_accounts ?? []).find(a => a.id === c.account_id)
  const plats = ownPlatforms(db, c, acct).filter(p => !isNative(c, p))   // she marks Facebook, TikTok and YouTube herself
  c.platform_posts ??= []
  for (const name of plats) {
    let pp = c.platform_posts.find(p => p.platform === name)
    if (!pp) { pp = { platform: name, caption: '', status: 'draft', updated_at: now }; c.platform_posts.push(pp) }
    pp.status = 'posted'; pp.posted_at ??= now; pp.updated_at = now
    if (link && plats.length === 1) pp.posted_url = link
  }
  c.status = 'published'; c.published_at ??= now; c.updated_at = now
  delete c.film_hold
  c.notes = `${c.notes ?? ''}\nMarked posted on Content Day ${todayCT()}${link ? ` (${link})` : ''}.`.trim()
  // Posted → nothing left for Cap, Ed or Pod on this card.
  for (const h of db.handoffs ?? []) if (h.content_id === id && h.status === 'open') { h.status = 'done'; h.done_at = now; h.done_by = 'posted'; h.receipt ??= 'You posted it yourself, so nothing is left to hand over.'; h.updated_at = now }
  writeDb(db)
  logActivity({ type: 'posted', icon: '✅', source: 'mandi', account_id: c.account_id ?? null, content_id: id,
    title: `Posted${plats.length ? ` on ${plats.join(', ')}` : ''}: ${c.title}`.slice(0, 140), detail: link || undefined })
  return { ok: true, platforms: plats }
}

/** Dec 4: a dead account (Mandi: "@aimomatwork is a dead account"). The account is paused, every open
 *  card on it is archived (kept, never deleted) and its future calendar slots are freed. Backed up first. */
export function retireAccount(accountId: string): { ok: true; archived: number; freed: number; handle: string } | { error: string } {
  const db = readDb()
  const a = (db.brand_accounts ?? []).find(x => x.id === accountId)
  if (!a) return { error: 'That account isn’t in RISE.' }
  backupDb('retire-account')
  const today = todayCT()
  const open = db.content.filter(c => c.account_id === accountId && !['published', 'archived'].includes(c.status))
  const ids = new Set(open.map(c => c.id))
  const before = (db.calendar_items ?? []).length
  db.calendar_items = (db.calendar_items ?? []).filter(i => !(ids.has(i.content_id) && i.date >= today))
  const freed = before - db.calendar_items.length
  a.status = 'paused'
  a.notes = `${a.notes ?? ''}\nRetired ${today}: dead account (Mandi). Its open cards were archived.`.trim()
  for (const c of open) { c.status = 'archived'; c.notes = `${c.notes ?? ''}\nArchived ${today}: ${a.handle} is a dead account.`.trim() }
  writeDb(db)
  return { ok: true, archived: open.length, freed, handle: a.handle }
}

export function rewriteFromDeck(id: number, note?: string): { ok: true; handoff_id: string } | { error: string } {
  const c = readDb().content.find(x => x.id === id)
  if (!c) return { error: 'That card isn’t in RISE any more.' }
  if (c.film_hold?.kind === 'rewrite') return { error: 'It’s already out for a rewrite.' }
  const said = (note ?? '').trim()
  const h = openHandoff({ kind: 'script_rewrite', from: 'mandi', to: 'cap', content_id: id, account_id: c.account_id ?? null,
    what: `Mandi wants a new script for card #${id}${said ? '' : ' (no note: make it better to say out loud)'}.`, note: said || undefined })
  updateContent(id, { film_hold: { kind: 'rewrite', at: new Date().toISOString(), note: said || undefined, handoff_id: h.id } })
  return { ok: true, handoff_id: h.id }
}

/** script_rewrite → Cap briefs Ed from her note; Ed writes the new script; the card goes back in the deck. */
export async function runScriptRewrite(h: Handoff) {
  if (!h.content_id) return failHandoff(h.id, 'This note isn’t tied to a card.')
  startAttempt(h.id)
  const c = readDb().content.find(x => x.id === h.content_id)
  if (!c) return failHandoff(h.id, 'That card isn’t in RISE any more.')
  const note = (h.note ?? '').trim()
  // If Ed can't do it, the card goes back in the deck with its old script (never stuck off the deck).
  const release = (why: string) => {
    const db = readDb(); const x = db.content.find(y => y.id === h.content_id)
    if (x) { delete x.film_hold; x.notes = `${x.notes ?? ''}\nRewrite didn’t finish (${why}); back in the deck with the old script. Retry it from Activity.`.trim(); writeDb(db) }
    return failHandoff(h.id, `${why} The card is back in the deck with its old script.`)
  }
  let script = ''
  try {
    script = (await fableText({ useClaude: true, maxTokens: 900,
      instructions: `You are Ed. ${ROLE_LINES.ed}
Cap's brief: Mandi was about to film this on Content Day and asked for a new script. ${note ? `Her note, which wins over everything: "${note}".` : 'She gave no note: make it truer and easier to say out loud.'}
Write the new script to be SAID to camera. Keep the same post job and roughly the same length.
If the old script has speaker lines ("Name: line") or [directions], keep that same shape and the same characters.
${craftFor(c.account_id ?? null)}
Reply with ONLY the script.`,
      input: `CARD #${c.id}: ${cut(c.title, 120)}
Job: ${c.post_job ?? '(not set)'}
On-screen hook: ${cut(c.onscreen_text ?? '', 200) || '(none)'}
OLD SCRIPT:
${cut(c.script ?? '', 3000)}` })).trim()
  } catch (e) { return release(`Ed couldn’t write it: ${e instanceof Error ? e.message : 'no answer'}.`) }
  if (!script) return release('Ed came back empty.')
  const now = readDb().content.find(x => x.id === h.content_id)
  if (!now) return failHandoff(h.id, 'That card isn’t in RISE any more.')
  updateContent(now.id, { script, notes: `${now.notes ?? ''}\nScript rewritten for Content Day${note ? ` (“${cut(note, 120)}”)` : ''}.`.trim() })
  // A clean exit from the hold: drop the key entirely.
  const db = readDb(); const x = db.content.find(y => y.id === now.id); if (x) { delete x.film_hold; writeDb(db) }
  return completeHandoff(h.id, 'ed', `Ed wrote a new script for card #${now.id}${note ? ' from your note' : ''}. It’s back in the Content Day deck.`, [{ type: 'card', id: now.id }])
}

/** fill_gap → Cap refills the plan's empty slots for the next two weeks (no model call). */
export async function runFillGap(h: Handoff) {
  startAttempt(h.id)
  try {
    const { generateCalendar } = await import('./plan')
    const r = generateCalendar()
    const bits = [r.created ? `added ${r.created} new slot${r.created === 1 ? '' : 's'}` : '', r.reused ? `reused ${r.reused} waiting card${r.reused === 1 ? '' : 's'}` : ''].filter(Boolean)
    const held = r.held.length ? ` Held ${r.held.length} that don’t fit your hours.` : ''
    return completeHandoff(h.id, 'cap', bits.length ? `Filled the gap: ${bits.join(' and ')}.${held}` : `No gap to fill: the plan’s slots for that week are already covered.${held}`)
  } catch (e) { return failHandoff(h.id, `Cap couldn’t refill the calendar: ${e instanceof Error ? e.message : 'error'}`) }
}
