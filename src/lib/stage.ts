// Dec 29: where one post stands, in one word. The calendar and Cap's plan brief both read this, so
// "needs filming" means the same thing on every screen. Computed from the card, never stored.
import type { ContentPiece } from './db'
import { hasVideo, isLongformAccount } from './shootList'

export type Stage = 'write' | 'yes' | 'film' | 'ready' | 'scheduled' | 'posted'
export const STAGES: Stage[] = ['write', 'yes', 'film', 'ready', 'scheduled', 'posted']

export function stageOf(c: ContentPiece | undefined, acct?: { id?: string | null; platform?: string | null } | null): Stage {
  if (!c) return 'write'
  if (c.status === 'published') return 'posted'
  if (c.status === 'scheduled') return 'scheduled'
  if (c.status === 'ready' || c.status === 'held') return 'yes'
  if (c.status !== 'approved') return 'write'
  const made = hasVideo(c) || !!c.media_url || !!c.media_urls?.length || !!c.filmed_at
  return made || isLongformAccount(acct) ? 'ready' : 'film'
}
