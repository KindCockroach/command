import { NextRequest, NextResponse } from 'next/server'
import { listAutomations, automationDryRun } from '@/lib/automations'

export const dynamic = 'force-dynamic'

// Phase 8 · C3a: every automation (owner-only via middleware). Read-only: nothing here sends.
// GET                              → the list: on/off, trigger, steps, who's in it now, what sends next
// GET ?dry=<id>[&today=][&event=]  → that automation's dry run: who would get what this week
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const today = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('today') ?? '') ? sp.get('today')! : undefined
  const dry = sp.get('dry')
  if (dry) {
    const r = automationDryRun(dry, { today, event_id: sp.get('event') || undefined })
    return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
  }
  return NextResponse.json({ automations: listAutomations(today) })
}
