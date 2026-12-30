import {
  copyFileSync,
  constants,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'

export const home = process.env.FORMA_HOME || join(homedir(), 'Library/Application Support/Forma')
export const documents = join(home, 'designs')
mkdirSync(documents, { recursive: true, mode: 0o700 })
process.env.FORMA_FILE = join(documents, 'workspace.json')
process.env.FORMA_SHARED_DIR = join(home, 'file-links')
const { readExisting } = await import('./application/store.mjs')
const setting = join(home, 'design-source.json')
const personal = join(home, 'forma.json')
export function setSource(path) {
  if (!path) {
    unlinkSync(setting)
    return
  }
  const tmp = setting + '.' + process.pid
  writeFileSync(tmp, JSON.stringify(path), { flag: 'wx', mode: 0o600 })
  renameSync(tmp, setting)
}
export function checkSource(path) {
  if (
    typeof path !== 'string' ||
    !isAbsolute(path) ||
    basename(path) !== 'forma.json' ||
    path === personal
  )
    throw Error('저장소의 forma.json 파일을 선택하세요.')
  const { doc } = readExisting(path)
  if (!doc.library || doc.library.scope === 'project') throw Error('Forma 디자인 파일을 선택하세요.')
}
export let source, sourceError
try {
  const path = JSON.parse(readFileSync(setting, 'utf8'))
  checkSource(path)
  source = path
} catch (e) {
  if (e.code !== 'ENOENT' || e.path !== setting) sourceError = e.message
}
process.env.FORMA_DESIGN_FILE = source || personal
try {
  copyFileSync(join(import.meta.dirname, 'default.json'), personal, constants.COPYFILE_EXCL)
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
