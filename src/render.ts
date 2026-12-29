import { glyphStrokeWidth } from './appearance.ts'
import { isLocalFont, fontStack } from './fontNames.ts'
import { svgTransform } from './transform.ts'
import { icons } from '../packages/design-system/catalog.ts'
import { textLayout } from './text.ts'
import { imageFocuses, type Layer } from './model.ts'
import { enabled, exportBounds, filterSVG, gradient, outline, type Extent } from './paint.ts'
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function draw(l: Layer, interactive = false, art = 'knot.png', prefix = ''): string {
  if (l.hidden) return ''
  const { id, w, h, stroke, strokeWidth, fill } = l
  const shape = outline(l)
  const clipId = prefix + 'clip-' + id
  const filterId = prefix + 'fx-' + id
  const maskId = prefix + 'outside-' + id
  const filter = filterSVG(l, filterId)
  const clip = l.type === 'frame' || l.type === 'image' || l.strokeAlign === 'inside'
  let defs = filter + (clip ? `<clipPath id="${clipId}"><${shape}/></clipPath>` : '')
  const text = l.type === 'text' ? textLayout(l) : undefined
  const dash = l.dash?.length ? ` stroke-dasharray="${l.dash.join(' ')}"` : ''
  function geometry(color: string, line: string, width: number, opacity = 1): string {
    const alpha = opacity === 1 ? '' : ` opacity="${opacity}"`
    const paint = `fill="${color}" stroke="${line}" stroke-width="${width}"${dash}${alpha}`
    if (l.type === 'path') {
      const v = l.vector!
      return `<path d="${escape(v.d)}" transform="scale(${w / v.w} ${h / v.h})" fill-rule="${v.rule}" stroke-linecap="${v.cap}" stroke-linejoin="${v.join}" ${paint}/>`
    }
    if (l.type === 'line') return `<line x2="${w}" y2="${h - 1}" ${paint}/>`
    if (text) {
      const anchors = { left: 'start', center: 'middle', right: 'end' }
      const anchor = anchors[l.align!]
      const { lines, font } = text
      const auto = l.textWrap === 'word'
      const family = isLocalFont(l.font)
        ? fontStack(l.font)
        : auto
          ? fontStack(font)
          : font + ', Arial, sans-serif'
      const spans = lines
        .map(({ text, x, y, width, runs, align }) => {
          const alignment = align ? ` text-anchor="${anchors[align]}"` : ''
          const length = width ? ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` : ''
          const content = runs
            ? runs
                .map(({ start, end, weight, color, underline, font: face }) => {
                  const value = escape(text.slice(start, end))
                  let attrs = ''
                  if (weight && weight !== l.weight) attrs += ` font-weight="${weight}"`
                  if (face) {
                    attrs += ` font-family="${fontStack(face)}"`
                  }
                  if (color) attrs += ` fill="${color}"`
                  if (underline) attrs += ' text-decoration="underline"'
                  return attrs ? `<tspan${attrs}>${value}</tspan>` : value
                })
                .join('')
            : escape(text)
          return `<tspan x="${x}" y="${y}"${alignment}${length}>${content}</tspan>`
        })
        .join('')
      const features = auto ? ' style="font-kerning:none;font-variant-ligatures:none"' : ''
      return `<text xml:space="preserve" text-anchor="${anchor}" font-family="${family}" font-size="${l.fontSize}" font-weight="${l.weight}" letter-spacing="${l.tracking}"${features} ${paint}>${spans}</text>`
    }
    if (l.glyph)
      return `<path d="${icons[l.glyph]}" transform="scale(${w / 24} ${h / 24})" fill="none" stroke="${color}" stroke-width="${glyphStrokeWidth(l)}" stroke-linejoin="round" stroke-linecap="round"${alpha}/>`
    return `<${shape} ${paint}/>`
  }
  let body = '',
    border = ''
  if (l.type === 'image') {
    const index = imageFocuses.indexOf(l.imageFocus ?? 'center')
    const x = index % 3,
      y = Math.floor(index / 3)
    const align = ['Min', 'Mid', 'Max']
    const zoom = l.imageFit === 'crop' ? (l.imageZoom ?? 150) / 100 : 1
    const offset = zoom === 1 ? '' : ` x="${((w - w * zoom) * x) / 2}" y="${((h - h * zoom) * y) / 2}"`
    body = `<image${offset} href="${l.src === 'knot.png' ? art : l.src}" width="${w * zoom}" height="${h * zoom}" preserveAspectRatio="x${align[x]}Y${align[y]} ${l.imageFit === 'contain' ? 'meet' : 'slice'}" clip-path="url(#${clipId})"/>`
  } else if (!l.fills && !l.strokeAlign) {
    body = geometry(fill, stroke, strokeWidth)
  } else {
    if (!l.fills) body = geometry(fill, 'none', 0)
    else
      l.fills.forEach((p, i) => {
        if (!enabled(p)) return
        const key = prefix + 'paint-' + i + '-' + id
        if (p.type === 'linear') defs += gradient(l, p, key)
        body += geometry(p.type === 'solid' ? p.color : `url(#${key})`, 'none', 0, p.opacity)
      })
    if (stroke !== 'none' && strokeWidth && !l.glyph) {
      const aligned = l.strokeAlign && l.strokeAlign !== 'center'
      border = geometry('none', stroke, aligned ? 2 * strokeWidth : strokeWidth)
      if (l.strokeAlign === 'inside') border = `<g clip-path="url(#${clipId})">${border}</g>`
      if (l.strokeAlign === 'outside') {
        const pad = strokeWidth
        const area = `x="${-pad}" y="${-pad}" width="${w + 2 * pad}" height="${h + 2 * pad}"`
        defs += `<mask id="${maskId}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="white"/><${shape} fill="black"/></mask>`
        border = `<g mask="url(#${maskId})">${border}</g>`
      }
    }
  }
  if (text && l.textWrap === 'word' && text.height > h) {
    defs += `<clipPath id="${clipId}"><rect width="${w}" height="${h}"/></clipPath>`
    body = `<g clip-path="url(#${clipId})">${body}${border}</g>`
    border = ''
  }
  if (interactive && l.type !== 'group')
    body += `<rect width="${w}" height="${Math.max(h, 6)}" fill="transparent"/>`
  if (l.children) {
    const mask = l.maskId && l.children.find((c) => c.id === l.maskId)
    const inner = l.children.map((c) => (c === mask ? '' : draw(c, interactive, art, prefix))).join('')
    if (mask) {
      if (mask.hidden) return ''
      const ref = prefix + 'shape-' + id
      defs += `<clipPath id="${ref}"><${outline(mask)} transform="${svgTransform(mask)}"/></clipPath>`
      body = `<g clip-path="url(#${ref})">${body}${inner}${border}</g>`
      border = ''
    } else body += l.type === 'frame' ? `<g clip-path="url(#${clipId})">${inner}</g>` : inner
  }
  body += border
  if (filter) body = `<g filter="url(#${filterId})">${body}</g>`
  const attr = interactive ? `data-layer="${id}" ${l.locked ? 'pointer-events="none"' : ''}` : ''
  return `<g ${attr} transform="${svgTransform(l)}" opacity="${l.opacity}">${defs ? '<defs>' + defs + '</defs>' : ''}${body}</g>`
}
export function needsKnot(layers: Layer[]): boolean {
  return layers.some(
    (l) =>
      !l.hidden &&
      ((l.type === 'image' && l.src === 'knot.png') || (l.children && needsKnot(l.children))),
  )
}

export function needsPretendard(layers: Layer[]): boolean {
  return layers.some(
    (l) =>
      !l.hidden &&
      (isLocalFont(l.font) ||
        l.textWrap === 'word' ||
        l.textStyles?.some((s) => s.font) ||
        (l.children && needsPretendard(l.children))),
  )
}
export function fontCSS(family: string, url: string, license: string) {
  return `/*${escape(license)}*/@font-face{font-display:swap;font-family:${family};font-weight:100 900;src:url(${url})}`
}
export function svg(layers: Layer[], art: string, css = '', extent: Extent = 'crop') {
  const visible = layers.filter((l) => !l.hidden)
  if (!visible.length) throw Error('내보낼 레이어가 없습니다.')
  const { x, y, w, h } = exportBounds(visible, extent)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><style>${css}</style>${visible.map((l) => draw(l, false, art)).join('')}</svg>`
}
