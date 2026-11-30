import { NextRequest, NextResponse } from 'next/server'
import { setTag, allTags } from '@/lib/productHistory'

export const dynamic = 'force-dynamic'

// Phase 8 · C2: Mandi's own tags on People (owner-only; the middleware gates /api).
// GET → { tags: [{ tag, count }] }
// POST { keys: string[] (People keys, 'e:email' or 'x:…'), tag, on: boolean } → add or remove that tag on them.
// Tags show up as groups in Campaigns automatically.
export async function GET() {
  return NextResponse.json({ tags: allTags() })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({} as Record<string, unknown>))
  const keys = Array.isArray(b.keys) ? b.keys.filter((k: unknown): k is string => typeof k === 'string').slice(0, 2000) : []
  if (!keys.length) return NextResponse.json({ error: 'Pick at least one person.' }, { status: 400 })
  const r = setTag(keys, typeof b.tag === 'string' ? b.tag : '', b.on !== false)
  return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
}
