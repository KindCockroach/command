import { NextRequest, NextResponse, after } from 'next/server'
import { listInbox, takeIn, useAgain } from '@/lib/mediaInbox'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

// Phase 8 · B6: the Media Inbox.
// GET → every file, newest first, with Cap's pick and where it went
// POST {url, key?, name, type, size?, frames?, transcript?, parent_id?} → Cap reads it and places / parks it
// POST {action:'again', id} → use the same finished file on ANOTHER account
export function GET() { return NextResponse.json({ assets: listInbox() }) }

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const r = b?.action === 'again' ? await useAgain(Number(b.id))
    : (!b?.url || !b?.name || !['video', 'image'].includes(b?.type)) ? { error: 'url, name and type (video or image) are required.' }
    : await takeIn({ url: String(b.url), key: b.key ?? null, name: String(b.name), type: b.type, size: Number(b.size) || undefined,
        frames: Array.isArray(b.frames) ? b.frames.slice(0, 6) : undefined, transcript: typeof b.transcript === 'string' ? b.transcript : undefined, parent_id: Number(b.parent_id) || null })
  if ('error' in r) return NextResponse.json(r, { status: 400 })
  // Placed footage opens Cap's footage_in note: run it now so the writers start.
  if (r.footage_handoff) { const hid = r.footage_handoff; after(async () => { await runHandoff(hid).catch(() => null) }) }
  return NextResponse.json(r)
}
