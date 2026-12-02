import { NextResponse } from 'next/server'
import { readDb } from '@/lib/db'
import { isCapPiece, runOpenCapPieces, activeDirections } from '@/lib/capPieces'

export const dynamic = 'force-dynamic'
export const maxDuration = 800

// Cap 5 · Man's pieces. GET → how many are open + Cap's direction book. POST → Cap works every open one now.
export async function GET() {
  const open = (readDb().handoffs ?? []).filter(h => isCapPiece(h) && h.status === 'open').length
  return NextResponse.json({ open, directions: activeDirections(undefined).concat((readDb().cap_directions ?? []).filter(d => d.active && (d.account_id || d.branch))) })
}
export async function POST() {
  return NextResponse.json(await runOpenCapPieces())
}
