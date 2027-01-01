import { bounds, type Box, type Layer } from './model.ts'
import type { View } from './navigation.ts'
import { enabled, ink } from './paint.ts'
import { textLayout } from './text.ts'
import { localReferences } from './fontNames.ts'
import { parsePath } from './vectorPath.ts'
import { local, projected } from './transform.ts'

const contains = (a: Box, b: Box) =>
  a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h
const outside = (a: Box, b: Box) =>
  a.x > b.x + b.w || a.y > b.y + b.h || a.x + a.w < b.x || a.y + a.h < b.y

// Keep the same SVG while the viewport moves inside its buffer. Shrink it
// after zooming in so fitting the page doesn't pin the whole document.
export function renderWindow(v: View, w: number, h: number, previous?: Box): Box {
  const view = { x: -v.x / v.z, y: -v.y / v.z, w: w / v.z, h: h / v.z }
  const pad = 320 / v.z
  if (
    previous &&
    contains(previous, view) &&
    previous.w <= (view.w + pad * 2) * 1.5 &&
    previous.h <= (view.h + pad * 2) * 1.5
  )
    return previous
  return { x: view.x - pad, y: view.y - pad, w: view.w + pad * 2, h: view.h + pad * 2 }
}

function toLocal(layer: Layer, box: Box) {
  const { a, b, c, d, x, y } = local(layer)
  return projected({ a, b: c, c: b, d, x: -a * x - b * y, y: -c * x - d * y }, box)
}

// Paths can extend beyond their view box. Include square caps and miter joins
// before applying the non-uniform scale used by the SVG renderer.
function pathBox(l: Layer): Box {
  const v = l.vector!
  const { minX, minY, maxX, maxY } = parsePath(v.d).box
  const edge = l.stroke === 'none' ? 0 : l.strokeWidth * 4
  const sx = l.w / v.w,
    sy = l.h / v.h
  return {
    x: (minX - edge) * sx,
    y: (minY - edge) * sy,
    w: (maxX - minX + 2 * edge) * sx,
    h: (maxY - minY + 2 * edge) * sy,
  }
}

function textBox(l: Layer): Box | undefined {
  // Manual lines have no SVG textLength. Keep unknown ink until a clipping frame.
  if (l.textWrap !== 'word') return
  const layout = textLayout(l)
  if (layout.height > l.h) return ink(l)
  if (localReferences(l).length) return
  const pad = l.fontSize! * 2 + l.strokeWidth * 4
  let width = l.w
  for (const line of layout.lines) {
    if (line.text && !line.width) return
    width = Math.max(width, line.width ?? 0)
  }
  const extra = width - l.w + pad
  return { x: -extra, y: -pad, w: l.w + extra * 2, h: l.h + 2 * pad }
}

type Range = { start: number; end: number; box?: Box; parts?: Range[] }
export function canvasIndex() {
  const extents = new WeakMap<Layer, Box | null>()
  const trees = new WeakMap<Layer[], Range>()
  const slices = new WeakMap<Layer, Layer>()

  function extent(l: Layer): Box | undefined {
    const cached = extents.get(l)
    if (cached !== undefined) return cached ?? undefined
    let box: Box | undefined
    if (l.maskId || l.effects?.some(enabled)) box = ink(l)
    else {
      const pad = l.glyph ? Math.max(l.w, l.h) : 0
      const hit = { x: -pad, y: -pad, w: l.w + 2 * pad, h: Math.max(l.h, 6) + 2 * pad }
      if (l.type === 'text') box = textBox(l)
      else if (l.type === 'path') box = pathBox(l)
      else if (l.type === 'group' && l.children?.length) {
        const children = tree(l.children).box
        box = children && bounds([ink({ ...l, children: [] }), children])
      } else box = ink(l)
      if (box) box = bounds([box, hit])
    }
    const result = box && projected(local(l), box)
    extents.set(l, result ?? null)
    return result
  }

  function tree(layers: Layer[]): Range {
    const cached = trees.get(layers)
    if (cached) return cached
    function build(start: number, end: number): Range {
      const mid = Math.floor((start + end) / 2)
      const parts = end - start > 32 ? [build(start, mid), build(mid, end)] : undefined
      const boxes = parts
        ? parts.map((p) => p.box)
        : layers
            .slice(start, end)
            .filter((l) => !l.hidden)
            .map(extent)
      return { start, end, parts, box: boxes.every((b): b is Box => !!b) ? bounds(boxes) : undefined }
    }
    const root = build(0, layers.length)
    trees.set(layers, root)
    return root
  }

  function visible(layers: Layer[], area: Box) {
    const result: Layer[] = []
    function visit(range: Range) {
      if (range.box && outside(area, range.box)) return
      if (range.parts) return range.parts.forEach(visit)
      for (let i = range.start; i < range.end; i++) {
        const l = layers[i]
        if (l.hidden) continue
        const box = extent(l)
        if (box && outside(area, box)) continue
        if (
          !l.children?.length ||
          l.maskId ||
          l.union ||
          l.children?.some((c) => c.maskStart) ||
          l.effects?.some(enabled) ||
          (box && contains(area, box))
        ) {
          result.push(l)
          continue
        }
        const children = visible(l.children, toLocal(l, area))
        if (children.length === l.children.length && children.every((c, j) => c === l.children![j])) {
          result.push(l)
          continue
        }
        const last = slices.get(l)
        if (
          last?.children?.length === children.length &&
          children.every((c, j) => c === last.children![j])
        ) {
          result.push(last)
        } else {
          const slice = { ...l, children }
          slices.set(l, slice)
          result.push(slice)
        }
      }
    }
    visit(tree(layers))
    return result
  }
  return visible
}
