import { NextRequest, NextResponse } from 'next/server'
import { getAllContent, logActivity } from '@/lib/db'
import { POST as revise } from '../revise/route'
import { POST as regenerate } from '../regenerate/route'
import { POST as polish } from '../polish/route'
import { POST as recaption } from '../recaption/route'
import { POST as reworkOnscreen } from '../rework-onscreen/route'
import { POST as develop } from '../develop/route'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// FIX THIS — the one door for changing a post's words (card buttons plan, step 1).
// The card used to have six buttons (Save & Adjust, Try Again, Another hook, Another
// caption, Reshape, post chat). They all still exist as routes with their own prompts;
// this picks the right one from what she chose and typed, so nothing about HOW each
// rewrite is written changes here.
//
//   scope 'hook'    → rework-onscreen (her note, or a fresh angle when the note is empty)
//   scope 'caption' → recaption       (her note, or a fresh angle)
//   scope 'post'    → her own edits   → revise (builds around her words)
//                     a note          → develop (edits the post to her direction)
//                     tidy            → polish (same meaning, better layout)
//                     nothing         → regenerate (throws it out, writes a fresh one)
//
// Every use is written to the activity log with what she picked and typed. A card she
// approves without pressing this was good as drafted; the notes say what was wrong with
// the rest. That is the record of draft quality (routing plan, R6).
type Scope = 'hook' | 'caption' | 'post'
type How = 'rework-onscreen' | 'recaption' | 'revise' | 'develop' | 'polish' | 'regenerate'

const call = (handler: (req: NextRequest) => Promise<Response>, body: unknown) =>
  handler(new NextRequest('http://rise.internal/api/content/fix', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }))

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const contentId = Number(b.contentId)
  const scope: Scope = b.scope === 'hook' || b.scope === 'caption' ? b.scope : 'post'
  const note = String(b.note ?? '').trim()
  const edits = b.edits && typeof b.edits === 'object' ? b.edits : null
  if (!contentId) return NextResponse.json({ error: 'contentId required' }, { status: 400 })
  const piece = getAllContent().find(c => c.id === contentId)
  if (!piece) return NextResponse.json({ error: 'content not found' }, { status: 404 })

  let how: How
  let res: Response
  if (scope === 'hook') { how = 'rework-onscreen'; res = await call(reworkOnscreen, { contentId, feedback: note }) }
  else if (scope === 'caption') { how = 'recaption'; res = await call(recaption, { contentId, feedback: note }) }
  else if (edits) { how = 'revise'; res = await call(revise, { contentId, edits }) }
  else if (note) { how = 'develop'; res = await call(develop, { contentId, message: note, history: [] }) }
  else if (b.tidy) { how = 'polish'; res = await call(polish, { contentId }) }
  else { how = 'regenerate'; res = await call(regenerate, { contentId, prompt: piece.image_prompt ?? '', previousOnscreen: typeof b.previousOnscreen === 'string' ? b.previousOnscreen : piece.onscreen_text ?? '' }) }

  const d = await res.json().catch(() => ({}))
  if (!res.ok) return NextResponse.json({ error: d.error || `fix failed (${res.status})`, how }, { status: res.status })

  const what = scope === 'hook' ? 'the hook' : scope === 'caption' ? 'the caption' : 'the whole post'
  const kind = edits ? 'around her own edits' : note ? 'to her note' : b.tidy ? 'layout only' : 'a fresh take'
  logActivity({
    type: 'fix', icon: '🛠', source: 'card',
    title: `Fix this · ${what} · ${kind}`,
    detail: `${note ? `She said: ${note.slice(0, 400)}\n` : ''}Post: ${piece.title ?? `#${piece.id}`}`,
    account_id: piece.account_id ?? null, content_id: piece.id,
  })

  // One shape back, whichever route did the work.
  const learned = Array.isArray(d.learned) ? d.learned : d.learned_rule ? [d.learned_rule] : []
  return NextResponse.json({ fixed: true, how, content: d.content ?? null, learned, reply: typeof d.reply === 'string' ? d.reply : '' })
}
