import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

export const validVersion = (value) =>
  typeof value === 'string' && /^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(value)
export function compare(a, b) {
  const v = b.split('.').map(Number)
  return (
    a
      .split('.')
      .map((n, i) => Number(n) - v[i])
      .find(Boolean) ?? 0
  )
}
export function parseFeed(data) {
  const entries = [data, ...(data?.history ?? [])]
  if (
    entries.length > 21 ||
    entries.some(
      (e) =>
        !validVersion(e?.version) ||
        typeof e.notes !== 'string' ||
        e.notes.length > 5000 ||
        typeof e.date !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(e.date),
    )
  )
    throw Error('배포 기록을 확인하세요.')
  return entries.map(({ version, date, notes }) => ({ version, date, notes }))
}
export function history(local, remote) {
  return [...new Map([...local, ...remote].map((e) => [e.version, e])).values()].sort((a, b) =>
    compare(b.version, a.version),
  )
}
export function managed(bundle, version, room = '/opt/homebrew/Caskroom/forma') {
  try {
    const { source } = JSON.parse(readFileSync(join(room, '.metadata/INSTALL_RECEIPT.json'), 'utf8'))
    return (
      source.tap === '723poil/tap' &&
      source.version === version &&
      realpathSync(join(room, version, 'Forma.app')) === realpathSync(bundle)
    )
  } catch {
    return false
  }
}
