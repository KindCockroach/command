import { NextRequest, NextResponse, after } from 'next/server'
import {
  getRooms, getRoom, createRoom, addChapter, editChapter, setRoom, deleteRoom,
  coraRead, coraSay, coraHooks, setHook, fullSend, editPiece, reworkPiece, sendPiece, pairPiece, putLine,
} from '@/lib/storyRoom'
import { getAllNotes } from '@/lib/db'
import { runHandoff } from '@/lib/agentRun'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Cora's Story Room (lib/storyRoom.ts).
// GET → every story (core first) · GET ?id= → one
// POST {action, ...}:
//   create {text, title?} | import {note_id} → a new story (Cora reads it right away)
//   read {id} · say {id, text} · hooks {id, direction?} · fullsend {id}
//   chapter {id, text} · edit_chapter {id, chapter_id, text} · set {id, title?, core?}
//   hook {id, hook_id, kept?, text?} · edit_piece {id, key, text, field?} · rework {id, key, note}
//   pair {id, key} → the caption's match: on-screen text + b-roll (short) or the to-camera script (story)
//   use {id, target, hook_id? | text?} → put a hook (starred, remembered) or a line straight into a Full Send piece
//   send {id, key} → a card + a piece handoff to Cap, who places it on the calendar (runs now)
//   delete {id} (her words stay in Notes)
export async function GET(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('id')
  if (id) { const r = getRoom(id); return r ? NextResponse.json({ room: r }) : NextResponse.json({ error: 'No such story.' }, { status: 404 }) }
  return NextResponse.json({ rooms: getRooms() })
}

const reply = (r: unknown) => {
  if (r && typeof r === 'object' && 'error' in r) return NextResponse.json(r, { status: 400 })
  if (r && typeof r === 'object' && 'room' in r) return NextResponse.json(r)
  return NextResponse.json({ room: r })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const id = String(b.id ?? '')
  switch (b.action) {
    case 'create': case 'import': {
      let text = String(b.text ?? ''), title = b.title ? String(b.title) : undefined, note_id: number | null = null
      if (b.action === 'import') {
        const n = getAllNotes().find(x => x.id === Number(b.note_id))
        if (!n) return NextResponse.json({ error: 'No such note.' }, { status: 404 })
        text = n.body; title = title ?? n.title.replace(/^✍️\s*/, ''); note_id = n.id
      }
      const r = createRoom({ text, title, note_id })
      if ('error' in r) return reply(r)
      const read = await coraRead(r.id)
      return reply('error' in read ? r : read)
    }
    case 'read': return reply(await coraRead(id))
    case 'say': return reply(await coraSay(id, String(b.text ?? '')))
    case 'hooks': return reply(await coraHooks(id, b.direction ? String(b.direction) : undefined))
    case 'fullsend': return reply(await fullSend(id))
    case 'chapter': return reply(addChapter(id, String(b.text ?? '')))
    case 'edit_chapter': return reply(editChapter(id, String(b.chapter_id ?? ''), String(b.text ?? '')))
    case 'set': return reply(setRoom(id, { title: b.title, core: typeof b.core === 'boolean' ? b.core : undefined }))
    case 'hook': return reply(setHook(id, String(b.hook_id ?? ''), { kept: typeof b.kept === 'boolean' ? b.kept : undefined, text: b.text }))
    case 'edit_piece': return reply(editPiece(id, String(b.key ?? ''), String(b.text ?? ''), b.field ? String(b.field) : undefined))
    case 'pair': return reply(await pairPiece(id, String(b.key ?? '')))
    case 'rework': return reply(await reworkPiece(id, String(b.key ?? ''), String(b.note ?? '')))
    case 'use': return reply(putLine(id, String(b.target ?? ''), { hook_id: b.hook_id ? String(b.hook_id) : undefined, text: b.text ? String(b.text) : undefined }))
    case 'send': {
      const r = sendPiece(id, String(b.key ?? ''))
      if ('error' in r) return reply(r)
      after(async () => { await runHandoff(r.handoff_id) })   // Cap places it on the calendar now
      return reply(r)
    }
    case 'delete': return NextResponse.json(deleteRoom(id))
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
}
