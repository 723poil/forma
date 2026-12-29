import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync, realpathSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import {
  base,
  designFile,
  copyPath,
  projectPath,
  managedProjects,
  Conflict,
  readExisting,
  revision,
  write,
} from '../store.ts'
import { projectSummary, workspaceAvailable } from './catalog.ts'
import { mergeLibrary, normalized, type MergeRow } from '../src/merge.ts'
import { maxBytes } from '../src/format.ts'
import type { Doc } from '../src/model.ts'
import type { SyncAction, SyncInfo, SyncPlan } from '../src/api/sync.ts'
import { requireCommand, protectLibrary } from './access.ts'

type Subscription = {
  version: 1
  connection: string
  target: string
  source: string
  name: string
  components?: string[]
  sourceRevision: string
  rows: (MergeRow & { hash: string })[]
  cli: boolean
}
const config = (path: string) => path + '.library-sync'
const digest = (value: unknown) => createHash('sha256').update(normalized(value)).digest('hex')
function definition(doc: Doc, r: MergeRow) {
  return (
    r.kind === 'token'
      ? doc.library?.tokens
      : r.kind === 'style'
        ? doc.library?.styles
        : doc.library?.components
  )?.[r.target]
}
function load(path: string): Subscription | undefined {
  const info = lstatSync(config(path), { throwIfNoEntry: false })
  if (!info) return
  const invalid = () => Error('라이브러리 연결 설정을 확인하세요.')
  if (!info.isFile() || info.size > maxBytes) throw invalid()
  const s = JSON.parse(readFileSync(config(path), 'utf8')) as Subscription
  if (
    s?.version !== 1 ||
    s.target !== path ||
    typeof s.source !== 'string' ||
    resolve(s.source) !== s.source ||
    typeof s.cli !== 'boolean' ||
    typeof s.connection !== 'string' ||
    !s.connection ||
    typeof s.sourceRevision !== 'string' ||
    !Array.isArray(s.rows) ||
    s.rows.some(
      (r) =>
        !r ||
        !['component', 'token', 'style'].includes(r.kind) ||
        typeof r.hash !== 'string' ||
        ![r.target, r.id].every((k) => typeof k === 'string' && /^[a-z][a-z0-9-]{0,49}$/.test(k)),
    )
  )
    throw invalid()
  return s
}
function checkChain(target: string, source: string) {
  const seen = new Set([realpathSync(target)])
  let next: string | undefined = source
  while (next) {
    const path = realpathSync(next)
    if (seen.has(path) || seen.size > 16)
      throw Error('같은 프로젝트, 순환 연결 또는 연결 깊이 초과입니다.')
    seen.add(path)
    next = load(next)?.source
  }
}
function checkLocal(doc: Doc, s: Subscription) {
  for (const row of s.rows) {
    const current = definition(doc, row)
    if (
      !current ||
      (row.kind === 'component' && doc.library?.sources?.[row.target]) ||
      digest(current) !== row.hash
    )
      throw new Conflict(
        '이 프로젝트에서 ‘' + row.target + '’ 정의를 수정했습니다. 변경을 되돌리거나 연결을 해제하세요.',
      )
  }
}
function publicInfo(s: Subscription, rev: string): SyncInfo {
  return {
    connection: s.connection,
    name: s.name,
    revision: rev,
    sourceRevision: s.sourceRevision,
    components: s.components,
    rows: s.rows.map(({ hash, ...row }) => row),
  }
}
function authorize(target: string, source?: string) {
  requireCommand(target, 'library-sync')
  requireCommand(target, 'get')
  if (source) requireCommand(source, 'get')
}
function message(e: unknown) {
  if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '원본 파일을 찾을 수 없습니다.'
  return (e as Error).message
}
export function syncStatus(target: string, cli = false): SyncInfo {
  if (cli) authorize(target)
  const s = load(target)
  if (!s) return { revision: revision(target), rows: [] }
  const current = readExisting(target)
  const status = publicInfo(s, current.revision)
  try {
    if (cli || s.cli) authorize(target, s.source)
    checkLocal(current.doc, s)
    const pending = revision(s.source) !== s.sourceRevision
    if (pending) {
      const source = readExisting(s.source)
      checkChain(target, s.source)
      const next = mergeLibrary(current.doc, source.doc, s.components, s.rows)
      if (cli || s.cli) protectLibrary(target, current.doc, next.doc, true)
    }
    return { ...status, pending }
  } catch (e) {
    return { ...status, error: message(e) }
  }
}
// HTTP clients can only name the same local projects as /api/document.
function project(id: string) {
  if (id === 'workspace') return base
  if (id === 'forma') return designFile
  if (typeof id === 'string' && id.startsWith('copy:')) return copyPath(id.slice(5))
  return projectPath(id, null)
}
export function linkedCopies() {
  return managedProjects().flatMap(({ id }) => {
    try {
      const path = project(id)
      return lstatSync(config(path), { throwIfNoEntry: false })?.isFile() ? [path] : []
    } catch {
      return []
    }
  })
}
export function projects(target: string) {
  const ids = [
    ...(workspaceAvailable() ? ['workspace'] : []),
    'forma',
    ...managedProjects().map((item) => item.id),
  ]
  return ids.flatMap((id) => {
    try {
      const path = project(id)
      if (path === target || !lstatSync(path, { throwIfNoEntry: false })?.isFile()) return []
      const name =
        id === 'workspace'
          ? '기본 작업'
          : id === 'forma'
            ? 'Forma 디자인'
            : projectSummary(id, path).name + ', ' + id.replace(/^copy:/, '').slice(0, 8)
      return [{ id, name }]
    } catch {
      return []
    }
  })
}
function validate(input: SyncAction) {
  if (!input || !['plan', 'link', 'pull', 'unlink'].includes(input.action))
    throw Error('동기화 작업을 확인하세요.')
  const allowed = ['action']
  if (input.action === 'plan' || input.action === 'link') {
    allowed.push('source', 'components')
    if (typeof input.source !== 'string' || !input.source) throw Error('원본을 선택하세요.')
  } else allowed.push('connection')
  if (input.action !== 'plan') allowed.push('revision')
  if (input.action === 'link') allowed.push('sourceRevision')
  if (Object.keys(input).some((k) => !allowed.includes(k))) throw Error('동기화 입력을 확인하세요.')
}
export function syncLibrary(target: string, input: SyncAction, cli = false): SyncPlan {
  validate(input)
  if (cli) authorize(target)
  const lock = config(target) + '.lock.tmp'
  const plan = input.action === 'plan'
  if (!plan) {
    try {
      writeFileSync(lock, '', { flag: 'wx', mode: 0o600 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Conflict('동기화가 진행 중입니다.')
      throw e
    }
  }
  let published = false
  try {
    const current = readExisting(target)
    const previous = load(target)
    if (input.action !== 'plan' && input.revision !== current.revision)
      throw new Conflict('대상 프로젝트가 변경되었습니다.')
    if (input.action === 'pull' || input.action === 'unlink') {
      if (!previous || input.connection !== previous.connection)
        throw new Conflict('연결이 변경되었습니다.')
      if (input.action === 'unlink') {
        unlinkSync(config(target))
        return { revision: current.revision, rows: [] }
      }
    } else if (previous) throw new Conflict('이전 연결을 먼저 해제하세요.')
    const fresh = input.action === 'plan' || input.action === 'link'
    const source = fresh ? (cli ? resolve(input.source) : project(input.source)) : previous!.source
    const components = fresh ? input.components : previous!.components
    if (cli || previous?.cli) authorize(target, source)
    checkChain(target, source)
    const origin = readExisting(source)
    if (input.action === 'link' && origin.revision !== input.sourceRevision)
      throw new Conflict('원본 프로젝트가 변경되었습니다.')
    if (previous) checkLocal(current.doc, previous)
    const { doc, rows } = mergeLibrary(current.doc, origin.doc, components, previous?.rows ?? [])
    const label = basename(source).replace(/^forma-copy-([0-9a-f]{8})-.*\.json$/, '사본 $1')
    const name = origin.doc.name + ' (' + label + ')'
    if (plan)
      return {
        revision: current.revision,
        sourceRevision: origin.revision,
        rows,
        name,
        components,
        choices: Object.entries(origin.doc.library!.components).map(([id, c]) => ({ id, name: c.name })),
      }
    if (cli || previous?.cli) protectLibrary(target, current.doc, doc, true)
    const link: Subscription = {
      version: 1,
      connection: previous?.connection ?? randomUUID(),
      target,
      source,
      name,
      components,
      sourceRevision: origin.revision,
      rows: rows.map((row) => ({ ...row, hash: digest(definition(doc, row)) })),
      cli: previous?.cli ?? cli,
    }
    if (previous && link.sourceRevision === previous.sourceRevision)
      return publicInfo(previous, current.revision)
    const payload = JSON.stringify(link)
    if (Buffer.byteLength(payload) > maxBytes) throw Error('연결 정보가 너무 큽니다.')
    writeFileSync(lock, payload, { flush: true })
    if (revision(source) !== origin.revision || revision(target) !== current.revision)
      throw new Conflict('프로젝트가 변경되었습니다.')
    const rev =
      rows.some((r) => !r.reuse) || !current.doc.library
        ? write(doc, current.revision, target).revision
        : current.revision
    renameSync(lock, config(target))
    published = true
    return publicInfo(link, rev)
  } finally {
    if (!plan && !published) unlinkSync(lock)
  }
}
// Idle subscriptions only need a stat. Recheck the byte revision before each write.
const unchanged = new Map<string, string>()
export function pollLibrary(target: string, cli = false) {
  const s = load(target)
  if (!s) {
    unchanged.delete(target)
    return
  }
  if (cli || s.cli) authorize(target, s.source)
  const info = lstatSync(s.source, { bigint: true, throwIfNoEntry: false })
  if (!info?.isFile()) throw Error('원본 파일을 확인하세요.')
  const key = [s.connection, s.sourceRevision, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':')
  if (unchanged.get(target) === key) return
  if (revision(s.source) === s.sourceRevision) {
    unchanged.set(target, key)
    return
  }
  return syncLibrary(
    target,
    { action: 'pull', connection: s.connection, revision: revision(target) },
    cli,
  )
}
