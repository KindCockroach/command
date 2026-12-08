// Phase 8 · C3a: every automation in one list, with a dry run for each.
// Reads only. Nothing here sends: the Reset emails still send through resetSequence.runSequence
// (live switch + "SEND" + Resend + approved + due + eligible), exactly as before.

import { readDb, getPeople, type ProductHistoryEntry } from './db'
import {
  BUILT_IN_AUTOMATIONS, EXCLUDE_TEXT, TRIGGER_TEXT,
  type Automation, type AutomationStep,
} from './automationDefs'
import { dryRun, welcomeDryRun, getSequence, CAP_PLAN, type Decision } from './resetSequence'

export type StepView = { email_key: string; title: string; when: string; status: string }
export type AutomationView = {
  id: string; name: string; branch: string; built_in: Automation['built_in']
  trigger: string; steps: StepView[]; excludes: string[]
  live: boolean; switch_note: string
  in_now: number; in_now_note: string
  next: { title: string; date: string | null; count: number } | null
}
export type DryStep = { email_key: string; title: string; send_on: string | null; this_week: boolean; due: boolean; blockers: string[]; send: Decision[]; skip: Decision[] }
export type AutomationDry = { id: string; name: string; kind: 'reset' | 'welcome' | 'custom'; today: string; week_end: string; live: boolean; about: string; steps: DryStep[]; this_week: { would_send: number; people: number } }

const todayCT = () => new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

const STATUS_TEXT: Record<string, string> = { brief: 'not written yet', writing: 'Ed is writing', review: 'Cap is checking', sent_back: 'back with Ed', confirmed: 'waiting for your approval', approved: 'approved' }

function productName(id?: string | null): string {
  if (!id) return ''
  if (id === 'reset') return 'The Reset'
  return (readDb().products ?? []).find(p => p.id === id)?.name ?? id
}

export function allAutomations(): Automation[] {
  const custom = (readDb().automations ?? []).filter(a => !BUILT_IN_AUTOMATIONS.some(b => b.id === a.id))
  return [...BUILT_IN_AUTOMATIONS, ...custom]
}

function titleOf(key: string): string {
  return CAP_PLAN.find(p => p.key === key)?.title ?? getSequence().emails.find(e => e.key === key)?.title ?? key
}

function whenText(s: AutomationStep): string {
  if (s.day_offset === null) return 'Right when she joins'
  return `Day ${s.day_offset}`
}

function liveOf(a: Automation): { live: boolean; note: string } {
  const s = getSequence().settings
  if (a.built_in === 'reset') return { live: s.sequence_live, note: 'Switched in Reset emails › Settings (one switch for both Reset automations). Even when on, nothing sends until you press Send for that Reset and type SEND.' }
  if (a.built_in === 'welcome') {
    const b = a.trigger.branch === 'wfh' ? 'wfh' : 'joyful_media'
    return { live: s.welcome_live[b], note: 'Switched in Reset emails › Settings. When on, a new signup gets it once, if the draft is approved.' }
  }
  return { live: !!a.live, note: 'Starts off. Its runner comes with C3b; for now it only dry-runs.' }
}

// The Reset an after-Reset automation is working on today: the latest one on or before today.
function currentResetId(today: string): string | null {
  const evs = (readDb().reset_events ?? []).filter(e => e.date <= today).sort((a, b) => b.date.localeCompare(a.date))
  return evs[0]?.id ?? null
}

export function automationDryRun(id: string, opts: { today?: string; event_id?: string } = {}): AutomationDry | { error: string } {
  const a = allAutomations().find(x => x.id === id)
  if (!a) return { error: 'No such automation.' }
  const today = opts.today ?? todayCT()
  const week_end = addDays(today, 6)
  const { live } = liveOf(a)
  const out = (about: string, steps: DryStep[]): AutomationDry => {
    // A welcome never goes out on a schedule (only at signup), so it never counts toward "this week".
    const wk = a.built_in === 'welcome' ? [] : steps.filter(s => s.this_week && !s.blockers.length)
    return { id: a.id, name: a.name, kind: a.built_in ?? 'custom', today, week_end, live, about, steps, this_week: { would_send: wk.reduce((n, s) => n + s.send.length, 0), people: new Set(wk.flatMap(s => s.send.map(d => d.email))).size } }
  }

  if (a.built_in === 'reset') {
    const ev = opts.event_id ?? currentResetId(today)
    if (!ev) return out('No Reset is in RISE yet. Import a Luma list after a Reset and this fills in.', [])
    const r = dryRun(ev, { today })
    if ('error' in r) return { error: r.error }
    const keys = a.steps.map(s => s.email_key)
    const steps = r.touches.filter(t => keys.includes(t.key)).map(t => ({
      email_key: t.key, title: t.title, send_on: t.send_on, due: t.due,
      this_week: !!t.send_on && t.send_on >= today && t.send_on <= week_end,
      blockers: t.blockers, send: t.send, skip: t.skip,
    }))
    const empty = steps.every(s => !s.send.length && !s.skip.length)
    return out(`The Reset on ${r.event.date}. Same check the real send uses.${empty ? ' Its guest list isn’t in RISE yet, so no one shows until you import it after the Reset.' : ''}`, steps)
  }

  if (a.built_in === 'welcome') {
    const b = a.trigger.branch === 'wfh' ? 'wfh' : 'joyful_media'
    const w = welcomeDryRun(b)
    return out('Only new signups get a welcome, at the moment they join. This shows who is on the list now and hasn’t had it, for checking.', [{
      email_key: w.key, title: w.title, send_on: null, due: false, this_week: true, blockers: w.blockers, send: w.send, skip: w.skip,
    }])
  }

  return out(`Starts when someone ${TRIGGER_TEXT[a.trigger.how]} ${productName(a.trigger.product_id) || 'it'}.`, customSteps(a, today, week_end))
}

// C3b automations (none yet): the trigger comes from what people did with a product (C1 history).
function customSteps(a: Automation, today: string, week_end: string): DryStep[] {
  const db = readDb()
  const people = new Map(getPeople().filter(p => p.email).map(p => [p.email!, p]))
  const hist: ProductHistoryEntry[] = db.product_history ?? []
  const starts = new Map<string, string>()   // email → when the trigger happened (first time)
  for (const h of hist) if (h.product_id === a.trigger.product_id && h.how === a.trigger.how) {
    const at = h.at.slice(0, 10)
    if (!starts.has(h.email) || at < starts.get(h.email)!) starts.set(h.email, at)
  }
  const boughtNext = new Set(hist.filter(h => a.next_product_id && h.product_id === a.next_product_id && h.how === 'bought').map(h => h.email))
  const emails = new Map(getSequence().emails.map(e => [e.key as string, e]))
  return a.steps.map(st => {
    const e = emails.get(st.email_key)
    const blockers = [e?.status === 'approved' ? '' : 'The email isn’t written and approved yet.', a.live ? '' : 'Switched off.'].filter(Boolean)
    const send: Decision[] = [], skip: Decision[] = []
    let first: string | null = null
    for (const [email, at] of starts) {
      const p = people.get(email)
      const on = addDays(at, st.day_offset ?? 0)
      if (on < today || on > week_end) continue
      if (!first || on < first) first = on
      const no = (reason: string) => skip.push({ email, name: p?.name ?? '', send: false, reason })
      if (!p) no('Not in People.')
      else if (p.unsubscribed) no(EXCLUDE_TEXT.unsubscribed)
      else if (p.bounced) no(EXCLUDE_TEXT.bounced)
      else if (!(p.lists ?? []).includes(a.branch)) no(EXCLUDE_TEXT.not_on_list)
      else if (boughtNext.has(email)) no(EXCLUDE_TEXT.bought_next)
      else send.push({ email, name: p.name, send: true, reason: `Day ${st.day_offset ?? 0} on ${on}` })
    }
    return { email_key: st.email_key, title: e?.title ?? st.email_key, send_on: first, due: false, this_week: true, blockers, send, skip }
  })
}

export function listAutomations(today = todayCT()): AutomationView[] {
  const seq = getSequence()
  return allAutomations().map(a => {
    const { live, note } = liveOf(a)
    const steps: StepView[] = a.steps.map(s => {
      const e = seq.emails.find(x => x.key === s.email_key)
      return { email_key: s.email_key, title: titleOf(s.email_key), when: whenText(s), status: e ? (STATUS_TEXT[e.status] ?? e.status) : 'not written yet' }
    })
    const trigger = a.trigger.how === 'joined_list'
      ? `Someone joins the ${a.trigger.branch === 'wfh' ? 'AI Mom podcast (WFH)' : 'Joyful Media'} list`
      : `Someone ${TRIGGER_TEXT[a.trigger.how]} ${productName(a.trigger.product_id)}`
    let in_now = 0, in_now_note = '', next: AutomationView['next'] = null
    const dry = automationDryRun(a.id, { today })
    if (!('error' in dry)) {
      if (a.built_in === 'welcome') {
        in_now_note = 'Sends only at signup'
      } else {
        const ahead = dry.steps.filter(s => s.send_on && s.send_on >= today).sort((x, y) => x.send_on!.localeCompare(y.send_on!))
        in_now = new Set(ahead.flatMap(s => s.send.map(d => d.email))).size
        in_now_note = dry.about
        if (ahead[0]) next = { title: ahead[0].title, date: ahead[0].send_on, count: ahead[0].send.length }
      }
    }
    return {
      id: a.id, name: a.name, branch: a.branch, built_in: a.built_in, trigger, steps,
      excludes: a.excludes.map(x => EXCLUDE_TEXT[x]), live, switch_note: note, in_now, in_now_note, next,
    }
  })
}
