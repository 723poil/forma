import { readFileSync } from 'node:fs'

function read(path: string) {
  return readFileSync(new URL('../' + path, import.meta.url))
}
export function knot() {
  return read(process.versions.electron ? 'dist/knot.png' : 'examples/knot.png').toString('base64')
}
export function fontAsset(name: string) {
  const id = name.toLowerCase().replace(' ', '-')
  if (!['inter', 'space-grotesk', 'pretendard'].includes(id)) throw Error('지원하지 않는 글꼴입니다.')
  const folder = process.versions.electron ? 'dist/' : 'assets/'
  const path =
    process.versions.electron || id === 'pretendard'
      ? folder + id + '.woff2'
      : 'node_modules/@fontsource-variable/' + id + '/files/' + id + '-latin-wght-normal.woff2'
  return {
    data: read(path).toString('base64'),
    license: read(folder + id + '-LICENSE.txt').toString('utf8'),
  }
}
