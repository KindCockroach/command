import { NextRequest, NextResponse } from 'next/server'
import { checkEdit, reviewEdit, type Fields } from '@/lib/quickCaption'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Dec 2 · Quick Caption reads her edit. Nothing here writes to RISE, so it lives on its own path
// that the auto-refresh skips (a live check every pause must never reload Home).
//   {id, before, after}                → the live check: what changed, how it got better, where it tangled
//   {action:'review', id, before, after} → the full read + an improved revision of HER revision
const fields = (x: unknown): Fields => {
  const o = (x ?? {}) as Record<string, unknown>
  return { onscreen_text: typeof o.onscreen_text === 'string' ? o.onscreen_text : undefined, description: typeof o.description === 'string' ? o.description : undefined }
}
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const id = Number(b?.id)
  if (!id) return NextResponse.json({ error: 'Which card?' }, { status: 400 })
  const r = b?.action === 'review' ? await reviewEdit(id, fields(b.before), fields(b.after)) : await checkEdit(id, fields(b.before), fields(b.after))
  return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
}
