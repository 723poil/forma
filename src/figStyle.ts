import type { SceneNode } from '@open-pencil/scene-graph'
import type { Layer } from './model.ts'

export type FigExport = SceneNode['exportSettings'][number]
export type FigStyle = {
  exports?: FigExport[]
  rounded?: true
  polygon?: { count: number; radius: number; w: number; h: number }
  smoothing?: number
  sides?: { width: number; weights: [number, number, number, number] }
  dash?: number[]
  strokeCap?: 'ROUND' | 'SQUARE'
  strokeAlign?: 'INSIDE' | 'OUTSIDE'
  percentTracking?: number
  face?: { font: string; weight: number; style?: string; variations?: SceneNode['fontVariations'] }
  arc?: NonNullable<SceneNode['arcData']>
  rotationOrigin?: { x: number; y: number }
  instance?: { scale: number; w: number; h: number }
}

function record(v: unknown, keys: string[]) {
  return (
    !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every((k) => keys.includes(k))
  )
}
function between(v: number, min: number, max: number) {
  return Number.isFinite(v) && v >= min && v <= max
}
export const formats = ['png', 'jpg', 'svg', 'pdf'] as const
function validExport(e: FigExport) {
  if (
    !record(e, [
      'format',
      'scale',
      'size',
      'suffix',
      'contentsOnly',
      'useAbsoluteBounds',
      'colorProfile',
      'svgOutlineText',
      'svgIdAttribute',
      'svgSimplifyStroke',
    ])
  )
    return false
  if (!formats.some((f) => f === e.format) || !between(e.scale, 0.01, 1024)) return false
  if (
    e.size !== undefined &&
    (!record(e.size, ['type', 'value']) ||
      !['WIDTH', 'HEIGHT'].includes(e.size.type) ||
      !between(e.size.value, 0.01, 1e6))
  )
    return false
  if (
    e.suffix !== undefined &&
    (typeof e.suffix !== 'string' || e.suffix.length > 1024 || e.suffix.includes('\0'))
  )
    return false
  if (e.colorProfile !== undefined && !['DOCUMENT', 'SRGB', 'DISPLAY_P3_V4'].includes(e.colorProfile))
    return false
  return [
    e.contentsOnly,
    e.useAbsoluteBounds,
    e.svgOutlineText,
    e.svgIdAttribute,
    e.svgSimplifyStroke,
  ].every((v) => v === undefined || typeof v === 'boolean')
}

export function validFigStyle(l: Layer) {
  const s = l.figStyle
  if (
    !s ||
    !record(s, [
      'exports',
      'rounded',
      'polygon',
      'smoothing',
      'sides',
      'strokeAlign',
      'strokeCap',
      'dash',
      'percentTracking',
      'instance',
      'face',
      'arc',
      'rotationOrigin',
    ])
  )
    return false
  if (
    s.exports !== undefined &&
    (!Array.isArray(s.exports) || s.exports.length > 64 || !s.exports.every(validExport))
  )
    return false
  if (s.rounded !== undefined && (s.rounded !== true || !['rect', 'image'].includes(l.type)))
    return false
  if (s.strokeCap !== undefined && !['ROUND', 'SQUARE'].includes(s.strokeCap)) return false
  if (
    s.dash !== undefined &&
    (!Array.isArray(s.dash) ||
      s.dash.length > 32 ||
      !s.dash.every((d) => between(d, 0, 50000)) ||
      !s.dash.some((d) => d > 0))
  )
    return false
  if (s.strokeAlign !== undefined && !['INSIDE', 'OUTSIDE'].includes(s.strokeAlign)) return false
  if (s.smoothing !== undefined && !between(s.smoothing, 0, 1)) return false
  if (s.percentTracking !== undefined && (l.type !== 'text' || !between(s.percentTracking, -1e6, 1e6)))
    return false
  const sides = s.sides
  if (
    sides !== undefined &&
    (!record(sides, ['width', 'weights']) ||
      !between(sides.width, 0, 5000) ||
      !Array.isArray(sides.weights) ||
      sides.weights.length !== 4 ||
      !sides.weights.every((w) => between(w, 0, 5000)))
  )
    return false
  const p = s.polygon
  if (
    p !== undefined &&
    (l.type !== 'path' ||
      !record(p, ['count', 'radius', 'w', 'h']) ||
      !Number.isInteger(p.count) ||
      !between(p.count, 3, 60) ||
      !between(p.radius, 0, 1e6) ||
      !between(p.w, 1, 50000) ||
      !between(p.h, 1, 50000))
  )
    return false
  const a = s.arc
  if (
    a !== undefined &&
    (l.type !== 'ellipse' ||
      !record(a, ['startingAngle', 'endingAngle', 'innerRadius']) ||
      !between(a.startingAngle, -1e6, 1e6) ||
      !between(a.endingAngle, -1e6, 1e6) ||
      !between(a.innerRadius, 0, 1))
  )
    return false
  const origin = s.rotationOrigin
  if (
    origin !== undefined &&
    (!record(origin, ['x', 'y']) || !between(origin.x, -1e6, 1e6) || !between(origin.y, -1e6, 1e6))
  )
    return false
  const f = s.face
  if (f !== undefined) {
    const label = (v: string) =>
      typeof v === 'string' && v.length > 0 && v.length <= 256 && !v.includes('\0')
    if (
      l.type !== 'text' ||
      !record(f, ['font', 'weight', 'style', 'variations']) ||
      !label(f.font) ||
      !between(f.weight, 100, 900) ||
      (f.style !== undefined && !label(f.style))
    )
      return false
    if (
      f.variations !== undefined &&
      (!Array.isArray(f.variations) ||
        f.variations.length > 64 ||
        !f.variations.every(
          (axis) =>
            record(axis, ['axis', 'value']) && label(axis.axis) && between(axis.value, -1e6, 1e6),
        ))
    )
      return false
  }
  const i = s.instance
  return (
    i === undefined ||
    (l.type === 'frame' &&
      record(i, ['scale', 'w', 'h']) &&
      between(i.scale, 0.000001, 1e6) &&
      between(i.w, 1, 50000) &&
      between(i.h, 1, 50000))
  )
}
