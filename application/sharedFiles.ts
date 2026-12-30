import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { lstatSync, readFileSync, unlinkSync } from 'node:fs'
import { Conflict, designFile, readExisting, revision, withSource, publishBundle } from '../store.ts'
import { pack } from './bundle.ts'
import { digest } from './versions.ts'
import { catalog, filePath, organize } from './catalog.ts'
import {
  bundleBytes,
  checkDestination,
  decodeBundle,
  diskPath,
  handle,
  isLinked,
  linkInfo,
  links,
  linksDir,
  locationOf,
  saveLocal,
} from './fileLinks.ts'
import { prepare, type Doc } from '../src/model.ts'
import type { FileRequest, FileResult } from '../src/api/projects.ts'

export type NativeFiles = {
  open: (previous?: string) => Promise<string | undefined>
  save: (suggested: string, move: boolean) => Promise<string | undefined>
  confirm: (from: string, to: string, external: boolean) => Promise<boolean>
  reveal: (path: string) => void
  trash: (path: string) => Promise<void>
}

const journal = () => join(linksDir(), 'pending-move.json')
export function interruptedMove() {
  if (!lstatSync(journal(), { throwIfNoEntry: false })) return
  const { dest, phase, targetRevision } = JSON.parse(readFileSync(journal(), 'utf8'))
  let verified = false
  try {
    verified = digest(bundleBytes(checkDestination(dest))) === targetRevision
  } catch {
    /* Never erase an unverified file. */
  }
  return { dest, phase, verified }
}
export function acknowledgeMove() {
  unlinkSync(journal())
}
function register(path: string, doc: Doc, previous?: string) {
  const match = links().find((l) => l.path === path)
  const id = match?.id ?? 'shared-' + randomUUID()
  saveLocal(handle(id), { id, path, name: doc.name, pages: doc.pages.length, library: !!doc.library })
  if (previous && previous !== id) forget(previous)
  return { id, name: doc.name, location: locationOf(path) }
}
function forget(id: string) {
  const file = handle(id)
  const link = linkInfo(file)
  saveLocal(file, { ...link, hidden: true })
}
function open(path: string, previous?: string) {
  const file = checkDestination(path)
  const { doc, info } = decodeBundle(bundleBytes(file))
  return { ...register(file, doc, previous), systemFonts: info.systemFonts }
}
function nextName(path: string) {
  const stem = path.slice(0, -'.forma.json'.length).replace(/ \d+$/, '')
  for (let i = 2; i <= 10000; i++) {
    const name = stem + ' ' + i + '.forma.json'
    if (!lstatSync(name, { throwIfNoEntry: false }) && !links().some((l) => l.path === name)) return name
  }
  throw Error('다른 이름을 선택하세요.')
}

async function destination(native: NativeFiles, name: string, move: boolean, source?: string) {
  let suggestion =
    (name
      .replace(/[/:\x00-\x1f]/g, '-')
      .slice(0, 70)
      .trim() || '문서') + '.forma.json'
  while (true) {
    const path = await native.save(suggestion, move)
    if (!path) return
    const file = checkDestination(
      /\.forma\.json$/i.test(path) ? path : path.replace(/\.json$/i, '') + '.forma.json',
    )
    if (file === source) throw Error('원본과 다른 위치를 선택하세요.')
    if (!lstatSync(file, { throwIfNoEntry: false }) && !links().some((l) => l.path === file)) return file
    suggestion = nextName(file)
  }
}
export function sharedActions(native: NativeFiles) {
  let busy = false
  return async (target: string, input: FileRequest): Promise<FileResult> => {
    if (busy) throw Error('다른 파일 작업이 진행 중입니다.')
    if (!input || Object.keys(input).some((k) => !['action', 'revision', 'id', 'doc'].includes(k)))
      throw Error('파일 작업을 확인하세요.')
    busy = true
    try {
      const { action, id, revision: expected } = input
      if (action === 'open') {
        const path = await native.open()
        return path ? open(path) : {}
      }
      if (action === 'forget' && id) {
        forget(id)
        return {}
      }
      if (action === 'reconnect' && id) {
        const prev = linkInfo(handle(id))
        const path = await native.open(prev.path)
        return path ? open(path, id) : {}
      }
      const source = id ? filePath(id) : target
      if (action === 'resume' && isLinked(source)) return open(diskPath(source))
      if (action === 'reveal' && isLinked(source)) {
        const path = diskPath(source)
        if (!lstatSync(path, { throwIfNoEntry: false })?.isFile())
          throw Error('최근 작업에서 파일을 다시 찾으세요.')
        native.reveal(path)
        return {}
      }
      const move = action === 'move'
      const draft = action === 'draft'
      if (!move && !draft && action !== 'save') throw Error('파일 작업을 확인하세요.')
      if (source === designFile || (!move && id)) throw Error('일반 문서를 선택하세요.')
      if (move && interruptedMove()) throw Error('이전 이동을 확인하려면 앱을 다시 여세요.')
      const external = isLinked(source)
      if (draft && (!external || !input.doc)) throw Error('보관할 편집본이 없습니다.')
      const current = draft ? { doc: prepare(input.doc!), revision: '' } : readExisting(source)
      if (!draft && expected !== current.revision)
        throw new Conflict('문서가 변경됐습니다. 다시 열어 확인하세요.')
      const original = draft ? undefined : diskPath(source)
      const dest = await destination(native, current.doc.name, move, original)
      if (!dest) return {}
      const localCatalog = move && !external ? catalog() : undefined
      const local = localCatalog?.files.find((f) => !f.location && filePath(f.id) === source)
      const group = localCatalog?.folders.find((f) => f.id === local?.folder)?.name ?? '미분류'
      if (move && !external && (!local || local.trash)) throw Error('이동할 프로젝트를 확인하세요.')
      if (
        move &&
        !(await native.confirm(
          external ? original! : '이 Mac / ' + group + ' / ' + current.doc.name,
          dest,
          external,
        ))
      )
        return {}
      const data = pack(current.doc)
      const receipt = {
        source,
        original,
        dest,
        revision: current.revision,
        targetRevision: digest(data),
      }
      const record = (phase: string) => saveLocal(journal(), { ...receipt, phase })
      const publish = () => {
        if (!draft && revision(source) !== current.revision)
          throw new Conflict('원본이 바뀌었습니다. 다시 열어 확인하세요.')
        if (move) record('creating')
        try {
          publishBundle(dest, data)
        } catch (error) {
          if (move) acknowledgeMove()
          throw error
        }
        const actual = bundleBytes(dest)
        if (!data.equals(actual)) throw Error('저장한 파일의 내용이 다릅니다. 원본을 유지합니다.')
        const { doc } = decodeBundle(actual)
        if (!draft && revision(source) !== current.revision)
          throw new Conflict('저장 중 원본이 바뀌었습니다. 두 파일을 모두 유지합니다.')
        if (move) record('verified')
        return register(dest, doc)
      }
      if (!move) {
        const result = publish()
        return { ...result, notice: '파일을 저장했습니다.' }
      }
      return await withSource(source, current.revision, async () => {
        const result = publish()
        try {
          record('connected')
          if (
            revision(source) !== current.revision ||
            revision(handle(result.id)) !== receipt.targetRevision
          )
            throw Error('파일 변경')
          if (external) {
            if (original !== diskPath(source)) throw Error('경로 변경')
            await native.trash(original!)
            forget(basename(source, '.link'))
          } else organize({ action: 'trash', id: local!.id, value: true })
          acknowledgeMove()
          return {
            ...result,
            notice: '저장 위치를 변경했습니다. 다른 Mac에서 열기 전에 Finder에서 동기화를 확인하세요.',
          }
        } catch {
          return {
            ...result,
            notice:
              '새 위치에 저장했습니다. 원본 정리 여부를 확인하세요. 두 위치를 확인하기 전까지 파일을 삭제하지 마세요.',
          }
        }
      })
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'ENOSPC')
        throw Error('저장 공간이 부족합니다. 공간을 확보하거나 다른 폴더를 선택하세요.')
      if (code === 'EEXIST') throw Error('이미 있는 파일입니다. 다른 이름을 선택하세요.')
      if (code === 'ENOENT')
        throw Error('파일을 찾을 수 없습니다. 최근 작업에서 다시 찾기를 선택하세요.')
      if (code === 'EACCES' || code === 'EPERM') throw Error('폴더의 읽기 및 쓰기 권한을 확인하세요.')
      throw e
    } finally {
      busy = false
    }
  }
}
