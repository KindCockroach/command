// Self-scheduled background jobs. Railway runs one long-lived `next start` process, so
// timers set on startup fire reliably with NO external cron and nothing for Mandi to
// set up. No-op in dev and on the edge runtime. A deploy/restart recomputes next runs.
//   • DAILY DRAFT    — ~11:30 UTC ≈ 6:30 AM Central: her recent notes → ready-to-approve posts.
//   • DAILY CAP    — same run: any of Man's pieces for Cap that didn't run right away (lib/capPieces.ts).
//   • DAILY LONG-FORM — same run: Medium/Substack cards still just a title → Pod writes, Ed checks.
//   • DAILY CAP 6  — same run: goals from the plan dates, close finished events, steer the week (Mondays,
//                    or when a goal falls behind with a week or less left). lib/capCampaign.ts
//   • DAILY PLAN     — same run: break every active project into small tasks + a live next action.
//   • WEEKLY AUDIO   — Monday ~13:00 UTC ≈ ~7–8 AM Central: the trending-audio scout (sounds with source + date, A8).
//     (The weekly trend note, /api/cron/trend-checkin, is OFF since 12-09: Ten is tabled and Mandi's
//      Trends tab picks feed the writers instead, lib/trendPicks.ts.)
//   • WEEKLY HEALTH  — same run: the full health check (Loop 9); Her shows what needs Mandi.

let scheduled = false

const ping = async (path: string) => {
  try {
    const port = process.env.PORT || '3000'
    const key = process.env.CRON_SECRET ? `?key=${encodeURIComponent(process.env.CRON_SECRET)}` : ''
    await fetch(`http://127.0.0.1:${port}${path}${key}`)
  } catch { /* best-effort — it'll try again next cycle */ }
}

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NODE_ENV !== 'production') return
  if (scheduled) return
  scheduled = true

  // Shrink any plain database backups before the first request, so there is always room to save.
  try {
    const [{ compactBackups }, path] = [await import('./lib/dbFiles'), await import('path')]
    const r = compactBackups(path.dirname(process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'db.json')))
    if (r.done) console.log(`[backups] compressed ${r.done}, freed ${Math.round(r.saved / 1e6)} MB`)
  } catch (e) { console.error('[backups] compress failed', e) }

  const runDaily = () => {
    const now = new Date()
    const next = new Date(now)
    next.setUTCHours(11, 30, 0, 0)
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1)
    setTimeout(async () => { await ping('/api/cron/draft-from-notes'); await ping('/api/cron/plan-projects'); await ping('/api/cron/notes-ideas'); await ping('/api/cron/cap-pieces'); await ping('/api/cron/longform-cards'); await ping('/api/cron/cap-steer'); runDaily() }, next.getTime() - now.getTime())
  }

  // Weekly: next Monday at 13:00 UTC. Cheap (one pass a week) — keeps spend down.
  const runWeekly = () => {
    const now = new Date()
    const next = new Date(now)
    next.setUTCHours(13, 0, 0, 0)
    // advance to the next Monday (getUTCDay: 0=Sun … 1=Mon)
    const daysUntilMon = ((1 - next.getUTCDay()) + 7) % 7
    next.setUTCDate(next.getUTCDate() + daysUntilMon)
    if (next <= now) next.setUTCDate(next.getUTCDate() + 7)
    setTimeout(async () => { await ping('/api/cron/trend-audio'); await ping('/api/health?run=full'); runWeekly() }, next.getTime() - now.getTime())
  }

  runDaily()
  runWeekly()
}
