import { NextRequest, NextResponse } from 'next/server'
import { runOpenCapPieces } from '@/lib/capPieces'

export const dynamic = 'force-dynamic'
export const maxDuration = 800

// Daily safety net: any piece Man handed Cap that didn't run right away (a restart, a hiccup) runs now.
async function run(req: NextRequest) {
  const key = new URL(req.url).searchParams.get('key')
  const secret = process.env.CRON_SECRET
  if (secret && key !== secret) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json(await runOpenCapPieces())
}
export async function GET(req: NextRequest) { return run(req) }
export async function POST(req: NextRequest) { return run(req) }
