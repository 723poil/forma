import { copyDoc } from './sharedImages.ts'
import { type BooleanMode } from './boolean.ts'
import { nodePatch, type Contour } from './pathNodes.ts'
import { transfer } from './tree.ts'
import { editSelection, siblings, ungroup, hasLockedChild } from './selection.ts'
import {
  active,
  inFlow,
  moveInFlow,
  patchLayer,
  clearPins,
  type Pin,
  inferLayout,
  limitKeys,
  type LimitKey,
} from './layout.ts'
import {
  type Page,
  type Entry,
  bounds,
  cloneLayer,
  entries,
  make,
  uid,
  prepare,
  type Doc,
  type Layer,
  type Kind,
} from './model.ts'
type RenderingKey = 'textRendering' | 'imageTint'
export type Operation = {
  op: string
  id?: string
  page?: string
  parent?: string
  targetPage?: string
  index?: number
  type?: Kind
  props?: Omit<Partial<Layer>, LimitKey | 'pinX' | 'pinY' | 'pinBaseX' | 'pinBaseY' | RenderingKey> & {
    [K in RenderingKey]?: Layer[K] | null
  } & Partial<Record<LimitKey, number | null>> &
    Partial<Record<'pinX' | 'pinY', Pin | null>> & { nodes?: Contour[] }
  dx?: number
  dy?: number
  delta?: number
  ids?: string[]
  newIds?: string[]
  mode?: BooleanMode
  maskId?: string
  newId?: string
  name?: string
}
export function operationError(index: number, item: Operation, message: string) {
  const target = [
    item?.id,
    Array.isArray(item?.ids) ? item.ids[0] : undefined,
    item?.parent,
    item?.page,
  ].find((v) => typeof v === 'string' && v)
  const action = typeof item?.op === 'string' ? item.op : '대상 없음'
  return Object.assign(Error('작업 ' + (index + 1) + ' (' + (target || action) + ') ' + message), {
    operation: index + 1,
    action,
    target,
  })
}

function containsLayer(parent: Page | Layer, id: string): boolean {
  return parent.children?.some((layer) => layer.id === id || containsLayer(layer, id)) ?? false
}

export function apply(doc: Doc, ops: Operation[], guard?: (before: Doc, after: Doc) => void) {
  if (!Array.isArray(ops) || !ops.length) throw Error('작업 배열이 필요합니다.')
  const next = copyDoc(doc)
  const changed: string[] = []
  for (const [index, item] of ops.entries()) {
    try {
      if (!item || typeof item.op !== 'string') throw Error('작업을 확인하세요.')
      const { op, id, page, parent, name } = item
      if (id !== undefined && (typeof id !== 'string' || !id)) throw Error('id를 확인하세요.')
      if (item.ids !== undefined && (!Array.isArray(item.ids) || op === 'page'))
        throw Error('레이어 ID 목록을 확인하세요.')
      if (op === 'page') {
        const added = { id: id ?? uid(), name: name ?? '새 페이지', children: [] }
        next.pages.push(added)
        changed.push(added.id)
      } else {
        const key = op === 'add' ? parent : (item.ids?.[0] ?? id)
        const target =
          page !== undefined
            ? next.pages.find((p) => p.id === page)
            : key === undefined
              ? next.pages[0]
              : next.pages.find((p) => containsLayer(p, key))
        if (!target)
          throw Error(
            page !== undefined
              ? '페이지를 찾을 수 없습니다. ' + page
              : '레이어를 찾을 수 없습니다. ' + key,
          )
        const ids =
          op === 'reparent' || op === 'copyToPage'
            ? transfer(next, target, item)
            : editPage(target, item)
        changed.push(...ids)
      }
      // Resolve pins, layout and component references before the next operation.
      prepare(next)
      guard?.(doc, next)
    } catch (error) {
      throw operationError(index, item, (error as Error).message)
    }
  }
  return { doc: next, changed }
}

// Only mutate an owned page. A pointer preview uses this same edit without saving.
export function editPage(target: Page, item: Operation): string[] {
  if (item.mode !== undefined && item.op !== 'boolean') throw Error('도형 연산을 확인하세요.')
  if (item.maskId !== undefined && item.op !== 'group')
    throw Error('마스크는 그룹으로 묶을 때 지정하세요.')
  if (item.ids !== undefined) return editSelection(target, item, editLayer)
  if (item.op === 'ungroup') {
    if (!item.id || Object.keys(item).some((k) => !['op', 'page', 'id'].includes(k)))
      throw Error('해제할 그룹 ID를 지정하세요.')
    return ungroup(target, item.id)
  }
  return [editLayer(target, item)]
}

function editLayer(target: Page, item: Operation, selected?: Entry) {
  const { op, id, parent, type, props = {} } = item
  if (
    !props ||
    typeof props !== 'object' ||
    Array.isArray(props) ||
    Object.keys(props).some((k) =>
      ['id', 'type', '__proto__', 'constructor', 'prototype', 'pinBaseX', 'pinBaseY'].includes(k),
    )
  )
    throw Error('속성을 확인하세요.')
  // Multi-set already checked all selected siblings and cannot replace children.
  const all = selected || (op === 'add' && parent === undefined) ? [] : entries(target)
  const patch = structuredClone(props) as Partial<Layer> & { nodes?: Contour[] }
  if (Object.hasOwn(patch, 'nodes')) {
    const source =
      op === 'set' ? (selected?.layer ?? all.find((e) => e.layer.id === id)?.layer) : undefined
    if (
      (op !== 'add' && op !== 'set') ||
      (op === 'add' ? type : source?.type) !== 'path' ||
      ['x', 'y', 'w', 'h', 'vector'].some((k) => Object.hasOwn(patch, k))
    )
      throw Error('경로 점은 위치, 크기, vector와 따로 지정하세요.')
    const geometry = nodePatch(patch.nodes!, source)
    delete patch.nodes
    if (!source) {
      if (patch.fill === undefined) patch.fill = 'none'
      if (patch.stroke === undefined) patch.stroke = '#25272C'
      if (patch.strokeWidth === undefined) patch.strokeWidth = 2
    }
    Object.assign(patch, geometry)
  }
  if (op === 'add' || op === 'set') {
    for (const key of [...limitKeys, 'pinX', 'pinY'] as const) {
      if (patch[key] === null) {
        if (op === 'add') delete patch[key]
        else patch[key] = undefined
      }
    }
  }
  if (op === 'add') {
    if (!type) throw Error('레이어 유형을 확인하세요.')
    const container = parent === undefined ? undefined : all.find((e) => e.layer.id === parent)
    if (container?.locked) throw Error('잠긴 부모 레이어입니다.')
    if (parent !== undefined && !container?.layer.children)
      throw Error('부모 레이어를 확인하세요. ' + parent)
    const layer = make(type, { ...patch, id: id ?? uid() })
    const children = container?.layer.children ?? target.children
    children.push(layer)
    return layer.id
  }
  if (op === 'move' || op === 'duplicate' || op === 'reorder') {
    const fields = op === 'move' ? ['dx', 'dy'] : op === 'duplicate' ? ['newId'] : ['delta']
    if (Object.keys(item).some((k) => !['op', 'id', 'page', ...fields].includes(k)))
      throw Error('작업 인자를 확인하세요.')
  }
  const entry = selected ?? all.find((e) => e.layer.id === id)
  if (!entry) throw Error('레이어를 찾을 수 없습니다. ' + id)
  const { layer, parent: owner } = entry
  const unlockOnly =
    op === 'set' &&
    layer.locked &&
    patch.locked === false &&
    Object.keys(patch).length === 1 &&
    !all.some((e) => e.layer === owner && e.locked)
  if (entry.locked && !unlockOnly) throw Error('잠긴 레이어입니다.')
  const siblings = owner.children!
  if ((op === 'remove' || (op === 'set' && 'children' in patch)) && hasLockedChild(layer))
    throw Error('잠긴 자식 레이어가 있습니다.')
  if (op === 'set') {
    if (layer.type === 'text' && patch.textRendering === null) {
      delete patch.textRendering
      delete layer.textRendering
    }
    if (layer.type === 'image' && patch.imageTint === null) {
      delete patch.imageTint
      delete layer.imageTint
    }
    if (patch.fill !== undefined && patch.fills === undefined) delete layer.fills
    if (patch.radius !== undefined && patch.corners === undefined) delete layer.corners
    patchLayer(layer, patch, owner)
  } else if (op === 'remove') siblings.splice(siblings.indexOf(layer), 1)
  else if (op === 'move') {
    const { dx, dy } = item
    if (typeof dx !== 'number' || typeof dy !== 'number' || !Number.isFinite(dx) || !Number.isFinite(dy))
      throw Error('이동 거리를 확인하세요.')
    if (active(owner) && inFlow(layer)) moveInFlow(owner, layer, dx, dy)
    else patchLayer(layer, { x: layer.x + dx, y: layer.y + dy }, owner)
  } else if (op === 'reorder') {
    if (item.delta !== 1 && item.delta !== -1) throw Error('순서 변경은 1 또는 -1입니다.')
    const index = siblings.indexOf(layer)
    siblings.splice(index, 1)
    siblings.splice(Math.max(0, index + item.delta), 0, layer)
  } else if (op === 'duplicate') {
    const copy = copyForPage(layer, target)
    if (item.newId !== undefined) copy.id = item.newId
    siblings.push(copy)
    return copy.id
  } else throw Error('지원하지 않는 명령입니다. ' + op)
  return layer.id
}

export function copyForPage(source: Layer, page: Page) {
  const copy = cloneLayer(source)
  copy.name += ' 복사'
  if (copy.type === 'frame')
    copy.x = Math.max(...page.children.filter((l) => !l.hidden).map((l) => l.x + l.w), 0) + 96
  else {
    copy.x += 20
    copy.y += 20
  }
  delete copy.pinBaseX
  delete copy.pinBaseY
  return copy
}

// Wrap only siblings. Work on a copy so a failed operation can't change the current page.
export function wrapSelection(page: Page, ids: string[]) {
  const next = structuredClone(page)
  const { parent, layers: children } = siblings(next, ids)
  const box = bounds(children)
  for (const child of children) {
    child.x -= box.x
    child.y -= box.y
    if (child.widthMode === 'fill') child.widthMode = 'fixed'
    if (child.heightMode === 'fill') child.heightMode = 'fixed'
    delete child.absolute
    clearPins(child)
  }
  const { layout, gap, sorted } = inferLayout(children)
  const wrapper = make('frame', {
    ...box,
    name: '오토 레이아웃',
    layout,
    gap,
    fill: 'none',
    widthMode: 'hug',
    heightMode: 'hug',
    children: sorted,
  })
  const index = parent.children!.indexOf(children[0])
  parent.children = parent.children!.filter((child) => !ids.includes(child.id))
  parent.children.splice(index, 0, wrapper)
  return { page: next, id: wrapper.id }
}

// Width and height trials are isolated from storage and history. The caller
// may explicitly commit this exact document if the frame is editable.
export function previewFrame(doc: Doc, id: string, w?: number, h?: number, mode?: string) {
  const next = copyDoc(doc)
  const entry = next.pages.flatMap(entries).find((e) => e.layer.id === id)
  if (!entry || entry.layer.type !== 'frame') throw Error('미리볼 프레임을 선택하세요.')
  const frame = entry.layer
  if (mode !== undefined) {
    if (!next.library || (mode !== 'light' && mode !== 'dark'))
      throw Error('라이브러리가 있는 프레임과 light 또는 dark를 지정하세요.')
    frame.frameMode = mode
  }
  const patch: Partial<Layer> = {}
  if (w !== undefined && w !== frame.w) {
    patch.w = w
    if (frame.widthMode) patch.widthMode = 'fixed'
  }
  if (h !== undefined && h !== frame.h) {
    patch.h = h
    if (frame.heightMode) patch.heightMode = 'fixed'
  }
  patchLayer(frame, patch, entry.parent)
  prepare(next)
  return { doc: next, frame, locked: entry.locked }
}
