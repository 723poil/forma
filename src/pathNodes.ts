import { SVGPathData as SVG, SVGPathDataTransformer as transforms } from 'svg-pathdata'
import type { Layer } from './model.ts'
import { local, point } from './transform.ts'
import { parsePath } from './vectorPath.ts'

export type Point = { x: number; y: number }
export type Knot = Point & { in?: Point; out?: Point }
export type Contour = { closed: boolean; points: Knot[] }

function check(value: unknown): asserts value {
  if (!value) throw Error('경로의 점과 조절점을 확인하세요.')
}
function validPoint(p: Point, anchor = false) {
  check(
    p &&
      typeof p === 'object' &&
      Object.keys(p).every((k) => k === 'x' || k === 'y' || (anchor && (k === 'in' || k === 'out'))),
  )
  check([p.x, p.y].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6))
}

export function readNodes(l: Layer): Contour[] {
  const v = l.vector!
  const commands = parsePath(v.d)
    .path.normalizeST()
    .transform(transforms.NORMALIZE_HVZ(false, true, true, false))
    .qtToC()
    .aToC()
    .scale(l.w / v.w, l.h / v.h).commands
  const parts: Contour[] = []
  let points: Knot[] = []
  for (const c of commands) {
    if (c.type === SVG.CLOSE_PATH) {
      const last = points.at(-1)
      if (!last) continue
      if (points.length > 1 && last.x === points[0].x && last.y === points[0].y) {
        if (last.in) points[0].in = last.in
        points.pop()
      }
      parts.at(-1)!.closed = true
      continue
    }
    if (c.type === SVG.MOVE_TO) {
      points = []
      parts.push({ closed: false, points })
    } else if (parts.at(-1)?.closed) {
      points = [{ x: points[0].x, y: points[0].y }]
      parts.push({ closed: false, points })
    }
    check('x' in c && 'y' in c)
    const knot: Knot = { x: c.x, y: c.y }
    if (c.type === SVG.CURVE_TO) {
      const prev = points.at(-1)!
      if (prev.x !== c.x1 || prev.y !== c.y1) prev.out = { x: c.x1, y: c.y1 }
      if (knot.x !== c.x2 || knot.y !== c.y2) knot.in = { x: c.x2, y: c.y2 }
    }
    points.push(knot)
  }
  return parts.filter((p) => p.points.length >= 2 || p.points[0]?.in || p.points[0]?.out)
}
const pair = (p: Point) => p.x + ' ' + p.y
export function segment(a: Knot, b: Knot) {
  return a.out || b.in ? 'C' + pair(a.out ?? a) + ' ' + pair(b.in ?? b) + ' ' + pair(b) : 'L' + pair(b)
}
export function pathText(parts: Contour[]) {
  return parts
    .map(({ points, closed }) => {
      if (!points.length) return ''
      let d = 'M' + pair(points[0])
      for (let i = 1; i < points.length; i++) d += segment(points[i - 1], points[i])
      if (closed) {
        const last = points.at(-1)!
        if (last.out || points[0].in) d += segment(last, points[0])
        d += 'Z'
      }
      return d
    })
    .join('')
}

// Input is measured in displayed layer pixels. Keep the old stroke scale and
// move the local origin to the tight curve bounds without moving other knots.
export function nodePatch(parts: Contour[], l?: Layer) {
  check(Array.isArray(parts) && parts.length > 0 && parts.length <= 2048)
  let count = 0
  for (const part of parts) {
    check(
      part &&
        Object.keys(part).every((k) => k === 'closed' || k === 'points') &&
        typeof part.closed === 'boolean' &&
        Array.isArray(part.points),
    )
    const pts = part.points
    count += pts.length
    check(
      count <= 4096 &&
        (pts.length >= 2 || (pts.length === 1 && part.closed && (pts[0]?.in || pts[0]?.out))),
    )
    for (const p of pts) {
      validPoint(p, true)
      if (p.in !== undefined) validPoint(p.in)
      if (p.out !== undefined) validPoint(p.out)
    }
  }
  const { path, box } = parsePath(pathText(parts))
  const { minX: x, minY: y } = box
  check(box.maxX > x || box.maxY > y)
  const v = l?.vector
  const sx = l && v ? l.w / v.w : 1,
    sy = l && v ? l.h / v.h : 1
  const w = Math.max(1, sx, box.maxX - x),
    h = Math.max(1, sy, box.maxY - y)
  const d = path
    .translate(-x, -y)
    .scale(1 / sx, 1 / sy)
    .round(1e8)
    .encode()
  // A preview also needs a valid path before the full document is prepared.
  parsePath(d)
  const vector = {
    d,
    w: w / sx,
    h: h / sy,
    rule: v?.rule ?? 'nonzero',
    cap: v?.cap ?? 'round',
    join: v?.join ?? 'round',
  } as const
  if (!l) return { x, y, w, h, vector }
  const start = point(local(l), x, y)
  const next = local({ ...l, w, h, x: 0, y: 0 })
  return { x: start.x - next.x, y: start.y - next.y, w, h, vector }
}
export function mix(a: Point, b: Point, t = 0.5): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}
// De Casteljau split, also used on the closing segment.
export function split(points: Knot[], i: number, t = 0.5) {
  const a = points[i],
    b = points[(i + 1) % points.length]
  if (!a.out && !b.in) return points.splice(i + 1, 0, mix(a, b, t))
  const p = mix(a, a.out ?? a, t),
    q = mix(a.out ?? a, b.in ?? b, t),
    r = mix(b.in ?? b, b, t)
  const left = mix(p, q, t),
    right = mix(q, r, t)
  a.out = p
  b.in = r
  points.splice(i + 1, 0, { ...mix(left, right, t), in: left, out: right })
}
