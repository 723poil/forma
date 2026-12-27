import { createHash, randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { maxBytes, parseDocument } from '../src/format.ts'
import type { VersionEntry, VersionKind } from '../src/api/history.ts'

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
const interval = 10 * 60 * 1000
const autoBytes = 128 * 1024 * 1024
const folder = (path: string) => path + '.history'
const groupPattern = /^[0-9a-f]{64}$/
const invalid = () => Error('버전 기록이 손상되었거나 읽을 수 없습니다.')
type Item = { kind: VersionKind; raw: Buffer; label: string }

function directory(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (info && !info.isDirectory()) throw invalid()
  return !!info
}
function readFile(path: string, limit: number) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info?.isFile() || info.nlink !== 1 || info.size > limit) throw invalid()
  const bytes = readFileSync(path)
  if (bytes.length !== info.size) throw invalid()
  return bytes
}
function entries(root: string, key: string): VersionEntry[] {
  if (!groupPattern.test(key) || !directory(join(root, key))) throw invalid()
  const bytes = readFile(join(root, key, 'index.json'), 4096)
  if (digest(bytes) !== key) throw invalid()
  const { created, items } = JSON.parse(bytes.toString())
  if (
    !Number.isSafeInteger(created) ||
    !Array.isArray(items) ||
    !(
      (items.length === 1 && ['auto', 'manual', 'restore'].includes(items[0]?.kind)) ||
      (items.length === 2 && items[0]?.kind === 'disk' && items[1]?.kind === 'draft')
    )
  )
    throw invalid()
  return items.map(({ kind, revision, label, bytes }, i) => {
    if (
      typeof label !== 'string' ||
      label.length > 80 ||
      !Number.isInteger(bytes) ||
      bytes < 1 ||
      bytes > maxBytes ||
      typeof revision !== 'string' ||
      !groupPattern.test(revision)
    )
      throw invalid()
    return { id: key + '-' + i, kind, revision, label, bytes, created }
  })
}
export function catalog(path: string) {
  const root = folder(path)
  const versions: VersionEntry[] = []
  let unreadable = 0
  if (directory(root)) {
    for (const key of readdirSync(root)) {
      if (!groupPattern.test(key)) continue
      try {
        versions.push(...entries(root, key))
      } catch {
        unreadable++
      }
    }
  }
  versions.sort((a, b) => b.created - a.created)
  return { versions, unreadable }
}
export function version(path: string, id: string) {
  if (typeof id !== 'string' || !/^([0-9a-f]{64})-[01]$/.test(id)) throw Error('버전 ID를 확인하세요.')
  const root = folder(path),
    key = id.slice(0, 64),
    index = id.slice(-1)
  if (!directory(root)) throw invalid()
  const item = entries(root, key)[Number(index)]
  if (!item) throw invalid()
  const raw = readFile(join(root, key, index + '.json'), item.bytes)
  if (raw.length !== item.bytes || digest(raw) !== item.revision) throw invalid()
  return parseDocument(raw)
}

// A single directory rename publishes both sides of a conflict together.
function publish(path: string, items: Item[]) {
  const root = folder(path)
  if (!directory(root)) mkdirSync(root, { mode: 0o700 })
  const nonce = randomUUID()
  const metadata = JSON.stringify({
    created: Date.now(),
    nonce,
    items: items.map(({ kind, label, raw }) => ({
      kind,
      label,
      bytes: raw.length,
      revision: digest(raw),
    })),
  })
  const key = digest(metadata)
  const temp = join(root, nonce + '.tmp')
  mkdirSync(temp, { mode: 0o700 })
  const files: string[] = []
  function put(name: string, data: Buffer | string) {
    const target = join(temp, name)
    files.push(target)
    writeFileSync(target, data, { flag: 'wx', mode: 0o600, flush: true })
    if (digest(readFile(target, Buffer.byteLength(data))) !== digest(data)) throw invalid()
  }
  try {
    items.forEach(({ raw }, i) => put(i + '.json', raw))
    put('index.json', metadata)
    renameSync(temp, join(root, key))
  } catch (e) {
    for (const f of files)
      try {
        unlinkSync(f)
      } catch {}
    try {
      rmdirSync(temp)
    } catch {}
    throw e
  }
  return key
}
export function preserve(path: string, kind: 'manual' | 'restore', raw: Buffer, label: string) {
  if (!label.trim() || label.trim().length > 80) throw Error('버전 이름을 1~80자로 입력하세요.')
  return publish(path, [{ kind, raw, label: label.trim() }]) + '-0'
}
export function preserveConflict(path: string, disk: Buffer, draft: string) {
  const key = publish(path, [
    { kind: 'disk', raw: disk, label: '먼저 저장된 파일' },
    { kind: 'draft', raw: Buffer.from(draft), label: '저장하지 못한 초안' },
  ])
  return { disk: key + '-0', draft: key + '-1', revision: digest(disk) }
}

export function expiredAutomatic(saved: VersionEntry[], incomingBytes: number) {
  let bytes = incomingBytes
  return saved.filter((item, i) => {
    bytes += item.bytes
    return i >= 19 || bytes > autoBytes
  })
}
export function automatic(path: string, raw: Buffer) {
  const saved = catalog(path).versions.filter((v) => v.kind === 'auto')
  if (saved.length && Date.now() >= saved[0].created && Date.now() - saved[0].created < interval) return
  publish(path, [{ kind: 'auto', raw, label: '자동 보관' }])
  // Delete only checked, superseded automatic snapshots after the document commit.
  return () => {
    for (const item of expiredAutomatic(saved, raw.length)) {
      try {
        version(path, item.id)
        const dir = join(folder(path), item.id.slice(0, 64))
        const retired = join(folder(path), randomUUID() + '.tmp')
        renameSync(dir, retired)
        unlinkSync(join(retired, '0.json'))
        unlinkSync(join(retired, 'index.json'))
        rmdirSync(retired)
      } catch {
        /* A failed cleanup cannot undo a committed document. */
      }
    }
  }
}
