'use client'
// Dec 4: swipe a card's rectangle left to show its actions on the right (Decline, Rewrite…).
// Works with a finger and with a mouse drag. A vertical move scrolls the page as usual; a tap
// after a swipe never opens the card by accident. Swipe back (or tap the card) to close.
import { useRef, useState, type ReactNode } from 'react'

export type SwipeAction = { label: string; bg: string; onClick: () => void; disabled?: boolean }

const BTN = 92

export default function SwipeRow({ actions, children, radius = 12 }: { actions: SwipeAction[]; children: ReactNode; radius?: number }) {
  const W = actions.length * BTN
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const st = useRef<{ x0: number; y0: number; base: number; lock: 'h' | 'v' | null; id: number } | null>(null)
  const moved = useRef(false)

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const t = e.target as HTMLElement
    if (t.closest('input, textarea, select, a, [data-noswipe]')) return
    st.current = { x0: e.clientX, y0: e.clientY, base: x, lock: null, id: e.pointerId }
    moved.current = false
  }
  const move = (e: React.PointerEvent) => {
    const s = st.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0
    if (!s.lock) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { s.lock = 'h'; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDragging(true) }
      else if (Math.abs(dy) > 8) { s.lock = 'v'; st.current = null; return }
      else return
    }
    moved.current = true
    setX(Math.max(-W - 24, Math.min(0, s.base + dx)))
  }
  const up = () => {
    const s = st.current
    st.current = null
    setDragging(false)
    if (s?.lock === 'h') setX(v => (v < -W / 2 ? -W : 0))
  }

  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: radius }}>
      {/* The actions sit under the card, on the right. */}
      <div aria-hidden={x === 0} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, display: 'flex' }}>
        {actions.map(a => (
          <button key={a.label} type="button" tabIndex={x === 0 ? -1 : 0} disabled={a.disabled}
            onClick={() => { setX(0); a.onClick() }}
            style={{ width: BTN, border: 0, background: a.bg, color: '#fff', fontWeight: 800, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', opacity: a.disabled ? 0.6 : 1 }}>
            {a.label}
          </button>
        ))}
      </div>
      <div
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={e => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false } else if (x !== 0) { e.preventDefault(); e.stopPropagation(); setX(0) } }}
        style={{ position: 'relative', transform: `translateX(${x}px)`, transition: dragging ? 'none' : 'transform .2s ease', touchAction: 'pan-y', userSelect: dragging ? 'none' : undefined, background: 'var(--surface)', borderRadius: radius }}>
        {children}
      </div>
    </div>
  )
}
