// THE JOB TABLE (Routing R1). Every AI call names its JOB; this file says which model and
// effort that job starts on. One table, one function. Change a row here and every caller
// of that job moves with it.
//
// THE SWITCH: nothing is rerouted until RISE_ROUTER is set (Railway → Variables).
//   unset / "off"            → every call runs on the model it ran on before R1
//   "on"                     → every job follows the table
//   "sort,extract,verify"    → only the named jobs follow the table (roll out one at a time)
// With the switch off the job is still written on the usage row, so spend per job shows
// up before anything changes.
//
// This file must stay free of server-only imports: the Agents tab reads the table.

export type Job =
  | 'sort' | 'extract' | 'verify'   // pick a bucket, pull fields out, check against a rule
  | 'scout'                         // look things up on the live web and report
  | 'read_route'                    // read what she said and answer or pass it on
  | 'write_short'                   // cards, captions, hooks, on-screen text, emails
  | 'write_long'                    // long-form, podcast scripts, stories
  | 'plan_judge'                    // plans, weighing winners, deciding what holds up
  | 'act_tools'                     // a tool loop that does things (Man, Sorting Hat)
  | 'decide'                        // a top-tier decision from a brief (R4 only)

export type Tier = 'T1' | 'T2' | 'T3' | 'T4'
export type Effort = 'low' | 'medium' | 'high'

export const TIER_MODEL: Record<Tier, string> = {
  T1: 'claude-haiku-5-5',
  T2: 'claude-sonnet-5-5',
  T3: 'claude-sonnet-5-5',
  T4: 'claude-fable-5-2',
}

export const TIER_LABEL: Record<Tier, string> = {
  T1: 'Haiku 5.5',
  T2: 'Sonnet 5.5',
  T3: 'Sonnet 5.5, high effort',
  T4: 'Fable 5.2',
}

export type JobRow = { job: Job; tier: Tier; effort: Effort; what: string; was: string }

// `was` = what this kind of work ran on before R1, in plain words, for the Agents tab.
export const JOB_TABLE: JobRow[] = [
  { job: 'sort',        tier: 'T1', effort: 'low',    what: 'Pick a bucket: which account, which format, which clip fits', was: 'gpt-4o-mini' },
  { job: 'extract',     tier: 'T1', effort: 'low',    what: 'Pull the facts or lines out of something longer', was: 'gpt-4o-mini or gpt-4o' },
  { job: 'verify',      tier: 'T1', effort: 'low',    what: 'Check a draft against a rule: proofread, email review, health', was: 'gpt-4o-mini or gpt-4o' },
  { job: 'scout',       tier: 'T1', effort: 'medium', what: 'Search the live web and report: trends, news, research, fact checks', was: 'Sonnet 5 with web search' },
  { job: 'read_route',  tier: 'T1', effort: 'medium', what: "Read what you said and answer or pass it on: Her, Cap's chat", was: 'gpt-4o' },
  { job: 'write_short', tier: 'T2', effort: 'medium', what: 'Cards, captions, hooks, on-screen text, campaign emails', was: 'gpt-4o or Sonnet 5' },
  { job: 'write_long',  tier: 'T3', effort: 'high',   what: 'Long-form, Substack, podcast scripts, stories', was: 'Sonnet 5 or gpt-4o' },
  { job: 'plan_judge',  tier: 'T3', effort: 'high',   what: 'Plans, weighing winners, what holds up and what gets cut', was: 'gpt-4o or Sonnet 5' },
  { job: 'act_tools',   tier: 'T2', effort: 'medium', what: "A loop that does things with tools: Man, the Sorting Hat", was: 'Sonnet 5' },
  { job: 'decide',      tier: 'T4', effort: 'high',   what: 'A steering decision made from a one-page brief (not in use yet)', was: 'not in use' },
]

const BY_JOB = Object.fromEntries(JOB_TABLE.map(r => [r.job, r])) as Record<Job, JobRow>
export const isJob = (s: string): s is Job => s in BY_JOB

export type RouterSwitch = { mode: 'off' | 'all' | 'some'; jobs: Job[] }

export function routerSwitch(raw: string | undefined = process.env.RISE_ROUTER): RouterSwitch {
  const v = (raw ?? '').trim().toLowerCase()
  if (!v || v === 'off' || v === '0' || v === 'false') return { mode: 'off', jobs: [] }
  if (v === 'on' || v === 'all' || v === '1' || v === 'true') return { mode: 'all', jobs: JOB_TABLE.map(r => r.job) }
  const jobs = v.split(',').map(s => s.trim()).filter(isJob)
  return jobs.length ? { mode: 'some', jobs } : { mode: 'off', jobs: [] }
}

export type Route = {
  job: Job
  /** true = follow the table; false = run on the model this call used before R1 */
  on: boolean
  model: string
  effort: Effort
  /** the tier name, or 'legacy' when the switch is off for this job */
  tier: Tier | 'legacy'
  /** set only when the router did something other than the job's starting tier */
  reason?: string
}

/**
 * Which model does this job run on?
 * `images`: the call carries a photo or video frames. Those stay on gpt-4o (R1 leaves
 * seeing alone), so the route comes back off with the reason written down.
 */
export function route(job: Job, ctx: { images?: boolean } = {}): Route {
  const row = BY_JOB[job] ?? BY_JOB.write_short
  const base = { job: row.job, model: TIER_MODEL[row.tier], effort: row.effort }
  if (ctx.images) return { ...base, on: false, tier: 'legacy', reason: 'has an image, so gpt-4o looks at it' }
  // T4 is reached only through the brief path (R4). Nothing steps into it from here.
  if (row.job === 'decide') return { ...base, on: false, tier: 'legacy', reason: 'decide runs only through a brief (R4)' }
  const sw = routerSwitch()
  if (sw.mode === 'off' || !sw.jobs.includes(row.job)) return { ...base, on: false, tier: 'legacy' }
  return { ...base, on: true, tier: row.tier }
}

/**
 * Sonnet 5.5 and Haiku 5.5 think before they answer, and that thinking counts against
 * max_tokens. A caller that asked for 300 tokens of answer would get an empty reply, so a
 * routed call adds room for the thinking on top of what the caller asked for.
 */
export function withThinkingRoom(maxTokens: number, effort: Effort): number {
  return maxTokens + (effort === 'high' ? 8000 : effort === 'medium' ? 3000 : 1024)
}
