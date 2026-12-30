import { NextRequest, NextResponse } from 'next/server'
import { connectCalendar, connectedCalendars, disconnectCalendar, markEvent, refreshCalendars } from '@/lib/gcal'

export const dynamic = 'force-dynamic'

// Mandi's Google Calendars, read-only (lib/gcal.ts). Private: middleware keeps this behind her key.
// The secret addresses go in here and never come back out.
export async function GET() { return NextResponse.json({ calendars: connectedCalendars() }) }

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  switch (b.action) {
    case 'connect': { const r = await connectCalendar(String(b.url || '')); return NextResponse.json({ ...r, calendars: connectedCalendars() }, { status: 'error' in r ? 400 : 200 }) }
    case 'disconnect': disconnectCalendar(String(b.id)); return NextResponse.json({ calendars: connectedCalendars() })
    case 'refresh': await refreshCalendars(true); return NextResponse.json({ calendars: connectedCalendars() })
    case 'mark': if (!b.key || !['away', 'mine', 'ignore'].includes(b.mark)) return NextResponse.json({ error: 'Pick one.' }, { status: 400 }); markEvent(String(b.key), b.mark); return NextResponse.json({ ok: true })
    default: return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }
}
