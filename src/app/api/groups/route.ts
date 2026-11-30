import { NextRequest, NextResponse } from 'next/server'
import { getGroups, backfillPreview, backfillApply } from '@/lib/productHistory'

export const dynamic = 'force-dynamic'

// Phase 8 · C1: the groups Campaigns builds "who gets it" from (owner-only; the middleware gates /api).
// GET                       → { groups, backfill: { add, people } }  (the umbrella lists, one per product, the labels)
// GET ?backfill=preview      → the one-time product-history backfill, nothing written
// POST { action: 'backfill' } → backs up db.json, then writes the backfill (idempotent: a re-run adds nothing)
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('backfill') === 'preview') return NextResponse.json({ preview: backfillPreview() })
  const pv = backfillPreview()
  return NextResponse.json({ groups: getGroups(), backfill: { add: pv.add, people: pv.people } })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({} as Record<string, unknown>))
  if (b.action !== 'backfill') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  const r = backfillApply()
  return NextResponse.json({ applied: r })
}
