import { textKey } from './importedText.ts'
import { imageSource, type Images } from './sharedImages.ts'
import { glyphStrokeWidth, textStrokeJoin } from './appearance.ts'
import { isLocalFont, fontStack } from './fontNames.ts'
import { svgTransform } from './transform.ts'
import { icons } from '../packages/design-system/catalog.ts'
import { textLayout } from './text.ts'
import { imageFocuses, type Layer } from './model.ts'
import { enabled, exportBounds, filterSVG, gradient, outline, type Extent } from './paint.ts'
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function imageReference(l: Layer, prefix: string) {
  const index = imageFocuses.indexOf(l.imageFocus ?? 'center')
  const x = index % 3,
    y = Math.floor(index / 3)
  const align = ['Min', 'Mid', 'Max']
  const fit = l.imageFit === 'contain' ? 'meet' : 'slice'
  const aspect = l.imageMatrix ? 'none' : `x${align[x]}Y${align[y]} ${fit}`
  return {
    x,
    y,
    aspect,
    id: l.src?.startsWith('asset:')
      ? prefix + 'asset-' + l.src.slice(6) + '-' + (l.imageMatrix ? 'matrix' : index + '-' + fit)
      : '',
  }
}

// Each use gets a viewport of its own. The original bytes are included only
// once per alignment, even when the layer sizes or crop zooms differ.
export function imageDefs(layers: Layer[], images?: Images, prefix = '') {
  if (!images) return []
  const defs = new Map<string, { id: string; aspect: string; src: string }>()
  function visit(layer: Layer) {
    if (layer.hidden) return
    if (layer.src?.startsWith('asset:')) {
      const { id, aspect } = imageReference(layer, prefix)
      if (!defs.has(id)) defs.set(id, { id, aspect, src: imageSource(layer.src, images) })
    }
    layer.children?.forEach(visit)
  }
  layers.forEach(visit)
  return [...defs.values()]
}
export function drawLayers(layers: Layer[], images?: Images, prefix = '', art = 'knot.png') {
  const defs = imageDefs(layers, images, prefix)
    .map(
      ({ id, aspect, src }) =>
        `<image id="${id}" width="100%" height="100%" preserveAspectRatio="${aspect}" href="${src}"/>`,
    )
    .join('')
  return (
    (defs ? '<defs>' + defs + '</defs>' : '') + layers.map((l) => draw(l, false, art, prefix)).join('')
  )
}
export function draw(l: Layer, interactive = false, art = 'knot.png', prefix = ''): string {
  if (l.hidden) return ''
  const { id, w, h, stroke, strokeWidth, fill } = l
  const shape =
    l.type === 'image' && l.vector
      ? `path d="${escape(l.vector.d)}" clip-rule="${l.vector.rule}" transform="scale(${w / l.vector.w} ${h / l.vector.h})"`
      : outline(l)
  const clipId = prefix + 'clip-' + id
  const filterId = prefix + 'fx-' + id
  const maskId = prefix + (l.strokeAlign === 'inside' ? 'inside-' : 'outside-') + id
  const filter = filterSVG(l, filterId)
  const clip =
    l.type === 'frame' || l.type === 'image' || (l.type !== 'text' && l.strokeAlign === 'inside')
  let defs = filter + (clip ? `<clipPath id="${clipId}"><${shape}/></clipPath>` : '')
  const glyphs = l.figText && l.figText.key === textKey(l) ? l.figText.paths : undefined
  const text = l.type === 'text' ? textLayout(l) : undefined
  // Chrome can paint precise glyph strokes individually. Composite their opacity once.
  const separateStroke = l.textRendering && stroke !== 'none' && (l.strokeOpacity ?? 1) < 1
  const aligned = l.strokeAlign === 'outside' || l.strokeAlign === 'inside'
  const dash = l.dash?.length ? ` stroke-dasharray="${l.dash.join(' ')}"` : ''
  function geometry(color: string, line: string, width: number, opacity = 1, uniform = false): string {
    const alpha = opacity === 1 ? '' : ` opacity="${opacity}"`
    const strokeAlpha =
      line !== 'none' && !separateStroke && l.strokeOpacity !== undefined
        ? ` stroke-opacity="${l.strokeOpacity}"`
        : ''
    const join =
      text && line !== 'none' && (aligned || l.strokeJoin)
        ? ` stroke-linejoin="${textStrokeJoin(l)}"`
        : ''
    const paint = `fill="${color}" stroke="${line}" stroke-width="${width}"${dash}${alpha}${strokeAlpha}${join}`
    if (l.type === 'path') {
      const v = l.vector!
      return `<path d="${escape(v.d)}" transform="scale(${w / v.w} ${h / v.h})" fill-rule="${v.rule}" stroke-linecap="${v.cap}" stroke-linejoin="${v.join}" ${paint}/>`
    }
    if (l.type === 'line') return `<line x2="${w}" y2="${h - 1}" ${paint}/>`
    if (glyphs)
      return glyphs
        .map(
          (p) =>
            `<path d="${escape(p.d)}" ${p.color && color !== 'none' && !uniform ? paint.replace('fill="' + color + '"', 'fill="' + p.color + '"') : paint}/>`,
        )
        .join('')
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
                .map(({ start, end, weight, color, underline, fontSize, font: face }) => {
                  const value = escape(text.slice(start, end))
                  let attrs = ''
                  if (weight && weight !== l.weight) attrs += ` font-weight="${weight}"`
                  if (fontSize) attrs += ` font-size="${fontSize}"`
                  if (face) {
                    attrs += ` font-family="${fontStack(face)}"`
                  }
                  if (color && !uniform) attrs += ` fill="${color}"`
                  if (underline) attrs += ' text-decoration="underline"'
                  return attrs || color ? `<tspan${attrs}>${value}</tspan>` : value
                })
                .join('')
            : escape(text)
          return `<tspan x="${x}" y="${y}"${alignment}${length}>${content}</tspan>`
        })
        .join('')
      const features = auto ? ' style="font-kerning:none;font-variant-ligatures:none"' : ''
      const precision = l.textRendering ? ' text-rendering="geometricPrecision"' : ''
      return `<text xml:space="preserve" text-anchor="${anchor}" font-family="${family}" font-size="${l.fontSize}" font-weight="${l.weight}" letter-spacing="${l.tracking}"${features}${precision} ${paint}>${spans}</text>`
    }
    if (l.glyph)
      return `<path d="${icons[l.glyph]}" transform="scale(${w / 24} ${h / 24})" fill="none" stroke="${color}" stroke-width="${glyphStrokeWidth(l)}" stroke-linejoin="round" stroke-linecap="round"${alpha}/>`
    return `<${shape} ${paint}/>`
  }
  let body = '',
    border = ''
  let image = ''
  if (l.src) {
    const { x, y, aspect, id: ref } = imageReference(l, prefix)
    const zoom = l.imageFit === 'crop' ? (l.imageZoom ?? 150) / 100 : 1
    const offset = zoom === 1 ? '' : ` x="${((w - w * zoom) * x) / 2}" y="${((h - h * zoom) * y) / 2}"`
    let tint = ''
    if (l.imageTint?.[3]) {
      // Mix unpremultiplied sRGB channels after sampling, leaving source alpha untouched.
      const [r, g, b, a] = l.imageTint
      const k = 1 - a
      const matrix = `${k} 0 0 0 ${r * a} 0 ${k} 0 0 ${g * a} 0 0 ${k} 0 ${b * a} 0 0 0 1 0`
      const key = prefix + 'tint-' + id
      defs += `<filter id="${key}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feColorMatrix type="matrix" values="${matrix}"/></filter>`
      tint = ` filter="url(#${key})"`
    }
    const size = `width="${w * zoom}" height="${h * zoom}"`
    image = l.src?.startsWith('asset:')
      ? `<g${tint} clip-path="url(#${clipId})"><svg${offset} ${size}><use href="#${ref}"/></svg></g>`
      : `<image${offset} href="${l.src === 'knot.png' ? art : l.src}" ${size} preserveAspectRatio="${aspect}"${tint} clip-path="url(#${clipId})"/>`
    if (l.imageMatrix) {
      // Figma maps normalized layer coordinates into the source. SVG needs the inverse.
      const [a, b, c, d, e, f] = l.imageMatrix,
        det = a * e - b * d
      const m = [w * e, -h * d, -w * b, h * a, w * (b * f - e * c), h * (d * c - a * f)].map(
        (v) => v / det,
      )
      const source = ref
        ? `<svg width="1" height="1"><use href="#${ref}"/></svg>`
        : `<image width="1" height="1" href="${l.src}" preserveAspectRatio="none"/>`
      image = `<g clip-path="url(#${clipId})"><g${tint} transform="matrix(${m.join(' ')})">${source}</g></g>`
    }
    if (l.imageOpacity !== undefined) image = `<g opacity="${l.imageOpacity}">${image}</g>`
  }
  if (l.type === 'image') body = image
  else if (!l.fills && !l.strokeAlign && !separateStroke) {
    body = geometry(fill, stroke, strokeWidth)
  } else {
    if (!l.fills) body = geometry(fill, 'none', 0)
    else
      l.fills.forEach((p, i) => {
        if (i === l.imageIndex) body += image
        if (!enabled(p)) return
        const key = prefix + 'paint-' + i + '-' + id
        if (p.type === 'linear') defs += gradient(l, p, key)
        body += geometry(p.type === 'solid' ? p.color : `url(#${key})`, 'none', 0, p.opacity)
      })
    if (stroke !== 'none' && strokeWidth && !l.glyph) {
      border = geometry(
        'none',
        stroke,
        aligned ? 2 * strokeWidth : strokeWidth,
        separateStroke ? l.strokeOpacity : 1,
        true,
      )
      if (l.strokeAlign === 'inside' && !text) {
        border = `<g clip-path="url(#${clipId})">${border}</g>`
      } else if (aligned) {
        const outside = l.strokeAlign === 'outside'
        let pad = strokeWidth
        let extra = 0
        if (text) {
          // Manual lines can overflow the box in either direction, even after a font change.
          pad += 2 * l.fontSize!
          for (const line of text.lines) {
            const width = line.width ?? line.text.length * (2 * l.fontSize! + Math.abs(l.tracking!))
            extra = Math.max(extra, width - w)
          }
        }
        const area = `x="${-pad - extra}" y="${-pad}" width="${w + 2 * (pad + extra)}" height="${Math.max(h, text?.height ?? 0) + 2 * pad}"`
        const backdrop = outside ? `<rect ${area} fill="white"/>` : ''
        const silhouette = text
          ? geometry(outside ? 'black' : 'white', 'none', 0, 1, true)
          : `<${shape} fill="black"/>`
        defs += `<mask id="${maskId}" maskUnits="userSpaceOnUse" ${area}>${backdrop}${silhouette}</mask>`
        border = `<g mask="url(#${maskId})">${border}</g>`
      }
    }
  }
  if (
    l.type === 'frame' &&
    image &&
    (!l.fills || l.imageIndex === undefined || l.imageIndex >= l.fills.length)
  )
    body += image
  if (text) {
    // Keep the interactive hit rectangle above every copy of the text.
    body += border
    border = ''
    if (l.verticalAlign && !glyphs) {
      const offset = (h - text.height) * (l.verticalAlign === 'center' ? 0.5 : 1)
      body = `<g transform="translate(0 ${offset})">${body}</g>`
    }
    if (l.textWrap === 'word' && text.height > h) {
      defs += `<clipPath id="${clipId}"><rect width="${w}" height="${h}"/></clipPath>`
      body = `<g clip-path="url(#${clipId})">${body}</g>`
    }
  }
  if (interactive && l.type !== 'group')
    body += `<rect width="${w}" height="${Math.max(h, 6)}" fill="transparent"/>`
  if (l.union && l.children) {
    const ref = prefix + 'union-' + id
    const shapes = l.children
      .filter((c) => !c.hidden)
      .map((c) => {
        const v = c.vector
        return v
          ? `<path d="${escape(v.d)}" clip-rule="${v.rule}" transform="${svgTransform(c)} scale(${c.w / v.w} ${c.h / v.h})"/>`
          : `<${outline(c)} transform="${svgTransform(c)}"/>`
      })
      .join('')
    defs += `<clipPath id="${ref}">${shapes}</clipPath>`
    body = `<g clip-path="url(#${ref})">${body}</g>`
  } else if (l.children) {
    const mask = l.maskId && l.children.find((c) => c.id === l.maskId)
    let inner = '',
      masked = false
    for (const c of l.children) {
      if (c === mask) continue
      if (c.maskStart) {
        if (masked) inner += '</g>'
        const ref = prefix + 'alpha-' + c.id
        defs += `<mask id="${ref}" mask-type="alpha" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="${c.x - c.w}" y="${c.y - c.h}" width="${3 * c.w}" height="${3 * c.h}">${draw(c, false, art, prefix)}</mask>`
        inner += `<g mask="url(#${ref})">`
        masked = true
      } else inner += draw(c, interactive, art, prefix)
    }
    if (masked) inner += '</g>'
    if (mask) {
      if (mask.hidden) return ''
      const ref = prefix + 'shape-' + id
      defs += `<clipPath id="${ref}"><${outline(mask)} transform="${svgTransform(mask)}"/></clipPath>`
      body = `<g clip-path="url(#${ref})">${body}${inner}${border}</g>`
      border = ''
    } else
      body +=
        l.type === 'frame' && l.clipContent !== false
          ? `<g clip-path="url(#${clipId})">${inner}</g>`
          : inner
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
export function svg(layers: Layer[], art: string, css = '', extent: Extent = 'crop', images?: Images) {
  const visible = layers.filter((l) => !l.hidden)
  if (!visible.length) throw Error('내보낼 레이어가 없습니다.')
  const { x, y, w, h } = exportBounds(visible, extent)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><style>${css}</style>${drawLayers(visible, images, '', art)}</svg>`
}
