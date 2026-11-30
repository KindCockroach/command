'use client'
// Phase 8 · global check: every open panel refreshes when any write fires 'rise-data-changed'.
// Keeps the newest reload in a ref, so the listener is added once and plain (non-memoized) loaders work too.
import { useEffect, useRef } from 'react'

export function useDataChanged(reload: () => unknown) {
  const ref = useRef(reload)
  useEffect(() => { ref.current = reload })
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null
    const on = () => { if (t) clearTimeout(t); t = setTimeout(() => { t = null; ref.current() }, 250) }   // a burst of writes = one reload
    window.addEventListener('rise-data-changed', on)
    return () => { if (t) clearTimeout(t); window.removeEventListener('rise-data-changed', on) }
  }, [])
}
