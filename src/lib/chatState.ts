// Chats the same on every device (11-29). A tiny key → value store beside db.json (same volume,
// so it survives deploys) for chat state that used to live in one browser only:
//   'man:messages' — Man's chat (last 60 messages, receipts and attachments included)
//   'her:thread'   — which Her conversation is open (an id, or null = the "pick up" list)
//   'home:who'     — which Home chat tab is showing (her / man / cap)
// Kept out of db.json on purpose: it's chat UI state, rewritten often, never read by agents.
import fs from 'fs'
import path from 'path'

const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'db.json')
const FILE = path.join(path.dirname(DB_PATH), 'chat_state.json')
export const CHAT_KEYS = ['man:messages', 'her:thread', 'home:who'] as const
export type ChatKey = typeof CHAT_KEYS[number]
type Entry = { value: unknown; updated_at: string }

function readAll(): Record<string, Entry> {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} }
}

export function getChatState(key: ChatKey): Entry | null {
  return readAll()[key] ?? null
}

export function setChatState(key: ChatKey, value: unknown): Entry {
  const all = readAll()
  const v = key === 'man:messages' && Array.isArray(value) ? value.slice(-60) : value
  const e = { value: v, updated_at: new Date().toISOString() }
  all[key] = e
  const tmp = `${FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(all))
  fs.renameSync(tmp, FILE)   // atomic: a crash never leaves half a file
  return e
}
