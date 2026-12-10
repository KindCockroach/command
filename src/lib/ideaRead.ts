// 12-10 · CAP'S READ ON EACH BANKED IDEA (Mandi: "yes, build it").
// Cap is the Creative Director: when an idea lands in his bank (save_idea, Man's cap-bank notes, or the
// daily notes sweep, all of which reach the bank through runNotesMine), he adds a short read:
//   WHICH ACCOUNT it's for, WHEN it fits (this two-week plan / a later week / when goal X needs it /
//   not this year) and WHY, naming the goal, mission or purpose it serves.
// He holds the idea until its window, and considers it first when that window's slots are filled
// (capJobs.capDecideCards via bankForSlot, quotes.fillQuoteCard, noteIdeas.proposePicks).
// One small Haiku call per batch of up to 12 ideas (job 'sort'), inside the spend cap.
// No imports from noteIdeas or quotes: both import this file.

import { readDb, writeDb, getAllBrandAccounts, branchOfAccount, type Db, type NoteIdea, type IdeaWindow } from './db'
import { fableText } from './fable'
import { cut, extractJsonObject } from './jsonkit'

const DAY = 86400000
const today = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)   // Central
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const mondayOf = (d: string) => { const dow = new Date(Date.parse(`${d}T00:00:00Z`)).getUTCDay(); return addDays(d, -((dow + 6) % 7)) }
const WINDOWS: IdeaWindow[] = ['now', 'later', 'goal', 'not_this_year']
const PER_CALL = 12
export const WINDOW_LABEL: Record<IdeaWindow, string> = { now: 'this two-week plan', later: 'a later week', goal: 'when a goal needs it', not_this_year: 'not this year' }

/** The big plan note (tag big_plan, the one Her and Mandi write), if it exists yet. */
function bigPlan(db: Db): string {
  const n = (db.notes ?? []).filter(x => !x.archived && (x.tags ?? []).includes('big_plan'))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))[0]
  return n ? `${n.title}\n${cut(n.body, 2500)}` : '(not written yet: judge against the goals and each account\'s mission)'
}

function goalsBlock(db: Db): string {
  const gs = (db.goals ?? []).filter(g => g.active)
  return gs.length ? gs.map(g => `[goal ${g.id}] ${cut(g.title, 120)}${g.event_date ? ` (event ${g.event_date})` : g.deadline ? ` (by ${g.deadline})` : ''}${g.target ? ` · target ${g.target}` : ''}${g.north_star ? ` · north star ${g.north_star}` : ''}`).join('\n') : '(no active goals)'
}

/** Is this idea's window open for slots planned between from and to? Ideas without a read are always open (as before). */
export function ideaDue(i: NoteIdea, to: string = addDays(today(), 13), db?: Db): boolean {
  const r = i.cap_read
  if (!r) return true
  if (r.window === 'now') return true
  if (r.window === 'later') return !r.from || r.from <= to
  if (r.window === 'not_this_year') return to.slice(0, 4) > r.at.slice(0, 4)
  // goal: open when the goal is two weeks or less past this window, or once the goal is gone (it's released back)
  const g = (db ?? readDb()).goals?.find(x => x.id === r.goal_id)
  if (!g || !g.active) return true
  const when = g.event_date ?? g.deadline
  return !when || when <= addDays(to, 14)
}

/** Rank: ideas Cap held for exactly this window first, then 'now', then unread ones. */
export function dueRank(i: NoteIdea): number {
  const w = i.cap_read?.window
  return w === 'later' || w === 'goal' ? 0 : w === 'now' ? 1 : 2
}

/** One line for prompts and the Approve list: when + why. */
export function readLine(i: NoteIdea): string {
  const r = i.cap_read
  if (!r) return ''
  const when = r.window === 'later' && r.from ? `week of ${r.from}` : WINDOW_LABEL[r.window]
  return `Cap's read: ${when}. ${r.why}`
}

type Read = { id?: string; account?: string; window?: string; from?: string; goal_id?: number | string; why?: string }

/** Cap reads up to `limit` banked ideas that have no read yet (newest first). Returns how many got one. */
export async function readIdeas(ids: string[] | null, limit = 24): Promise<number> {
  const db0 = readDb()
  const pool = (db0.note_ideas?.ideas ?? []).filter(i => i.status === 'banked' && !i.cap_read && (!ids || ids.includes(i.id))).slice(-limit).reverse()
  if (!pool.length) return 0
  const accts = getAllBrandAccounts().filter(a => a.status !== 'paused' && !['aimomatwork', 'sage'].includes(a.id))
  const acctIds = new Set(accts.map(a => a.id))
  const acctText = accts.map(a => `- ${a.id} (${a.handle}; ${branchOfAccount(a) === 'wfh' ? 'AI Mom' : 'Joyful Media'}): ${cut(a.mission || a.topic || '', 110)}`).join('\n')
  const t = today(), end = addDays(t, 13)
  let done = 0
  for (let k = 0; k < pool.length; k += PER_CALL) {
    const batch = pool.slice(k, k + PER_CALL)
    const raw = await fableText({ job: 'sort', json: true, maxTokens: 1500,
      instructions: `You are Cap, Mandi Beck's Creative Director. You own her calendar, planned two weeks at a time, and you hold her to her goals. These ideas just landed in your bank, in her words. For each one give a short read:
- "account": the one account it fits best, by id (keep the two companies apart: Joyful Media = mindfulness, belonging, intuition, the Reset; AI Mom = AI, tech, the podcast). Keep the account it already has unless it's clearly wrong.
- "window": WHEN it fits:
  "now" = this two-week plan (${t} to ${end});
  "later" = a later week this year (give "from": the Monday it should come back, YYYY-MM-DD);
  "goal" = when a specific goal needs it (give "goal_id" from the list; e.g. invite-type ideas for a Reset come back as that Reset nears);
  "not_this_year" = it doesn't serve anything she's working toward this year.
- "why": ONE plain line naming the goal, the mission or the purpose it serves (name it). No hype.
Most good ideas are "now". Use "later" or "goal" when the idea clearly belongs to a moment (a season, a launch, an event). Never invent goals or dates.
HER BIG PLAN:
${bigPlan(db0)}
ACTIVE GOALS:
${goalsBlock(db0)}
ACCOUNTS:
${acctText}
Reply ONLY with JSON: {"reads":[{"id":"","account":"","window":"now","from":"","goal_id":null,"why":""}]}`,
      input: batch.map(i => `[${i.id}] ${i.kind.toUpperCase()}${i.account_id ? ` · now on ${i.account_id}` : ''} (Note #${i.note_id})\n${cut(i.text, 500)}`).join('\n\n') })
    let reads: Read[] = []
    try { reads = (JSON.parse(extractJsonObject(raw)) as { reads?: Read[] }).reads ?? [] } catch { reads = [] }
    const db = readDb()
    const goalIds = new Set((db.goals ?? []).filter(g => g.active).map(g => g.id))
    const now = new Date().toISOString()
    for (const r of reads) {
      const i = db.note_ideas?.ideas.find(x => x.id === String(r.id ?? '').trim() && batch.some(b => b.id === x.id))
      if (!i || i.cap_read) continue
      let window = (WINDOWS.find(w => w === r.window) ?? 'now') as IdeaWindow
      let from = /^\d{4}-\d{2}-\d{2}$/.test(String(r.from ?? '')) ? mondayOf(String(r.from)) : null
      const goal_id = Number(r.goal_id)
      if (window === 'later' && (!from || from <= end)) { window = 'now'; from = null }   // a "later" inside this plan is now
      if (window === 'goal' && !goalIds.has(goal_id)) window = 'now'                     // never hold for a goal that isn't there
      const why = cut(String(r.why ?? '').trim(), 220)
      if (!why) continue
      // The account: only when it keeps the idea inside its own company.
      const acct = r.account && acctIds.has(r.account) ? accts.find(a => a.id === r.account) : undefined
      if (acct && acct.id !== i.account_id && (!i.branch || branchOfAccount(acct) === i.branch)) { i.account_id = acct.id; i.branch = branchOfAccount(acct) }
      i.cap_read = { window, from: window === 'later' ? from : null, goal_id: window === 'goal' ? goal_id : null, why, at: now }
      i.updated_at = now
      done++
    }
    writeDb(db)
  }
  return done
}
