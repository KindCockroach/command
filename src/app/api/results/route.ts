import { NextRequest, NextResponse } from 'next/server'
import { importResults, scoreResults, linkResult, saveHerRead, type ImportRow } from '@/lib/results'

export const dynamic = 'force-dynamic'

// Winner Loop results. GET ?account_id= → every imported reel, scored against
// its own account's typical reel (make_more / rehook / neutral / retire / reupload).
export async function GET(req: NextRequest) {
  const accountId = new URL(req.url).searchParams.get('account_id')
  return NextResponse.json(scoreResults(accountId))
}

// POST { account_id, platform?, rows: [{ media_id, views, reach, likes, comments,
// saves, shares, follows, pct_from_followers, fb_views, views_7d, onscreen_text,
// visual, posted_at }] } — upserts by media_id. Numbers may be "1.9K" or "--".
// Any tool can post here: the /winners page's CSV import, a Claude session that
// read Instagram's insights, or (later) the Meta insights pull.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  // { action: 'link', id, content_id } ties an imported post to its card (content_id null = not a card).
  if (body?.action === 'link') {
    const id = Number(body.id)
    const cid = body.content_id === null || body.content_id === '' || body.content_id === undefined ? null : Number(body.content_id)
    if (!id || (cid !== null && !cid)) return NextResponse.json({ error: 'id and content_id required' }, { status: 400 })
    const r = linkResult(id, cid)
    return 'error' in r ? NextResponse.json(r, { status: 404 }) : NextResponse.json(r)
  }
  // { action: 'read', id, onscreen, visual, why, change } saves her read of the post.
  if (body?.action === 'read') {
    const r = saveHerRead(Number(body.id), body)
    return 'error' in r ? NextResponse.json(r, { status: 404 }) : NextResponse.json(r)
  }
  const accountId = String(body?.account_id ?? '').trim()
  const rows = Array.isArray(body?.rows) ? (body.rows as ImportRow[]) : null
  if (!accountId) return NextResponse.json({ error: 'account_id required' }, { status: 400 })
  if (!rows) return NextResponse.json({ error: 'rows[] required' }, { status: 400 })
  const counts = importResults(accountId, rows, String(body?.platform || 'instagram'))
  return NextResponse.json({ ...counts, results: scoreResults(accountId) })
}
