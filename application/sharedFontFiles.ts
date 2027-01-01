import {
  closeSync,
  constants,
  copyFileSync,
  fstatSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fontUsage, isLocalFont, maxFontBytes, type LocalFont } from '../src/fontNames.ts'
import type { Doc } from '../src/model.ts'
import { bundleBytes, diskPath, linksDir, needsDownload, saveLocal } from './fileLinks.ts'
import { fontBytes, listFonts } from './fonts.ts'
import { digest } from './versions.ts'

export type FontRef = { name: LocalFont; id: string }
const limit = 1024 * 1024
const hash = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const changed = '문서나 글꼴 목록이 바뀌었습니다. 다시 확인하세요.'
export const mismatch = '글꼴 목록과 문서의 리비전이 다릅니다. 동기화 후 다시 시도하세요.'
const pending = '공유 글꼴을 찾을 수 없습니다. Finder에서 다운로드한 뒤 다시 시도하세요.'

// Never expose a native error (and thus the user's file paths) to the editor.
export class FontIssue extends Error {}
export function reason(error: unknown) {
  if (error instanceof FontIssue) return error.message
  if ((error as NodeJS.ErrnoException)?.code === 'ENOSPC') return '글꼴을 저장할 공간이 부족합니다.'
  return '공유 글꼴을 처리하지 못했습니다. 폴더 권한과 동기화 상태를 확인하세요.'
}

function read(path: string, max: number) {
  const before = lstatSync(path, { throwIfNoEntry: false })
  if (!before) {
    if (needsDownload(path)) throw new FontIssue(pending)
    return
  }
  if (!before.isFile() || before.nlink !== 1)
    throw new FontIssue('글꼴과 목록은 링크가 없는 일반 파일이어야 합니다.')
  if (!before.size) throw new FontIssue(pending)
  if (before.size > max) throw new FontIssue('공유 글꼴이나 목록의 크기 제한을 초과했습니다.')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (before.dev !== stat.dev || before.ino !== stat.ino || before.size !== stat.size)
      throw new FontIssue(changed)
    const data = readFileSync(fd)
    if (data.length !== before.size) throw new FontIssue(changed)
    return data
  } finally {
    closeSync(fd)
  }
}
function json(data: Buffer) {
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw new FontIssue('글꼴 목록을 읽을 수 없습니다.')
  }
}
export function refs(value: unknown): FontRef[] {
  if (
    !Array.isArray(value) ||
    value.length > 1024 ||
    value.some((f) => !isLocalFont(f?.name) || !hash(f.id) || Object.keys(f).length !== 2) ||
    new Set(value.map((f) => f.name)).size !== value.length
  )
    throw new FontIssue('글꼴 목록의 등록 이름과 파일 ID를 확인하세요.')
  return value.map(({ name, id }) => ({ name, id }))
}

export function manifest(file: string) {
  const raw = read(file + '.fonts.json', limit)
  if (!raw) return
  const value = json(raw)
  if (
    value?.format !== 'forma-shared-fonts' ||
    value.version !== 1 ||
    !hash(value.revision) ||
    Object.keys(value).length !== 4
  )
    throw new FontIssue('지원하지 않는 글꼴 목록입니다. 기존 파일을 유지합니다.')
  return { revision: value.revision as string, fonts: refs(value.fonts), token: digest(raw) }
}

export const folderId = (file: string) => digest(dirname(file))
export function folderPermission(file: string, enabled?: boolean) {
  const path = join(linksDir(), 'font-folder-' + folderId(file) + '.json')
  if (enabled !== undefined) saveLocal(path, enabled)
  const raw = read(path, 16)
  return !!raw && json(raw) === true
}
function policy(target: string, file: string) {
  const raw = read(target + '.fonts', limit)
  const value = raw && json(raw)
  return value?.key === digest(file)
    ? { fonts: refs(value.fonts), removed: refs(value.removed) }
    : { fonts: [], removed: [] }
}
export function selection(target: string, file: string, fonts?: FontRef[]) {
  const previous = policy(target, file)
  if (!fonts) return previous.fonts
  // Remove only references this Mac previously published. Preserve additions
  // from another Mac, including those made while this one was offline.
  const published = new Map([...previous.fonts, ...previous.removed].map((f) => [f.name, f]))
  const removed = [...published.values()].filter(
    (item) => !fonts.some((f) => f.name === item.name && f.id === item.id),
  )
  saveLocal(target + '.fonts', { key: digest(file), fonts, removed })
  return fonts
}

// Stage the complete bytes first. On volumes that cannot create hard links,
// COPYFILE_EXCL still protects a file published by a competing writer.
function publish(path: string, data: Buffer | string, replace: boolean, check: () => void) {
  const temp = join(dirname(path), '.forma-fonts-' + randomUUID() + '.tmp')
  const fd = openSync(temp, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, data)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    check()
    if (replace) return renameSync(temp, path)
    try {
      linkSync(temp, path)
    } catch (error) {
      if (
        !['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP'].includes(
          (error as NodeJS.ErrnoException).code ?? '',
        )
      )
        throw error
      copyFileSync(temp, path, constants.COPYFILE_EXCL)
    }
  } finally {
    if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp)
  }
}

function directory(file: string, create: boolean) {
  const dir = join(dirname(file), 'fonts')
  const stat = lstatSync(dir, { throwIfNoEntry: false })
  if (!stat) {
    if (!create || needsDownload(dir)) throw new FontIssue(pending)
    mkdirSync(dir, { mode: 0o700 })
  }
  if (!lstatSync(dir).isDirectory() || realpathSync(dir) !== dir)
    throw new FontIssue('공유 글꼴 폴더에 링크를 사용할 수 없습니다.')
  return dir
}
export function sharedBytes(file: string, id: string, copy?: () => Buffer) {
  if (!hash(id)) throw new FontIssue('글꼴 파일 ID를 확인하세요.')
  const dir = directory(file, !!copy)
  const path = join(dir, id)
  let data = read(path, maxFontBytes)
  if (!data && copy) {
    const bytes = copy()
    if (digest(bytes) !== id || bytes.length > maxFontBytes) throw new FontIssue(changed)
    directory(file, false)
    try {
      publish(path, bytes, false, () => directory(file, false))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    data = read(path, maxFontBytes)
  }
  if (!data) throw new FontIssue(pending)
  if (digest(data) !== id) throw new FontIssue('공유 글꼴의 해시가 다릅니다. 기존 파일을 유지합니다.')
  return data
}

export function verify(target: string, file: string, revision: string, token?: string) {
  if (
    diskPath(target) !== file ||
    digest(bundleBytes(file)) !== revision ||
    manifest(file)?.token !== token
  )
    throw new FontIssue(changed)
}

// Saving on the receiving Mac carries forward valid references without granting
// permission to copy anything from that Mac's registry.
function publishFonts(target: string, file: string, doc: Doc, revision: string, previous: string) {
  const { fonts: selected, removed } = policy(target, file)
  const old = manifest(file)
  if (!old && !selected.length) return
  if (old && old.revision !== previous && old.revision !== revision) throw new FontIssue(mismatch)
  const used = fontUsage(doc)
  const byName = new Map<LocalFont, FontRef>()
  for (const ref of old?.fonts ?? [])
    if (used.has(ref.name) && !removed.some((r) => r.name === ref.name && r.id === ref.id))
      byName.set(ref.name, ref)
  const active = selected.filter((f) => used.has(f.name))
  for (const ref of active) {
    const existing = byName.get(ref.name)
    if (existing && existing.id !== ref.id)
      throw new FontIssue('공유 목록에 같은 이름의 다른 글꼴이 있습니다. 복사할 파일을 다시 선택하세요.')
    byName.set(ref.name, ref)
  }
  const fonts = refs([...byName.values()])
  const local = active.length ? listFonts() : []
  for (const { name, id } of fonts) {
    const canCopy = active.some((f) => f.name === name && f.id === id)
    sharedBytes(
      file,
      id,
      canCopy
        ? () => {
            if (!local.some((f) => f.name === name && f.id === id))
              throw new FontIssue('복사를 허용한 글꼴의 등록이 바뀌었습니다. 파일을 다시 확인하세요.')
            return fontBytes(id)
          }
        : undefined,
    )
  }
  const data = JSON.stringify({ format: 'forma-shared-fonts', version: 1, revision, fonts })
  if (old?.token === digest(data)) return
  publish(file + '.fonts.json', data, !!old, () => verify(target, file, revision, old?.token))
}

// Keep a failed publication tied to the exact saved document. A retry may
// advance only a known previous revision, never a newer remote manifest.
export function updateFonts(
  target: string,
  file: string,
  doc: Doc,
  revision: string,
  previous = revision,
): string | undefined {
  try {
    const path = target + '.fonts-pending'
    const raw = read(path, 1024)
    const pending = raw && json(raw)
    if (pending?.revision === previous && pending.key === digest(file)) {
      previous = pending.previous
    }
    try {
      publishFonts(target, file, doc, revision, previous)
      const { fonts, removed } = policy(target, file)
      if (removed.length) saveLocal(target + '.fonts', { key: digest(file), fonts, removed: [] })
      if (raw) unlinkSync(path)
    } catch (error) {
      saveLocal(path, { key: digest(file), revision, previous })
      throw error
    }
  } catch (error) {
    return reason(error)
  }
}
