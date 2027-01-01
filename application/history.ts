import { isDeepStrictEqual } from 'node:util'
import { checkpoint, Conflict, readExisting, write } from '../store.ts'
import { requireCommand } from './access.ts'
import { version, catalog } from './versions.ts'
import { differences } from './plan.ts'
import type { Difference, HistoryAction, Versions } from '../src/api/history.ts'
import type { Doc } from '../src/model.ts'

export function listHistory(path: string): Versions {
  const { revision } = readExisting(path)
  return { revision, ...catalog(path) }
}
function compare(before: Doc, after: Doc): Pick<Difference, 'name' | 'library' | 'changes'> {
  return {
    ...(before.name !== after.name ? { name: { before: before.name, after: after.name } } : {}),
    library: !isDeepStrictEqual(before.library, after.library),
    changes: differences(before, after).map(({ id, before: a, after: b }) => {
      const fields: Difference['changes'][number]['fields'] = []
      if (a && b) {
        for (const key of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof typeof a>) {
          if (!isDeepStrictEqual(a[key], b[key]))
            fields.push({ key, before: a[key] ?? null, after: b[key] ?? null })
        }
      }
      return { id, name: (b ?? a)!.name, action: !a ? 'add' : !b ? 'remove' : 'edit', fields }
    }),
  }
}
export function historyAction(path: string, input: HistoryAction, cli = false) {
  if (!input || typeof input.revision !== 'string' || !input.revision)
    throw Error('기준 리비전을 확인하세요.')
  const { action, revision } = input
  const count = Object.keys(input).length
  if (action === 'save' && count === 3 && typeof input.label === 'string')
    return checkpoint(path, revision, input.label)
  const current = readExisting(path)
  if (current.revision !== revision)
    throw new Conflict('파일이 변경되었습니다. 버전 기록을 다시 여세요.')
  if (action === 'compare' && count === 4) {
    const load = (id: string) => (id === 'current' ? current.doc : version(path, id))
    const { from, to } = input
    return { revision, from, to, ...compare(load(from), load(to)) }
  }
  if (action === 'restore' && count === 3) {
    if (cli) requireCommand(path, 'restore')
    const doc = version(path, input.id)
    if (cli && (doc.library || current.doc.library)) requireCommand(path, 'library-apply')
    const result = write(doc, revision, path, 'version')
    return {
      revision: result.revision,
      prior: result.prior,
      ...(result.fontWarning && { fontWarning: result.fontWarning }),
    }
  }
  throw Error('버전 작업과 입력을 확인하세요.')
}
