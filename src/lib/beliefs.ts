// Beliefs: what a skit is ABOUT (Create › Script). Shared by the Script tab and /api/scripts.
// No server-only imports here: the page uses these helpers to sort and catch duplicates as she types.
//
// THE BELIEF NAMING SOP (Dec 8)
//  1. Say it, don't label it. A belief is a sentence you'd say out loud: "Rest is not a reward", not "Rest".
//  2. 3–8 words, present tense, sentence case, no period, no "I believe".
//  3. Name the truth the skit lands on, not the lie it pokes at: "Your gut was right", not "Ignoring your gut".
//  4. One belief = one argument. If a new skit could live under an old name, it IS the old belief. Use the old one.
//  5. Shelves are fixed (six + Other). You never make a shelf. RISE picks one; you can move it.
//  6. New skit, same belief: keep the belief and turn ONE dial: who's in it, where it happens, or what's at stake.

export type Shelf = 'intuition' | 'inner_child' | 'belonging' | 'motherhood' | 'money_work' | 'rest_peace' | 'other'

export const SHELVES: { id: Shelf; label: string; emoji: string; what: string; words: string[] }[] = [
  { id: 'intuition', label: 'Intuition', emoji: '🔮', what: 'Trusting yourself, the knowing, your gut',
    words: ['gut', 'intuition', 'know', 'knowing', 'trust', 'instinct', 'sign', 'feel', 'feeling', 'decide', 'decision', 'answer', 'listen', 'voice', 'wisdom'] },
  { id: 'inner_child', label: 'Inner child', emoji: '🧸', what: 'Reparenting, old wounds, little you',
    words: ['child', 'little', 'kid', 'reparent', 'wound', 'younger', 'safe', 'play', 'parent', 'childhood', 'never', 'leave', 'cry'] },
  { id: 'belonging', label: 'Belonging', emoji: '🫂', what: 'Friends, family, boundaries, being the odd one out',
    words: ['friend', 'friends', 'girlfriend', 'belong', 'alone', 'lonely', 'boundary', 'boundaries', 'family', 'mom', 'sister', 'people', 'fit', 'odd', 'invite', 'group', 'bitter', 'husband', 'marriage'] },
  { id: 'motherhood', label: 'Motherhood', emoji: '🏡', what: 'Kids, home, structure, the mental load',
    words: ['kids', 'kid', 'mother', 'motherhood', 'mom', 'school', 'homeschool', 'unschool', 'house', 'home', 'laundry', 'chores', 'structure', 'routine', 'toddler', 'teen', 'bedtime', 'load'] },
  { id: 'money_work', label: 'Money & work', emoji: '💸', what: 'AI, business, ambition, your worth',
    words: ['money', 'ai', 'business', 'work', 'job', 'income', 'price', 'worth', 'paid', 'charge', 'client', 'boss', 'career', 'hustle', 'sell', 'launch', 'content', 'post'] },
  { id: 'rest_peace', label: 'Rest & peace', emoji: '🌙', what: 'Slowing down, your nervous system, joy',
    words: ['rest', 'peace', 'calm', 'slow', 'breathe', 'nap', 'tired', 'busy', 'joy', 'vacation', 'enough', 'still', 'quiet', 'burnout', 'nervous'] },
  { id: 'other', label: 'Other', emoji: '📦', what: 'RISE will suggest a better shelf later', words: [] },
]
export const shelfOf = (id?: string | null) => SHELVES.find(s => s.id === id) ?? SHELVES[SHELVES.length - 1]

const STOP = new Set(['a', 'an', 'the', 'is', 'are', 'was', 'be', 'to', 'of', 'and', 'or', 'not', 'no', 'your', 'you', 'my', 'i', 'it', 'its', 'in', 'on', 'for', 'at', 'with', 'that', 'this', 'just', 'than', 'about', 'dont', 'isnt', 'arent', 'do', 'does'])
const stem = (w: string) => w.replace(/(ings|ing|ies|es|ed|ly|s)$/, '') || w
export function beliefWords(name: string): string[] {
  return name.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).map(stem)
}

// SOP rule 2: tidy what she typed into a belief name (sentence case, no trailing period, no "I believe").
export function tidyBelief(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim().replace(/^(i believe( that)?|belief:|topic:)\s*/i, '').replace(/[.。!]+$/, '').trim()
  if (s) s = s[0].toUpperCase() + s.slice(1)
  return s.slice(0, 90)
}

// How alike two belief names are, 0..1 (word overlap on the meaningful words).
export function beliefLikeness(a: string, b: string): number {
  const A = new Set(beliefWords(a)), B = new Set(beliefWords(b))
  if (!A.size || !B.size) return 0
  let both = 0
  A.forEach(w => { if (B.has(w)) both++ })
  return both / Math.min(A.size, B.size) * (both / Math.max(A.size, B.size)) ** 0.25
}

// SOP rule 4: the existing belief this one probably duplicates (or null).
export function findTwin<T extends { name: string }>(typed: string, beliefs: T[]): T | null {
  const t = tidyBelief(typed)
  if (beliefWords(t).length === 0) return null
  let best: T | null = null, score = 0
  for (const b of beliefs) {
    if (b.name.toLowerCase() === t.toLowerCase()) return null   // exact: it IS that one, not a twin
    const s = beliefLikeness(t, b.name)
    if (s > score) { score = s; best = b }
  }
  return score >= 0.6 ? best : null
}

// SOP rule 5: RISE picks the shelf from the belief (and the script, if there is one).
export function guessShelf(belief: string, script = ''): Shelf {
  const words = new Set([...beliefWords(belief), ...beliefWords(script.slice(0, 600))])
  let best: Shelf = 'other', top = 0
  for (const s of SHELVES) {
    const hits = s.words.filter(w => words.has(stem(w))).length
    if (hits > top) { top = hits; best = s.id }
  }
  return best
}

// SOP rule 6: the three dials for a new skit on an old belief.
export const DIALS = [
  { key: 'who', label: 'Who’s in it', hint: 'Same belief, different characters (your mom instead of your inner child).' },
  { key: 'where', label: 'Where it happens', hint: 'Same belief, new place (school pickup, the group chat, Target).' },
  { key: 'stakes', label: 'What’s at stake', hint: 'Same belief, bigger or smaller stakes (a text vs. a holiday).' },
] as const
