import { NextRequest, NextResponse } from 'next/server'
import { emailResults } from '@/lib/emailResults'

export const dynamic = 'force-dynamic'

// Phase 8 · C4: per email, how many people got it, opened, clicked and bought after. Owner only (middleware).
export async function GET(req: NextRequest) {
  const d = Number(new URL(req.url).searchParams.get('days'))
  return NextResponse.json(emailResults({ days: Number.isFinite(d) && d > 0 ? d : undefined }))
}
