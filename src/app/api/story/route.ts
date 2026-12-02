import { NextRequest, NextResponse } from 'next/server'
import { writeStoryKit } from '@/lib/storyKit'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

// The old one-shot Full Send. Cora's Story Room (/api/storyroom) uses the same kit and saves it.
export async function POST(req: NextRequest) {
  const { freeWrite, title } = await req.json()
  if (!freeWrite) return NextResponse.json({ error: 'freeWrite required' }, { status: 400 })
  try {
    return NextResponse.json(await writeStoryKit(freeWrite, title))
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Story processing failed' }, { status: 500 })
  }
}
