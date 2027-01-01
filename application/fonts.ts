import { createHash } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire as loadModule } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import {
  fontUsage,
  isLocalFont,
  maxFontBytes,
  type LocalFont,
  type RegisteredFont,
} from '../src/fontNames.ts'
import type { Doc } from '../src/model.ts'
import { metadata } from './fontMetadata.ts'

function database<T>(change: boolean, run: (db?: DatabaseSync) => T) {
  const home = process.env.FORMA_HOME || join(homedir(), 'Library/Application Support/Forma')
  const dir = join(home, 'fonts')
  const file = join(dir, 'registry.sqlite')
  const info = lstatSync(file, { throwIfNoEntry: false })
  if (!info && !change) return run()
  if (info && (!info.isFile() || info.nlink !== 1)) throw Error('글꼴 저장소를 확인하세요.')
  if (change) mkdirSync(dir, { recursive: true, mode: 0o700 })
  const { DatabaseSync } = loadModule(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
  const db = new DatabaseSync(file, { readOnly: !change })
  try {
    if (!info) chmodSync(file, 0o600)
    db.exec('PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON')
    if (change)
      db.exec(`PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, bytes BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS fonts(name TEXT PRIMARY KEY, id TEXT NOT NULL REFERENCES files(id), metadata TEXT NOT NULL);
      BEGIN IMMEDIATE`)
    const result = run(db)
    if (change) db.exec('COMMIT')
    return result
  } finally {
    db.close()
  }
}

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
export function listFonts(): RegisteredFont[] {
  return database(
    false,
    (db) =>
      db
        ?.prepare('SELECT metadata FROM fonts ORDER BY name')
        .all()
        .map((row) => JSON.parse(String(row.metadata))) ?? [],
  )
}

export function register(data: Buffer, requested?: string, migrate = false): RegisteredFont {
  const font = { ...metadata(data, requested), id: digest(data) }
  return database(true, (db) => {
    const existing = db!.prepare('SELECT id FROM fonts WHERE name=?').get(font.name)
    if (existing) {
      if (existing.id !== font.id) throw Error('같은 이름으로 등록된 다른 글꼴이 있습니다.')
      if (migrate) return font
      throw Error('이미 등록한 글꼴입니다.')
    }
    const added = db!.prepare('INSERT OR IGNORE INTO files VALUES (?,?)').run(font.id, data)
    if (!added.changes && !migrate) throw Error('이미 등록한 글꼴입니다.')
    db!.prepare('INSERT INTO fonts VALUES (?,?,?)').run(font.name, font.id, JSON.stringify(font))
    return font
  })
}

export function unregister(name: string, id?: string) {
  if (!isLocalFont(name)) throw Error('local: 등록 이름을 확인하세요.')
  return database(true, (db) => {
    const row = db!.prepare('SELECT id FROM fonts WHERE name=?').get(name)
    if (!row || (id && id !== row.id)) throw Error('등록된 글꼴을 다시 확인하세요.')
    db!.prepare('DELETE FROM fonts WHERE name=?').run(name)
    db!
      .prepare('DELETE FROM files WHERE id=? AND NOT EXISTS (SELECT 1 FROM fonts WHERE id=?)')
      .run(row.id, row.id)
    return { removed: name }
  })
}

export function fontBytes(id: string) {
  return database(false, (db) => {
    const bytes = db?.prepare('SELECT bytes FROM files WHERE id=?').get(id)?.bytes
    if (!(bytes instanceof Uint8Array) || digest(bytes) !== id)
      throw Error('등록된 글꼴을 읽을 수 없습니다.')
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  })
}

export function checkFonts(doc: Doc) {
  const found = new Map(listFonts().map((f) => [f.name, f]))
  const uses = fontUsage(doc)
  const missing: LocalFont[] = []
  const fonts = [...uses].map(([name, layers]) => {
    const local = isLocalFont(name)
    const face = local ? found.get(name) : undefined
    if (local && !face) missing.push(name)
    return {
      name,
      layers: [...layers],
      status: local ? (face ? 'registered' : 'missing') : 'standard',
      face,
    }
  })
  return { fonts, missing }
}

export async function addFile(path: string, name?: string) {
  const info = statSync(path)
  if (!info.isFile() || info.size > maxFontBytes) throw Error('64MiB 이하의 글꼴 파일을 선택하세요.')
  const data = readFileSync(path)
  metadata(data, name)
  const loader = fontLoader()
  try {
    await loader.load(data)
    return register(data, name)
  } finally {
    await loader.close()
  }
}

// Reuse one offline Chrome page for a group of files. A launch failure is
// shared too, so a missing browser never causes one launch per font.
export function fontLoader() {
  let browser: import('playwright-core').Browser | undefined
  let page: Promise<import('playwright-core').Page> | undefined
  async function start() {
    const { chromium } = await import('playwright-core')
    browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 8000 })
    return browser.newPage({ offline: true })
  }
  return {
    async load(data: Buffer) {
      const current = await (page ??= start())
      await current
        .evaluate(async (base64) => {
          const face = new FontFace(
            'FormaCheck',
            'url(data:application/octet-stream;base64,' + base64 + ')',
          )
          await Promise.race([face.load(), new Promise((_, reject) => setTimeout(reject, 5000))])
        }, data.toString('base64'))
        .catch(() => {
          throw Error('Chrome에서 글꼴을 읽을 수 없습니다.')
        })
    },
    async close() {
      await browser?.close()
    },
  }
}
