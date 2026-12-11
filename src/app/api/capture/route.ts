import { NextRequest, NextResponse } from 'next/server'
import { capture, reroute, listCaptures, isDest, DESTS } from '@/lib/capture'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Quick Capture (12-11). GET = recent captures + the destinations. POST { text, to? } = sort and
// hand it to the right agent. POST { id, to } = wrong agent, send it to the right one.
export async function GET() {
  return NextResponse.json({ captures: listCaptures(30), dests: DESTS })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const cookie = req.headers.get('cookie')
  try {
    if (body.id && isDest(body.to)) return NextResponse.json({ capture: await reroute(String(body.id), body.to, cookie) })
    const text = String(body.text ?? '').slice(0, 30000)
    if (!text.trim()) return NextResponse.json({ error: 'Type or say something first.' }, { status: 400 })
    return NextResponse.json({ capture: await capture(text, { to: isDest(body.to) ? body.to : undefined, cookie }) })
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message ?? e) }, { status: 500 })
  }
}
