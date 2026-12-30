import { lstatSync } from 'node:fs'
import { diskPath } from './fileLinks.ts'
import { displayDocument } from '../store.ts'

// Conditional browser reads only. Writes and conflict checks always read the bytes.
export function createRefreshReader(now = () => performance.now()) {
  const recent = new Map<string, { stamp: string; revision: string; checked: number }>()
  return {
    invalidate(path: string) {
      recent.delete(path)
    },
    read(path: string, expected?: string) {
      const info = lstatSync(diskPath(path), { bigint: true, throwIfNoEntry: false })
      const stamp = info?.isFile()
        ? [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/')
        : undefined
      const last = recent.get(path)
      const checked = now()
      if (
        stamp &&
        last &&
        last.revision === expected &&
        last.stamp === stamp &&
        checked - last.checked < 10000
      )
        return undefined
      const state = displayDocument(path, expected)
      const revision = state ? state.revision : expected
      recent.delete(path)
      if (stamp && revision && !state?.error) {
        if (recent.size >= 64) recent.delete(recent.keys().next().value!)
        recent.set(path, { stamp, revision, checked })
      }
      return state
    },
  }
}
