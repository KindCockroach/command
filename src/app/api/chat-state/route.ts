import { NextRequest, NextResponse } from 'next/server'
import { getChatState, setChatState, CHAT_KEYS, type ChatKey } from '@/lib/chatState'

export const dynamic = 'force-dynamic'

// Chat state shared by all of Mandi's devices (lib/chatState.ts).
// GET ?key= → { value, updated_at } (value null when nothing saved) · PUT { key, value } → saved entry
const isKey = (k: unknown): k is ChatKey => typeof k === 'string' && (CHAT_KEYS as readonly string[]).includes(k)

export async function GET(req: NextRequest) {
  const key = new URL(req.url).searchParams.get('key')
  if (!isKey(key)) return NextResponse.json({ error: 'Unknown key.' }, { status: 400 })
  const e = getChatState(key)
  return NextResponse.json(e ?? { value: null, updated_at: null })
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  if (!isKey(b.key)) return NextResponse.json({ error: 'Unknown key.' }, { status: 400 })
  if (JSON.stringify(b.value ?? null).length > 1_500_000) return NextResponse.json({ error: 'Too big to save.' }, { status: 413 })
  return NextResponse.json(setChatState(b.key, b.value ?? null))
}
