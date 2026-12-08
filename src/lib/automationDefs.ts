// Phase 8 · C3a: the automation model.
//
// An automation = a trigger (someone signed up / downloaded / bought / came / registered and
// didn't come, for a product or a list) → a sequence of emails with day offsets → who's left out.
//
// This file holds only the shapes and the built-in automations. It imports nothing that runs, so
// resetSequence.ts can read its own timing from here without a circular import.
//
// The Reset emails are the first automations on this model, not a special case: their steps and
// day offsets live HERE, and resetSequence.ts builds its dry run and its runner from them. What
// they send and to whom is unchanged (proven against the old dry run on a scratch copy).
//
// Every automation ships OFF. The built-in ones keep the switches they already had (Reset emails ›
// Settings), so there is one switch per thing, never two that can disagree.

import type { BranchId, ProductHow, SeqEmailKey } from './db'

export type TriggerHow = ProductHow | 'registered_no_show' | 'joined_list'

export type AutomationTrigger = {
  how: TriggerHow
  product_id?: string | null   // the product the trigger is about (the Reset, the $9, a giveaway…)
  branch?: BranchId | null     // for joined_list: which list
}

export type AutomationStep = {
  email_key: string            // the email this step sends (for the Reset ones: a SeqEmailKey)
  day_offset: number | null    // days after the trigger; null = right away (at signup)
}

// Why someone is left out. Each one is checked the same way every time.
export type ExcludeRule =
  | 'unsubscribed' | 'bounced' | 'luma_said_no' | 'not_on_list' | 'already_got_it'
  | 'came_to_it' | 'not_registered' | 'pass_holder' | 'registered_for_next' | 'bought_next'

export const EXCLUDE_TEXT: Record<ExcludeRule, string> = {
  unsubscribed: 'Unsubscribed',
  bounced: 'An earlier email bounced',
  luma_said_no: 'Luma says no to marketing email',
  not_on_list: 'Not on this branch’s list (no consent)',
  already_got_it: 'Already got that email',
  came_to_it: 'Came to the Reset (the free seat isn’t for her)',
  not_registered: 'Never registered',
  pass_holder: 'Has the pass (where it doesn’t apply to her)',
  registered_for_next: 'Already registered for the next Reset (touch 5)',
  bought_next: 'Already bought the next thing',
}

export const TRIGGER_TEXT: Record<TriggerHow, string> = {
  signed_up: 'signed up for',
  downloaded: 'downloaded',
  registered: 'registered for',
  attended: 'came to',
  bought: 'bought',
  registered_no_show: 'registered for, didn’t come to',
  joined_list: 'joined',
}

export type Automation = {
  id: string
  name: string
  branch: BranchId
  trigger: AutomationTrigger
  steps: AutomationStep[]
  excludes: ExcludeRule[]
  // 'reset' | 'welcome': built in, runs on the Reset email engine and its existing switches.
  // null: one Cap drafts later (C3b), with its own switch, which starts OFF.
  built_in: 'reset' | 'welcome' | null
  live?: boolean
  next_product_id?: string | null   // C3b ladder: buying this stops the automation for her
  created_at?: string
  updated_at?: string
}

const RESET_BASE: ExcludeRule[] = ['unsubscribed', 'bounced', 'luma_said_no', 'not_on_list', 'already_got_it']

// Timing is Cap's call (the Reset is Sunday 8 PM CT; the next one is 14 days later).
export const BUILT_IN_AUTOMATIONS: Automation[] = [
  {
    id: 'reset_after', name: 'After the Reset · six touches', branch: 'joyful_media', built_in: 'reset',
    trigger: { how: 'attended', product_id: 'reset' },
    steps: [
      { email_key: 't1', day_offset: 1 },
      { email_key: 't2', day_offset: 3 },
      { email_key: 't3', day_offset: 5 },
      { email_key: 't4', day_offset: 7 },
      { email_key: 't5', day_offset: 11 },
      { email_key: 't6', day_offset: 12 },
    ],
    excludes: [...RESET_BASE, 'pass_holder', 'registered_for_next'],
  },
  {
    id: 'reset_noshow', name: 'Registered, didn’t come · a free seat', branch: 'joyful_media', built_in: 'reset',
    trigger: { how: 'registered_no_show', product_id: 'reset' },
    steps: [{ email_key: 'noshow', day_offset: 1 }],
    excludes: [...RESET_BASE, 'came_to_it', 'not_registered', 'pass_holder'],
  },
  {
    id: 'welcome_joyful_media', name: 'Welcome · Joyful Media list', branch: 'joyful_media', built_in: 'welcome',
    trigger: { how: 'joined_list', branch: 'joyful_media' },
    steps: [{ email_key: 'welcome_joyful_media', day_offset: null }],
    excludes: ['unsubscribed', 'bounced', 'already_got_it'],
  },
  {
    id: 'welcome_wfh', name: 'Welcome · AI Mom podcast list (WFH)', branch: 'wfh', built_in: 'welcome',
    trigger: { how: 'joined_list', branch: 'wfh' },
    steps: [{ email_key: 'welcome_wfh', day_offset: null }],
    excludes: ['unsubscribed', 'bounced', 'already_got_it'],
  },
]

// The Reset steps, from the automations above: what resetSequence.ts runs.
export function resetSteps(): { key: SeqEmailKey; day_offset: number; automation_id: string }[] {
  return BUILT_IN_AUTOMATIONS.filter(a => a.built_in === 'reset')
    .flatMap(a => a.steps.map(s => ({ key: s.email_key as SeqEmailKey, day_offset: s.day_offset ?? 0, automation_id: a.id })))
}

// A step's day offset, by email key (null for welcomes and anything not on a built-in automation).
export function builtInOffset(key: string): number | null {
  for (const a of BUILT_IN_AUTOMATIONS) for (const s of a.steps) if (s.email_key === key) return s.day_offset
  return null
}
