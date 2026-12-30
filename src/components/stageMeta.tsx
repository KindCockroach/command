import { PenLine, Hand, Clapperboard, PackageCheck, CalendarClock, Check, type LucideIcon } from 'lucide-react'
import type { Stage } from '@/lib/stage'

// Dec 29: one symbol and one color per step, the same on the calendar, the plan card and the legend.
// Every tile color carries a white symbol at 4.5:1 or better, in day and night.
export const STAGE: Record<Stage, { label: string; todo: string; color: string; Icon: LucideIcon }> = {
  write:     { label: 'To write',    todo: 'No words yet. Ed writes it.',            color: '#63668A', Icon: PenLine },
  yes:       { label: 'Needs your yes', todo: 'Written. Waiting on you in Approve.', color: '#C2185B', Icon: Hand },
  film:      { label: 'To film',     todo: 'Approved. Film it or make the visual.',  color: '#B4500B', Icon: Clapperboard },
  ready:     { label: 'Ready',       todo: 'Made. Finish it and schedule it.',       color: '#1F62C4', Icon: PackageCheck },
  scheduled: { label: 'Scheduled',   todo: 'Set to post.',                           color: '#0F7A55', Icon: CalendarClock },
  posted:    { label: 'Posted',      todo: 'Done.',                                  color: '#0F6E4C', Icon: Check },
}
export const STAGE_ORDER: Stage[] = ['write', 'yes', 'film', 'ready', 'scheduled', 'posted']
export const EVENT = {
  reset:   { emoji: '🌙', name: 'The Reset', bg: 'linear-gradient(135deg,#4A2FC0,#8B4FD8)', color: '#6B4AE0' },
  podcast: { emoji: '🎙️', name: 'AI Mom episode', bg: 'linear-gradient(135deg,#0B5F69,#0E7C86)', color: '#0E7C86' },
} as const
export const MOMENT = { away: { emoji: '🧳', name: 'I’m away' }, mine: { emoji: '💛', name: 'My event' }, holiday: { emoji: '🎉', name: 'Holiday' }, release: { emoji: '🚀', name: 'Release or launch' } } as const
export const BRANCH_LOOK = {
  joyful_media: { name: 'Joyful Media', color: '#7A4FE0', event: 'reset' },
  wfh: { name: 'AI Mom podcast', color: '#0E7C86', event: 'podcast' },
} as const

export function StageTile({ stage, size = 24 }: { stage: Stage; size?: number }) {
  const m = STAGE[stage]
  return <span role="img" aria-label={m.label} title={m.label} style={{ flex: 'none', width: size, height: size, borderRadius: Math.round(size * 0.3), background: m.color, color: '#fff', display: 'inline-grid', placeItems: 'center', opacity: stage === 'posted' ? 0.7 : 1 }}><m.Icon size={Math.round(size * 0.6)} strokeWidth={2.4} /></span>
}

/** How far along a group of posts is, as one colored bar. */
export function StageBar({ stages, total, height = 10 }: { stages: Record<Stage, number>; total: number; height?: number }) {
  const words = STAGE_ORDER.filter(k => stages[k]).map(k => `${stages[k]} ${STAGE[k].label.toLowerCase()}`).join(', ')
  return (
    <span role="img" aria-label={total ? words : 'No posts yet'} title={words} style={{ display: 'flex', gap: 2, height, borderRadius: 99, overflow: 'hidden', background: 'var(--surface-raised)', width: '100%' }}>
      {[...STAGE_ORDER].reverse().filter(k => stages[k]).map(k => <i key={k} style={{ flex: stages[k], background: STAGE[k].color }} />)}
    </span>
  )
}
