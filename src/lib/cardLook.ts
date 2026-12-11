// 12-11: a card, said simply: the hook, the caption, the suggested visual. Approve reads every post
// through here, and Ed's changes write back to the SAME card fields, so Accounts, the calendar and
// Content Day always show what she approved. Reads only the card: safe on client and server.
import type { ContentPiece } from './db'
import { makeFormat, whatToFilm } from './cardFormat'
import { suggestShots } from './brollKit'

export type LookKey = 'hook' | 'say' | 'caption' | 'visual' | 'slides' | 'script' | 'article'
export type CardLook = Record<LookKey, string>
export const LOOK_LABEL: Record<LookKey, string> = {
  hook: 'Hook', say: 'Say first', caption: 'Caption', visual: 'Suggested visual', slides: 'Slides', script: 'Script', article: 'Article',
}

const t = (s?: string | null) => (s ?? '').trim()
const firstLine = (s: string) => t(s.split('\n').map(l => l.trim()).find(l => l && !/^(slide\s*\d+|\d+)\s*[:.)\-–—]?$/i.test(l)) ?? '').replace(/^slide\s*\d+\s*[:.)\-–—]\s*/i, '')

type VisualFrom = 'film' | 'image' | 'direction' | 'frame' | 'derived'
function visualOf(c: ContentPiece): { text: string; from: VisualFrom } {
  const film = whatToFilm(c), still = c.type === 'image' || c.type === 'carousel'
  if (still && t(c.image_prompt)) return { text: t(c.image_prompt), from: 'image' }
  if (film) return { text: film, from: 'film' }
  if (t(c.direction)) return { text: t(c.direction), from: 'direction' }
  if (t(c.image_prompt)) return { text: t(c.image_prompt), from: 'image' }
  if (t(c.frame_plan)) return { text: t(c.frame_plan).slice(0, 600), from: 'frame' }
  const f = makeFormat(c)
  if (f === 'broll') return { text: suggestShots(`${c.onscreen_text ?? ''} ${c.description ?? ''} ${c.title}`).map(s => `${s.name}. ${s.how}`).join('\n'), from: 'derived' }
  if (f === 'role_play') return { text: `Role play${c.characters?.length ? `: you as ${c.characters.join(' and ')}` : ''}.`, from: 'derived' }
  if (f === 'talking_head') return { text: 'You, talking to the camera.', from: 'derived' }
  return { text: '', from: 'derived' }
}

export function cardLook(c: ContentPiece): CardLook {
  const onscreen = t(c.onscreen_text), many = c.type === 'carousel' && onscreen.includes('\n')
  const hook = many ? firstLine(onscreen) : onscreen || t(c.quote?.text) || t(c.hook) || t(c.long_draft?.title) || firstLine(c.script ?? '')
  return {
    hook,
    say: t(c.hook) !== hook ? t(c.hook) : '',
    caption: t(c.description),
    visual: visualOf(c).text,
    slides: many ? onscreen : '',
    script: t(c.script),
    article: c.long_draft ? [t(c.long_draft.title), t(c.long_draft.subtitle), t(c.long_draft.body)].filter(Boolean).join('\n\n') : '',
  }
}

/** Save a new visual where this card's visual already lives, so no screen keeps showing the old one. */
export function visualPatch(c: ContentPiece, text: string): Partial<ContentPiece> {
  const from = visualOf(c).from
  if (from === 'image' || (from === 'derived' && (c.type === 'image' || c.type === 'carousel'))) return { image_prompt: text }
  if (from === 'direction') return { direction: text }
  const line = `What to film: ${text.replace(/\s*\n+\s*/g, ' ')}`
  const notes = c.notes ?? ''
  return { notes: /What to film:[^\n]*/.test(notes) ? notes.replace(/What to film:[^\n]*/, () => line) : `${notes.trim()}\n${line}`.trim() }
}
