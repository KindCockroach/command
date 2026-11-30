// Open one card in Content Day: the caller (the calendar) leaves the card id here, then navigates.
// Content Day reads it on mount, or hears the event if it's already open.
export const OPEN_CARD_KEY = 'rise-contentday-open'
export const OPEN_CARD_EVENT = 'rise:contentday-open'
export function openInContentDay(contentId: number) {
  try { sessionStorage.setItem(OPEN_CARD_KEY, String(contentId)) } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent(OPEN_CARD_EVENT, { detail: { id: contentId } }))
  window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view: 'contentday' } }))
}

// Open one card inside its account (Accounts tab): the account opens with the search set to the
// card's number, so that card is the only one showing and she can move it, edit it or approve it.
export const OPEN_IN_ACCOUNT_EVENT = 'rise:account-open'
export function openInAccount(contentId: number, accountId: string) {
  try { localStorage.setItem('station-flip-account', accountId); localStorage.setItem('station-flip-search', `#${contentId}`) } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent(OPEN_IN_ACCOUNT_EVENT, { detail: { id: contentId, account: accountId } }))
  window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view: 'accounts' } }))
}
