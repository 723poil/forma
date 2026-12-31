import { mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'

export const home = process.env.FORMA_HOME || join(homedir(), 'Library/Application Support/Forma')
export const documents = join(home, 'designs')
mkdirSync(documents, { recursive: true, mode: 0o700 })
process.env.FORMA_FILE = join(documents, 'workspace.json')
process.env.FORMA_SHARED_DIR = join(home, 'file-links')
const { readDesign, syncDefaultDesign } = await import('./application/design-default.mjs')
const setting = join(home, 'design-source.json')
const defaultDesign = join(home, 'forma.json')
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
    path === defaultDesign
  )
    throw Error('저장소의 forma.json 파일을 선택하세요.')
  readDesign(path)
}
export let source, sourceError
try {
  const path = JSON.parse(readFileSync(setting, 'utf8'))
  checkSource(path)
  source = path
} catch (e) {
  if (e.code !== 'ENOENT' || e.path !== setting) sourceError = e.message
}
process.env.FORMA_DESIGN_FILE = source || defaultDesign
export let designError
if (!source && !sourceError) {
  try {
    syncDefaultDesign(defaultDesign, join(import.meta.dirname, 'default.json'))
  } catch (error) {
    designError = error.message
  }
}
