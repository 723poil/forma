import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { readExisting, revision, write } from '../store.ts'

export function readDesign(path: string) {
  const state = readExisting(path)
  if (!state.doc.library || state.doc.library.scope === 'project')
    throw Error('Forma 디자인 파일을 선택하세요.')
  return state
}

// Track the shipped revision, not the last edit to the writable design.
export function syncDefaultDesign(path: string, bundled: string) {
  const marker = join(dirname(path), 'design-default.sha256')
  const local = lstatSync(path, { throwIfNoEntry: false })
  if (local && (!local.isFile() || local.nlink !== 1))
    throw Error('연결된 파일은 기본 디자인으로 교체할 수 없습니다.')
  const info = lstatSync(marker, { throwIfNoEntry: false })
  if (info && (!info.isFile() || info.size !== 64)) throw Error('기본 디자인 갱신 기록을 확인하세요.')
  const applied = info && readFileSync(marker, 'utf8')
  if (applied !== undefined && !/^[a-f0-9]{64}$/.test(applied))
    throw Error('기본 디자인 갱신 기록을 확인하세요.')
  if (local && applied === revision(bundled)) return

  const next = readDesign(bundled)
  const previous = local ? readDesign(path).revision : null
  const tmp = marker + '.' + randomUUID()
  writeFileSync(tmp, next.revision, { flag: 'wx', mode: 0o600, flush: true })
  try {
    if (previous !== next.revision) write(next.doc, previous, path, previous !== null)
    renameSync(tmp, marker)
  } catch (error) {
    unlinkSync(tmp)
    throw error
  }
}
