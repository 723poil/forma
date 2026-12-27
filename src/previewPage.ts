import type { Layer, Page } from './model.ts'
import { editPage, type Operation } from './ops.ts'
import { layoutPage } from './layout.ts'

// A page has no layout of its own. Inside a root, siblings and ancestors can
// affect one another, so copy the entire root even for a single resize handle.
export function previewPage(base: Page, op: Operation): Page {
  if (op.op !== 'move' && op.op !== 'set') throw Error('미리보기는 이동과 속성 변경만 지원합니다.')
  const ids = new Set(op.ids ?? [op.id])
  function affected(l: Layer): boolean {
    return ids.has(l.id) || !!l.children?.some(affected)
  }
  const roots = base.children.filter(affected)
  const partial = { ...base, children: structuredClone(roots) }
  editPage(partial, op)
  layoutPage(partial)
  const copies = new Map(partial.children.map((l) => [l.id, l]))
  return { ...base, children: base.children.map((l) => copies.get(l.id) ?? l) }
}
