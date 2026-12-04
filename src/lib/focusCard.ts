// Dec 4: the card Mandi has open right now (Content Day's current card, an open card in an account),
// so Cap in the chat bubble knows what "this one" is while she works. Client-only; this tab only.
const KEY = 'rise-focus-card'
export type FocusCard = { id: number; where: string; at: number }
export function setFocusCard(id: number | null | undefined, where: string) {
  try { if (id) sessionStorage.setItem(KEY, JSON.stringify({ id, where, at: Date.now() })) } catch { /* ok */ }
}
/** The card she has open, if she touched it in the last 30 minutes. */
export function getFocusCard(): FocusCard | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null') as FocusCard | null
    return v && v.id && Date.now() - v.at < 30 * 60 * 1000 ? v : null
  } catch { return null }
}
