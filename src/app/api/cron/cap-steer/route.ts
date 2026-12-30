import { NextRequest, NextResponse } from 'next/server'
import { dailyCampaignCheck } from '@/lib/capCampaign'
import { refreshCalendars } from '@/lib/gcal'
import { dailyCalendarTidy, dailyMonthlyCheck } from '@/lib/plan'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Dec 8 · Cap 6, daily: goals from the plan dates, close finished events (result + lesson), and steer the
// week on Monday or when a goal falls behind with a week or less left. No model calls.
async function run(req: NextRequest) {
  const key = new URL(req.url).searchParams.get('key')
  const secret = process.env.CRON_SECRET
  if (secret && key !== secret) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  await refreshCalendars(true).catch(() => null)   // Dec 29: her own dates, fresh before Cap looks
  const calendar = dailyCalendarTidy()   // passed posts with no footage: hers re-dated, Cap's empty slots off
  const monthly = dailyMonthlyCheck()   // Dec 29: next month drafted a week before one ends (she approves)
  return NextResponse.json({ monthly, ...(await dailyCampaignCheck()), calendar })
}
export async function GET(req: NextRequest) { return run(req) }
export async function POST(req: NextRequest) { return run(req) }
