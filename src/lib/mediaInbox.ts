// Phase 8 · B6: the Media Inbox. Mandi bulk-drops footage; for each file Cap gets ONE look
// (a few frames + the transcript for a video, the image itself for a photo) and decides:
//   place      → it goes into an empty planned slot for that account this week (no extra load); the
//                footage lands on that card, which opens Cap's footage_in note → the writers write it.
//   park       → kept as inventory (a card off the calendar) with the reason, ready when a slot needs it.
//   needs_work → a card that says exactly what to change before it can run.
// Hard rules: never media with her children (parked, no card). A finished video goes to an account
// ONCE (used_on); a new edit is a new asset linked to its parent. The same file is never added twice.
// One vision call per file; every call goes through the A0 budget gate inside fableText.
import { readDb, writeDb, createContent, updateContent, setMediaMeta, branchOfAccount, type InboxAsset, type ContentPiece } from './db'
import { fableText } from './fable'
import { extractJsonObject, cut } from './jsonkit'
import { ROLE_LINES } from './roles'
import { isProtectedFormat } from './protectedFormats'

const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const nowIso = () => new Date().toISOString()

export type InboxIn = { url: string; key?: string | null; name: string; type: 'video' | 'image'; size?: number; frames?: string[]; transcript?: string; parent_id?: number | null }

export function listInbox(): InboxAsset[] {
  return [...(readDb().media_inbox ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
}


const emptySlot = (c: ContentPiece) => c.river_source === 'cap-plan' && c.status === 'idea' && !c.media_url && !(c.media_urls ?? []).length
  && ![c.script, c.description, c.onscreen_text, c.transcript].some(x => (x ?? '').trim())

function save(asset: InboxAsset) {
  const db = readDb()
  db.media_inbox ??= []
  const i = db.media_inbox.findIndex(x => x.id === asset.id)
  asset.updated_at = nowIso()
  if (i >= 0) db.media_inbox[i] = asset; else db.media_inbox.push(asset)
  writeDb(db)
  return asset
}

export async function takeIn(inp: InboxIn): Promise<{ asset: InboxAsset; footage_handoff?: string | null } | { error: string }> {
  const db = readDb()
  db.media_inbox ??= []
  // The same file never goes in twice (a re-upload gets a new storage name, so name + size count too).
  const dup = db.media_inbox.find(x => x.url === inp.url || (!!inp.key && x.key === inp.key) || (!!inp.size && x.size === inp.size && x.name === inp.name))
  if (dup) return { error: `${inp.name} is already in the inbox (#${dup.id}, ${dup.status}). A new edit? Drop it as an edit of #${dup.id}.` }
  const id = db.media_inbox.reduce((m, x) => Math.max(m, x.id), 0) + 1
  const parent = inp.parent_id ? db.media_inbox.find(x => x.id === inp.parent_id) : null
  const asset: InboxAsset = { id, url: inp.url, key: inp.key ?? null, name: inp.name, type: inp.type, size: inp.size, parent_id: parent?.id ?? null,
    status: 'failed', transcript: inp.transcript ? cut(inp.transcript, 8000) : undefined, used_on: [], created_at: nowIso(), updated_at: nowIso() }
  save(asset)
  return pickAndPlace(asset, inp.type === 'image' ? [inp.url] : (inp.frames ?? []).slice(0, 6), parent)
}

/** "Use again": the same finished file on ANOTHER account (never one it already ran on). */
export async function useAgain(id: number): Promise<{ asset: InboxAsset; footage_handoff?: string | null } | { error: string }> {
  const db = readDb()
  const asset = (db.media_inbox ?? []).find(x => x.id === id)
  if (!asset) return { error: 'That file isn’t in the inbox any more.' }
  if (asset.has_children) return { error: 'It shows your children, so it’s never used.' }
  const parent = asset.parent_id ? (db.media_inbox ?? []).find(x => x.id === asset.parent_id) ?? null : null
  return pickAndPlace(asset, asset.type === 'image' ? [asset.url] : [], parent, true)
}

async function pickAndPlace(asset: InboxAsset, frames: string[], parent: InboxAsset | null | undefined, again = false): Promise<{ asset: InboxAsset; footage_handoff?: string | null } | { error: string }> {
  const id = asset.id
  const inp = { url: asset.url, name: asset.name, type: asset.type, transcript: asset.transcript }
  // What Cap can choose from: live accounts with a weekly plan, and which accounts this footage already ran on.
  const d = readDb()
  const weekly = (d.plans ?? []).filter(p => p.level === 'weekly' && p.status === 'approved' && p.weekly)
  const accounts = (d.brand_accounts ?? []).filter(a => a.status === 'active' && !a.mirrors_account_id)
  const used = new Set<string>(asset.used_on.map(u => u.account_id))   // a finished file goes to an account once
  let p: { description?: string; has_children?: boolean; account_id?: string | null; job?: string; format?: string; verdict?: string; reason?: string; change?: string } = {}
  try {
    const raw = await fableText({ job: 'plan_judge', json: true, maxTokens: 700, imageUrls: frames,
      instructions: `You are Cap. ${ROLE_LINES.cap}
Mandi dropped this ${inp.type} into the Media Inbox. Look at it${inp.transcript ? ' and read what she says in it' : ''}, then decide the ONE best use.
- verdict "place": it's ready to post as it is (it will be written up by the writers). Pick the account and the format from that account's plan.
- verdict "park": good footage but not for this week (or no account needs it now). Say why in one line.
- verdict "needs_work": it can't run yet. Say EXACTLY what to change (e.g. "trim the first 4 seconds of setup", "re-film in daylight, face is dark").
- Any child, baby or kid visible → has_children true (it will never be used; that's a hard rule).
${used.size ? `It already ran on: ${[...used].join(', ')}. Never pick those accounts again.` : ''}
Reply ONLY with JSON: {"description":"one literal sentence of what's in it","has_children":false,"account_id":"","job":"","format":"","verdict":"place|park|needs_work","reason":"one plain line","change":""}`,
      input: `FILE: ${inp.name} (${inp.type})${parent ? ` · a new edit of #${parent.id} “${parent.name}”` : ''}${asset.description ? `\nWHAT'S IN IT (from before): ${asset.description}` : ''}
${inp.transcript ? `WHAT SHE SAYS:\n${cut(inp.transcript, 2500)}\n` : ''}
ACCOUNTS (id · handle · branch · topic · formats this week):
${accounts.map(a => { const w = weekly.find(x => x.weekly!.account_id === a.id); return `- ${a.id} · ${a.handle} · ${branchOfAccount(a) === 'wfh' ? 'AI Mom / WFH' : 'Joyful Media'} · ${cut(a.topic ?? '', 100)} · ${w ? w.weekly!.channels.filter(c => c.per_week > 0).map(c => c.format).join(', ') : 'no plan this week'}` }).join('\n')}
${frames.length && inp.type === 'video' ? `\nThe ${frames.length} images are frames from the video, in order.` : ''}` })
    p = JSON.parse(extractJsonObject(raw))
  } catch (e) {
    asset.note = `Cap couldn’t read it: ${e instanceof Error ? e.message : 'no answer'}. Try again.`
    return { asset: save(asset) }
  }

  asset.description = (p.description ?? '').trim() || undefined
  asset.has_children = !!p.has_children
  if (asset.key && asset.description) { try { setMediaMeta(asset.key, { description: asset.description, tags: [], has_children: asset.has_children }) } catch { /* meta is a bonus */ } }
  const verdict = (['place', 'park', 'needs_work'].includes(String(p.verdict)) ? p.verdict : 'park') as 'place' | 'park' | 'needs_work'
  let acct = accounts.find(a => a.id === p.account_id) ?? null
  let reason = (p.reason ?? '').trim()
  asset.pick = { account_id: acct?.id ?? null, job: (p.job ?? '').trim() || undefined, format: (p.format ?? '').trim() || undefined, verdict, reason, change: (p.change ?? '').trim() || undefined }

  // Hard rules first.
  if (asset.has_children) {
    asset.status = 'parked'; asset.pick = { ...asset.pick, verdict: 'park', account_id: null }
    asset.note = 'Shows your children, so RISE will never use it (hard rule). No card made.'
    return { asset: save(asset) }
  }
  if (acct && used.has(acct.id)) { asset.note = `Already ran on ${acct.handle}; a finished video goes to an account once.`; acct = null }
  // "Use again" only ever adds a new placement; if Cap has nowhere new for it, the file stays as it was.
  if (again && (!acct || verdict !== 'place')) return { error: acct ? `Cap would park it for ${acct.handle}: ${reason || 'not this week'}. It stays as it was.` : `No other account fits it right now${asset.note?.startsWith('Already ran') ? ` (${asset.note.replace(/\.$/, '')})` : ''}. It stays as it was.` }

  const today = todayCT(), end = addDays(today, 6)
  const base = { type: (inp.type === 'image' ? 'image' : 'video') as ContentPiece['type'], account_id: acct?.id ?? null, transcript: asset.transcript ?? '',
    source_context: cut(asset.description ?? '', 600), river_source: 'media-inbox' }

  if (verdict === 'needs_work' || !acct) {
    const change = asset.pick.change || reason || 'Cap didn’t say. Ask him in Approve.'
    const card = createContent({ ...base, title: cut(`${verdict === 'needs_work' ? 'Needs work' : 'Inventory'}: ${asset.description || inp.name}`, 80), status: 'idea',
      media_url: inp.url, media_urls: [inp.url],
      notes: verdict === 'needs_work' ? `NEEDS WORK (Cap, Media Inbox #${id}): ${change}` : `Media Inbox #${id}, parked: ${reason || asset.note || 'no account fits right now'}.` })
    asset.card_id = card.id
    asset.status = verdict === 'needs_work' ? 'needs_work' : 'parked'
    if (!asset.note) asset.note = verdict === 'needs_work' ? `Needs: ${change}` : `Parked: ${reason || 'no account fits right now'}.`
    return { asset: save(asset) }
  }

  // Place: an empty planned slot for this account this week (never a protected-format slot), else inventory.
  const d2 = readDb()
  const byId = new Map(d2.content.map(c => [c.id, c]))
  const slot = (d2.calendar_items ?? []).filter(i => i.account_id === acct!.id && i.slot === 'post' && i.date >= today && i.date <= end)
    .filter(i => { const c = byId.get(i.content_id); return !!c && emptySlot(c) && !isProtectedFormat(acct!.id, (c.notes ?? '').match(/Format: ([^.]+)\./)?.[1]) })
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  if (again && !slot) return { error: `${acct.handle} would take it, but there’s no empty planned slot this week. It stays as it was.` }
  if (verdict === 'park' || !slot) {
    const card = createContent({ ...base, title: cut(`${acct.handle}: ${asset.description || inp.name}`, 80), status: 'idea', media_url: inp.url, media_urls: [inp.url],
      notes: `Media Inbox #${id}, parked for ${acct.handle}: ${verdict === 'park' ? reason : 'no empty planned slot this week'}. Format: ${asset.pick.format || 'Cap’s call'}.` })
    asset.card_id = card.id; asset.status = 'parked'
    asset.note = verdict === 'park' ? `Parked for ${acct.handle}: ${reason}` : `Ready for ${acct.handle}, but there’s no empty planned slot this week. Parked as inventory.`
    return { asset: save(asset) }
  }
  const sc = byId.get(slot.content_id)!
  updateContent(sc.id, { transcript: asset.transcript ?? sc.transcript, source_context: base.source_context, type: base.type,
    notes: `${sc.notes ?? ''}\nMedia Inbox #${id}: ${asset.description ?? inp.name}. Cap: ${reason}`.trim() })
  const { attachMedia } = await import('./cardMedia')
  const att = await attachMedia(sc.id, inp.url, { calendar_item_id: slot.id, note: `From the Media Inbox (#${id}). ${reason}` })
  if ('error' in att) { asset.note = `Cap picked ${acct.handle} on ${slot.date}, but the footage couldn’t attach: ${att.error}`; return { asset: save(asset) } }
  asset.card_id = sc.id; asset.calendar_date = slot.date; asset.status = 'placed'
  asset.used_on = [...asset.used_on, { account_id: acct.id, card_id: sc.id, at: nowIso() }]
  asset.note = `Placed on ${acct.handle} for ${slot.date} (an empty planned slot). The writers write it next.`
  return { asset: save(asset), footage_handoff: att.handoff?.id ?? null }
}
