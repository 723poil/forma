import { textLayout } from './text.ts'
import type { Layer, Page } from './model.ts'

export type Sizing = 'fixed' | 'hug' | 'fill'
export type Alignment = 'start' | 'center' | 'end'
export const pins = ['start', 'end', 'both', 'center', 'scale'] as const
export type Pin = (typeof pins)[number]
type PinBase = { parent: number; start: number; size: number }
export type LayoutProps = {
  pinX?: Pin
  pinY?: Pin
  pinBaseX?: PinBase
  pinBaseY?: PinBase
  layout?: 'none' | 'horizontal' | 'vertical' | 'grid'
  gap?: number
  stackOverlap?: number
  layoutSeed?: string
  wrap?: boolean
  columns?: number
  columnGap?: number
  columnWrap?: boolean
  rowGap?: number
  padding?: number
  paddingTop?: number
  paddingRight?: number
  paddingBottom?: number
  paddingLeft?: number
  justify?: Alignment | 'space-between'
  alignItems?: Alignment
  widthMode?: Sizing
  heightMode?: Sizing
  absolute?: boolean
  minW?: number
  maxW?: number
  minH?: number
  maxH?: number
}
export const paddingKeys = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const
export const spacingKeys = ['gap', 'rowGap', 'columnGap', 'padding', ...paddingKeys] as const
export const containerKeys = new Set<string>([
  'layout',
  'layoutSeed',
  'stackOverlap',
  'wrap',
  'columnWrap',
  'columns',
  'justify',
  'alignItems',
  ...spacingKeys,
])
export const limitKeys = ['minW', 'maxW', 'minH', 'maxH'] as const
export type LimitKey = (typeof limitKeys)[number]
export const sizingKeys = new Set([
  'pinX',
  'pinY',
  'pinBaseX',
  'pinBaseY',
  'widthMode',
  'heightMode',
  'absolute',
  ...limitKeys,
])
export const active = (
  l?: Layer | Page | null,
): l is Layer & { layout: 'horizontal' | 'vertical' | 'grid' } =>
  !!l && 'layout' in l && (l.layout === 'horizontal' || l.layout === 'vertical' || l.layout === 'grid')
export const wrapsColumns = (l: Layer) => l.layout === 'vertical' && !!l.columnWrap
export const gridColumns = (l: Layer) => l.columns ?? 2
export const inFlow = (l: Layer) => !l.hidden && !l.absolute
export const pads = (l: Layer) => paddingKeys.map((key) => l[key] ?? l.padding ?? 0)
const fraction = (value?: string) => (value === 'end' ? 1 : value === 'center' ? 0.5 : 0)
// Ignore floating point noise well below the 0.001px placement precision.
const epsilon = 1e-9
const round = (v: number) => Math.round(v * 1000) / 1000
export function clearPins(l: Layer) {
  delete l.pinX
  delete l.pinY
  delete l.pinBaseX
  delete l.pinBaseY
}

// Rebase only the edited axes. Layout itself never calls this.
export function rebaseEditedAxes(l: Layer, before: Layer) {
  for (const axis of [X, Y]) {
    if (
      l[axis.pos] !== before[axis.pos] ||
      l[axis.key] !== before[axis.key] ||
      l[axis.pin] !== before[axis.pin] ||
      l[axis.mode] !== before[axis.mode]
    )
      delete l[axis.base]
  }
}
export function patchLayer(l: Layer, patch: Partial<Layer>, parent?: Layer | Page) {
  const before = { ...l }
  if (patch.padding !== undefined) for (const k of paddingKeys) delete l[k]
  if (patch.text !== undefined && patch.text !== l.text) {
    delete l.textStyles
    delete l.paragraphAlign
  }
  if ('gap' in patch || patch.layout === 'none') delete l.stackOverlap
  if (['imageFit', 'imageFocus', 'imageZoom', 'src'].some((k) => k in patch)) delete l.imageMatrix
  Object.assign(l, patch)
  if (l.overlapReason === '') delete l.overlapReason
  if (l.interaction === null) delete l.interaction
  if (l.flowStart === false) delete l.flowStart
  if (l.type === 'text' && Array.isArray(l.paragraphAlign) && !l.paragraphAlign.length)
    delete l.paragraphAlign
  if (l.type === 'text' && Array.isArray(l.textStyles) && !l.textStyles.length) {
    delete l.textStyles
    delete l.paragraphAlign
  }
  for (const key of limitKeys) if (l[key] === undefined) delete l[key]
  for (const axis of [X, Y]) {
    if (l[axis.pin] === undefined) delete l[axis.pin]
    if (l[axis.pin] !== 'both' && l[axis.pin] !== 'scale') continue
    if (patch[axis.mode] === 'hug' && !patch[axis.pin]) delete l[axis.pin]
    else if (patch[axis.pin] && l[axis.mode] === 'hug' && !patch[axis.mode]) l[axis.mode] = 'fixed'
  }
  if (active(parent) && before.absolute && !l.absolute && !patch.pinX && !patch.pinY) clearPins(l)
  if (!active(before) && active(l))
    for (const child of l.children ?? []) if (!child.absolute) clearPins(child)
  if (patch.layout === 'none') {
    if (l.widthMode === 'hug') l.widthMode = 'fixed'
    if (l.heightMode === 'hug') l.heightMode = 'fixed'
  }
  rebaseEditedAxes(l, before)
}
const X = {
  pin: 'pinX',
  base: 'pinBaseX',
  key: 'w',
  min: 'minW',
  max: 'maxW',
  pos: 'x',
  mode: 'widthMode',
  start: 'paddingLeft',
  end: 'paddingRight',
  main: 'horizontal',
} as const
const Y = {
  pin: 'pinY',
  base: 'pinBaseY',
  key: 'h',
  min: 'minH',
  max: 'maxH',
  pos: 'y',
  mode: 'heightMode',
  start: 'paddingTop',
  end: 'paddingBottom',
  main: 'vertical',
} as const
type Axis = typeof X | typeof Y
function clamp(l: Layer, axis: Axis, value: number) {
  return Math.min(l[axis.max] ?? Infinity, Math.max(l[axis.min] ?? 1, value))
}

export function constrainSize(l: Layer) {
  l.w = clamp(l, X, l.w)
  l.h = clamp(l, Y, l.h)
}

const padding = (l: Layer, ax: Axis) => (l[ax.start] ?? l.padding ?? 0) + (l[ax.end] ?? l.padding ?? 0)
// Only intrinsic (non-allocated) sizes may influence a hugging container.
// Reading a previous allocation here would make repeated saves change its dimensions.
const minimum = (item: Layer, ax: Axis) =>
  item[ax.mode] === 'fill' ? (item[ax.min] ?? 1) : item[ax.key]
const mainGap = (l: Layer) =>
  l.stackOverlap ? -l.stackOverlap : ((wrapsColumns(l) ? l.rowGap : undefined) ?? l.gap ?? 0)
const crossGap = (l: Layer) => (wrapsColumns(l) ? l.columnGap : l.rowGap) ?? l.gap ?? 0

// All passes, including hit testing, must break at the same item. A vertical
// break is needed during width measurement, before the height pass has run.
function flowLines(l: Layer) {
  const items = l.children!.filter(inFlow)
  if (l.layout === 'grid') {
    const count = gridColumns(l)
    const lines: Layer[][] = []
    for (let i = 0; i < items.length; i += count) lines.push(items.slice(i, i + count))
    return lines.length ? lines : [[]]
  }
  const axis = wrapsColumns(l) ? Y : X
  if (
    axis === X &&
    (l.layout !== 'horizontal' || !l.wrap || (l.widthMode === 'hug' && l.maxW === undefined))
  )
    return [items]
  const lines: Layer[][] = [[]]
  const limit = clamp(l, axis, l[axis.key]) - padding(l, axis)
  const gap = mainGap(l)
  let used = 0
  for (const child of items) {
    const size = clamp(child, axis, minimum(child, axis))
    let line = lines.at(-1)!
    if (line.length && used + gap + size > limit + epsilon) {
      line = []
      lines.push(line)
      used = 0
    }
    used += (line.length ? gap : 0) + size
    line.push(child)
  }
  return lines
}
function crossSize(line: Layer[], axis: Axis) {
  return line.reduce((size, c) => Math.max(size, minimum(c, axis)), 0)
}
function stackSize(lines: Layer[][], axis: Axis, gap: number) {
  return lines.reduce((size, line) => size + crossSize(line, axis), 0) + (lines.length - 1) * gap
}
// Each axis has an intrinsic bottom-up pass and a placement top-down pass.
// Resolve widths first so the height of a wrapping child is known to its parent.
function measure(l: Layer, axis: Axis) {
  l.children?.forEach((c) => measure(c, axis))
  if (l.layoutSeed) {
    if (layoutKey(l) === l.layoutSeed) return
    delete l.layoutSeed
  }
  if (l[axis.mode] !== 'hug') {
    l[axis.key] = clamp(l, axis, l[axis.key])
    return
  }
  if (l.type === 'text' && axis === Y) {
    l.h = clamp(l, axis, textLayout(l).height)
    return
  }
  if (!active(l)) return
  const gap = mainGap(l)
  let extent = 0
  if (l.layout === 'grid' && axis === X) {
    const count = gridColumns(l)
    const widest = crossSize(l.children!.filter(inFlow), X)
    if (widest) extent = count * widest + (count - 1) * (l.columnGap ?? gap)
  } else if (axis.main === l.layout) {
    const items = l.children!.filter(inFlow)
    extent = items.reduce((n, c) => n + minimum(c, axis), 0) + gap * Math.max(0, items.length - 1)
  } else {
    extent = stackSize(flowLines(l), axis, crossGap(l))
  }
  l[axis.key] = clamp(l, axis, round(padding(l, axis) + extent))
}
// If clamping the equal share leaves room, only upper bounds are final.
// Lower bounds may become inactive when the share grows (and vice versa).
function distribute(items: Layer[], axis: Axis, remaining: number) {
  let pending = items
  while (pending.length) {
    const share = remaining / pending.length
    let used = 0
    for (const item of pending) {
      item[axis.key] = clamp(item, axis, share)
      used += item[axis.key]
    }
    if (Math.abs(used - remaining) < epsilon) break
    const grow = used < remaining
    const next: Layer[] = []
    for (const item of pending) {
      const size = item[axis.key]
      if (grow ? size < share : size > share) remaining -= size
      else next.push(item)
    }
    if (next.length === pending.length) break
    pending = next
  }
}
function placeLine(parent: Layer, line: Layer[], axis: Axis, start: number, available: number) {
  const intervals = Math.max(0, line.length - 1)
  const gap = mainGap(parent)
  const space = available - gap * intervals
  let remaining = space
  const fills: Layer[] = []
  for (const child of line) {
    if (child[axis.mode] === 'fill') fills.push(child)
    else remaining -= child[axis.key]
  }
  distribute(fills, axis, remaining)
  // Center the visible label and its accessories as one group, not a full-width text box.
  if (axis === X && parent.justify === 'center' && line.length > 1) {
    for (const label of fills)
      if (label.labelFit && label.align === 'center' && label.textWrap === 'word') {
        const natural = textLayout({ ...label, w: 50000 }).lines.reduce(
          (max, l) => Math.max(max, l.width ?? 0),
          0,
        )
        label.w = clamp(label, X, Math.min(label.w, Math.ceil(natural)))
      }
  }
  const spare = Math.max(0, space - line.reduce((sum, child) => sum + child[axis.key], 0))
  const between = parent.justify === 'space-between' && intervals > 0 ? spare / intervals : 0
  let cursor = start + fraction(parent.justify) * spare
  for (const child of line) {
    const length = child[axis.key]
    child[axis.pos] = round(cursor)
    // Round the edges to keep a fractional split flush with the trailing padding.
    if (child[axis.mode] === 'fill')
      child[axis.key] = clamp(child, axis, round(round(cursor + length) - round(cursor)))
    cursor += length + gap + between
  }
}
function anchorChild(parent: Layer, child: Layer, axis: Axis) {
  const pin = child[axis.pin]
  if (!pin) return
  const length = parent[axis.key]
  const base = (child[axis.base] ??= {
    parent: length,
    start: child[axis.pos],
    size: child[axis.key],
  })
  const delta = length - base.parent
  const ratio = length / base.parent
  let size = child[axis.mode] === 'hug' ? child[axis.key] : base.size
  if (pin === 'both') size = round(base.size + delta)
  if (pin === 'scale') size = round(base.size * ratio)
  size = clamp(child, axis, size)
  const offset = delta + base.size - size
  let start = base.start
  if (pin === 'end') start += offset
  if (pin === 'center') start += offset / 2
  if (pin === 'scale') start *= ratio
  child[axis.pos] = round(start)
  child[axis.key] = size
}
function placeCell(child: Layer, axis: Axis, start: number, size: number, align: number) {
  if (child[axis.mode] === 'fill') child[axis.key] = clamp(child, axis, round(size))
  child[axis.pos] = round(start + align * Math.max(0, size - child[axis.key]))
}

// Retain Figma's resolved subpixel positions until an input to this layout changes.
export function layoutKey(l: Layer) {
  return JSON.stringify([
    l.w,
    l.h,
    l.layout,
    l.widthMode,
    l.heightMode,
    l.gap,
    l.stackOverlap,
    l.justify,
    l.alignItems,
    l.wrap,
    l.rowGap,
    l.columnGap,
    ...pads(l),
    l.children?.map((c) => [
      c.x,
      c.y,
      c.w,
      c.h,
      c.widthMode,
      c.heightMode,
      c.hidden,
      c.absolute,
      c.minW,
      c.maxW,
      c.minH,
      c.maxH,
    ]),
  ])
}
function arrange(l: Layer, axis: Axis) {
  if (l.layoutSeed && l.layoutSeed !== layoutKey(l)) delete l.layoutSeed
  if (active(l) && !l.layoutSeed) {
    const start = l[axis.start] ?? l.padding ?? 0
    const available = l[axis.key] - padding(l, axis)
    const lines = flowLines(l)
    if (l.layout === 'grid' && axis === X) {
      const count = gridColumns(l)
      const gap = l.columnGap ?? l.gap ?? 0
      const width = Math.max(1, (available - gap * (count - 1)) / count)
      for (const line of lines) {
        line.forEach((child, index) => {
          const x = start + index * (width + gap)
          placeCell(child, X, x, round(round(x + width) - round(x)), fraction(l.justify))
        })
      }
    } else if (l.layout === axis.main) {
      for (const line of lines) placeLine(l, line, axis, start, available)
    } else {
      const gap = crossGap(l)
      const align = fraction(l.alignItems)
      const single = lines.length === 1 && l.layout !== 'grid'
      let cursor = start
      if (!single) cursor += align * Math.max(0, available - stackSize(lines, axis, gap))
      for (const line of lines) {
        const breadth = single ? available : crossSize(line, axis)
        for (const child of line) placeCell(child, axis, cursor, breadth, align)
        cursor += breadth + gap
      }
    }
  }
  for (const child of l.children ?? []) {
    if (!active(l) || child.absolute) anchorChild(l, child, axis)
    arrange(child, axis)
  }
}
// Report excess beyond the padded content area, even when the frame clips it.
export function layoutOverflow(l: Layer) {
  if (!active(l)) return
  const [top, right, bottom, left] = pads(l)
  let endX = left,
    endY = top
  for (const c of l.children!) {
    if (!inFlow(c)) continue
    endX = Math.max(endX, c.x + c.w)
    endY = Math.max(endY, c.y + c.h)
  }
  const x = Math.max(0, round(endX + right - l.w))
  const y = Math.max(0, round(endY + bottom - l.h))
  if (x || y) return { x, y }
}
export function layoutPage(page: Page) {
  for (const axis of [X, Y]) {
    page.children.forEach((l) => measure(l, axis))
    page.children.forEach((l) => arrange(l, axis))
  }
}
// Infer a direction from the distances between child centers. Existing document order is
// preserved inside a frame, while a new wrapper can order its selection spatially.
export function inferLayout(children: Layer[]) {
  const items = children.filter(inFlow)
  const range = (axis: 'x' | 'y', size: 'w' | 'h') => {
    const centers = items.map((c) => c[axis] + c[size] / 2)
    return Math.max(...centers) - Math.min(...centers)
  }
  const horizontal = range('x', 'w') > range('y', 'h')
  const pos = horizontal ? 'x' : 'y',
    size = horizontal ? 'w' : 'h'
  const sorted = items.slice().sort((a, b) => a[pos] - b[pos])
  const distances = sorted.slice(1).map((l, i) => l[pos] - sorted[i][pos] - sorted[i][size])
  const gap = distances.length
    ? Math.max(0, Math.round(distances.reduce((a, b) => a + b, 0) / distances.length))
    : 12
  return { layout: horizontal ? ('horizontal' as const) : ('vertical' as const), gap, sorted }
}
export function enableLayout(l: Layer): LayoutProps {
  const { layout, gap } = inferLayout(l.children || [])
  return { layout, gap: l.gap ?? gap }
}

// Work from the original pointer-down geometry, so intermediate moves don't change
// the target row. Keep hidden and absolute layers at their existing paint indices.
export function moveInFlow(parent: Layer, l: Layer, dx: number, dy: number) {
  const horizontal = parent.layout !== 'vertical'
  const center = (item: Layer) => (horizontal ? item.x + item.w / 2 : item.y + item.h / 2)
  const along = center(l) + (horizontal ? dx : dy)
  const cross = horizontal ? Y : X
  const pointer = l[cross.pos] + l[cross.key] / 2 + (horizontal ? dy : dx)
  const lines = flowLines(parent)
  const distance = (line: Layer[]) => {
    const first = Math.min(...line.map((c) => c[cross.pos]))
    const last = Math.max(...line.map((c) => c[cross.pos] + c[cross.key]))
    return Math.max(0, first - pointer, pointer - last)
  }
  const target = lines.reduce((best, line) => (distance(line) < distance(best) ? line : best))
  const sorted = lines.flatMap((line) => {
    const others = line.filter((child) => child !== l)
    if (line === target) others.splice(others.filter((child) => center(child) < along).length, 0, l)
    return others
  })
  let i = 0
  parent.children = parent.children!.map((child) => (inFlow(child) ? sorted[i++] : child))
}
