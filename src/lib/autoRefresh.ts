'use client'
// Phase 8 · fix list #1: ONE place makes every save refresh RISE.
// After any successful POST/PUT/PATCH/DELETE to our own /api/*, fire 'rise-data-changed'
// so every open panel (useDataChanged) reloads. Chat sync, uploads, transcription and other
// high-frequency or media-only calls are skipped so panels don't churn.
const SKIP = ['/api/chat-state', '/api/transcribe', '/api/upload', '/api/usage', '/api/elevenlabs', '/api/mem0', '/api/heygen', '/api/higgsfield', '/api/quick-caption/check']

let installed = false
let timer: ReturnType<typeof setTimeout> | null = null

function announce() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; window.dispatchEvent(new CustomEvent('rise-data-changed', { detail: { type: 'auto' } })) }, 150)
}

function apiPath(input: RequestInfo | URL): string | null {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const u = new URL(raw, window.location.origin)
    return u.origin === window.location.origin && u.pathname.startsWith('/api/') ? u.pathname : null
  } catch { return null }
}

export function installAutoRefresh() {
  if (installed || typeof window === 'undefined') return
  installed = true
  const orig = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await orig(input, init)
    try {
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      const path = method !== 'GET' && method !== 'HEAD' ? apiPath(input) : null
      if (path && res.ok && !SKIP.some(s => path.startsWith(s))) announce()
    } catch { /* never break a fetch */ }
    return res
  }
}
