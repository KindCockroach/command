'use client'
import { useState, useEffect } from 'react'
import { Settings2, X, ChevronUp, ChevronDown, Check } from 'lucide-react'
import DailyCommand from './DailyCommand'
import ApprovalsPanel from './ApprovalsPanel'
import CommanderOrders from './CommanderOrders'
import CommandQueue from './CommandQueue'
import GoalsPace from './GoalsPace'
import ResearchBrief from './ResearchBrief'
import GoalsPanel from './GoalsPanel'
import TasksPanel from './TasksPanel'
import NotesPanel from './NotesPanel'
import ProjectsPanel from './ProjectsPanel'
import AuditPanel from './AuditPanel'
import UniversalCapture from './UniversalCapture'
import MediaLibrary from './MediaLibrary'
import PodcastEngine from './PodcastEngine'
import StoryStudio from './StoryStudio'
import ActivityFeed from './ActivityFeed'
import ShipThisNext from './ShipThisNext'
import GuestNotices from './GuestNotices'

// ── The widget registry — every tab available as a homescreen widget ──────────
// DailyCommand stays the anchor widget (quick capture + brief + tasks + fire).
const WIDGETS: { id: string; label: string; emoji: string; render: () => React.ReactNode }[] = [
  { id: 'ideas',      label: 'Agent Ideas',     emoji: '💡', render: () => <ApprovalsPanel board="ideas" /> },
  { id: 'approvals',  label: 'Approvals',       emoji: '👍', render: () => <ApprovalsPanel board="approvals" /> },
  { id: 'health',     label: 'Health Check',    emoji: '🩺', render: () => <ApprovalsPanel board="health" /> },
  { id: 'yourmove',   label: 'Your Move',       emoji: '⚡', render: () => <CommanderOrders /> },
  { id: 'shipnext',   label: 'Ship This Next',  emoji: '🚀', render: () => <ShipThisNext /> },
  { id: 'activity',   label: 'Activity',        emoji: '🫀', render: () => <ActivityFeed /> },
  { id: 'queue',      label: 'Work Queue',      emoji: '✅', render: () => <CommandQueue /> },
  { id: 'research',   label: 'Research Brief',  emoji: '🔬', render: () => <ResearchBrief /> },
  { id: 'goalspace',  label: 'Goals & Pace',    emoji: '🎯', render: () => <GoalsPace /> },
  { id: 'command',    label: 'Daily Command',   emoji: '⚡', render: () => <DailyCommand /> },
  { id: 'goals',      label: 'Goals',           emoji: '🎯', render: () => <GoalsPanel /> },
  { id: 'tasks',      label: 'Tasks',           emoji: '✅', render: () => <TasksPanel /> },
  { id: 'projects',   label: 'Projects',        emoji: '📁', render: () => <ProjectsPanel /> },
  { id: 'notes',      label: 'Notes',           emoji: '📓', render: () => <NotesPanel /> },
  { id: 'trends',     label: 'Trends',          emoji: '📡', render: () => <AuditPanel /> },
  { id: 'capture',    label: 'Universal Capture', emoji: '✨', render: () => <UniversalCapture /> },
  { id: 'media',      label: 'Media Library',   emoji: '🎬', render: () => <MediaLibrary /> },
  { id: 'podcast',    label: 'Podcast Engine',  emoji: '🎙️', render: () => <PodcastEngine /> },
  { id: 'story',      label: 'Script Studio',    emoji: '✍️', render: () => <StoryStudio /> },
]

const STORAGE_KEY = 'rise-home-widgets-v1'
const DEFAULT_LAYOUT = ['ideas', 'approvals', 'health', 'yourmove', 'shipnext', 'research', 'goalspace', 'queue']   // Agent Ideas → Approvals → Health → Your Move → Ship This Next → Briefing → Goals → (Work Queue tucked last)

// The customizable homescreen: pick which widgets show and in what order,
// so Daily Command bends to the current focus (launch mode, research season…).
export default function HomeScreen() {
  const [layout, setLayout] = useState<string[]>(DEFAULT_LAYOUT)
  const [editing, setEditing] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length) {
          let ids = parsed.filter((id: string) => WIDGETS.some(w => w.id === id))
          // one-time v2: the new home — Daily Briefing, Goals & Pace —
          // and retire the old Daily Command widget (on-fire) she no longer wants.
          if (!localStorage.getItem('rise-home-v2')) {
            const want = ['research', 'goalspace']
            const extras = ids.filter(id => id !== 'command' && !want.includes(id))
            ids = [...want, ...extras]
            localStorage.setItem('rise-home-v2', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          // v3: Content tab merged into Daily Command — pin the Work Queue on top.
          if (!localStorage.getItem('rise-home-v3')) {
            ids = ['queue', ...ids.filter(id => id !== 'queue')]
            localStorage.setItem('rise-home-v3', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          // v4: the Commander's "Your Move" briefing pins to the very top.
          if (!localStorage.getItem('rise-home-v4')) {
            ids = ['yourmove', ...ids.filter(id => id !== 'yourmove')]
            localStorage.setItem('rise-home-v4', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          // v5: the Activity feed (the spine) slots in just under Your Move.
          if (!localStorage.getItem('rise-home-v5')) {
            const without = ids.filter(id => id !== 'activity')
            const at = without.indexOf('yourmove')
            ids = at >= 0 ? [...without.slice(0, at + 1), 'activity', ...without.slice(at + 1)] : ['activity', ...without]
            localStorage.setItem('rise-home-v5', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          // v6: Ship This Next (the priority engine) slots in right under Your Move.
          if (!localStorage.getItem('rise-home-v6')) {
            const without = ids.filter(id => id !== 'shipnext')
            const at = without.indexOf('yourmove')
            ids = at >= 0 ? [...without.slice(0, at + 1), 'shipnext', ...without.slice(at + 1)] : ['shipnext', ...without]
            localStorage.setItem('rise-home-v6', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          // v7: tuck the Work Queue (the content-card pile) to the BOTTOM. The calm
          // Lines feed greets her now; the pile should never be the first thing she
          // sees. She can drag it back up anytime — this just stops the overwhelm.
          if (!localStorage.getItem('rise-home-v7')) {
            if (ids.includes('queue')) ids = [...ids.filter(id => id !== 'queue'), 'queue']
            localStorage.setItem('rise-home-v7', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          // 12-11: the Her (v8) and Commander widgets are gone; those chats live in Agents › Talk. Saved layouts
          // drop it on their own, because ids not in WIDGETS are filtered out above.
          // v9 (12-11, her words): agent ideas on top, then approvals, then the health check; Activity
          // comes off the board (it has its own tab). She can still add it back in Edit home.
          if (!localStorage.getItem('rise-home-v9')) {
            const top = ['ideas', 'approvals', 'health']
            ids = [...top, ...ids.filter(id => !top.includes(id) && id !== 'activity')]
            localStorage.setItem('rise-home-v9', '1')
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
          }
          setLayout(ids)
        }
      } else {
        // Nothing saved yet = already on the newest default, so the one-time moves above must not
        // run later and undo her first edit.
        for (let v = 2; v <= 9; v++) localStorage.setItem(`rise-home-v${v}`, '1')
      }
    } catch { /* fall back to default */ }
    setLoaded(true)
  }, [])

  const persist = (next: string[]) => {
    setLayout(next)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* non-fatal */ }
  }

  const toggle = (id: string) =>
    persist(layout.includes(id) ? layout.filter(x => x !== id) : [...layout, id])

  const move = (id: string, dir: -1 | 1) => {
    const i = layout.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= layout.length) return
    const next = [...layout]
    ;[next[i], next[j]] = [next[j], next[i]]
    persist(next)
  }

  if (!loaded) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Pinned north-star reminder */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 18px', borderRadius: '14px', background: 'linear-gradient(135deg, var(--purple), #d61f78)', color: '#fff', boxShadow: '0 8px 24px rgba(90,79,207,0.28)' }}>
        <span style={{ fontSize: '22px' }}>📣</span>
        <div>
          <p style={{ fontSize: '15px', fontWeight: 900, letterSpacing: '-0.01em', lineHeight: 1.2 }}>Marketing Beats Building</p>
          <p style={{ fontSize: '12px', opacity: 0.9, marginTop: '2px' }}>Marketing is the only activity that makes money. Everything else is infrastructure. Ship the post.</p>
        </div>
      </div>

      {/* New podcast bookings + upcoming recordings */}
      <GuestNotices />

      {/* Edit-home control */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={() => setEditing(e => !e)}
          style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: editing ? 'var(--purple)' : 'var(--surface)', color: editing ? '#fff' : 'var(--text-subtle)', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}>
          {editing ? <><Check size={12} /> Done</> : <><Settings2 size={12} /> Edit home</>}
        </button>
      </div>

      {/* Widget picker — only in edit mode */}
      {editing && (
        <div style={{ background: 'var(--surface)', border: '1px dashed var(--purple)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <p style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>Build your homescreen — toggle widgets on, reorder with the arrows</p>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {WIDGETS.map(w => {
              const on = layout.includes(w.id)
              return (
                <button key={w.id} onClick={() => toggle(w.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '20px', border: `1px solid ${on ? 'var(--purple)' : 'var(--border)'}`, background: on ? 'var(--purple-light)' : 'var(--surface-raised)', color: on ? 'var(--purple)' : 'var(--text-subtle)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                  {w.emoji} {w.label} {on && <Check size={11} />}
                </button>
              )
            })}
          </div>
          <p style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>Layout saves on this device. Every tab stays reachable from the top nav regardless of what&apos;s here.</p>
        </div>
      )}

      {/* The widgets, in her order */}
      {layout.map(id => {
        const w = WIDGETS.find(x => x.id === id)
        if (!w) return null
        return (
          <div key={id} className="rise-float" style={{ position: 'relative', borderRadius: '16px' }}>
            {editing && (
              <div style={{ position: 'absolute', top: '-10px', right: '10px', zIndex: 5, display: 'flex', gap: '4px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '8px', padding: '3px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', padding: '2px 6px' }}>{w.emoji} {w.label}</span>
                <button onClick={() => move(id, -1)} title="Move up" style={{ border: 'none', background: 'var(--surface-raised)', borderRadius: '5px', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px 5px' }}><ChevronUp size={12} /></button>
                <button onClick={() => move(id, 1)} title="Move down" style={{ border: 'none', background: 'var(--surface-raised)', borderRadius: '5px', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px 5px' }}><ChevronDown size={12} /></button>
                <button onClick={() => toggle(id)} title="Remove from home" style={{ border: 'none', background: 'var(--surface-raised)', borderRadius: '5px', cursor: 'pointer', color: '#E05252', padding: '2px 5px' }}><X size={12} /></button>
              </div>
            )}
            {w.render()}
          </div>
        )
      })}

      {layout.length === 0 && (
        <p style={{ textAlign: 'center', padding: '40px', fontSize: '13px', color: 'var(--text-subtle)' }}>Homescreen is empty — hit &quot;Edit home&quot; and pick your widgets.</p>
      )}
    </div>
  )
}
