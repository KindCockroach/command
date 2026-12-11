// 12-11: what Cap keeps from Approve. Every Decline and Improve leaves one assessment: what Mandi
// said, why the draft missed, and what to do next time. Who reads it: Cap when he decides what posts
// are for (capJobs), picks trends (trendPick) and note ideas (noteIdeas) or talks with her
// (approvalChat), and the writers, inside Cap's direction (capPieces.directionsText).
// A lesson belongs to the account it came from and is never applied to another one.
import { readDb, writeDb, type CapAssessment } from './db'

const KEEP = 300
const one = (s: string, n: number) => { const x = s.replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x }

export function saveAssessment(a: Omit<CapAssessment, 'id' | 'at'>): CapAssessment {
  const db = readDb()
  const row: CapAssessment = { ...a, id: `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, at: new Date().toISOString() }
  db.cap_assessments = [...(db.cap_assessments ?? []), row].slice(-KEEP)
  writeDb(db)
  return row
}
export function updateAssessment(id: string, patch: Pick<CapAssessment, 'assessment' | 'lesson'>) {
  const db = readDb(); const a = (db.cap_assessments ?? []).find(x => x.id === id)
  if (a) { Object.assign(a, patch); writeDb(db) }
}
export const lastImprove = (cardId: number): CapAssessment | null =>
  (readDb().cap_assessments ?? []).filter(a => a.content_id === cardId && a.action === 'improve').slice(-1)[0] ?? null

const asLine = (a: CapAssessment) => `${a.at.slice(0, 10)} · ${a.action === 'decline' ? 'DECLINED' : 'CHANGED'} “${one(a.title, 70)}”: ${one(a.lesson || a.assessment || a.said, 260)}${a.said ? ` (she said: “${one(a.said, 160)}”)` : ''}`

/** For work on ONE account; '' when she has taught nothing there yet. */
export function lessonsText(accountId: string | null | undefined, n = 8): string {
  if (!accountId) return ''
  const rows = (readDb().cap_assessments ?? []).filter(a => a.account_id === accountId && (a.said || a.lesson)).slice(-n).reverse()
  return rows.length ? `WHAT MANDI DECLINED OR CHANGED ON THIS ACCOUNT (newest first; weigh these so she never has to say it twice):\n${rows.map(a => `- ${asLine(a)}`).join('\n')}` : ''
}
/** For Cap's work across accounts: each lesson stays tagged with the account it belongs to. */
export function lessonsAcross(n = 14): string {
  const db = readDb(); const handle = new Map((db.brand_accounts ?? []).map(a => [a.id, a.handle]))
  const rows = (db.cap_assessments ?? []).filter(a => a.account_id && (a.said || a.lesson)).slice(-n).reverse()
  return rows.length ? `WHAT MANDI DECLINED OR CHANGED IN APPROVE (newest first; each one counts ONLY for the account named):\n${rows.map(a => `- ${handle.get(a.account_id!) ?? a.account_id} · ${asLine(a)}`).join('\n')}` : ''
}
