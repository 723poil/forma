import { SVGPathData } from 'svg-pathdata'

export type VectorPath = {
  d: string
  w: number
  h: number
  rule: 'nonzero' | 'evenodd'
  cap: 'butt' | 'square' | 'round'
  join: 'miter' | 'bevel' | 'round'
}

// This also runs for JSON, CLI edits and restored documents.
export function parsePath(d: string) {
  if (
    typeof d !== 'string' ||
    d.length > 65536 ||
    !/^\s*[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/.test(d)
  )
    throw Error('SVG 경로 문자를 확인하세요.')
  const path = new SVGPathData(d).toAbs()
  if (
    path.commands.length > 4096 ||
    path.commands.some((c) =>
      Object.values(c).some((n) => typeof n === 'number' && !(Math.abs(n) <= 1e6)),
    )
  )
    throw Error('SVG 경로 크기를 확인하세요.')
  const box = path.getBounds()
  if (![box.minX, box.maxX, box.minY, box.maxY].every(Number.isFinite))
    throw Error('SVG 경로가 비었습니다.')
  return { path, box }
}

export function validPath(value: VectorPath | undefined) {
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 6 ||
    ![value.w, value.h].every((n) => Number.isFinite(n) && n >= 1 && n <= 50000) ||
    !['nonzero', 'evenodd'].includes(value.rule) ||
    !['butt', 'square', 'round'].includes(value.cap) ||
    !['miter', 'bevel', 'round'].includes(value.join)
  )
    return false
  try {
    parsePath(value.d)
    return true
  } catch {
    return false
  }
}
