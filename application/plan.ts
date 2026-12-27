import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { entries, withLayerIds, type Doc, type Layer } from '../src/model.ts'
import { apply, type Operation } from '../src/ops.ts'
import { serialize } from '../src/format.ts'
import { layoutOverflow } from '../src/layout.ts'
import { textLayout } from '../src/text.ts'

const digest = (text: string) => createHash('sha256').update(text).digest('hex')

// No plan file or cached document. Replay the same ordered JSON on the same revision.
export function batch(
  before: Doc,
  revision: string,
  ops: Operation[],
  guard?: (a: Doc, b: Doc) => void,
) {
  const seed = digest(revision + JSON.stringify(ops))
  let sequence = 0
  const result = withLayerIds(
    () => 'l' + seed.slice(0, 16) + '_' + ++sequence,
    () => apply(before, ops, guard),
  )
  return { ...result, seed }
}

type Row = Partial<Omit<Layer, 'children' | 'type' | 'src'>> & {
  id: string
  name: string
  type: Layer['type'] | 'page'
  page: string
  parent?: string
  index: number
  documentX: number
  documentY: number
  imageHash?: string
}

function rows(doc: Doc) {
  const result = new Map<string, Row>()
  for (const [index, page] of doc.pages.entries()) {
    result.set(page.id, {
      id: page.id,
      name: page.name,
      type: 'page',
      page: page.id,
      index,
      documentX: 0,
      documentY: 0,
    })
    const indices = new Map<string, number>()
    for (const { layer, parent, x, y } of entries(page)) {
      const { children, src, ...fields } = layer
      // Compare the persisted values. Clearing an absent option is a no-op.
      for (const key of Object.keys(fields) as (keyof typeof fields)[])
        if (fields[key] === undefined) delete fields[key]
      const index = indices.get(parent.id) ?? 0
      indices.set(parent.id, index + 1)
      result.set(layer.id, {
        ...fields,
        page: page.id,
        parent: parent.id,
        index,
        documentX: x,
        documentY: y,
        ...(src ? { imageHash: digest(src) } : {}),
      })
    }
  }
  return result
}

function warnings(doc: Doc) {
  const result = new Map<string, { id: string; code: string; x?: number; y?: number }>()
  for (const { layer, hidden } of doc.pages.flatMap(entries)) {
    if (hidden) continue
    const overflow = layoutOverflow(layer)
    if (overflow) result.set(layer.id, { id: layer.id, code: 'overflow', ...overflow })
    if (layer.type === 'text' && layer.textWrap === 'word') {
      const y = textLayout(layer).height - layer.h
      if (y > 0) result.set(layer.id, { id: layer.id, code: 'text_clipped', y })
    }
  }
  return result
}

export function differences(before: Doc, doc: Doc) {
  const prior = rows(before),
    next = rows(doc)
  const changes = []
  for (const id of new Set([...prior.keys(), ...next.keys()])) {
    const a = prior.get(id) ?? null,
      b = next.get(id) ?? null
    if (isDeepStrictEqual(a, b)) continue
    changes.push({ id, before: a, after: b })
  }
  return changes
}

export function report(
  before: Doc,
  baseRevision: string,
  ops: Operation[],
  result: ReturnType<typeof batch>,
) {
  const { doc, changed, seed } = result
  const planId = digest(seed + serialize(doc))
  const targets = new Set(changed)
  for (const op of ops) {
    if (op.op === 'group' || op.op === 'boolean') for (const id of op.ids!) targets.add(id)
    if (op.op === 'ungroup') targets.add(op.id!)
  }
  const direct: string[] = [],
    reflowed: string[] = []
  const changes = differences(before, doc)
  for (const { id, before: a, after: b } of changes) {
    if (targets.has(id)) direct.push(id)
    else if (
      a &&
      b &&
      (['parent', 'index', 'documentX', 'documentY', 'x', 'y', 'w', 'h'] as const).some(
        (k) => a[k] !== b[k],
      )
    )
      reflowed.push(id)
  }
  const previous = warnings(before)
  const notices = [...warnings(doc).values()].filter((w) => !isDeepStrictEqual(w, previous.get(w.id)))
  return { baseRevision, planId, changed, direct, reflowed, changes, warnings: notices }
}
