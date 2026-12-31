import C from 'clipper-lib'
import { active } from './layout.ts'
import { make, maskShape, type Layer, type Page } from './model.ts'
import { cornerRadii } from './paint.ts'
import { mix, nodePatch, readNodes, type Point } from './pathNodes.ts'
import { local, point } from './transform.ts'

export const booleanNames = { union: '합집합', difference: '차집합', intersection: '교집합' } as const
export type BooleanMode = keyof typeof booleanNames
const kinds = {
  union: C.ClipType.ctUnion,
  difference: C.ClipType.ctDifference,
  intersection: C.ClipType.ctIntersection,
}
const scale = 1000
const tolerance = 0.1
const maxPoints = 4096

// The browser port normally calls alert and continues on internal errors.
// Reject the whole operation in the editor and Node instead.
Object.assign(C, {
  Error: (message: string) => {
    throw Error('도형 연산 실패, ' + message)
  },
})

export function booleanShape(l: Layer) {
  return maskShape(l) || l.type === 'path'
}

function distance(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)))
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y)
}

function polygons(l: Layer) {
  const matrix = local(l)
  let count = 0
  function push(path: C.Path, x: number, y: number) {
    if (++count > maxPoints) throw Error('도형이 너무 복잡합니다. 점을 줄이세요.')
    const p = point(matrix, x, y)
    const X = Math.round(p.x * scale),
      Y = Math.round(p.y * scale)
    if (!Number.isSafeInteger(X) || !Number.isSafeInteger(Y) || Math.max(Math.abs(X), Math.abs(Y)) > 1e9)
      throw Error('도형 좌표 범위를 확인하세요.')
    path.push({ X, Y })
  }
  // Use the same subdivision on both sides of a shared cubic edge.
  function cubic(path: C.Path, a: Point, b: Point, c: Point, d: Point) {
    const deviation = Math.max(distance(b, a, d), distance(c, a, d))
    if (!Number.isFinite(deviation)) throw Error('곡선 좌표를 확인하세요.')
    if (deviation <= tolerance) return push(path, d.x, d.y)
    const ab = mix(a, b),
      bc = mix(b, c),
      cd = mix(c, d)
    const left = mix(ab, bc),
      right = mix(bc, cd),
      middle = mix(left, right)
    cubic(path, a, ab, left, middle)
    cubic(path, middle, right, cd, d)
  }
  if (l.type === 'path') {
    const contours = readNodes(l)
    if (!contours.length || contours.some((c) => !c.closed))
      throw Error('점 편집에서 경로를 닫은 뒤 연산하세요.')
    return contours.map(({ points }) => {
      const path: C.Path = []
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]
        if (a.out || b.in) cubic(path, a, a.out ?? a, b.in ?? b, b)
        else push(path, b.x, b.y)
      })
      return path
    })
  }
  const { w, h } = l
  const path: C.Path = []
  // Each quarter includes both tangent points. Zero radii give exact corners.
  const radii = cornerRadii(l)
  for (let i = 0; i < 4; i++) {
    const rx = l.type === 'ellipse' ? w / 2 : radii[i],
      ry = l.type === 'ellipse' ? h / 2 : radii[i]
    const cx = i === 0 || i === 3 ? rx : w - rx,
      cy = i < 2 ? ry : h - ry
    if (!rx || !ry) {
      push(path, cx, cy)
      continue
    }
    const steps = Math.ceil(Math.PI / 4 / Math.acos(Math.max(0, 1 - tolerance / Math.max(rx, ry))))
    for (let j = 0; j <= steps; j++) {
      const angle = ((i + 2 + j / steps) * Math.PI) / 2
      push(path, cx + rx * Math.cos(angle), cy + ry * Math.sin(angle))
    }
  }
  return [path]
}

function fill(l: Layer) {
  return l.vector?.rule === 'evenodd' ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero
}

export function combine(parent: Layer | Page, layers: Layer[], mode: BooleanMode, newId?: string) {
  if (typeof mode !== 'string' || !Object.hasOwn(kinds, mode)) throw Error('도형 연산을 확인하세요.')
  if (!layers.every(booleanShape)) throw Error('사각형, 타원, 닫힌 경로를 선택하세요.')
  if (active(parent) && layers.some((l) => !l.absolute))
    throw Error('절대 위치로 바꾼 뒤 도형을 연산하세요.')
  if ('maskId' in parent && layers.some((l) => l.id === parent.maskId))
    throw Error('마스크를 해제한 뒤 연산하세요.')
  if (newId !== undefined && (typeof newId !== 'string' || layers.some((l) => l.id === newId)))
    throw Error('새 경로 ID를 지정하세요.')
  const base = layers[0]
  let paths = polygons(base)
  let rule = fill(base)
  for (const operand of layers.slice(1)) {
    const clipper = new C.Clipper()
    clipper.StrictlySimple = true
    for (const path of paths)
      if (!clipper.AddPath(path, C.PolyType.ptSubject, true)) throw Error('기준 도형에 면적이 없습니다.')
    for (const path of polygons(operand))
      if (!clipper.AddPath(path, C.PolyType.ptClip, true)) throw Error('도형에 면적이 없습니다.')
    const result: C.Paths = []
    if (!clipper.Execute(kinds[mode], result, rule, fill(operand)))
      throw Error('도형을 연산할 수 없습니다.')
    if (!result.length) throw Error('연산 결과가 비어 있습니다.')
    if (result.reduce((sum, path) => sum + path.length + 1, 0) > maxPoints)
      throw Error('결과 경로가 너무 복잡합니다.')
    paths = result
    rule = C.PolyFillType.pftEvenOdd
  }
  const geometry = nodePatch(
    paths.map((path) => ({
      closed: true,
      points: path.map(({ X, Y }) => ({ x: X / scale, y: Y / scale })),
    })),
  )

  const result = make('path', {
    ...geometry,
    vector: { ...geometry.vector, rule: 'evenodd' },
    name: booleanNames[mode],
    ...(newId !== undefined ? { id: newId } : {}),
    fill: base.fill,
    stroke: base.stroke,
    strokeWidth: base.strokeWidth,
    ...(base.strokeOpacity !== undefined ? { strokeOpacity: base.strokeOpacity } : {}),
    opacity: base.opacity,
    ...(base.fills ? { fills: base.fills } : {}),
    ...(base.effects ? { effects: base.effects } : {}),
    ...(base.dash ? { dash: base.dash } : {}),
    ...(active(parent) ? { absolute: true } : {}),
  })
  const picked = new Set(layers)
  parent.children = parent.children!.flatMap((l) => (l === base ? [result] : picked.has(l) ? [] : [l]))
  return [result.id]
}
