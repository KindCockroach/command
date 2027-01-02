// Jan 2: the files around db.json. Every backup used to be a full, uncompressed copy of the database
// that nothing ever shrank, so they filled the 500 MB volume and Decline failed with a 500.
//   - Saves go to a temp file first, then swap in. A full disk can never leave db.json half written.
//   - Backups are gzipped. Old plain ones are compressed in place, checked first; none is thrown away.
import fs from 'fs'
import os from 'os'
import path from 'path'
import { gzipSync, gunzipSync } from 'zlib'

export const BACKUP_RE = /^db\.backup\..*\.json(\.gz)?$/
export const isDiskFull = (e: unknown) => ['ENOSPC', 'EDQUOT'].includes((e as NodeJS.ErrnoException)?.code ?? '')
const drop = (f: string) => { try { fs.unlinkSync(f) } catch { /* already gone */ } }

/** Write the whole file or nothing: the old file stays as it was if this fails. */
export function writeWhole(file: string, data: string | Buffer) {
  const tmp = `${file}.tmp`
  try { fs.writeFileSync(tmp, data); fs.renameSync(tmp, file) } catch (e) { drop(tmp); throw e }
}

/** Write a gzipped backup and return its path. oncePerDay: today's first one (per label) is enough. */
export function writeBackup(dir: string, label: string, json: string, opts: { oncePerDay?: boolean } = {}): string {
  const ts = new Date().toISOString().replace(/[:.]/g, '-')
  if (opts.oncePerDay) {
    const have = fs.readdirSync(dir).find(n => n.startsWith(`db.backup.${label}.${ts.slice(0, 10)}T`) && n.endsWith('.json.gz'))
    if (have) return path.join(dir, have)
  }
  const file = path.join(dir, `db.backup.${label}.${ts}.json.gz`)
  const gz = gzipSync(json)
  try { writeWhole(file, gz) } catch (e) {
    if (!isDiskFull(e)) throw e
    compactBackups(dir)
    writeWhole(file, gz)
  }
  return file
}

/** Compress every plain backup. The original goes only after its compressed copy reads back identical. */
export function compactBackups(dir: string): { done: number; saved: number } {
  let done = 0, saved = 0
  if (!fs.existsSync(dir)) return { done, saved }
  for (const n of fs.readdirSync(dir).filter(x => /^db\.backup\..*\.json$/.test(x))) {
    const src = path.join(dir, n), out = `${src}.gz`, safe = path.join(os.tmpdir(), `${n}.gz`)
    try {
      const raw = fs.readFileSync(src), { atime, mtime } = fs.statSync(src), gz = gzipSync(raw)
      const same = (f: string) => gunzipSync(fs.readFileSync(f)).equals(raw)
      try {
        writeWhole(out, gz)
        if (!same(out)) { drop(out); continue }
        fs.unlinkSync(src)
      } catch (e) {
        if (!isDiskFull(e)) throw e
        // No room for even the small copy: keep a checked one on the server's own disk, then swap.
        fs.writeFileSync(safe, gz)
        if (!same(safe)) { drop(safe); continue }
        fs.unlinkSync(src)
        try { writeWhole(out, gz) } catch (e2) { fs.writeFileSync(src, raw); throw e2 }
        drop(safe)
      }
      fs.utimesSync(out, atime, mtime)
      done++; saved += raw.length - gz.length
    } catch (e) { console.error(`[backups] couldn’t compress ${n}:`, e) }
  }
  return { done, saved }
}
