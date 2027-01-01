import type { Token, VariableRefs } from '../packages/design-system/catalog.ts'
import type { Layer } from './model.ts'
import { hasCorners } from './appearance.ts'

const corners = ['topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius']
const numeric = [
  'itemSpacing',
  'cornerRadius',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'letterSpacing',
  'lineHeight',
  'fontSize',
  'fontWeight',
  'width',
  'height',
  'opacity',
  'strokeWeight',
  ...corners,
]
const effect = /^effects\/([0-7])\/(color|radius|spread|offsetX|offsetY)$/
const paint = /^(fills|strokes)\/(\d|1[0-5])\/color$/
export function variableKind(key: string) {
  if (numeric.includes(key)) return 'number'
  if (key === 'visible') return 'boolean'
  if (key === 'characters') return 'string'
  if (paint.test(key)) return 'color'
  const e = effect.exec(key)
  if (e) return e[2] === 'color' ? 'color' : 'number'
}

export function applyRefs(
  layer: Layer,
  refs: VariableRefs,
  tokens: Record<string, Token>,
  dark: boolean,
  check: (ok: unknown, detail: string) => asserts ok,
) {
  check(!!refs && typeof refs === 'object' && !Array.isArray(refs), '변수 연결')
  for (const [key, ref] of Object.entries(refs)) {
    const kind = variableKind(key)
    check(
      kind &&
        ref &&
        typeof ref === 'object' &&
        Object.keys(ref).every((k) => k === 'token' || k === 'scale') &&
        typeof ref.token === 'string' &&
        Object.hasOwn(tokens, ref.token),
      '변수 연결 ' + key,
    )
    const t = tokens[ref.token]
    check(kind === 'number' ? typeof t.value === 'number' : t.type === kind, '변수 타입 ' + key)
    check(
      ref.scale === undefined ||
        (kind === 'number' && Number.isFinite(ref.scale) && ref.scale >= 0 && ref.scale <= 1e6),
      '변수 배율',
    )
  }
  // Resolve size before converting pixel line heights to Forma's relative leading.
  if (refs.fontSize)
    layer.fontSize = Number(tokens[refs.fontSize.token].value) * (refs.fontSize.scale ?? 1)
  for (const [key, { token, scale = 1 }] of Object.entries(refs)) {
    const t = tokens[token],
      v = Number(t.value) * scale
    const color = String(dark ? (t.dark ?? t.value) : t.value)
    const e = effect.exec(key),
      p = paint.exec(key)
    if (e) {
      const f = layer.effects?.[Number(e[1])]
      check(f, '효과 연결')
      if (e[2] === 'radius') f.blur = v / 2
      else {
        check(f.type === 'shadow', '그림자 연결')
        if (e[2] === 'color') {
          f.color = color
          if (t.alpha !== undefined) f.opacity = t.alpha
        } else if (e[2] === 'spread') f.spread = v
        else if (e[2] === 'offsetX') f.x = v
        else f.y = v
      }
    } else if (p) {
      if (p[1] === 'strokes') {
        layer.stroke = color
        if (t.alpha !== undefined) layer.strokeOpacity = t.alpha
      } else {
        const index = Number(p[2])
        if (index === 0) layer.fill = color
        if (!layer.fills && t.alpha !== undefined) layer.fills = [{ type: 'solid', color }]
        if (layer.fills) {
          const fill = layer.fills[index]
          check(fill?.type === 'solid', '채우기 연결')
          fill.color = color
          if (t.alpha !== undefined) fill.opacity = t.alpha
        }
      }
    } else if (corners.includes(key)) {
      check(hasCorners(layer), '모서리 연결')
      const r = layer.radius
      layer.corners ??= [r, r, r, r]
      layer.corners[corners.indexOf(key)] = v
    } else
      switch (key) {
        case 'paddingLeft':
        case 'paddingRight':
        case 'paddingTop':
        case 'paddingBottom':
          layer[key] = v
          break
        case 'itemSpacing':
          layer.gap = Math.max(0, v)
          if (v < 0) layer.stackOverlap = -v
          else delete layer.stackOverlap
          break
        case 'cornerRadius':
          layer.radius = v
          break
        case 'letterSpacing':
          layer.tracking = v
          break
        case 'lineHeight':
          layer.leading = v / layer.fontSize!
          break
        case 'fontWeight':
          layer.weight = v
          break
        case 'strokeWeight':
          layer.strokeWidth = v
          break
        case 'width':
          layer.w = v
          break
        case 'height':
          layer.h = v
          break
        case 'opacity':
          layer.opacity = v
          break
        case 'visible':
          layer.hidden = t.value === 'false'
          break
        case 'characters':
          layer.text = String(t.value)
          break
      }
  }
}
