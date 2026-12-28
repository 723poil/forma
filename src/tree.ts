import { place, oriented } from './transform.ts'
import { active, clearPins, layoutPage } from './layout.ts'
import { entries, uid, type Doc, type Layer, type Page } from './model.ts'
import { treeLayers } from './componentTree.ts'
import { siblings } from './selection.ts'
import type { Operation } from './ops.ts'

// Only the roots lose the previous parent's layout and component slots.
function release(layer: Layer, flow: boolean) {
  clearPins(layer)
  delete layer.absolute
  delete layer.part
  delete layer.iconSlot
  if (!flow) {
    if (layer.widthMode === 'fill') layer.widthMode = 'fixed'
    if (layer.heightMode === 'fill') layer.heightMode = 'fixed'
  }
}

function copyForest(doc: Doc, layers: Layer[]) {
  const roots = structuredClone(layers)
  const nodes = roots.flatMap(treeLayers)
  const ids = new Map(nodes.map((l) => [l.id, uid()]))
  // An instance refers to its shared definition even when the source is also copied.
  const definitions = new Set(
    Object.values(doc.library?.components ?? {}).flatMap((c) =>
      c.tree ? treeLayers(c.tree).map((l) => l.id) : [],
    ),
  )
  for (const node of nodes) {
    delete node.flowStart
    node.id = ids.get(node.id)!
    if (node.maskId) node.maskId = ids.get(node.maskId)!
    if (node.sourceNode && !definitions.has(node.sourceNode))
      node.sourceNode = ids.get(node.sourceNode) ?? node.sourceNode
  }
  return roots
}

// The index is measured in the destination after removing the selected siblings.
export function transfer(doc: Doc, page: Page, item: Operation) {
  const copy = item.op === 'copyToPage'
  const fields = ['op', 'page', 'id', 'ids', 'index', copy ? 'targetPage' : 'parent']
  if (
    (item.id !== undefined) === (item.ids !== undefined) ||
    Object.keys(item).some((k) => !fields.includes(k))
  )
    throw Error('이동 또는 복사할 레이어와 대상을 확인하세요.')
  const { parent, layers } = siblings(page, item.ids ?? [item.id!])
  const all = entries(page)
  const positions = new Map(all.map((e) => [e.layer, e]))
  const picked = new Set(layers)
  let destination: Page | Layer
  if (copy) {
    const target = doc.pages.find((p) => p.id === item.targetPage)
    if (!target || target === page) throw Error('다른 페이지를 지정하세요. ' + item.targetPage)
    destination = target
  } else if (item.parent === page.id) destination = page
  else {
    const target = all.find((e) => e.layer.id === item.parent)
    if (!target?.layer.children) throw Error('부모 레이어를 확인하세요. ' + item.parent)
    if (target.locked || target.hidden) throw Error('숨기거나 잠긴 부모입니다. ' + item.parent)
    destination = target.layer
    let cursor: Page | Layer = destination
    while ('type' in cursor) {
      if (picked.has(cursor)) throw Error('자신이나 하위 레이어로 이동할 수 없습니다.')
      cursor = positions.get(cursor)!.parent
    }
  }
  const same = parent === destination
  const remaining = parent.children!.filter((l) => !picked.has(l))
  const list = same ? remaining : destination.children!
  const index = copy && item.index === undefined ? list.length : item.index
  if (index === undefined || !Number.isInteger(index) || index < 0 || index > list.length)
    throw Error('삽입 순서를 확인하세요.')
  const moved = copy ? copyForest(doc, layers) : layers
  if (!copy) parent.children = remaining
  if (!same) {
    // Removing a flow item can move the free frame that receives it.
    if (!copy && active(parent) && !active(destination)) layoutPage(page)
    const origin = 'type' in destination && entries(page).find((e) => e.layer === destination)
    moved.forEach((layer, i) => {
      const before = positions.get(layers[i])!
      release(layer, active(destination))
      if (oriented(before.container) || (origin && oriented(origin.world))) {
        place(layer, before.world, origin ? origin.world : undefined)
        return
      }
      layer.x = before.x - (origin ? origin.x : 0)
      layer.y = before.y - (origin ? origin.y : 0)
    })
  }
  list.splice(index, 0, ...moved)
  return moved.map((l) => l.id)
}
