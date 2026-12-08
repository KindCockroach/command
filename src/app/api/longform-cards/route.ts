import { NextRequest, NextResponse } from 'next/server'
import { unwrittenLongformCards, writeLongformCards } from '@/lib/longform'

export const dynamic = 'force-dynamic'

// The account's "Write the articles" button (Accounts, Medium/Substack accounts).
// GET ?account=medium → which cards are still unwritten. POST {account} → Pod starts on them now;
// it answers at once and the writing carries on (each card shows up written as Ed passes it).
export async function GET(req: NextRequest) {
  const account = new URL(req.url).searchParams.get('account') || undefined
  return NextResponse.json({ ids: unwrittenLongformCards(account).map(c => c.id) })
}
export async function POST(req: NextRequest) {
  const { account } = await req.json().catch(() => ({})) as { account?: string }
  const ids = unwrittenLongformCards(account || undefined).map(c => c.id)
  void writeLongformCards({ accountId: account || undefined, max: 12 }).catch(() => {})
  return NextResponse.json({ started: ids.length, ids })
}
