import { randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { maxBundleBytes } from '../src/api/projects.ts'
import { unpack } from './bundle.ts'

// The desktop runtime configures this directory. Permissions, history and
// connection details stay local. Only opted-in font data travels with a document.
const pattern = /^shared-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
export type FileLink = {
  id: string
  path: string
  name: string
  pages: number
  library: boolean
  hidden?: boolean
}
export function linksDir() {
  const dir = process.env.FORMA_SHARED_DIR
  if (!dir || !isAbsolute(dir)) throw Error('macOS 앱에서 파일을 여세요.')
  return dir
}
export function handle(id: string) {
  if (!pattern.test(id)) throw Error('파일 연결 ID를 확인하세요.')
  return join(linksDir(), id + '.link')
}
export function isLinked(path: string) {
  return (
    !!process.env.FORMA_SHARED_DIR &&
    dirname(path) === linksDir() &&
    path.endsWith('.link') &&
    pattern.test(basename(path, '.link'))
  )
}
export function checkDestination(path: string) {
  if (!isAbsolute(path) || !path.toLowerCase().endsWith('.forma.json'))
    throw Error('이름이 .forma.json으로 끝나는 파일을 선택하세요.')
  const folder = realpathSync(dirname(path))
  const resolved = join(folder, basename(path))
  const internal = realpathSync(dirname(linksDir()))
  if (
    resolved.startsWith(internal + '/') ||
    resolved === resolve(process.env.FORMA_DESIGN_FILE || 'projects/forma.json')
  )
    throw Error('Forma 앱의 저장 폴더 밖에서 파일을 선택하세요.')
  return resolved
}
export function linkInfo(path: string): FileLink {
  if (!isLinked(path)) throw Error('연결된 파일을 선택하세요.')
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size > 65536) throw Error('파일을 다시 연결하세요.')
  const data = JSON.parse(readFileSync(path, 'utf8'))
  if (
    !data ||
    data.id !== basename(path, '.link') ||
    typeof data.path !== 'string' ||
    !isAbsolute(data.path) ||
    !data.path.toLowerCase().endsWith('.forma.json')
  )
    throw Error('저장한 연결 정보를 확인하세요.')
  return data
}
export function diskPath(path: string) {
  if (!isLinked(path)) return path
  const file = linkInfo(path).path
  if (checkDestination(file) !== file) throw Error('저장 위치가 변경됐습니다. 다시 찾기를 선택하세요.')
  return file
}
export function links() {
  if (!process.env.FORMA_SHARED_DIR || !lstatSync(linksDir(), { throwIfNoEntry: false })) return []
  return readdirSync(linksDir()).flatMap((name) => {
    const file = join(linksDir(), name)
    if (!isLinked(file)) return []
    try {
      return [linkInfo(file)]
    } catch {
      return []
    }
  })
}
export function saveLocal(path: string, value: unknown) {
  mkdirSync(linksDir(), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, JSON.stringify(value), { flag: 'wx', mode: 0o600, flush: true })
  try {
    renameSync(tmp, path)
  } catch (e) {
    unlinkSync(tmp)
    throw e
  }
}
export function locationOf(path: string) {
  const parent = dirname(path)
  const cloud = join(homedir(), 'Library/Mobile Documents/com~apple~CloudDocs')
  const provider = join(homedir(), 'Library/CloudStorage') + '/'
  const folder =
    parent === cloud || parent.startsWith(cloud + '/')
      ? 'iCloud Drive' + parent.slice(cloud.length)
      : parent.startsWith(provider)
        ? parent.slice(provider.length)
        : parent === homedir()
          ? '이 Mac'
          : parent.replace(homedir() + '/', '이 Mac/')
  return { folder, filename: basename(path) }
}
export function needsDownload(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  return stat
    ? stat.isFile() && !stat.size
    : !!lstatSync(join(dirname(path), '.' + basename(path) + '.icloud'), { throwIfNoEntry: false })
}
export function bundleBytes(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat && needsDownload(path)) throw Error('Finder에서 다운로드를 완료한 뒤 다시 시도하세요.')
  if (!stat) throw Error('파일을 찾을 수 없습니다. 최근 작업에서 다시 찾기를 선택하세요.')
  if (!stat.isFile() || stat.nlink !== 1) throw Error('연결된 파일 대신 일반 파일을 선택하세요.')
  if (!stat.size) throw Error('Finder에서 다운로드를 완료한 뒤 다시 시도하세요.')
  if (stat.size > maxBundleBytes) throw Error('파일은 144MiB까지 열 수 있습니다.')
  const bytes = readFileSync(path)
  if (bytes.length !== stat.size) throw Error('파일이 바뀌었습니다. 다시 시도하세요.')
  return bytes
}
export function decodeBundle(bytes: Buffer) {
  const { doc, info } = unpack(bytes)
  if (!doc) throw Error('빠진 이미지가 있습니다. 이동용 파일 열기에서 이미지를 연결하세요.')
  return { doc, info }
}
