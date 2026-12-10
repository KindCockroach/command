import { proofread } from '@/lib/proofread'
import { NextRequest, NextResponse } from 'next/server'
import { getAllContent, createContent, updateContent, deleteContent } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status') ?? undefined
  const projectId = searchParams.get('project_id')
  const accountId = searchParams.get('account_id')
  let results = getAllContent(status)
  if (projectId) {
    const pid = parseInt(projectId)
    results = results.filter(c => c.project_id === pid)
  }
  if (accountId) {
    results = results.filter(c => c.account_id === accountId)
  }
  // Exclude held content from the default (no-status-filter) Kanban feed
  if (!status && !projectId && !accountId) {
    results = results.filter(c => c.status !== 'held')
  }
  return NextResponse.json(results)
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  if (!body.title) return NextResponse.json({ error: 'title required' }, { status: 400 })
  // Dec 8 · Decision 3: a card she made herself in RISE is one she asked for (moved, never dropped by Cap).
  return NextResponse.json(createContent({ ...body, mandi_requested: body.mandi_requested ?? true }), { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const body = await req.json()
  const { id, proofread: sweep, splitScript: tidyScript, ...updates } = body
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  // Dec 9: move director lines out of an old card's script (no other change, not "her" edit).
  if (tidyScript === true) {
    const cur = getAllContent().find(c => c.id === Number(id))
    if (!cur) return NextResponse.json({ error: 'not found' }, { status: 404 })
    return NextResponse.json(updateContent(cur.id, { script: cur.script ?? '' }))
  }
  // Her own edits (Save on a card): Cap sweeps spelling + punctuation first, her words kept.
  let fixes: string[] = []
  if (sweep === true) {
    const text: Record<string, string> = {}
    for (const k of ['title', 'description', 'script', 'onscreen_text']) if (typeof updates[k] === 'string') text[k] = updates[k]
    const swept = await proofread(text)
    Object.assign(updates, swept.fields); fixes = swept.fixes
  }
  // Dec 8 · Decision 3: a card she filled in herself (her script, caption or hook) is one she asked for.
  if (['script', 'description', 'onscreen_text'].some(k => typeof updates[k] === 'string' && updates[k].trim())) updates.mandi_requested = true
  const updated = updateContent(Number(id), updates, { by: 'mandi' })
  if (!updated) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(sweep === true ? { ...updated, fixes } : updated)
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  deleteContent(Number(id))
  return NextResponse.json({ success: true })
}
