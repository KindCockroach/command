// Dec 4: Cap's hands, for his chat on Home and in the floating bubble (lib/approvalChat.ts).
// Mandi directs, Cap does it with these, then says what the results confirmed. Same tool shape and
// runner as Man's (lib/commanderTools.ts); the card read/edit tools are shared with Man's.
import { readDb, createNote } from './db'
import { getProductsWithCadence, updateProduct, createProduct, type ProductBrand, type ProductKind, type ProductStatus } from './db'
import { getPlans, editPlan, approvePlan, proposeWeekly, generateCalendar, removeCalendarItem } from './plan'
import { rescheduleCard, setSeries, listSeries, openRealign, moveCardToAccount, setSeriesPurpose } from './cardOps'
import { proposeSkits, writeHerSkits } from './seriesSkits'
import { COMMANDER_TOOLS, type CommanderTool, type ToolResult, type ToolContext } from './commanderTools'

type In = Record<string, unknown>
const fail = (error: string): ToolResult => ({ ok: false, error })
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim()
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : null }

const findAccount = (v: unknown) => {
  const want = str(v).replace(/^@/, '').toLowerCase()
  return (readDb().brand_accounts ?? []).find(a => a.id.toLowerCase() === want || (a.handle ?? '').replace(/^@/, '').toLowerCase() === want) ?? null
}
const findCampaign = (v: unknown) => {
  const want = str(v).toLowerCase()
  const all = getProductsWithCadence()
  return all.find(p => p.id.toLowerCase() === want) ?? all.find(p => p.name.toLowerCase() === want) ?? all.find(p => p.name.toLowerCase().includes(want)) ?? null
}
// The current weekly plan for an account (approved first, else the latest proposed).
const weeklyFor = (accountId: string) => {
  const ps = getPlans().filter(p => p.level === 'weekly' && p.weekly?.account_id === accountId && p.status !== 'declined')
  return ps.find(p => p.status === 'approved') ?? ps.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null
}

const capOwn: CommanderTool[] = [
  {
    name: 'save_idea',
    description: 'Save a content idea Mandi drops (a hook, a format, a topic, a skit, a quote) to Notes, in HER EXACT WORDS. Notes are your bank: your daily notes sweep banks it, and Ed builds posts from it. Use it whenever she says "idea:", "save this", "bank this", or drops an idea for content without asking for anything else.',
    input_schema: { type: 'object', properties: {
      text: { type: 'string', description: 'Her words, exactly as she said them. Never reword.' },
      kind: { type: 'string', enum: ['hook', 'format', 'topic', 'skit', 'quote', 'other'] },
      account: { type: 'string', description: 'The account it is for, if she said (handle or id). Optional.' },
    }, required: ['text', 'kind'] },
    handler: (i: In) => {
      const text = str(i.text)
      if (text.length < 4) return fail('The idea is empty: send her words.')
      const kind = ['hook', 'format', 'topic', 'skit', 'quote'].includes(str(i.kind)) ? str(i.kind) : 'idea'
      const acct = str(i.account) ? findAccount(i.account) : null
      const short = text.replace(/\s+/g, ' ').split(' ').slice(0, 8).join(' ')
      const n = createNote({ title: `${kind[0].toUpperCase()}${kind.slice(1)} idea · ${short}`.slice(0, 120), body: `${text}${acct ? `\n\nFor ${acct.handle}.` : ''}`,
        category: 'idea', source: 'mine', tags: ['cap-bank', kind, ...(acct ? [acct.id] : [])], pinned: false })
      return { ok: true, summary: `Saved to your bank: Note #${n.id} (“${n.title}”). Cap's next notes sweep banks it and adds his read: which account, when it fits and why.` }
    },
  },
  {
    name: 'reschedule_card',
    description: 'Move a card to another day (and optionally a time) on the calendar. Puts it on the calendar if it is not there yet. Platforms already set to Scheduled follow.',
    input_schema: { type: 'object', properties: { id: { type: 'integer' }, date: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM, optional' } }, required: ['id', 'date'] },
    handler: (i: In) => {
      const r = rescheduleCard(Number(i.id), str(i.date), str(i.time) || null)
      return 'error' in r ? fail(r.error) : { ok: true, summary: `Card #${i.id} moved to ${r.date}${r.time ? ` ${r.time}` : ''}${r.from ? ` (was ${r.from})` : ' (it was not on the calendar)'}.` }
    },
  },
  {
    name: 'move_card_to_account',
    description: 'Move a card to a different account, word for word (her words stay; its calendar slot follows). Use when she says a post belongs on another account.',
    input_schema: { type: 'object', properties: { id: { type: 'integer' }, account: { type: 'string', description: 'Account id or handle' } }, required: ['id', 'account'] },
    handler: (i: In) => {
      const r = moveCardToAccount(Number(i.id), str(i.account))
      return 'error' in r ? fail(r.error) : { ok: true, summary: `Card #${i.id} is now on ${r.handle}${r.from ? ` (was ${r.from})` : ''}.` }
    },
  },
  {
    name: 'set_series',
    description: 'Group cards into a named series, numbered in the order given (after any parts already in it). Same name = same series. Empty name takes the cards out of their series.',
    input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } }, name: { type: 'string' } }, required: ['ids', 'name'] },
    handler: (i: In) => {
      const ids = (Array.isArray(i.ids) ? i.ids : []).map(Number).filter(Boolean)
      if (!ids.length) return fail('set_series needs at least one card id.')
      const r = setSeries(ids, str(i.name))
      return 'error' in r ? fail(r.error) : { ok: true, summary: r.name ? `Series “${r.name}”: ${r.cards.map(c => `#${c.id} is part ${c.part}`).join(', ')}.` : `Took ${ids.map(x => `#${x}`).join(', ')} out of their series.` }
    },
  },
  {
    name: 'set_series_purpose',
    description: 'Save what a series is FOR, in one line of Mandi\'s words (Ed writes every caption in the series to it). Empty purpose clears it.',
    input_schema: { type: 'object', properties: { name: { type: 'string' }, purpose: { type: 'string' } }, required: ['name', 'purpose'] },
    handler: (i: In) => {
      const r = setSeriesPurpose(str(i.name), str(i.purpose))
      return 'error' in r ? fail(r.error) : { ok: true, summary: r.purpose ? `Series “${r.name}” is for: ${r.purpose}` : `Cleared the purpose of “${r.name}”.` }
    },
  },
  {
    name: 'list_series',
    description: 'List the series that exist (name, parts in order, status), optionally for one account.',
    input_schema: { type: 'object', properties: { account: { type: 'string' } } },
    handler: (i: In) => {
      const a = str(i.account) ? findAccount(i.account) : null
      if (str(i.account) && !a) return fail(`No account “${str(i.account)}”.`)
      const s = listSeries(a?.id)
      return { ok: true, summary: s.length ? `${s.length} series.` : 'No series yet.', data: s }
    },
  },
  {
    name: 'realign_card',
    description: 'She changed things ad hoc while making the post: hear the final video and rewrite the card’s on-screen text and captions to match it. Pass her note on what changed if she gave one. Runs in the background (about a minute).',
    input_schema: { type: 'object', properties: { id: { type: 'integer' }, note: { type: 'string' } }, required: ['id'] },
    handler: async (i: In) => {
      const r = openRealign(Number(i.id), str(i.note), 'mandi')
      if ('error' in r) return fail(r.error)
      void import('./agentRun').then(m => m.runHandoff(r.handoff_id)).catch(() => null)
      return { ok: true, summary: `Matching card #${i.id} to the final now: Tan listens, Ed fixes the on-screen text and captions. It shows in Activity when it’s done.` }
    },
  },
  {
    name: 'remove_from_calendar',
    description: 'Take a card off the calendar (the card itself stays). Use the card id.',
    input_schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: (i: In) => {
      const items = (readDb().calendar_items ?? []).filter(x => x.content_id === Number(i.id))
      if (!items.length) return fail(`Card #${i.id} is not on the calendar.`)
      for (const it of items) removeCalendarItem(it.id)
      return { ok: true, summary: `Took card #${i.id} off the calendar (${items.map(x => x.date).join(', ')}).` }
    },
  },
  {
    name: 'list_plans',
    description: 'List the weekly plans per account (posting frequency: formats and posts per week, status) and the monthly plans.',
    input_schema: { type: 'object', properties: {} },
    handler: () => {
      const ps = getPlans().filter(p => p.status !== 'declined')
      return { ok: true, summary: `${ps.length} plans.`, data: ps.map(p => ({ id: p.id, level: p.level, status: p.status, period: `${p.period_start}→${p.period_end}`, account: p.weekly?.handle ?? null, channels: p.weekly?.channels ?? null, posts_per_week: p.weekly?.posts_per_week ?? null, summary: p.summary.slice(0, 200), goals: p.monthly?.goals ?? null, priorities: p.monthly?.priorities ?? null })) }
    },
  },
  {
    name: 'change_frequency',
    description: 'Change how often an account posts: set the per-week count for each format (send every format you want kept; a format left out is dropped). Because she directed it, it is approved right away. Then refill the calendar with fill_calendar if she wants the new rhythm on it now.',
    input_schema: { type: 'object', properties: { account: { type: 'string' }, channels: { type: 'array', items: { type: 'object', properties: { format: { type: 'string' }, per_week: { type: 'integer' } }, required: ['format', 'per_week'] } } }, required: ['account', 'channels'] },
    handler: (i: In) => {
      const a = findAccount(i.account); if (!a) return fail(`No account “${str(i.account)}”.`)
      const p = weeklyFor(a.id); if (!p) return fail(`${a.handle} has no weekly plan yet. Draft one with draft_weekly_plans first.`)
      const ch = (Array.isArray(i.channels) ? i.channels : []).map(c => ({ format: str((c as In).format), per_week: Math.max(0, Math.floor(Number((c as In).per_week) || 0)) })).filter(c => c.format)
      if (!ch.length) return fail('Send at least one format with a per-week count.')
      const before = (p.weekly?.channels ?? []).map(c => `${c.format} ×${c.per_week}`).join(', ')
      if (!editPlan(p.id, { channels: ch }) || !approvePlan(p.id)) return fail('That plan could not be changed.')
      return { ok: true, summary: `${a.handle} now posts ${ch.filter(c => c.per_week).map(c => `${c.format} ×${c.per_week}`).join(', ')} a week (was ${before || 'nothing set'}). Approved.` }
    },
  },
  {
    name: 'draft_weekly_plans',
    description: 'Have Cap draft next week’s plans for every active account (they wait in Approve for her yes).',
    input_schema: { type: 'object', properties: {} },
    handler: () => { const r = proposeWeekly(); return { ok: true, summary: `Drafted ${r.plans.length} weekly plan${r.plans.length === 1 ? '' : 's'}${r.skipped.length ? `; skipped ${r.skipped.join(', ')}` : ''}. They’re in Approve.` } },
  },
  {
    name: 'approve_plan',
    description: 'Approve a plan by id, only when she says yes to it.',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    handler: (i: In) => { const p = approvePlan(str(i.id)); return p ? { ok: true, summary: `Approved the ${p.level} plan${p.weekly ? ` for ${p.weekly.handle}` : ''}.` } : fail('No plan with that id.') },
  },
  {
    name: 'fill_calendar',
    description: 'Lay the approved plans onto the calendar for the next two weeks (adds missing slots, reuses waiting cards; never doubles a week).',
    input_schema: { type: 'object', properties: {} },
    handler: () => { const r = generateCalendar(); return { ok: true, summary: `Calendar filled: ${r.created} new slot${r.created === 1 ? '' : 's'}, ${r.reused} waiting card${r.reused === 1 ? '' : 's'} used${r.held.length ? `, ${r.held.length} held (don’t fit her hours)` : ''}${r.dropped.length ? `, ${r.dropped.length} with no room` : ''}.` } },
  },
  {
    name: 'list_campaigns',
    description: 'List the campaigns (products/offers on the Campaigns tab) with status, cadence and when each was last promoted.',
    input_schema: { type: 'object', properties: {} },
    handler: () => ({ ok: true, summary: 'Campaigns listed.', data: getProductsWithCadence().map(p => ({ id: p.id, name: p.name, brand: p.brand, status: p.status, cadence_days: p.cadence_days, last_sent: p.last_sent, overdue: p.overdue, mission: p.mission.slice(0, 200), price: p.price ?? null })) }),
  },
  {
    name: 'update_campaign',
    description: 'Change a campaign: its mission, how it fits, price, status (live / soon / deferred / paused) or cadence (days between promotions; 0 = no clock). Send only what changes.',
    input_schema: { type: 'object', properties: { campaign: { type: 'string', description: 'Id or name' }, mission: { type: 'string' }, fits: { type: 'string' }, price: { type: 'string' }, status: { type: 'string', enum: ['live', 'soon', 'deferred', 'paused'] }, cadence_days: { type: 'integer' } }, required: ['campaign'] },
    handler: (i: In) => {
      const c = findCampaign(i.campaign); if (!c) return fail(`No campaign “${str(i.campaign)}”.`)
      const patch: Record<string, unknown> = {}
      for (const k of ['mission', 'fits', 'price'] as const) if (typeof i[k] === 'string') patch[k] = str(i[k])
      if (['live', 'soon', 'deferred', 'paused'].includes(str(i.status))) patch.status = str(i.status) as ProductStatus
      if (i.cadence_days !== undefined && Number.isFinite(Number(i.cadence_days))) patch.cadence_days = Math.max(0, Math.floor(Number(i.cadence_days)))
      if (!Object.keys(patch).length) return fail('Nothing to change was given.')
      const p = updateProduct(c.id, patch)
      return p ? { ok: true, summary: `Updated ${p.name}: ${Object.keys(patch).join(', ')}.` } : fail('Could not update it.')
    },
  },
  {
    name: 'add_campaign',
    description: 'Add a campaign to the Campaigns tab.',
    input_schema: { type: 'object', properties: { name: { type: 'string' }, brand: { type: 'string', enum: ['btfh', 'wfh', 'joyful'] }, kind: { type: 'string', enum: ['free_download', 'paid_download', 'live', 'membership', 'podcast', 'service', 'guest_track', 'newsletter'] }, mission: { type: 'string' }, price: { type: 'string' }, cadence_days: { type: 'integer' } }, required: ['name'] },
    handler: (i: In) => {
      const p = createProduct({ name: str(i.name), brand: (['btfh', 'wfh', 'joyful'].includes(str(i.brand)) ? str(i.brand) : 'joyful') as ProductBrand,
        kind: (str(i.kind) || 'newsletter') as ProductKind, mission: str(i.mission), price: str(i.price) || undefined, cadence_days: num(i.cadence_days) ?? 0 })
      return { ok: true, summary: `Added campaign ${p.name}.` }
    },
  },
  {
    name: 'propose_skits',
    description: 'Put YOUR scenarios for a skit series on Mandi\'s Home board as your ideas, one yes/no each. Use when she asks you for scenarios or ideas to approve before they are written. On her yes, Ed scripts that one to the template by himself. Needs the template saved in Notes first (create_note), then its note id.',
    input_schema: { type: 'object', properties: {
      series: { type: 'string', description: 'The series name; use the existing one if there is one (list_series).' }, account: { type: 'string' }, template_note_id: { type: 'integer' },
      scenarios: { type: 'array', items: { type: 'object', properties: { text: { type: 'string', description: 'The present-day moment, specific, one line.' }, why: { type: 'string', description: 'The belief it stirs up, one line.' } }, required: ['text', 'why'] } },
      skip_approval: { type: 'boolean', description: 'true ONLY when she said scripts skip approval and go straight to Content Day.' },
    }, required: ['series', 'account', 'template_note_id', 'scenarios', 'skip_approval'] },
    handler: (i: In) => {
      const a = findAccount(i.account); if (!a) return fail(`No account “${str(i.account)}”.`)
      const list = (Array.isArray(i.scenarios) ? i.scenarios : []).map(s => ({ text: str((s as In)?.text), why: str((s as In)?.why) })).filter(s => s.text)
      if (!str(i.series) || !list.length) return fail('Send the series name and at least one scenario.')
      const r = proposeSkits({ series: str(i.series), account_id: a.id, template_note_id: Number(i.template_note_id), skip_approval: i.skip_approval === true }, list)
      return 'error' in r ? fail(r.error) : { ok: true, summary: `${r.added.length} scenario${r.added.length === 1 ? ' is' : 's are'} on your Home board as my ideas${r.skipped ? ` (${r.skipped} already there)` : ''}. Yes on one sends it to Ed${i.skip_approval === true ? ', then straight to Content Day' : ''}.` }
    },
  },
  {
    name: 'write_skits',
    description: 'Have Ed script the scenarios MANDI named herself for a skit series (her own list needs no extra yes), one card each, to the template note. Never use it for scenarios you made up: those go through propose_skits.',
    input_schema: { type: 'object', properties: {
      series: { type: 'string' }, account: { type: 'string' }, template_note_id: { type: 'integer' }, scenarios: { type: 'array', items: { type: 'string' }, description: 'Her scenarios, in her words.' },
      skip_approval: { type: 'boolean', description: 'true ONLY when she said scripts skip approval and go straight to Content Day.' },
    }, required: ['series', 'account', 'template_note_id', 'scenarios', 'skip_approval'] },
    handler: (i: In) => {
      const a = findAccount(i.account); if (!a) return fail(`No account “${str(i.account)}”.`)
      const list = (Array.isArray(i.scenarios) ? i.scenarios : []).map(str).filter(Boolean)
      if (!str(i.series) || !list.length) return fail('Send the series name and at least one scenario.')
      const r = writeHerSkits({ series: str(i.series), account_id: a.id, template_note_id: Number(i.template_note_id), skip_approval: i.skip_approval === true }, list)
      return 'error' in r ? fail(r.error) : { ok: true, summary: `Ed is scripting ${r.opened.length} of your scenarios now${r.skipped ? ` (${r.skipped} already handed over)` : ''}, about a minute each. They land in ${i.skip_approval === true ? 'Content Day' : `${a.handle} for your approval`}.` }
    },
  },
]

// Card read/edit and Notes tools shared with Man.
const SHARED = ['get_card', 'list_cards', 'update_card', 'create_card', 'create_note', 'search_notes', 'get_note']
export const CAP_TOOLS: CommanderTool[] = [...COMMANDER_TOOLS.filter(t => SHARED.includes(t.name)), ...capOwn]
export const capToolDefinitions = () => CAP_TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema }))
export const capToolList = () => CAP_TOOLS.map(t => `- ${t.name}: ${t.description}`).join('\n')
export async function runCapTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolResult> {
  const tool = CAP_TOOLS.find(t => t.name === name)
  if (!tool) return fail(`there is no tool named "${name}".`)
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail(`${name} needs a JSON object of inputs.`)
  try { return await tool.handler(input as In, ctx) } catch (e) { return fail(`${name} threw an error: ${e instanceof Error ? e.message : String(e)}`) }
}
