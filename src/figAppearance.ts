import type { SceneNode } from '@open-pencil/scene-graph'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { polygonOutline } from '@open-pencil/scene-graph/polygon'
import type { Layer } from './model.ts'
import { formats, type FigStyle, type FigExport } from './figStyle.ts'
import { formatRange, styleReader } from './textStyles.ts'
import { canAlignStroke } from './appearance.ts'

// Build a path even when the file has no cached geometry. Retain the shape
// parameters so we can compare the path after edits without saving it twice.
function polygonPath(p: NonNullable<FigStyle['polygon']>, smoothing = 0) {
  const { w, h, count, radius } = p
  const commands = polygonOutline({
    type: 'POLYGON',
    width: w,
    height: h,
    pointCount: count,
    cornerRadius: radius,
    cornerSmoothing: smoothing,
    starInnerRadius: 1,
  })
  return commands
    .map((c) => {
      if (c.type === 'Z') return 'Z'
      const values = c.type === 'C' ? [c.x1, c.y1, c.x2, c.y2, c.x, c.y] : [c.x, c.y]
      return c.type + values.map((v) => Math.round(v * 1000) / 1000).join(' ')
    })
    .join('')
}
export function nativeShape(l: Layer) {
  if (l.figStyle?.rounded && !l.vector && !l.glyph) return 'ROUNDED_RECTANGLE'
  const p = l.figStyle?.polygon
  const v = l.vector
  if (
    p &&
    v &&
    v.w === p.w &&
    v.h === p.h &&
    v.rule === 'nonzero' &&
    v.cap === 'butt' &&
    v.join === 'miter' &&
    v.d === polygonPath(p, l.figStyle?.smoothing)
  )
    return 'POLYGON'
}
export function importFigStyle(l: Layer, n: SceneNode) {
  const s: FigStyle = {}
  const settings = n.exportSettings.filter((e) => formats.some((f) => f === e.format))
  if (settings.length) s.exports = settings
  if (n.type === 'ROUNDED_RECTANGLE' && (l.type === 'rect' || l.type === 'image')) s.rounded = true
  if (n.cornerSmoothing) s.smoothing = n.cornerSmoothing
  if (n.type === 'POLYGON' && l.type === 'path') {
    s.polygon = { count: n.pointCount, radius: l.radius, w: l.w, h: l.h }
    l.vector = {
      d: polygonPath(s.polygon, s.smoothing),
      w: l.w,
      h: l.h,
      rule: 'nonzero',
      cap: 'butt',
      join: 'miter',
    }
  }
  if (n.arcData && l.type === 'ellipse') s.arc = n.arcData
  const stroke = n.strokes.find((p) => p.visible)
  if (stroke && !canAlignStroke(l) && stroke.align !== 'CENTER') s.strokeAlign = stroke.align
  const dash = stroke?.dashPattern?.length ? stroke.dashPattern : n.dashPattern
  if (
    l.type !== 'image' &&
    dash.length &&
    dash.length <= 32 &&
    dash.length % 2 === 0 &&
    dash.every((v) => v >= 0.01 && v <= 50000)
  )
    l.dash = dash
  else if (dash.length <= 32 && dash.some((d) => d > 0) && dash.every((d) => d >= 0 && d <= 50000))
    s.dash = dash
  if (n.strokeCap === 'ROUND' || n.strokeCap === 'SQUARE') s.strokeCap = n.strokeCap
  if (n.independentStrokeWeights)
    s.sides = {
      width: l.strokeWidth,
      weights: [n.borderTopWeight, n.borderRightWeight, n.borderBottomWeight, n.borderLeftWeight],
    }
  if (l.type === 'text') {
    if (n.fontStyle || n.fontVariations.length)
      s.face = {
        font: l.font!,
        weight: l.weight!,
        ...(n.fontStyle ? { style: n.fontStyle } : {}),
        ...(n.fontVariations.length ? { variations: n.fontVariations } : {}),
      }
    if (n.letterSpacing.unit === 'PERCENT') s.percentTracking = n.letterSpacing.value
    if (n.textDecoration === 'UNDERLINE' && l.text) {
      let runs = formatRange(l.textStyles ?? [], 0, l.text.length, { underline: true })
      for (const r of n.styleRuns)
        if (r.style.textDecoration && r.style.textDecoration !== 'UNDERLINE')
          runs = formatRange(runs, r.start, r.start + r.length, { underline: undefined })
      if (runs.length) l.textStyles = runs
    }
  }
  if (
    n.type === 'INSTANCE' &&
    l.type === 'frame' &&
    (n.componentScale !== 1 || n.source.fig.uniformScaleFactor != null)
  )
    s.instance = { scale: n.componentScale, w: l.w, h: l.h }
  if (Object.keys(s).length) l.figStyle = s
}

export function exportFigStyle(props: Partial<SceneNode>, l: Layer) {
  const s = l.figStyle
  if (s?.sides && s.sides.width === l.strokeWidth) {
    props.independentStrokeWeights = true
    ;[props.borderTopWeight, props.borderRightWeight, props.borderBottomWeight, props.borderLeftWeight] =
      s.sides.weights
  }
  if (s?.strokeCap) props.strokeCap = s.strokeCap
  if (l.dash || s?.dash) props.dashPattern = l.dash ?? s?.dash
  if (s?.polygon) props.pointCount = s.polygon.count
  if (s?.smoothing) props.cornerSmoothing = s.smoothing
  if (s?.arc) props.arcData = s.arc
  if (l.type !== 'text') return
  if (s?.face && s.face.font === l.font && s.face.weight === l.weight) {
    if (s.face.style) props.fontStyle = s.face.style
    if (s.face.variations) props.fontVariations = s.face.variations
  }
  if (s?.percentTracking !== undefined && l.tracking === s.percentTracking * (l.fontSize! / 100))
    props.letterSpacing = { unit: 'PERCENT', value: s.percentTracking }
  if (l.text && l.textStyles && styleReader(l.textStyles)(0, l.text.length).every((r) => r.underline)) {
    props.textDecoration = 'UNDERLINE'
    // A run carrying only the layer underline must not pin the original font.
    props.styleRuns = props.styleRuns?.filter((_, i) => {
      const { start, end, underline, ...overrides } = l.textStyles![i]
      return Object.keys(overrides).length > 0
    })
  }
}
function nativeExport(e: FigExport) {
  return {
    imageType: e.format === 'jpg' ? 'JPEG' : e.format.toUpperCase(),
    constraint: e.size
      ? { type: 'CONTENT_' + e.size.type, value: e.size.value }
      : { type: 'CONTENT_SCALE', value: e.scale },
    suffix: e.suffix ?? '',
    contentsOnly: e.contentsOnly ?? true,
    useAbsoluteBounds: e.useAbsoluteBounds ?? false,
    colorProfile: e.colorProfile ?? 'DOCUMENT',
    ...(e.format === 'svg'
      ? {
          svgIDMode: e.svgIdAttribute ? 'ALWAYS' : 'IF_NEEDED',
          svgOutlineText: e.svgOutlineText ?? true,
          svgForceStrokeMasks: e.svgSimplifyStroke === false,
        }
      : {}),
  }
}
export function finishFigStyle(record: NodeChange, l: Layer) {
  if (l.figStyle?.rotationOrigin && l.pivotX === undefined && l.pivotY === undefined)
    record.rotationOrigin = { x: l.figStyle.rotationOrigin.x, y: l.figStyle.rotationOrigin.y }
  if (l.figStyle?.exports?.length) record.exportSettings = l.figStyle.exports.map(nativeExport)
}
