import { extentOf, local, projected } from './transform.ts'
import { bounds, type Box, type Layer } from './model.ts'
import type { Paint, Effect } from './appearance.ts'

export function cornerRadii({ w, h, radius, corners }: Layer) {
  if (!corners) return Array<number>(4).fill(Math.min(radius, w / 2, h / 2))
  const [tl, tr, br, bl] = corners
  const scale = Math.min(1, w / (tl + tr), w / (bl + br), h / (tl + bl), h / (tr + br))
  return corners.map((n) => n * scale)
}

export function outline(l: Layer) {
  const { w, h, radius, corners } = l
  if (l.type === 'ellipse') return `ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}"`
  if (!corners) return `rect width="${w}" height="${h}" rx="${Math.min(radius, w / 2, h / 2)}"`
  const [a, b, c, d] = cornerRadii(l)
  const arc = (r: number, x: number, y: number) => (r ? `A${r} ${r} 0 0 1 ${x} ${y}` : '')
  return `path d="M${a} 0 H${w - b}${arc(b, w, b)} V${h - c}${arc(c, w - c, h)} H${d}${arc(d, 0, h - d)} V${a}${arc(a, a, 0)}Z"`
}

export function gradient(l: Layer, p: Extract<Paint, { type: 'linear' }>, id: string) {
  const w = l.glyph ? 24 : l.w,
    h = l.glyph ? 24 : l.h
  const rad = (p.angle * Math.PI) / 180
  const x = Math.cos(rad),
    y = Math.sin(rad)
  const half = (w * Math.abs(x) + h * Math.abs(y)) / 2
  const stops = p.stops
    .map((s) => `<stop offset="${s.offset}" stop-color="${s.color}" stop-opacity="${s.opacity ?? 1}"/>`)
    .join('')
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${w / 2 - x * half}" y1="${h / 2 - y * half}" x2="${w / 2 + x * half}" y2="${h / 2 + y * half}">${stops}</linearGradient>`
}

export const enabled = (s: Paint | Effect) => s.visible !== false && s.opacity !== 0
function expand(box: Box, pad: number): Box {
  return { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 }
}
// Everything is local to the filtered layer. Frame contents are already clipped.
export function ink(l: Layer): Box {
  const edge =
    l.stroke === 'none' || l.strokeOpacity === 0 || l.strokeAlign === 'inside'
      ? 0
      : l.strokeWidth / (l.strokeAlign === 'outside' ? 1 : 2)
  let box = expand({ x: 0, y: 0, w: l.w, h: l.h }, edge)
  if (l.maskId) {
    box = extentOf(l.children!.find((c) => c.id === l.maskId)!)
  } else if (l.type === 'group' || l.clipContent === false)
    box = bounds([box, ...(l.children ?? []).filter((c) => !c.hidden).map(placed)])
  for (const effect of l.effects ?? []) {
    if (!enabled(effect) || (effect.type === 'shadow' && effect.inner)) continue
    const spread = expand(
      box,
      Math.ceil(3 * effect.blur + (effect.type === 'shadow' ? Math.max(0, effect.spread ?? 0) : 0)),
    )
    box =
      effect.type === 'blur'
        ? spread
        : bounds([box, { ...spread, x: spread.x + effect.x, y: spread.y + effect.y }])
  }
  return box
}
function placed(l: Layer) {
  return projected(local(l), ink(l))
}
export type Extent = 'crop' | 'effects'
export function exportBounds(layers: Layer[], extent: Extent = 'crop') {
  const visible = layers.filter((l) => !l.hidden)
  if (extent === 'crop') return bounds(visible.map((l) => extentOf(l)))
  if (extent !== 'effects') throw Error('출력 범위는 crop 또는 effects로 지정하세요.')
  const b = bounds(visible.map(placed))
  const x = Math.floor(b.x),
    y = Math.floor(b.y)
  return { x, y, w: Math.ceil(b.x + b.w) - x, h: Math.ceil(b.y + b.h) - y }
}
export function filterSVG(l: Layer, id: string) {
  const effects = l.effects?.filter(enabled)
  if (!effects?.length) return ''
  const { x, y, w, h } = ink(l)
  let input = 'SourceGraphic'
  const steps = effects
    .map((effect, i) => {
      const opacity = effect.opacity ?? 1
      const result = 'step' + i
      let step = ''
      if (effect.type === 'shadow') {
        if (effect.inner || effect.spread) {
          const radius = (effect.spread ?? 0) * (effect.inner ? -1 : 1)
          const mask = result + 'Mask',
            fog = result + 'Fog',
            shift = result + 'Shift',
            ink = result + 'Ink'
          if (radius)
            step += `<feMorphology in="SourceAlpha" operator="${radius > 0 ? 'dilate' : 'erode'}" radius="${Math.abs(radius)}" result="${mask}"/>`
          step += `<feGaussianBlur in="${radius ? mask : 'SourceAlpha'}" stdDeviation="${effect.blur}" result="${fog}"/><feOffset in="${fog}" dx="${effect.x}" dy="${effect.y}" result="${shift}"/>`
          if (effect.inner)
            step += `<feComposite in="SourceAlpha" in2="${shift}" operator="out" result="${mask}"/>`
          step += `<feFlood flood-color="${effect.color}" flood-opacity="${opacity}"/><feComposite in2="${effect.inner ? mask : shift}" operator="in" result="${ink}"/><feMerge result="${result}"><feMergeNode in="${effect.inner ? input : ink}"/><feMergeNode in="${effect.inner ? ink : input}"/></feMerge>`
        } else
          step = `<feDropShadow in="${input}" dx="${effect.x}" dy="${effect.y}" stdDeviation="${effect.blur}" flood-color="${effect.color}" flood-opacity="${opacity}" result="${result}"/>`
      } else {
        const blurred = opacity < 1 ? result + 'blur' : result
        step = `<feGaussianBlur in="${input}" stdDeviation="${effect.blur}" result="${blurred}"/>`
        if (opacity < 1)
          step += `<feComposite in="${blurred}" in2="${input}" operator="arithmetic" k2="${opacity}" k3="${1 - opacity}" result="${result}"/>`
      }
      input = result
      return step
    })
    .join('')
  return `<filter id="${id}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="${x}" y="${y}" width="${w}" height="${h}">${steps}</filter>`
}
