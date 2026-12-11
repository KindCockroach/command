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
// Use this (not a bare 'station-flip-account' key) from anywhere: the key is only read when the
// Accounts tab first mounts, and the event reaches it when it's already open in the background.
// contentId null = just the account. Several ids = the account showing only those cards.
export function openInAccount(contentId: number | number[] | null, accountId: string) {
  const search = [contentId ?? []].flat().map(id => `#${id}`).join(' ')
  try {
    localStorage.setItem('station-flip-account', accountId)
    if (search) localStorage.setItem('station-flip-search', search); else localStorage.removeItem('station-flip-search')
  } catch { /* ok */ }
  window.dispatchEvent(new CustomEvent(OPEN_IN_ACCOUNT_EVENT, { detail: { search, account: accountId } }))
  window.dispatchEvent(new CustomEvent('station:navigate', { detail: { view: 'accounts' } }))
}
