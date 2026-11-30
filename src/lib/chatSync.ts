// Client side of lib/chatState.ts: read and save chat state shared by all of Mandi's devices.
// Saves are fire-and-forget; reads fall back to "nothing saved" so a chat always opens.
export type SharedKey = 'man:messages' | 'her:thread' | 'home:who'
export type Shared<T> = { value: T | null; updated_at: string | null; ok: boolean }   // ok=false: RISE couldn't be reached

export async function loadShared<T>(key: SharedKey): Promise<Shared<T>> {
  try {
    const r = await fetch(`/api/chat-state?key=${encodeURIComponent(key)}`, { cache: 'no-store' })
    if (!r.ok) return { value: null, updated_at: null, ok: false }
    return { ...(await r.json()), ok: true }
  } catch { return { value: null, updated_at: null, ok: false } }
}

export function saveShared(key: SharedKey, value: unknown): Promise<Shared<unknown> | null> {
  return fetch('/api/chat-state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null)
}

/** Run fn when she comes back to this tab or device (so the other device's changes show up). */
export function onReturn(fn: () => void): () => void {
  const vis = () => { if (document.visibilityState === 'visible') fn() }
  document.addEventListener('visibilitychange', vis)
  window.addEventListener('focus', fn)
  return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', fn) }
}
