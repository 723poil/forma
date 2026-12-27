import { writeFileSync, renameSync } from 'node:fs'
import { themeCSS as palette } from '../src/library.ts'
export { palette }
import { readExisting, designFile } from '../store.ts'

if (import.meta.main) {
  const css = palette(readExisting(designFile).doc)
  const target = 'packages/design-system/palette.css'
  writeFileSync(target + '.lock.tmp', css, { flag: 'wx' })
  renameSync(target + '.lock.tmp', target)
}
