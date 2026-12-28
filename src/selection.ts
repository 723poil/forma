import { combine } from './boolean.ts'
import { extentOf, local, place, compose, oriented } from './transform.ts'
import { active, clearPins, inFlow, layoutPage, moveInFlow, patchLayer } from './layout.ts'
import {
  bounds,
  absolute,
  cloneLayer,
  entries,
  make,
  maskShape,
  type Box,
  type Entry,
  type Layer,
  type Page,
} from './model.ts'
import type { Operation } from './ops.ts'

function enclosed(b: Box, box: Box) {
  return b.x >= box.x && b.y >= box.y && b.x + b.w <= box.x + box.w && b.y + b.h <= box.y + box.h
}
export function inside(all: Entry[], parent: Page | Layer, box: Box) {
  return all
    .filter((e) => e.parent === parent && !e.hidden && !e.locked && enclosed(absolute(e), box))
    .map((e) => e.layer.id)
}

export function siblings(page: Page, ids: string[]) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.some((id) => typeof id !== 'string' || !id) ||
    new Set(ids).size !== ids.length
  )
    throw Error('중복 없는 레이어 ID 목록을 지정하세요.')
  const wanted = new Set(ids)
  const selected = entries(page).filter((e) => wanted.has(e.layer.id))
  if (selected.length !== ids.length) {
    for (const e of selected) wanted.delete(e.layer.id)
    throw Error('레이어를 찾을 수 없습니다. ' + [...wanted].join(', '))
  }
  for (const e of selected) {
    if (e.parent !== selected[0].parent)
      throw Error('같은 부모에 속한 레이어를 선택하세요. ' + e.layer.id)
    if (e.hidden || e.locked) throw Error('숨기거나 잠긴 레이어입니다. ' + e.layer.id)
  }
  return { parent: selected[0].parent, layers: selected.map((e) => e.layer), selected }
}

function reparent(layer: Layer, x: number, y: number) {
  layer.x += x
  layer.y += y
  clearPins(layer)
  delete layer.absolute
  if (layer.widthMode === 'fill') layer.widthMode = 'fixed'
  if (layer.heightMode === 'fill') layer.heightMode = 'fixed'
}

function group(parent: Page | Layer, layers: Layer[], item: Operation) {
  const mask = layers.find((l) => l.id === item.maskId)
  if (item.maskId !== undefined) {
    if (!mask || !maskShape(mask)) throw Error('선택한 사각형이나 타원을 마스크로 지정하세요.')
    if (active(parent) && layers.some((l) => !l.absolute))
      throw Error('자유 배치나 절대 위치에서 마스크를 만드세요.')
    const start = parent.children!.indexOf(layers[0])
    if (layers.some((l, i) => parent.children![start + i] !== l))
      throw Error('연속된 레이어를 선택하세요.')
  }
  const box = bounds((mask ? [mask] : layers).map((l) => extentOf(l)))
  const absolute = active(parent) && layers.every((l) => l.absolute)
  if (active(parent) && !absolute && layers.some((l) => l.absolute))
    throw Error('자동 배치와 절대 위치 항목을 따로 묶으세요.')
  const wrapper = make('group', {
    ...box,
    children: layers,
    name: item.name ?? (mask ? '마스크 그룹' : '그룹'),
    ...(mask ? { maskId: mask.id } : {}),
    ...(item.newId !== undefined ? { id: item.newId } : {}),
    ...(absolute ? { absolute: true } : {}),
  })
  const index = parent.children!.indexOf(layers[0])
  const picked = new Set(layers)
  for (const layer of layers) reparent(layer, -box.x, -box.y)
  parent.children = parent.children!.filter((l) => !picked.has(l))
  parent.children.splice(index, 0, wrapper)
  return [wrapper.id]
}

export function ungroup(page: Page, id: string) {
  const {
    parent,
    layers: [wrapper],
  } = siblings(page, [id])
  if (wrapper.type !== 'group' || !wrapper.children?.length)
    throw Error('자식이 있는 그룹을 선택하세요.')
  const children = wrapper.children
  if (children.some((l) => l.locked)) throw Error('잠긴 자식 레이어가 있습니다.')
  const origin = entries(page).find((e) => e.layer === wrapper)!
  const matrix = local(wrapper)
  for (const layer of children) {
    if (oriented(matrix)) {
      place(layer, compose(matrix, local(layer)))
      reparent(layer, 0, 0)
    } else reparent(layer, wrapper.x, wrapper.y)
  }
  const expected = children.map((l) => ({
    x: origin.x - wrapper.x + l.x,
    y: origin.y - wrapper.y + l.y,
  }))
  parent.children!.splice(parent.children!.indexOf(wrapper), 1, ...children)
  if (active(parent)) {
    // A compatible row can keep flowing. Test a copy so a failed trial cannot rebase pins.
    const trial = structuredClone(page)
    layoutPage(trial)
    const positions = new Map(entries(trial).map((e) => [e.layer.id, e]))
    const matches = children.every((child, i) => {
      const e = positions.get(child.id)!
      return Math.abs(e.x - expected[i].x) < 1e-6 && Math.abs(e.y - expected[i].y) < 1e-6
    })
    if (wrapper.absolute || !matches) {
      for (const layer of children) layer.absolute = true
      // Losing a flow item must not collapse a hugging frame around its former contents.
      if (!wrapper.absolute) {
        if (parent.widthMode === 'hug') parent.widthMode = 'fixed'
        if (parent.heightMode === 'hug') parent.heightMode = 'fixed'
      }
    }
  }
  return children.map((l) => l.id)
}

// Move flow items as one block. Keep hidden and absolute siblings in their original slots.
function moveBlock(parent: Layer, layers: Layer[], dx: number, dy: number) {
  const picked = new Set(layers)
  const original = parent.children!.filter(inFlow)
  const anchor = (parent.layout !== 'vertical' ? dx : dy) > 0 ? layers.at(-1)! : layers[0]
  moveInFlow(parent, anchor, dx, dy)
  const flow = parent.children!.filter(inFlow)
  if (flow.indexOf(anchor) === original.indexOf(anchor)) return
  const remaining = flow.filter((l) => !picked.has(l))
  const position = flow.slice(0, flow.indexOf(anchor)).filter((l) => !picked.has(l)).length
  remaining.splice(position, 0, ...layers)
  let i = 0
  parent.children = parent.children!.map((l) => (inFlow(l) ? remaining[i++] : l))
}

export function hasLockedChild(layer: Layer): boolean {
  return layer.children?.some((child) => child.locked || hasLockedChild(child)) ?? false
}

export function editSelection(
  page: Page,
  item: Operation,
  editOne: (page: Page, item: Operation, entry: Entry) => string,
) {
  const { op, ids, dx, dy, newIds } = item
  const fields: Record<string, string[]> = {
    boolean: ['mode', 'newId'],
    group: ['newId', 'name', 'maskId'],
    move: ['dx', 'dy'],
    reorder: ['delta'],
    duplicate: ['newIds'],
    set: ['props'],
    remove: [],
  }
  if (
    !Object.hasOwn(fields, op) ||
    Object.keys(item).some((k) => !['op', 'ids', 'page', ...fields[op]].includes(k))
  )
    throw Error('다중 편집 작업을 확인하세요.')
  const { parent, layers, selected } = siblings(page, ids!)
  if (layers.length < 2) throw Error('레이어를 두 개 이상 선택하세요.')
  if (op === 'boolean') {
    if (!item.mode) throw Error('도형 연산을 지정하세요.')
    return combine(parent, layers, item.mode, item.newId)
  }
  if (op === 'group') return group(parent, layers, item)
  if (op === 'duplicate') {
    if (
      newIds !== undefined &&
      (!Array.isArray(newIds) ||
        newIds.length !== layers.length ||
        newIds.some((id) => typeof id !== 'string' || !id))
    )
      throw Error('복제할 레이어마다 새 ID를 지정하세요.')
    const copies = layers.map((l, i) => {
      const copy = cloneLayer(l)
      if (newIds) copy.id = newIds[i]
      copy.name += ' 복사'
      patchLayer(copy, { x: l.x + 20, y: l.y + 20 }, parent)
      return copy
    })
    parent.children!.push(...copies)
    return copies.map((l) => l.id)
  }
  if (op === 'reorder') {
    const { delta } = item
    if (delta !== 1 && delta !== -1) throw Error('순서 변경은 1 또는 -1입니다.')
    const picked = new Set(layers)
    const flow = active(parent) && layers.every(inFlow)
    const list = flow ? parent.children!.filter(inFlow) : parent.children!
    for (
      let i = delta > 0 ? list.length - 2 : 1;
      i >= 0 && i < list.length && list[i + delta];
      i -= delta
    ) {
      if (picked.has(list[i]) && !picked.has(list[i + delta]))
        [list[i], list[i + delta]] = [list[i + delta], list[i]]
    }
    if (flow) {
      let i = 0
      parent.children = parent.children!.map((l) => (inFlow(l) ? list[i++] : l))
    }
  } else if (op === 'move') {
    if (typeof dx !== 'number' || typeof dy !== 'number' || !Number.isFinite(dx) || !Number.isFinite(dy))
      throw Error('이동 거리를 확인하세요.')
    if (active(parent) && layers.some(inFlow)) {
      if (!layers.every(inFlow)) throw Error('자동 배치와 절대 위치 항목을 따로 이동하세요.')
      moveBlock(parent, layers, dx, dy)
    } else for (const layer of layers) patchLayer(layer, { x: layer.x + dx, y: layer.y + dy }, parent)
  } else if (op === 'remove') {
    if (layers.some(hasLockedChild)) throw Error('잠긴 자식 레이어가 있습니다.')
    const removed = new Set(layers)
    parent.children = parent.children!.filter((child) => !removed.has(child))
  } else {
    if (op === 'set' && Object.hasOwn(item.props ?? {}, 'children'))
      throw Error('여러 레이어의 자식을 교체할 수 없습니다.')
    for (const entry of selected) {
      const { layer } = entry
      const props = item.props
      if (op === 'set' && props && typeof props === 'object' && !Array.isArray(props)) {
        const patch = { ...props }
        if (layer.widthMode && props.w !== undefined && props.widthMode === undefined)
          patch.widthMode = 'fixed'
        if (layer.heightMode && props.h !== undefined && props.heightMode === undefined)
          patch.heightMode = 'fixed'
        editOne(page, { op, id: layer.id, props: patch }, entry)
      } else editOne(page, { op, id: layer.id, props }, entry)
    }
  }
  return layers.map((l) => l.id)
}
