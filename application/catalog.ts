import { fontUsage, isLocalFont, type FontImpact } from '../src/fontNames.ts'
import { randomUUID } from 'node:crypto'
import { lstatSync, chmodSync } from 'node:fs'
import { createRequire as loadModule } from 'node:module'
import type { DatabaseSync } from 'node:sqlite'
import type { Catalog, DesignFile, Folder, Organize } from '../src/api/projects.ts'
import {
  base,
  displayDocument,
  managedProjects,
  projectPath,
  readExisting,
  write,
  Conflict,
} from '../store.ts'
import { diskPath, handle, links, locationOf, isLinked, needsDownload } from './fileLinks.ts'
import { requireCommand } from './access.ts'

const filename = base + '.catalog.sqlite'
const summaries = new Map<
  string,
  { stamp: string; row: Omit<DesignFile, 'folder' | 'favorite' | 'trash'> }
>()

function database<T>(change: boolean, run: (db?: DatabaseSync) => T): T {
  const info = lstatSync(filename, { throwIfNoEntry: false })
  if (!info && !change) return run()
  if (info && (!info.isFile() || info.nlink !== 1)) throw Error('작업 공간 목록 파일을 확인하세요.')
  const { DatabaseSync } = loadModule(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
  const db = new DatabaseSync(filename, { readOnly: !change })
  try {
    if (!info) chmodSync(filename, 0o600)
    db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF')
    if (change)
      db.exec(`CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, folder TEXT REFERENCES folders(id), favorite INTEGER DEFAULT 0, trash INTEGER DEFAULT 0);
      BEGIN IMMEDIATE`)
    const result = run(db)
    if (change) db.exec('COMMIT')
    return result
  } finally {
    db.close()
  }
}

export function filePath(id: string) {
  if (typeof id !== 'string' || id === 'forma') throw Error('파일 ID를 확인하세요.')
  return id.startsWith('copy:') ? projectPath(null, id.slice(5)) : projectPath(id, null)
}

export function projectSummary(id: string, path: string) {
  const info = lstatSync(diskPath(path), { bigint: true })
  const stamp = [info.dev, info.ino, info.ctimeNs, info.mtimeNs, info.size].join('/')
  let summary = summaries.get(id)
  if (summary?.stamp !== stamp) {
    const state = displayDocument(path)!
    if (state.error) throw state.error
    const { doc, revision } = state
    summary = {
      stamp,
      row: {
        id,
        name: doc.name,
        pages: doc.pages.length,
        revision,
        modified: Number(info.mtimeMs),
        bytes: Number(info.size),
        library: !!doc.library,
      },
    }
    summaries.set(id, summary)
  }
  return summary.row
}

export function workspaceAvailable() {
  if (!lstatSync(base, { throwIfNoEntry: false })) return false
  try {
    return !database(
      false,
      (db) => db?.prepare('SELECT trash FROM files WHERE id=?').get('workspace')?.trash,
    )
  } catch {
    // Keep the editor available when the catalog itself needs recovery.
    return true
  }
}

export function catalog(cli = false): Catalog {
  const { folders, meta } = database(false, (db) => ({
    folders: (db?.prepare('SELECT id,name FROM folders ORDER BY name').all() ?? []) as Folder[],
    meta: new Map(
      db
        ?.prepare('SELECT * FROM files')
        .all()
        .map((row) => [row.id, row]),
    ),
  }))
  const files: DesignFile[] = []
  for (const { id, path } of [{ id: 'workspace', path: base }, ...managedProjects()]) {
    if (id === 'workspace' && !lstatSync(path, { throwIfNoEntry: false })) continue
    const row = meta.get(id)
    const flags = { folder: String(row?.folder ?? ''), favorite: !!row?.favorite, trash: !!row?.trash }
    if (cli) {
      try {
        requireCommand(path, 'get')
      } catch {
        continue
      }
      if (flags.trash) continue
    }
    try {
      files.push({ ...projectSummary(id, path), ...flags })
    } catch {
      files.push({
        id,
        name: id === 'workspace' ? '기본 작업' : '열 수 없는 문서',
        error: '파일을 확인하세요.',
        pages: 0,
        modified: 0,
        bytes: 0,
        library: false,
        ...flags,
      })
    }
  }
  for (const link of links()) {
    if (link.hidden) continue
    const path = handle(link.id)
    if (cli) {
      try {
        requireCommand(path, 'get')
      } catch {
        continue
      }
    }
    const row = meta.get(link.id)
    const location = locationOf(link.path)
    const flags = {
      folder: String(row?.folder ?? ''),
      favorite: !!row?.favorite,
      trash: false,
      location,
    }
    try {
      const actual = diskPath(path)
      if (needsDownload(actual)) {
        files.push({
          ...flags,
          id: link.id,
          name: link.name,
          pages: link.pages,
          library: link.library,
          bytes: 0,
          modified: 0,
          error: '다운로드 필요',
          download: true,
        })
        continue
      }
      const stat = lstatSync(actual)
      if (!stat.isFile() || stat.nlink !== 1 || !stat.size) throw Error()
      files.push({
        ...flags,
        id: link.id,
        name: link.name,
        pages: link.pages,
        library: link.library,
        bytes: stat.size,
        modified: stat.mtimeMs,
      })
    } catch {
      files.push({
        ...flags,
        id: link.id,
        name: link.name,
        pages: 0,
        library: false,
        bytes: 0,
        modified: 0,
        error: '파일을 찾을 수 없음',
      })
    }
  }
  return { folders, files: files.sort((a, b) => b.modified - a.modified) }
}

function label(name: string) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 200)
    throw Error('이름을 1~200자로 입력하세요.')
  return name.trim().normalize()
}

export function organize(input: Organize, cli = false): { id: string } {
  if (!input || typeof input !== 'object') throw Error('작업을 확인하세요.')
  return database(true, (db) => {
    if (!db) throw Error('목록을 열 수 없습니다.')
    if (input.action === 'folder' || input.action === 'rename-folder') {
      const name = label(input.name)
      const id = input.action === 'folder' ? randomUUID() : input.id
      if (db.prepare('SELECT 1 FROM folders WHERE name=? AND id<>?').get(name, id))
        throw Error('이미 있는 프로젝트입니다.')
      if (input.action === 'folder') db.prepare('INSERT INTO folders VALUES(?,?)').run(id, name)
      else if (!db.prepare('UPDATE folders SET name=? WHERE id=?').run(name, id).changes)
        throw Error('프로젝트를 확인하세요.')
      return { id }
    }
    const { id } = input
    if (input.action === 'remove-folder') {
      if (db.prepare('SELECT 1 FROM files WHERE folder=?').get(id))
        throw Error('휴지통을 포함해 파일을 먼저 이동하세요.')
      if (!db.prepare('DELETE FROM folders WHERE id=?').run(id).changes)
        throw Error('프로젝트를 확인하세요.')
      return { id }
    }
    const path = filePath(id)
    if (isLinked(path) && input.action !== 'favorite') throw Error('연결 파일은 Finder에서 관리하세요.')
    if (cli) {
      requireCommand(path, 'get')
      requireCommand(path, 'project')
    }
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) throw Error('파일을 찾을 수 없습니다.')
    db.prepare('INSERT OR IGNORE INTO files(id) VALUES(?)').run(id)
    if (input.action === 'move') {
      if (
        typeof input.folder !== 'string' ||
        (input.folder && !db.prepare('SELECT 1 FROM folders WHERE id=?').get(input.folder))
      )
        throw Error('프로젝트를 확인하세요.')
      db.prepare('UPDATE files SET folder=? WHERE id=?').run(input.folder || null, id)
    } else if (input.action === 'trash' || input.action === 'favorite') {
      if (typeof input.value !== 'boolean') throw Error('파일 상태를 확인하세요.')
      db.prepare(
        input.action === 'trash'
          ? 'UPDATE files SET trash=? WHERE id=?'
          : 'UPDATE files SET favorite=? WHERE id=?',
      ).run(Number(input.value), id)
    } else if (input.action === 'rename' || input.action === 'duplicate') {
      if (cli) requireCommand(path, input.action === 'rename' ? 'set' : 'import')
      const { doc, revision } = readExisting(path)
      if (revision !== input.revision) throw new Conflict('파일이 변경되었습니다. 목록을 다시 여세요.')
      doc.name = label(input.name)
      if (input.action === 'rename') write(doc, revision, path)
      else {
        const target = randomUUID()
        db.prepare('INSERT INTO files(id,folder) SELECT ?,folder FROM files WHERE id=?').run(target, id)
        write(doc, null, projectPath(target, null))
        return { id: target }
      }
    } else throw Error('지원하지 않는 작업입니다.')
    return { id }
  })
}

export function inFolder(data: Catalog, name?: string) {
  if (!name) return data.files
  const folder = data.folders.find((v) => v.id === name || v.name === name)
  if (!folder) throw Error('프로젝트를 찾을 수 없습니다.')
  return data.files.filter((v) => v.folder === folder.id)
}

export function assignNew<T>(id: string, folder: string | undefined, create: () => T) {
  if (!folder) return create()
  return database(true, (db) => {
    if (typeof folder !== 'string' || !db?.prepare('SELECT 1 FROM folders WHERE id=?').get(folder))
      throw Error('프로젝트를 확인하세요.')
    db.prepare('INSERT INTO files(id,folder) VALUES(?,?)').run(id, folder)
    return create()
  })
}

// Only inspect available workspace documents on demand. Never open a placeholder
// or use read(), which may create a missing workspace.
export function fontImpact(name: string): FontImpact {
  if (!isLocalFont(name)) throw Error('등록 이름을 확인하세요.')
  const impact: FontImpact = { projects: [], unchecked: [] }
  for (const row of catalog().files) {
    if (row.trash) continue
    if (row.error || row.download) {
      impact.unchecked.push(row.id)
      continue
    }
    try {
      const { doc } = readExisting(filePath(row.id))
      if (fontUsage(doc).has(name)) impact.projects.push({ id: row.id, name: doc.name })
    } catch {
      impact.unchecked.push(row.id)
    }
  }
  return impact
}
