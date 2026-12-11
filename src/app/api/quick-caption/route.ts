import { NextRequest, NextResponse } from 'next/server'
import { quickCaption, attachQuickMedia, postIt, sendQuickToCap, learnFromHerEdit, scheduleQuick } from '@/lib/quickCaption'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Quick Post (12-11; was Quick Caption). Cap checks the calendar, then hands over what's written or briefs Ed.
// POST {..., fresh:true, note_id} = "not this one, write it new". Phase 8 · B5: POST {context, wants, mediaUrl?, mediaType?, frames?, transcript?, accountId?}
// → a ready card with only what she ticked. POST {action:'post', id} → "Post it" (published + today's calendar).
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  // Dec 2: Post it and Send to Cap both learn from her edit (original vs her own words) first.
  // Dec 4: Schedule — Cap answers now with the day/time and puts it on the calendar (skips approval).
  const media = { urls: Array.isArray(b?.media?.urls) ? b.media.urls : [], transcript: typeof b?.media?.transcript === 'string' ? b.media.transcript : undefined }
  if (b?.action === 'schedule') {
    attachQuickMedia(Number(b.id), media)
    const r = scheduleQuick(Number(b.id), { original: b?.original, mine: b?.mine, note_id: b?.note_id ? Number(b.note_id) : null })
    return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
  }
  if (b?.action === 'send') {
    const r = sendQuickToCap(Number(b.id), { original: b?.original, mine: b?.mine, note_id: b?.note_id ? Number(b.note_id) : null, feedback: typeof b?.feedback === 'string' ? b.feedback : undefined })
    return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
  }
  if (b?.action === 'post') {
    attachQuickMedia(Number(b.id), media)
    learnFromHerEdit(Number(b.id), b?.original, b?.mine, b?.note_id ? Number(b.note_id) : null)
    const r = postIt(Number(b.id))
    return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
  }
  const r = await quickCaption({ context: String(b?.context ?? ''), wants: { hook: !!b?.wants?.hook, caption: !!b?.wants?.caption, hashtags: !!b?.wants?.hashtags, onscreen: !!b?.wants?.onscreen, cta: !!b?.wants?.cta, sound: !!b?.wants?.sound },
    mediaUrl: b?.mediaUrl || undefined, mediaUrls: Array.isArray(b?.mediaUrls) ? b.mediaUrls.filter((u: unknown) => typeof u === 'string' && u).slice(0, 10) : undefined, mediaType: b?.mediaType || undefined, frames: Array.isArray(b?.frames) ? b.frames : undefined, transcript: b?.transcript || undefined, accountId: b?.accountId || undefined, fresh: b?.fresh === true, noteId: b?.note_id ? Number(b.note_id) : undefined })
  return 'error' in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json(r)
}
