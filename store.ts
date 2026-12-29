import {
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  openSync,
  closeSync,
  unlinkSync,
  linkSync,
  existsSync,
  lstatSync,
  fsyncSync,
} from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import { automatic, digest as rev, preserve, preserveConflict } from './application/versions.ts'
import type { ConflictPair } from './src/api/history.ts'
import { studio } from './examples/studio.ts'
import { prepare, FileIssue, type Doc } from './src/model.ts'
import { backupPath, checkSize, parseDocument, parseForDisplay, serialize } from './src/format.ts'

export const base = resolve(process.env.FORMA_FILE || 'designs/workspace.json')
export const designFile = resolve(process.env.FORMA_DESIGN_FILE || 'projects/forma.json')
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
function managed(kind: 'copy' | 'project', id: string) {
  if (typeof id !== 'string' || !uuid.test(id))
    throw Error(kind === 'copy' ? '사본 ID를 확인하세요.' : '프로젝트 ID를 확인하세요.')
  const path = join(dirname(base), 'forma-' + kind + '-' + id + '.json')
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (info && (!info.isFile() || info.nlink !== 1))
    throw new FileIssue('file_type', '연결된 파일은 열 수 없습니다.')
  return path
}
export const copyPath = (id: string) => managed('copy', id)
export function projectPath(project: string | null, copy: string | null) {
  if (copy !== null && project === null) return copyPath(copy)
  if (copy === null && project !== null) {
    if (project === 'forma') return designFile
    if (project === 'workspace') return base
    return managed('project', project)
  }
  throw Error('프로젝트 ID를 확인하세요.')
}

export function managedProjects() {
  const dir = dirname(base)
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return []
  return readdirSync(dir).flatMap((name) => {
    const match = /^forma-(copy|project)-([0-9a-f-]{36})\.json$/.exec(name)
    if (!match || !uuid.test(match[2])) return []
    const path = join(dir, name)
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (path === base || path === designFile || !info?.isFile() || info.nlink !== 1) return []
    return [{ id: (match[1] === 'copy' ? 'copy:' : '') + match[2], path }]
  })
}
export const file =
  process.env.FORMA_COPY === undefined && process.env.FORMA_PROJECT === undefined
    ? base
    : projectPath(process.env.FORMA_PROJECT ?? null, process.env.FORMA_COPY ?? null)
export class Conflict extends Error {
  pair?: ConflictPair
}

function snapshot(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info) throw new FileIssue('missing', '파일이 없습니다.')
  if (!info.isFile()) throw new FileIssue('file_type', '일반 파일을 선택하세요.')
  checkSize(info.size)
  const raw = readFileSync(path)
  checkSize(raw.byteLength)
  return { raw, revision: rev(raw) }
}

export function revision(path = file) {
  return snapshot(path).revision
}

// Keep only the most recently verified content digest, never a mutable document.
let validatedRevision: string | undefined

// The catalog and editor may request the same large document back to back.
// Never retain mutable objects or use the file's timestamps as a cache key.
let recentJSON: { revision: string; json: string } | undefined
let expiry: NodeJS.Timeout | undefined
export function displayDocument(path: string, expected?: string) {
  const { raw, revision } = snapshot(path)
  if (revision === expected) return
  try {
    if (recentJSON?.revision === revision) {
      validatedRevision = revision
      const { json } = recentJSON
      let doc: Doc | undefined
      return {
        revision,
        json,
        get doc(): Doc {
          return (doc ??= JSON.parse(json) as Doc)
        },
      }
    }
    const { doc, json } = parseForDisplay(raw)
    validatedRevision = revision
    // The editor's theme request races the project read on startup.
    if (path !== designFile && raw.length >= 1024 * 1024 && json.length <= 16 * 1024 * 1024) {
      recentJSON = { revision, json }
      clearTimeout(expiry)
      expiry = setTimeout(() => {
        recentJSON = undefined
      }, 30000).unref()
    }
    return { doc, revision, json }
  } catch (error) {
    if (!(error instanceof FileIssue)) throw error
    return { error, revision }
  }
}

export function inspect(path: string) {
  return inspectIfChanged(path)!
}

export function inspectIfChanged(path: string, expected?: string) {
  const { raw, revision } = snapshot(path)
  if (revision === expected) return undefined
  try {
    const doc = parseDocument(raw)
    validatedRevision = revision
    return { doc, revision }
  } catch (error) {
    if (!(error instanceof FileIssue)) throw error
    return { error, revision }
  }
}

export function readExisting(path: string) {
  const result = inspect(path)
  if (result.error) throw result.error
  return { doc: result.doc!, revision: result.revision }
}

export function read() {
  if (
    !process.versions.electron &&
    process.env.FORMA_FILE &&
    !existsSync(file) &&
    file === base &&
    file !== designFile
  ) {
    try {
      return write(studio(), null)
    } catch (e) {
      if (!(e instanceof Conflict) || !existsSync(file)) throw e
    }
  }
  return readExisting(file)
}

export function recoverable(error: FileIssue) {
  return !['future_version', 'version', 'too_large', 'migration'].includes(error.code)
}

export function replacement(path: string) {
  const current = inspect(path)
  if (current.error && !recoverable(current.error)) throw current.error
  return { revision: current.revision, backup: backupPath(path, current.revision) }
}

function locked<T>(path: string, run: (fd: number, commit: () => void) => T) {
  const lock = path + '.lock.tmp'
  let fd
  try {
    fd = openSync(lock, 'wx', 0o600)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Conflict('다른 편집이 진행 중입니다.')
    throw e
  }
  let moved = false
  try {
    return run(fd, () => {
      renameSync(lock, path)
      moved = true
    })
  } finally {
    closeSync(fd)
    if (!moved) unlinkSync(lock)
  }
}
const changed = () => new Conflict('파일이 변경되었습니다. 최신 버전을 확인하세요.')
export function checkpoint(path: string, expected: string, label: string) {
  return locked(path, () => {
    const state = snapshot(path)
    if (state.revision !== expected) throw changed()
    parseDocument(state.raw)
    const id = preserve(path, 'manual', state.raw, label)
    return { id, revision: state.revision }
  })
}

// Publish only a fully written file. A new destination must not already exist.
export function write(
  doc: Doc,
  expected: string | null,
  path = file,
  restore: boolean | 'version' = false,
) {
  const data = serialize(prepare(doc))
  const writtenRevision = rev(data)
  if (restore && !expected) throw new Conflict('복구 대상 리비전이 필요합니다.')
  mkdirSync(dirname(path), { recursive: true })
  return locked(path, (fd, commit) => {
    function mismatch(raw: Buffer) {
      if (restore || !expected || !/^([0-9a-f]{64})$/.test(expected)) throw changed()
      parseDocument(raw)
      const conflict = new Conflict('파일이 변경되어 두 버전을 보관했습니다.')
      conflict.pair = preserveConflict(path, raw, data)
      throw conflict
    }
    if (expected === null && existsSync(path)) throw new Conflict('이미 있는 파일입니다.')
    const previous = expected === null ? undefined : snapshot(path)
    if (previous && previous.revision !== expected) mismatch(previous.raw)
    writeFileSync(fd, data)
    fsyncSync(fd)
    let backup
    if (previous && (restore || previous.revision !== validatedRevision)) {
      try {
        parseDocument(previous.raw)
      } catch (error) {
        if (restore !== true || !(error instanceof FileIssue) || !recoverable(error)) throw error
      }
    }
    if (previous && restore === true) {
      backup = backupPath(path, previous.revision)
      try {
        writeFileSync(backup, previous.raw, { flag: 'wx', mode: 0o600, flush: true })
        if (revision(backup) !== expected) throw Error()
      } catch {
        throw new FileIssue(
          'backup',
          '백업을 만들 수 없습니다. 같은 이름의 파일이나 폴더와 저장 공간을 확인하세요.',
        )
      }
    }
    let prior: string | undefined
    if (previous) {
      if (restore === 'version') prior = preserve(path, 'restore', previous.raw, '복원 직전')
      const cleanup =
        !restore && previous.revision !== writtenRevision ? automatic(path, previous.raw) : undefined
      const last = snapshot(path)
      if (last.revision !== expected) mismatch(last.raw)
      commit()
      cleanup?.()
    } else {
      linkSync(path + '.lock.tmp', path)
    }
    // These exact bytes came from serialize(prepare(doc)) above.
    validatedRevision = writtenRevision
    return { doc, revision: writtenRevision, backup, prior }
  })
}
