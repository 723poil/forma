import {
  mkdirSync,
  copyFileSync,
  constants,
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
import {
  bundleBytes,
  decodeBundle,
  diskPath,
  handle,
  isLinked,
  linkInfo,
  saveLocal,
} from './application/fileLinks.ts'
import { pack } from './application/bundle.ts'
import { updateFonts } from './application/sharedFontFiles.ts'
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
    if (typeof project === 'string' && project.startsWith('shared-')) return handle(project)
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
  if (isLinked(path)) {
    const raw = bundleBytes(diskPath(path))
    return { raw, revision: rev(raw) }
  }
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info) throw new FileIssue('missing', '파일이 없습니다.')
  if (!info.isFile()) throw new FileIssue('file_type', '일반 파일을 선택하세요.')
  checkSize(info.size)
  const raw = readFileSync(path)
  checkSize(raw.byteLength)
  return { raw, revision: rev(raw) }
}

function storedDoc(path: string, raw: Buffer) {
  return isLinked(path) ? decodeBundle(raw).doc : parseDocument(raw)
}
function localBytes(path: string, raw: Buffer) {
  return isLinked(path) ? Buffer.from(serialize(decodeBundle(raw).doc)) : raw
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
    const result = isLinked(path) ? decodeBundle(raw) : parseForDisplay(raw)
    const { doc } = result
    const json = 'json' in result ? result.json : serialize(doc)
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
    const doc = storedDoc(path, raw)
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
  let deferred = false
  const release = () => {
    closeSync(fd)
    if (!moved) unlinkSync(lock)
  }
  try {
    const result = run(fd, () => {
      renameSync(lock, path)
      moved = true
    })
    if (result instanceof Promise) {
      deferred = true
      return result.finally(release) as T
    }
    return result
  } finally {
    if (!deferred) release()
  }
}
const changed = () => new Conflict('파일이 변경되었습니다. 최신 버전을 확인하세요.')
export function checkpoint(path: string, expected: string, label: string) {
  return locked(diskPath(path), () => {
    const state = snapshot(path)
    if (state.revision !== expected) throw changed()
    const local = localBytes(path, state.raw)
    parseDocument(local)
    const id = preserve(path, 'manual', local, label)
    return { id, revision: state.revision }
  })
}

// The source lock spans verification and catalog changes, but never a user dialog.
export function withSource<T>(path: string, expected: string, run: (doc: Doc) => T) {
  return locked(diskPath(path), () => {
    const state = readExisting(path)
    if (state.revision !== expected) throw changed()
    return run(state.doc)
  })
}
export function publishBundle(dest: string, data: Buffer) {
  return locked(dest, (fd) => {
    writeFileSync(fd, data)
    fsyncSync(fd)
    try {
      linkSync(dest + '.lock.tmp', dest)
    } catch (e) {
      // Some File Provider volumes do not support hard links. Never replace a competing file.
      if (!['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP'].includes((e as NodeJS.ErrnoException).code ?? ''))
        throw e
      copyFileSync(dest + '.lock.tmp', dest, constants.COPYFILE_EXCL)
    }
  })
}

// Publish only a fully written file. A new destination must not already exist.
export function write(
  doc: Doc,
  expected: string | null,
  path = file,
  restore: boolean | 'version' = false,
) {
  const local = serialize(prepare(doc))
  const linked = isLinked(path)
  const dest = diskPath(path)
  const data = linked ? pack(doc) : local
  if (linked && !expected) throw Error('공유 파일을 먼저 여세요.')
  const writtenRevision = rev(data)
  if (restore && !expected) throw new Conflict('복구 대상 리비전이 필요합니다.')
  if (!linked) mkdirSync(dirname(path), { recursive: true })
  return locked(dest, (fd, commit) => {
    function mismatch(raw: Buffer) {
      if (restore || !expected || !/^([0-9a-f]{64})$/.test(expected)) throw changed()
      const disk = localBytes(path, raw)
      parseDocument(disk)
      const conflict = new Conflict('파일이 변경되어 두 버전을 보관했습니다.')
      conflict.pair = preserveConflict(path, disk, local)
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
        storedDoc(path, previous.raw)
      } catch (error) {
        if (restore !== true || !(error instanceof FileIssue) || !recoverable(error)) throw error
      }
    }
    if (previous && restore === true) {
      backup = backupPath(path, previous.revision)
      try {
        writeFileSync(backup, previous.raw, { flag: 'wx', mode: 0o600, flush: true })
        if (rev(readFileSync(backup)) !== expected) throw Error()
      } catch {
        throw new FileIssue(
          'backup',
          '백업을 만들 수 없습니다. 같은 이름의 파일이나 폴더와 저장 공간을 확인하세요.',
        )
      }
    }
    let prior: string | undefined
    if (previous) {
      if (restore === 'version')
        prior = preserve(path, 'restore', localBytes(path, previous.raw), '복원 직전')
      const cleanup =
        !restore && previous.revision !== writtenRevision
          ? automatic(path, localBytes(path, previous.raw))
          : undefined
      if (diskPath(path) !== dest) throw changed()
      const last = snapshot(path)
      if (last.revision !== expected) mismatch(last.raw)
      commit()
      cleanup?.()
    } else {
      linkSync(path + '.lock.tmp', path)
    }
    // Both serialization paths validated the bytes before publication.
    if (linked) {
      // A catalog refresh must never turn a completed save into a failed edit.
      try {
        const info = linkInfo(path)
        if (info.name !== doc.name || info.pages !== doc.pages.length || info.library !== !!doc.library)
          saveLocal(path, { ...info, name: doc.name, pages: doc.pages.length, library: !!doc.library })
      } catch {
        /* Reopening through Finder also refreshes these display values. */
      }
    }
    validatedRevision = writtenRevision
    const fontWarning = linked ? updateFonts(path, dest, doc, writtenRevision, expected!) : undefined
    return { doc, revision: writtenRevision, backup, prior, ...(fontWarning && { fontWarning }) }
  })
}
