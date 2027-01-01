import type { Layer } from './model.ts'
import type { VectorPath } from './vectorPath.ts'

// Existing glyphs use a two-unit stroke on the 24-unit icon grid.
export function glyphStrokeWidth(layer: Layer) {
  return layer.bindings?.strokeWidth ? layer.strokeWidth : 2
}

type Surface = { visible?: boolean; opacity?: number }
export type Stop = { offset: number; color: string; opacity?: number }
export type Paint = Surface &
  ({ type: 'solid'; color: string } | { type: 'linear'; angle: number; stops: Stop[] })
export type Effect = Surface & { blur: number } & (
    | {
        type: 'shadow'
        showShadowBehindNode?: boolean
        inner?: boolean
        spread?: number
        x: number
        y: number
        color: string
      }
    | { type: 'blur' }
  )
export type Appearance = {
  fills?: Paint[]
  corners?: [number, number, number, number]
  strokeAlign?: 'inside' | 'center' | 'outside'
  strokeOpacity?: number
  strokeJoin?: VectorPath['join']
  dash?: number[]
  effects?: Effect[]
}
export const styleKeys = new Set([
  'fills',
  'corners',
  'strokeAlign',
  'strokeOpacity',
  'strokeJoin',
  'dash',
  'effects',
])
// Before strokeJoin, aligned text used round joins and centered text used SVG's default.
export function textStrokeJoin(l: Appearance) {
  return l.strokeJoin ?? (l.strokeAlign === 'inside' || l.strokeAlign === 'outside' ? 'round' : 'miter')
}
export const joinLabels = { miter: '뾰족하게', round: '둥글게', bevel: '비스듬하게' }
export const closedShape = (l: Layer) =>
  !l.glyph && ['frame', 'group', 'rect', 'ellipse'].includes(l.type)
export const canAlignStroke = (l: Layer) => l.type === 'text' || closedShape(l)
export const hasCorners = (l: Layer) => l.type === 'image' || (closedShape(l) && l.type !== 'ellipse')
export function validateAppearance(l: Layer, check: (ok: unknown, field: string) => void) {
  const number = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max
  const color = (c: string) => typeof c === 'string' && /^#[a-f\d]{6}$/i.test(c)
  const alpha = (s: Surface) => s.opacity === undefined || number(s.opacity, 0, 1)
  function record(obj: Surface, keys: string[], label: string) {
    check(
      obj &&
        typeof obj === 'object' &&
        !Array.isArray(obj) &&
        Object.keys(obj).every((k) => keys.includes(k) || k === 'opacity') &&
        alpha(obj),
      label,
    )
    check(obj.visible === undefined || typeof obj.visible === 'boolean', label)
  }
  if (l.corners !== undefined)
    check(
      hasCorners(l) &&
        Array.isArray(l.corners) &&
        l.corners.length === 4 &&
        l.corners.every((n) => number(n, 0, 1e6)),
      '모서리 반경 네 개',
    )
  if (l.strokeAlign !== undefined)
    check(canAlignStroke(l) && ['inside', 'center', 'outside'].includes(l.strokeAlign), '선 위치')
  if (l.strokeOpacity !== undefined)
    check(!l.glyph && l.type !== 'image' && number(l.strokeOpacity, 0, 1), '선 불투명도 0~1')
  if (l.strokeJoin !== undefined)
    check(l.type === 'text' && ['miter', 'round', 'bevel'].includes(l.strokeJoin), '텍스트 선 연결')
  if (l.dash !== undefined)
    check(
      !l.glyph &&
        l.type !== 'image' &&
        Array.isArray(l.dash) &&
        l.dash.length <= 32 &&
        l.dash.length % 2 === 0 &&
        l.dash.every((n) => number(n, 0.01, 50000)),
      '점선 길이와 간격',
    )
  if (l.fills !== undefined) {
    check(
      !['line', 'image'].includes(l.type) && Array.isArray(l.fills) && l.fills.length <= 16,
      '채우기 최대 16개',
    )
    for (const p of l.fills) {
      record(
        p,
        ['type', 'visible', ...(p?.type === 'solid' ? ['color'] : ['angle', 'stops'])],
        '채우기 속성',
      )
      if (p.type === 'solid') check(color(p.color), '단색')
      else {
        check(p.type === 'linear' && number(p.angle, -360, 360), '선형 그라디언트 각도')
        check(Array.isArray(p.stops) && p.stops.length >= 2 && p.stops.length <= 32, '정지점 2~32개')
        let prev = 0
        for (const stop of p.stops) {
          record(stop, ['color', 'offset'], '색상 정지점')
          check(color(stop.color) && number(stop.offset, prev, 1), '정지점 색상과 위치 순서')
          prev = stop.offset
        }
      }
    }
  }
  if (l.effects !== undefined) {
    check(Array.isArray(l.effects) && l.effects.length <= 8, '효과 최대 8개')
    for (const f of l.effects) {
      record(
        f,
        [
          'type',
          'visible',
          'blur',
          ...(f?.type === 'shadow'
            ? ['x', 'y', 'color', 'inner', 'spread', 'showShadowBehindNode']
            : []),
        ],
        '효과 속성',
      )
      check(number(f.blur, 0, 500), '흐림 0~500')
      check(
        f.type === 'blur' ||
          (f.type === 'shadow' &&
            color(f.color) &&
            (f.showShadowBehindNode === undefined || typeof f.showShadowBehindNode === 'boolean') &&
            (f.inner === undefined || typeof f.inner === 'boolean') &&
            (f.spread === undefined || number(f.spread, -5000, 5000)) &&
            number(f.x, -5000, 5000) &&
            number(f.y, -5000, 5000)),
        '그림자 색상과 위치',
      )
    }
  }
}
