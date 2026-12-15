'use client'
import { useEffect, useState } from 'react'
import { Zap, X } from 'lucide-react'
import QuickCapture from './QuickCapture'

// The floating bubble (12-11): Quick Capture from any tab. It is not an agent chat; those live in Agents › Talk.
// (Phase 7 it opened Her / Man / Cap.)
// The old bubble (StationChat, the retired Strategist and characters) is kept in code; its
// saved conversations stay in Notes.
export default function FloatingChat({ hidden }: { hidden?: boolean }) {
  const [open, setOpen] = useState(false)
  // Any link inside the chat that goes somewhere ("18 things need you →", a card number) closes the
  // bubble, or it stays on top of the page it opened and the tap looks like it did nothing (Dec 4).
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('station:navigate', close)
    return () => window.removeEventListener('station:navigate', close)
  }, [open])
  if (hidden && !open) return null
  return (
    <>
      {open && (
        <div role="dialog" aria-label="Quick Capture" className="floating-chat-panel" style={{ position: 'fixed', right: 16, bottom: 84, zIndex: 60, width: 'min(460px, calc(100vw - 32px))', maxHeight: 'calc(100vh - 120px)', overflowY: 'auto', background: 'var(--bg)', borderRadius: 20, padding: 14, boxShadow: '0 24px 60px rgba(20,16,47,0.35), 0 0 30px var(--purple-glow)' }}>
          <QuickCapture compact />
        </div>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} aria-label={open ? 'Close Quick Capture' : 'Quick Capture'} title="Quick Capture"
        className="rp-pill rp-primary floating-chat-btn" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 61, width: 56, height: 56, padding: 0, borderRadius: 999 }}>
        {open ? <X size={22} /> : <Zap size={22} />}
      </button>
    </>
  )
}
