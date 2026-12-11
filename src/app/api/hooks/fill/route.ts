import { NextRequest, NextResponse } from 'next/server'
import { fillHook } from '@/lib/hookFill'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Create › Script, Hook templates shelf: POST { template, from?, belief?, script?, avoid? } → { hooks: [three finished hooks] }
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  if (!String(b.template ?? '').trim()) return NextResponse.json({ error: 'Pick a hook first.' }, { status: 400 })
  const r = await fillHook({ template: String(b.template), from: String(b.from ?? ''), belief: String(b.belief ?? ''), script: String(b.script ?? ''), avoid: Array.isArray(b.avoid) ? b.avoid.map(String) : [] })
  return NextResponse.json(r, { status: 'error' in r ? 502 : 200 })
}
