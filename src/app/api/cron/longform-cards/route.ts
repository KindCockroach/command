import { NextRequest, NextResponse } from 'next/server'
import { writeLongformCards } from '@/lib/longform'

export const dynamic = 'force-dynamic'
export const maxDuration = 800

// Daily (instrumentation.ts): Medium/Substack cards that are still just a title go to Pod,
// then Ed, then the account's To review (lib/longform.ts). Nothing posts.
async function run(req: NextRequest) {
  const key = new URL(req.url).searchParams.get('key')
  const secret = process.env.CRON_SECRET
  if (secret && key !== secret) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json(await writeLongformCards())
}
export async function GET(req: NextRequest) { return run(req) }
export async function POST(req: NextRequest) { return run(req) }
