// Dec 9: a script holds ONLY the words she says. Director lines ("Visual:", "Text Overlay:",
// "Notes:" lists, [bracketed] or (parenthetical) cues) get pulled into the card's `direction`.
// Used on every save (lib/db.ts) and once on old cards when she opens them.

const LABEL = /^\s*(?:\*\*)?(visual|alt(?:ernate)? visual|visuals?|text overlay|overlay|on[- ]?screen(?: text)?|notes?|director(?:'s)? notes?|camera|shot|b[- ]?roll|scene|setup|set up|cut to|transition|audio|sound|music|cue|action|direction|edit|format|cta|caption|hook type|beat|emotion|tip)(?:\*\*)?\s*[:\-–—]/i
const BRACKETED = /^\s*[\[(].*[\])]\s*$/
const BULLET = /^\s*(?:[•●▪*\-–]|\d+[.)])\s+/

export function splitScript(script: string): { spoken: string; direction: string } {
  const lines = (script ?? '').split('\n')
  const spoken: string[] = [], direction: string[] = []
  let inNotes = false
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) { if (inNotes) { inNotes = false } ; spoken.push(''); continue }
    if (LABEL.test(line)) {
      direction.push(line.trim())
      // A label with nothing after it ("Notes:") opens a block of bullets below it.
      inNotes = /[:\-–—]\s*$/.test(line.trim())
      continue
    }
    if (inNotes && (BULLET.test(line) || /^\s{2,}/.test(raw))) { direction.push(line.trim()); continue }
    inNotes = false
    if (BRACKETED.test(line)) { direction.push(line.trim()); continue }
    // Spoken line: drop the quote marks a writer wrapped it in.
    spoken.push(line.trim().replace(/^["“](.*)["”]$/, '$1'))
  }
  const tidy = (a: string[]) => a.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return { spoken: tidy(spoken), direction: direction.join('\n').trim() }
}

/** True when the script has director lines mixed in. */
export const scriptHasDirection = (script?: string) => !!script && splitScript(script).direction.length > 0
