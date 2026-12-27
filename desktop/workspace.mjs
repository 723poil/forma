import { copyFileSync, constants, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const home = process.env.FORMA_HOME || join(homedir(), 'Library/Application Support/Forma')
export const documents = join(home, 'designs')
mkdirSync(documents, { recursive: true, mode: 0o700 })
process.env.FORMA_FILE = join(documents, 'workspace.json')
process.env.FORMA_DESIGN_FILE = join(home, 'forma.json')
try {
  copyFileSync(
    join(import.meta.dirname, 'default.json'),
    process.env.FORMA_DESIGN_FILE,
    constants.COPYFILE_EXCL,
  )
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
