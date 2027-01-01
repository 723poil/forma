import { describeLibrary } from '../src/library.ts'
import { entries, type Doc } from '../src/model.ts'
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { commands, keys, legacy, type Feature, type Access } from '../src/api/commands.ts'
import { operationError, type Operation } from '../src/ops.ts'
import { Conflict } from '../store.ts'

function validate(allowed: unknown): Feature[] {
  if (
    !Array.isArray(allowed) ||
    allowed.some((k) => !keys.includes(k)) ||
    new Set(allowed).size !== allowed.length
  )
    throw Error('CLI 허용 기능을 확인하세요.')
  return keys.filter((k) => allowed.includes(k))
}

export function access(file: string): Access {
  const path = file + '.cli-access'
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info) return { allowed: [...legacy], revision: 'initial' }
  if (info.isFile() && info.size < 4096) {
    let data
    try {
      data = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      throw Error('CLI 설정 파일을 읽을 수 없습니다. .cli-access 파일을 확인하세요.')
    }
    if (typeof data?.revision === 'string' && data.revision)
      return { allowed: validate(data.allowed), revision: data.revision }
  }
  throw Error('CLI 설정 파일을 확인하세요.')
}

export function configure(file: string, input: Access) {
  const path = file + '.cli-access'
  const next = { allowed: validate(input.allowed), revision: randomUUID() }
  const lock = path + '.lock.tmp'
  try {
    writeFileSync(lock, JSON.stringify(next), { flag: 'wx', mode: 0o600, flush: true })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Conflict('CLI 설정 저장 중입니다.')
    throw e
  }
  try {
    if (input.revision !== access(file).revision)
      throw new Conflict('CLI 설정이 바뀌었습니다. 다시 열어 주세요.')
    renameSync(lock, path)
  } catch (e) {
    unlinkSync(lock)
    throw e
  }
  return next
}

export function requireCommand(file: string, command: string) {
  if (!commands(access(file).allowed).includes(command))
    throw Error('‘' + command + '’ 명령은 이 문서에서 허용되지 않습니다.')
}

const fields: Record<string, string[]> = {
  page: ['id', 'name'],
  add: ['id', 'page', 'parent', 'type', 'props'],
  set: ['id', 'ids', 'page', 'props'],
  remove: ['id', 'ids', 'page'],
}

export function requireOperations(file: string, ops: Operation[]) {
  if (!Array.isArray(ops) || !ops.length) throw Error('작업 배열이 필요합니다.')
  const allowed = commands(access(file).allowed)
  for (const [index, item] of ops.entries()) {
    const op = item?.op
    if (
      Object.hasOwn(fields, op) &&
      Object.keys(item).some((k) => k !== 'op' && !fields[op].includes(k))
    )
      throw operationError(index, item, '작업 인자를 확인하세요.')
    if (op === 'boolean') {
      if (!['get', 'add', 'remove'].every((command) => allowed.includes(command)))
        throw operationError(index, item, '도형 연산에는 조회, 추가, 삭제 권한이 필요합니다.')
      continue
    }
    if (op === 'group' || op === 'ungroup') {
      if (!allowed.includes('set') || !allowed.includes(op === 'group' ? 'add' : 'remove'))
        throw operationError(index, item, '‘' + op + '’ 작업은 이 문서에서 허용되지 않습니다.')
      continue
    }
    const permitted =
      op === 'move' || op === 'reorder' || op === 'reparent'
        ? allowed.includes('set')
        : op === 'duplicate' || op === 'copyToPage'
          ? allowed.includes('get') && allowed.includes('add')
          : ['page', 'add', 'set', 'remove'].includes(op) && allowed.includes(op)
    if (!permitted)
      throw operationError(index, item, '‘' + op + '’ 작업은 이 문서에서 허용되지 않습니다.')
    if (
      item.op === 'set' &&
      Object.hasOwn(item.props ?? {}, 'children') &&
      !(allowed.includes('add') && allowed.includes('remove'))
    )
      throw operationError(index, item, '자식 교체에는 추가와 삭제 권한이 필요합니다.')
  }
}

// Inspect the resulting document too. A parent replacement can edit a swatch
// indirectly without naming the swatch in the top-level operation.
export function protectLibrary(file: string, before: Doc, after: Doc, library = false) {
  if (library || JSON.stringify(before.library) !== JSON.stringify(after.library)) {
    requireCommand(file, 'library-apply')
    const ids = new Set(before.pages.flatMap(entries).map((e) => e.layer.id))
    const next = new Set(after.pages.flatMap(entries).map((e) => e.layer.id))
    if ([...next].some((id) => !ids.has(id))) requireCommand(file, 'add')
    if ([...ids].some((id) => !next.has(id))) requireCommand(file, 'remove')
    return
  }
  if (!before.library || access(file).allowed.includes('library')) return
  const refs = (doc: Doc) =>
    doc.pages
      .flatMap(entries)
      .filter(
        (e) =>
          e.layer.component ||
          e.layer.bindings ||
          e.layer.variableRefs ||
          e.layer.textStyles?.some((r) => r.colorToken) ||
          e.layer.sourceNode ||
          e.layer.sharedStyle ||
          e.layer.frameMode,
      )
      .map(({ layer: l }) => [
        l.id,
        l.component,
        l.variant,
        l.part,
        l.bindings,
        l.variableRefs,
        l.textStyles?.flatMap((r) => (r.colorToken ? [r.colorToken] : [])),
        l.effectScale,
        l.additionalStyles,
        l.icons,
        l.sourceNode,
        l.sharedStyle,
        l.frameMode,
      ])
      .sort()
  if (JSON.stringify(refs(before)) !== JSON.stringify(refs(after)))
    throw Error('라이브러리 변경 권한이 필요합니다.')
  // Project colors are defined entirely in the already compared library.
  // Only the editor theme also derives colors from page swatches.
  if (before.library.scope === 'project') return
  const a = describeLibrary(before)
  const b = describeLibrary(after)
  if (JSON.stringify(a.tokens) !== JSON.stringify(b.tokens))
    throw Error('라이브러리 변경 권한이 필요합니다.')
}
