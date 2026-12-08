// Phase 8 · C1: every product is a group.
// Each person carries a product history: { product_id, how, at, source } (stored once per email in
// db.product_history, joined onto the one People record by getPeople; never a copy of the person).
// Every entry point writes it: kitchen/cookbook signups and newsletter signups (addWaitlistEntry), the
// Luma import, the purchase webhook and the Stripe webhook. A one-time backfill derives the same
// entries from what RISE already knows (preview first, backup before writing).
// Campaigns' groups are built from this data: the two umbrella lists first (Joyful Media, AI Mom),
// then one group per product with counts, then the plain labels. A new product = a new group.
import { neverOpened } from './emailResults'   // C4
import { readDb, writeDb, backupDb, getPeople, getProducts, branchOfProduct, branchOfLabel, CONTACT_LABEL_TEXT,
  type Db as DbSchema, type ProductHistoryEntry, type ProductHow, type WaitlistEntry, type Contact, type ContactLabel, type BranchId, type PersonView } from './db'

const lc = (e: string) => e.trim().toLowerCase()
const keyOf = (h: Pick<ProductHistoryEntry, 'email' | 'product_id' | 'how' | 'ref'>) => `${h.email}|${h.product_id}|${h.how}|${h.ref ?? ''}`

/** Add to an open db (no write). Returns true when it was new. Same (email, product, how, ref) twice = once. */
export function addHistory(db: DbSchema, h: ProductHistoryEntry): boolean {
  const e = lc(h.email ?? '')
  if (!e || !h.product_id) return false
  db.product_history ??= []
  const entry: ProductHistoryEntry = { ...h, email: e }
  const k = keyOf(entry)
  if (db.product_history.some(x => keyOf(x) === k)) return false
  // An entry with no ref (e.g. "bought" read off a contact) is already covered by any same entry with a ref (a Stripe session).
  if (!entry.ref && db.product_history.some(x => x.email === e && x.product_id === entry.product_id && x.how === entry.how)) return false
  db.product_history.push(entry)
  return true
}

/** Record one entry (reads + writes the db). For routes; inside a db transaction use addHistory. */
export function recordProduct(h: Omit<ProductHistoryEntry, 'at'> & { at?: string }): boolean {
  const db = readDb()
  const added = addHistory(db, { ...h, at: h.at ?? new Date().toISOString() })
  if (added) writeDb(db)
  return added
}

// ── derivations (shared by the live entry points and the backfill) ──
const WAITLIST_PRODUCT_SOURCES: Record<string, string> = { 'podcast-listeners': 'podcast' }

/** A signup: a claimed cookbook = downloaded the cookbook; a podcast-listener newsletter box = signed up for the podcast. */
export function fromWaitlist(w: WaitlistEntry): ProductHistoryEntry[] {
  if (!w.email) return []
  const note = (w.note ?? '').toLowerCase()
  const out: ProductHistoryEntry[] = []
  if (note.includes('cookbook')) out.push({ email: w.email, product_id: 'cookbook', how: 'downloaded', at: w.created_at, source: w.source || 'signup' })
  const sub = WAITLIST_PRODUCT_SOURCES[w.source]
  if (sub && note.includes('newsletter')) out.push({ email: w.email, product_id: sub, how: 'signed_up', at: w.created_at, source: w.source })
  return out
}

// ── C2: smart groups, computed live from the same people (never stored, never copies) ──
const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
const DAY = 86400000
function smartGroups(withEmail: PersonView[]): Group[] {
  const db = readDb()
  const uniq = (xs: PersonView[]) => [...new Set(xs.map(p => lc(p.email!)))]
  const today = todayCT()
  const last = [...(db.reset_events ?? [])].filter(e => e.date < today).sort((a, b) => b.date.localeCompare(a.date))[0]
  const nice = last ? new Date(`${last.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''
  const onLast = (p: PersonView) => last ? (p.resets ?? []).find(r => r.event_id === last.id) : undefined
  const came = last ? withEmail.filter(p => !!onLast(p)?.attended) : []
  const noShow = last ? withEmail.filter(p => { const r = onLast(p); return !!r && (r.status === 'registered' || r.status === 'approved') && !r.attended }) : []
  const since = Date.now() - 30 * DAY
  const products = new Map((db.products ?? []).map(p => [p.id, p]))
  const bought30 = withEmail.filter(p => (p.product_history ?? []).some(h => h.how === 'bought' && Date.parse(h.at) >= since))
  const dlNoBuy = withEmail.filter(p => { const h = p.product_history ?? []; return h.some(x => x.how === 'downloaded') && !h.some(x => x.how === 'bought') })
  // Branch of "downloaded, never bought": the branch of what they downloaded, when it's one branch.
  const dlBranches = new Set(dlNoBuy.flatMap(p => (p.product_history ?? []).filter(h => h.how === 'downloaded').map(h => { const pr = products.get(h.product_id); return pr ? branchOfProduct(pr) : null })))
  const dlBranch = dlBranches.size === 1 ? [...dlBranches][0] : null
  const unopened = new Set(neverOpened(db.sends ?? []))
  const g = (id: string, name: string, branch: BranchId | null, xs: PersonView[], detail: string): Group => ({ id: `smart:${id}`, kind: 'smart', name, branch, count: uniq(xs).length, emails: uniq(xs), detail })
  return [
    g('came_last_reset', last ? `Came to the last Reset (${nice})` : 'Came to the last Reset', 'joyful_media', came, last ? `From the Luma import for ${nice}` : 'No Reset imported yet'),
    g('no_show_last_reset', last ? `Registered, didn't come (${nice})` : "Registered, didn't come", 'joyful_media', noShow, last ? `Registered on Luma for ${nice} and didn't join` : 'No Reset imported yet'),
    g('bought_30d', 'Bought in the last 30 days', null, bought30, 'Any product, from Luma, Stripe or the purchase hookup'),
    g('downloaded_never_bought', 'Downloaded, never bought', dlBranch, dlNoBuy, 'Took a free download and hasn’t bought anything yet'),
    // C4: on a list, sent at least one tracked email (Resend said delivered), never opened one. Empty until opens arrive.
    g('never_opened', 'On the list, never opened', null, withEmail.filter(p => (p.lists ?? []).length > 0 && unopened.has(lc(p.email!))), (db.sends ?? []).some(s => s.opened_at) ? 'Got at least one email Resend tracked and never opened one' : 'Fills in once Resend sends open events (turn on open tracking in Resend)'),
  ]
}

// ── C2: Mandi's own tags ──
export const cleanTag = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 40)
/** Add (on) or remove a tag on these People keys. Case-insensitive: an existing tag's spelling wins. */
export function setTag(keys: string[], tag: string, on: boolean): { tag: string; changed: number } | { error: string } {
  const raw = cleanTag(tag)
  if (!raw) return { error: 'Type a tag first.' }
  const db = readDb()
  db.person_tags ??= []
  const t = db.person_tags.find(x => x.tag.toLowerCase() === raw.toLowerCase())?.tag ?? raw
  const ks = [...new Set(keys.filter(k => typeof k === 'string' && /^(e|x):./.test(k)))]
  let changed = 0
  const now = new Date().toISOString()
  for (const k of ks) {
    const has = db.person_tags.some(x => x.key === k && x.tag === t)
    if (on && !has) { db.person_tags.push({ key: k, tag: t, at: now }); changed++ }
    if (!on && has) { db.person_tags = db.person_tags.filter(x => !(x.key === k && x.tag === t)); changed++ }
  }
  if (changed) writeDb(db)
  return { tag: t, changed }
}
export function allTags(): { tag: string; count: number }[] {
  const m = new Map<string, number>()
  for (const x of readDb().person_tags ?? []) m.set(x.tag, (m.get(x.tag) ?? 0) + 1)
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag))
}

const paid = (s?: string) => !!s && Number(s.replace(/[^0-9.]/g, '')) > 0
/** One Reset on a contact (from Luma): registered, attended, bought. "Invited" alone is not a product action. */
export function fromReset(email: string, a: { event_id: string; status: string; attended: boolean; paid?: string; registered_at?: string }, eventDate: string, source = 'luma'): ProductHistoryEntry[] {
  const at = a.registered_at || `${eventDate}T12:00:00.000Z`
  const out: ProductHistoryEntry[] = []
  const registered = a.status === 'registered' || a.status === 'approved' || a.attended
  if (registered) out.push({ email, product_id: 'reset', how: 'registered', at, source, ref: a.event_id })
  if (a.attended) out.push({ email, product_id: 'reset', how: 'attended', at: `${eventDate}T12:00:00.000Z`, source, ref: a.event_id })
  if (paid(a.paid)) out.push({ email, product_id: 'reset', how: 'bought', at, source, ref: a.event_id })
  return out
}

/** What a contact record already says: Resets (Luma), paid products, a Wellspring membership. */
export function fromContact(c: Contact, eventDates: Map<string, string>, productIds: Set<string>): ProductHistoryEntry[] {
  if (!c.email) return []
  const out: ProductHistoryEntry[] = []
  for (const a of c.resets ?? []) out.push(...fromReset(c.email, a, eventDates.get(a.event_id) ?? a.event_id.replace(/^reset_/, '')))
  const paidResetAlready = out.some(h => h.product_id === 'reset' && h.how === 'bought')
  if (c.labels.includes('paid_customer')) for (const p of c.products ?? []) {
    if (!productIds.has(p) || (p === 'reset' && paidResetAlready)) continue
    out.push({ email: c.email, product_id: p, how: 'bought', at: c.updated_at, source: 'contact' })
  }
  if (c.labels.includes('member_wellspring') && productIds.has('wellspring')) out.push({ email: c.email, product_id: 'wellspring', how: 'bought', at: c.updated_at, source: 'label' })
  return out
}

/** A live signup (kitchen / cookbook funnel / newsletter forms): record what it means for products. */
export function recordSignup(data: { email: string; source?: string; note?: string }): number {
  const db = readDb()
  let n = 0
  for (const h of fromWaitlist({ id: 0, email: lc(data.email), name: '', source: data.source || 'journal', note: data.note, created_at: new Date().toISOString() })) if (addHistory(db, h)) n++
  if (n) writeDb(db)
  return n
}

// ── the one-time backfill ──
export type BackfillPreview = { add: number; already: number; people: number; by_product: { product_id: string; name: string; how: Partial<Record<ProductHow, number>> }[]; sample: { who: string; product: string; how: ProductHow; source: string }[] }

function derivedAll(db: DbSchema): ProductHistoryEntry[] {
  const dates = new Map((db.reset_events ?? []).map(e => [e.id, e.date]))
  const ids = new Set((db.products ?? []).map(p => p.id))
  return [
    ...(db.waitlist ?? []).flatMap(fromWaitlist),
    ...(db.contacts ?? []).flatMap(c => fromContact(c, dates, ids)),
  ].filter(h => ids.has(h.product_id))
}

export function backfillPreview(): BackfillPreview {
  const db = readDb()
  // Simulate the write on a copy, so the preview counts exactly what backfillApply will add.
  const sim = { product_history: [...(db.product_history ?? [])] } as DbSchema
  const fresh: ProductHistoryEntry[] = []
  let already = 0
  for (const h of derivedAll(db)) {
    const before = sim.product_history!.length
    if (addHistory(sim, h)) fresh.push(sim.product_history![before]); else already++
  }
  const names = new Map((db.products ?? []).map(p => [p.id, p.name]))
  const byP = new Map<string, Partial<Record<ProductHow, number>>>()
  for (const h of fresh) { const m = byP.get(h.product_id) ?? {}; m[h.how] = (m[h.how] ?? 0) + 1; byP.set(h.product_id, m) }
  // The sample shows first names only, never an email.
  const first = (e: string) => { const p = getPeople().find(x => x.email === e); return (p?.name || 'someone').split(/\s+/)[0] }
  return {
    add: fresh.length, already,
    people: new Set(fresh.map(h => h.email)).size,
    by_product: [...byP.entries()].map(([id, how]) => ({ product_id: id, name: names.get(id) ?? id, how })),
    sample: fresh.slice(0, 8).map(h => ({ who: first(h.email), product: names.get(h.product_id) ?? h.product_id, how: h.how, source: h.source })),
  }
}

export function backfillApply(): BackfillPreview & { backup: string | null; added: number } {
  const pv = backfillPreview()
  if (!pv.add) return { ...pv, backup: null, added: 0 }
  const backup = backupDb('before-product-history-backfill')
  const db = readDb()
  let added = 0
  for (const h of derivedAll(db)) if (addHistory(db, h)) added++
  writeDb(db)
  return { ...pv, backup: typeof backup === 'string' ? backup : null, added }
}

// ── groups (Campaigns' "who gets it") ──
export type Group = {
  id: string                       // 'list:joyful_media' | 'list:wfh' | 'product:<id>' | 'label:<label>'
  kind: 'list' | 'product' | 'smart' | 'tag' | 'label'
  name: string
  branch: BranchId | null          // null = not tied to a branch (shown for every campaign)
  count: number                    // people with an email in it, unsubscribed included (they're never sent)
  emails: string[]
  detail?: string                  // e.g. "12 registered · 5 attended · 3 bought"
}
const HOW_TEXT: Record<ProductHow, string> = { signed_up: 'signed up', downloaded: 'downloaded', registered: 'registered', attended: 'attended', bought: 'bought' }
export const UMBRELLA_NAME: Record<BranchId, string> = { joyful_media: 'Joyful Media list', wfh: 'AI Mom list' }
// The newsletter labels now live inside the umbrella lists (forwarded, still read). These stay their own groups.
const LABEL_GROUPS: ContactLabel[] = ['free_customer', 'paid_customer', 'guest', 'poi', 'invited']

export function getGroups(people: PersonView[] = getPeople()): Group[] {
  const withEmail = people.filter(p => p.email)
  const uniq = (xs: PersonView[]) => [...new Set(xs.map(p => lc(p.email!)))]
  const out: Group[] = []
  for (const b of ['joyful_media', 'wfh'] as BranchId[]) {
    const em = uniq(withEmail.filter(p => (p.lists ?? []).includes(b)))
    out.push({ id: `list:${b}`, kind: 'list', name: UMBRELLA_NAME[b], branch: b, count: em.length, emails: em, detail: b === 'joyful_media' ? 'Asked for the mindful updates (Be There For Her, Joyful Media newsletters, members)' : 'Asked for the podcast emails' })
  }
  for (const p of getProducts()) {
    if (p.kind === 'guest_track') continue   // the Guests label group is this
    const ins = withEmail.filter(x => (x.product_history ?? []).some(h => h.product_id === p.id))
    const tally: Partial<Record<ProductHow, number>> = {}
    for (const x of ins) for (const how of new Set((x.product_history ?? []).filter(h => h.product_id === p.id).map(h => h.how))) tally[how] = (tally[how] ?? 0) + 1
    const detail = (Object.keys(HOW_TEXT) as ProductHow[]).filter(h => tally[h]).map(h => `${tally[h]} ${HOW_TEXT[h]}`).join(' · ')
    out.push({ id: `product:${p.id}`, kind: 'product', name: p.name, branch: branchOfProduct(p), count: uniq(ins).length, emails: uniq(ins), ...(detail ? { detail } : {}) })
  }
  for (const l of LABEL_GROUPS) {
    const em = uniq(withEmail.filter(p => p.labels.includes(l)))
    // Invited = Reset invites and Free Customer = cookbook claims today: both Joyful Media people (never cross-promote).
    const branch = l === 'invited' || l === 'free_customer' ? 'joyful_media' : branchOfLabel(l)
    out.push({ id: `label:${l}`, kind: 'label', name: CONTACT_LABEL_TEXT[l], branch, count: em.length, emails: em })
  }
  out.push(...smartGroups(withEmail))
  // C2: Mandi's own tags (no branch: she decides who they're for).
  const tagNames = [...new Set(withEmail.flatMap(p => p.tags ?? []))].sort((a, b) => a.localeCompare(b))
  for (const t of tagNames) {
    const em = uniq(withEmail.filter(p => (p.tags ?? []).includes(t)))
    out.push({ id: `tag:${t}`, kind: 'tag', name: t, branch: null, count: em.length, emails: em })
  }
  return out
}

/** Emails in any of these groups (union). Unknown ids are ignored; old bare labels (e.g. "sub_btfh") are forwarded. */
export function emailsInGroups(ids: string[], people: PersonView[] = getPeople()): string[] {
  const FORWARD: Record<string, string> = { sub_btfh: 'list:joyful_media', sub_joyful: 'list:joyful_media', sub_podcast: 'list:wfh' }
  const want = new Set(ids.map(i => i.includes(':') ? i : FORWARD[i] ?? `label:${i}`))
  const set = new Set<string>()
  for (const g of getGroups(people)) if (want.has(g.id)) for (const e of g.emails) set.add(e)
  return [...set]
}
