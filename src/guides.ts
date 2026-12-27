import { active, inFlow } from './layout.ts'
import { absolute, bounds, type Box, type Entry, type Page } from './model.ts'
import { siblings } from './selection.ts'
import type { Operation } from './ops.ts'

export type Axis = 'x' | 'y'
export type Guide = { axis: Axis; at: number }
export type Mark = Guide & { kind: 'guide' | 'edge' | 'grid'; from: number; to: number }
export type Gap = {
  axis: Axis
  start: number
  end: number
  cross: number
  equal?: boolean
  extension?: { atEnd: boolean; delta: number }
}
export type Targets = { box: Box; peers: Box[]; parent?: Box }
export const gridSize = 16
export const threshold = 6
const axes = ['x', 'y'] as const
const size = { x: 'w', y: 'h' } as const
const other = { x: 'y', y: 'x' } as const
const end = (b: Box, k: Axis) => b[k] + b[size[k]]
const mid = (b: Box, k: Axis) => b[k] + b[size[k]] / 2
const rounded = (v: number) => Math.round(v * 1000) / 1000

// Snapshot the coordinate space on pointer down. A preview has different object identities.
export function targets(all: Entry[], selection: Entry[]): Targets {
  const owner = selection[0].parent
  const picked = new Set(selection.map((e) => e.layer))
  const container = all.find((e) => e.layer === owner)
  return {
    box: bounds(selection.map(absolute)),
    parent: container && absolute(container),
    peers: all.filter((e) => e.parent === owner && !e.hidden && !picked.has(e.layer)).map(absolute),
  }
}

function gapBetween(a: Box, b: Box, k: Axis): Gap | undefined {
  const cross = other[k]
  const [left, right] = a[k] <= b[k] ? [a, b] : [b, a]
  const start = end(left, k),
    stop = right[k]
  if (stop <= start) return
  const lo = Math.max(left[cross], right[cross]),
    hi = Math.min(end(left, cross), end(right, cross))
  if (lo <= hi) return { axis: k, start, end: stop, cross: (lo + hi) / 2 }
  const center = mid(a, cross)
  const delta = (center < b[cross] ? b[cross] : end(b, cross)) - center
  return { axis: k, start, end: stop, cross: center, extension: { atEnd: b === right, delta } }
}

export function measure(a: Box, b: Box, inside = false) {
  const gaps: Gap[] = []
  for (const k of axes) {
    if (inside) {
      const cross = mid(a, other[k])
      for (const [start, stop] of [
        [b[k], a[k]],
        [end(a, k), end(b, k)],
      ])
        if (stop > start) gaps.push({ axis: k, start, end: stop, cross })
    } else {
      const gap = gapBetween(a, b, k)
      if (gap) gaps.push(gap)
    }
  }
  return gaps
}

function neighbors(box: Box, peers: Box[], axis: Axis) {
  const cross = other[axis]
  let left: Box | undefined, right: Box | undefined
  for (const b of peers) {
    if (b[cross] >= end(box, cross) || end(b, cross) <= box[cross]) continue
    if (end(b, axis) <= box[axis] && (!left || end(b, axis) > end(left, axis))) left = b
    if (b[axis] >= end(box, axis) && (!right || b[axis] < right[axis])) right = b
  }
  return { left, right }
}

export function distances(box: Box, peers: Box[]) {
  const gaps: Gap[] = []
  for (const k of axes) {
    const { left, right } = neighbors(box, peers, k)
    const a = left && gapBetween(box, left, k),
      b = right && gapBetween(box, right, k)
    if (a && b && Math.abs(a.end - a.start - (b.end - b.start)) < 0.001) a.equal = b.equal = true
    if (a) gaps.push(a)
    if (b) gaps.push(b)
  }
  return gaps
}

function nearest(box: Box, axis: Axis, targets: Targets, guides: Guide[], grid: boolean, zoom: number) {
  const cross = other[axis]
  let best: { delta: number; mark?: Mark } | undefined
  function consider(anchor: number, at: number, kind?: Mark['kind'], ref?: Box) {
    const delta = at - anchor
    // Visit candidates in tie-break order. Compare before rounding to document units.
    if (
      Math.abs(delta) * zoom > threshold + 1e-8 ||
      (best && Math.abs(delta) >= Math.abs(best.delta) - 1e-8)
    )
      return
    const from = ref ? Math.min(ref[cross], box[cross]) : box[cross]
    const to = ref ? Math.max(end(ref, cross), end(box, cross)) : end(box, cross)
    best = { delta, mark: kind && { axis, at, kind, from, to } }
  }
  const anchors = [box[axis], mid(box, axis), end(box, axis)]
  for (const g of guides) if (g.axis === axis) for (const a of anchors) consider(a, g.at, 'guide')
  function align(b: Box) {
    for (const a of anchors)
      for (const at of [b[axis], mid(b, axis), end(b, axis)]) consider(a, at, 'edge', b)
  }
  if (targets.parent) align(targets.parent)
  for (const b of targets.peers) align(b)
  const { left, right } = neighbors(box, targets.peers, axis)
  if (left && right) consider(mid(box, axis), (end(left, axis) + right[axis]) / 2)
  if (grid) consider(box[axis], Math.round(box[axis] / gridSize) * gridSize, 'grid')
  return best
}

export function snapMove(
  t: Targets,
  dx: number,
  dy: number,
  zoom: number,
  guides: Guide[],
  grid: boolean,
  enabled = true,
) {
  const raw = { ...t.box, x: t.box.x + dx, y: t.box.y + dy }
  const marks: Mark[] = []
  const shift = { x: dx, y: dy }
  for (const axis of axes) {
    const hit = enabled && shift[axis] ? nearest(raw, axis, t, guides, grid, zoom) : undefined
    shift[axis] = hit ? rounded(shift[axis] + hit.delta) : Math.round(shift[axis])
    if (hit?.mark) marks.push(hit.mark)
  }
  const box = { ...t.box, x: t.box.x + shift.x, y: t.box.y + shift.y }
  return { dx: shift.x, dy: shift.y, marks, gaps: distances(box, t.peers) }
}

export type Placement = 'start' | 'center' | 'end' | 'distribute'

// Produce regular coordinate edits so CLI, history and pin rebasing keep the same semantics.
export function arrange(page: Page, ids: string[], axis: Axis, placement: Placement): Operation[] {
  const { parent, layers } = siblings(page, ids)
  if (active(parent) && layers.some(inFlow)) throw Error('자동 배치 항목은 절대 위치로 전환하세요.')
  const spread = placement === 'distribute'
  if (layers.length < (spread ? 3 : 2)) throw Error('정렬할 레이어 수를 확인하세요.')
  const list = layers.slice().sort((a, b) => a[axis] - b[axis])
  const box = bounds(list)
  const last = list.at(-1)!
  const gap =
    (end(last, axis) - list[0][axis] - list.reduce((total, l) => total + l[size[axis]], 0)) /
    (list.length - 1)
  let cursor = list[0][axis]
  const ops: Operation[] = []
  for (const layer of list) {
    const offset = placement === 'start' ? 0 : placement === 'center' ? 0.5 : 1
    const value = spread ? cursor : box[axis] + offset * (box[size[axis]] - layer[size[axis]])
    cursor += layer[size[axis]] + gap
    if (spread && (layer === list[0] || layer === last)) continue
    if (rounded(value) !== layer[axis])
      ops.push({ op: 'set', page: page.id, id: layer.id, props: { [axis]: rounded(value) } })
  }
  return ops
}
