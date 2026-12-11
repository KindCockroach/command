// "Your move" links — every move on the board jumps to the place it's about.
// The Commander picks destinations from this fixed list (so links never 404), and the
// card also reads the move's own words as a backup, so older briefs get links too.

export type MoveLink = { to: string; account?: string }

// key → the station view it opens + the chip label
export const MOVE_DESTINATIONS: Record<string, { view: string; label: string }> = {
  approve:    { view: 'approve',    label: 'Approve' },
  accounts:   { view: 'accounts',   label: 'Accounts' },
  contentday: { view: 'contentday', label: 'Content Day' },
  podcast:    { view: 'podcast',    label: 'Podcast' },
  story:      { view: 'story',      label: 'Story' },
  script:     { view: 'script',     label: 'Script' },
  calendar:   { view: 'plan',       label: 'Calendar' },
  goals:      { view: 'goals',      label: 'Goals' },
  winners:    { view: 'winners',    label: 'Winners' },
  trends:     { view: 'trends',     label: 'Trends' },
  campaigns:  { view: 'campaigns',  label: 'Campaigns' },
  people:     { view: 'people',     label: 'People' },
  notes:      { view: 'notes',      label: 'Notes' },
  media:      { view: 'media',      label: 'Media' },
  research:   { view: 'research',   label: 'Research' },
  activity:   { view: 'activity',   label: 'Activity' },
  health:     { view: 'activity',   label: 'Health' },   // Health lives inside Agents › Activity
  agents:     { view: 'agents/roster', label: 'Agents' },
  sites:      { view: 'sites',      label: 'Sites' },
  audience:   { view: 'audience',   label: 'Audience' },
  projects:   { view: 'projects',   label: 'Projects' },
  pitch:      { view: 'pitch',      label: 'Pitch' },
  chat:       { view: 'command',    label: 'Agents › Talk' },
  capture:    { view: 'home/chat',  label: 'Quick Capture' },
}

export const MOVE_DESTINATION_KEYS = Object.keys(MOVE_DESTINATIONS)

// Words in a move → where it lives. Order = priority when a move mentions several.
const RULES: [RegExp, string][] = [
  [/\bapprov/i, 'approve'],
  [/content day|\bfilm|\bshoot|\brecord (a |the |your )?(reel|video|clip)|\btrial reel/i, 'contentday'],
  [/podcast|\bepisode|\bguest/i, 'podcast'],
  [/\bscript|\bskits?\b|\bhooks?\b/i, 'script'],
  [/\bstory\b|substack|medium\b|\bessay|\bwrite\b|\bwriting/i, 'story'],
  [/calendar|\bschedul/i, 'calendar'],
  [/campaign|\bemail|sequence|newsletter|automation|resend/i, 'campaigns'],
  [/\bpeople\b|\bcontacts?\b|\bluma\b|attendee|\bcrm\b|\bguest list|import/i, 'people'],
  [/\bhealth\b|\bspend|\busage\b|\bcost|budget|\bcap at\b|\bbounce/i, 'health'],
  [/\bactivity\b/i, 'activity'],
  [/\bgoals?\b|\bpace\b/i, 'goals'],
  [/winner|insights?\b|what'?s working/i, 'winners'],
  [/\btrend/i, 'trends'],
  [/\bsites?\b|landing|\bpage\b|checkout|stripe|website|\.com\b/i, 'sites'],
  [/\bprojects?\b/i, 'projects'],
  [/\bpitch/i, 'pitch'],
  [/\baudience/i, 'audience'],
  [/\bnotes?\b/i, 'notes'],
  [/\bmedia\b|footage|\bupload|b-?roll/i, 'media'],
  [/\bresearch/i, 'research'],
  [/\bagents?\b|\bskills?\b/i, 'agents'],
  [/\baccounts?\b|\bbio\b|\bhighlight/i, 'accounts'],
]

type Acct = { id: string; handle: string }
const bare = (h: string) => h.replace(/^@/, '').toLowerCase()

// Clean the model's links (known keys, real accounts) and add any the words point to.
export function linksForMove(
  m: { title: string; why: string; where?: string; links?: MoveLink[] },
  accounts: Acct[] = [],
  max = 3,
): MoveLink[] {
  const out: MoveLink[] = []
  const seen = new Set<string>()
  const add = (l: MoveLink) => {
    const k = l.account ? `acct:${l.account}` : l.to
    if (seen.has(k) || out.length >= max) return
    seen.add(k); out.push(l)
  }
  const ids = new Set(accounts.map(a => a.id))
  for (const l of m.links ?? []) {
    if (!l || typeof l.to !== 'string') continue
    if (l.account && ids.has(l.account)) add({ to: 'accounts', account: l.account })
    else if (MOVE_DESTINATIONS[l.to]) add({ to: l.to })
  }
  // Accounts named by handle ("@mandijoybeck") open that account.
  const text = `${m.where ?? ''} ${m.title} ${m.why}`
  for (const h of text.match(/@[a-z0-9_.]+/gi) ?? []) {
    const a = accounts.find(x => bare(x.handle) === bare(h).replace(/\.$/, ''))
    if (a) add({ to: 'accounts', account: a.id })
  }
  // A named account already covers "Accounts" — don't add the generic chip too.
  if (out.some(l => l.account)) seen.add('accounts')
  // "where" is the Commander's own pointer, so it counts first; then title + why.
  for (const src of [m.where ?? '', `${m.title} ${m.why}`]) {
    for (const [re, key] of RULES) if (re.test(src)) add({ to: key })
  }
  return out.filter(l => l.account || l.to !== 'accounts' || !out.some(x => x.account))
}
