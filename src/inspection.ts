import { imageSource } from './sharedImages.ts'
import { glyphStrokeWidth } from './appearance.ts'
import { absolute, entries, type Doc, type Layer } from './model.ts'
import { extentOf } from './transform.ts'
import { containerKeys, sizingKeys, pads, active } from './layout.ts'
import { getLibrary, layerTheme, inheritedVariant } from './library.ts'
import { fontName, isLocalFont } from './fontNames.ts'
import { textLayout } from './text.ts'

function assets(layer: Layer, images: Doc['images']) {
  const out: { id: string; type: string; w: number; h: number; format?: string }[] = []
  function visit(l: Layer) {
    if (l.hidden) return
    if (l.type === 'image' || l.type === 'path' || l.glyph)
      out.push({
        id: l.id,
        type: l.glyph ? 'icon' : l.type,
        w: l.w,
        h: l.h,
        format:
          l.type === 'image'
            ? (imageSource(l.src!, images).match(/^data:image\/(\w+);/)?.[1] ?? 'png')
            : 'svg',
      })
    l.children?.forEach(visit)
  }
  visit(layer)
  return out
}

// Only copy presentation fields. Names, text, image bytes and filenames stay in the document.
export function inspectLayers(doc: Doc, ids: string[]) {
  const map = new Map(
    doc.pages.flatMap((p) => entries(p).map((e) => [e.layer.id, { entry: e, page: p.id }] as const)),
  )
  const definitions = doc.library ? getLibrary(doc) : undefined
  const byId = new Map(Array.from(map, ([id, { entry }]) => [id, entry]))
  const layers = ids.map((id) => {
    const record = map.get(id)
    if (!record) throw Error('레이어를 찾을 수 없습니다. ' + id)
    const { entry, page } = record
    const { layer: l, parent } = entry
    const { x, y, w, h } = l
    const box = extentOf(l)
    const theme = definitions ? layerTheme(doc, id, definitions, byId) : undefined
    const layout = Object.fromEntries(
      Object.entries(l).filter(([key]) => containerKeys.has(key) || sizingKeys.has(key)),
    )
    const font = l.type === 'text' ? textLayout(l).font : undefined
    return {
      id,
      page,
      type: l.type,
      parent: parent.id,
      hidden: entry.hidden,
      local: { x, y, w, h },
      document: absolute(entry),
      insets:
        'w' in parent
          ? {
              left: box.x,
              top: box.y,
              right: parent.w - box.x - box.w,
              bottom: parent.h - box.y - box.h,
            }
          : null,
      layout: {
        ...layout,
        gap: l.gap,
        widthMode: l.widthMode ?? 'fixed',
        heightMode: l.heightMode ?? 'fixed',
        paddingEdges: active(l) ? pads(l) : undefined,
      },
      transform: {
        rotation: l.rotation ?? 0,
        flipX: l.flipX ?? false,
        flipY: l.flipY ?? false,
        pivotX: l.pivotX,
        pivotY: l.pivotY,
      },
      style: {
        fill: l.fill,
        fills: l.fills,
        stroke: l.stroke,
        strokeWidth: l.glyph ? glyphStrokeWidth(l) : l.strokeWidth,
        strokeAlign: l.strokeAlign,
        strokeOpacity: l.strokeOpacity,
        strokeJoin: l.strokeJoin,
        imageTint: l.imageTint,
        dash: l.dash,
        radius: l.radius,
        corners: l.corners,
        opacity: l.opacity,
        effects: l.effects,
      },
      typography: font
        ? {
            family: isLocalFont(l.font) ? fontName(l.font) : font,
            fallback: isLocalFont(l.font) ? font : undefined,
            size: l.fontSize,
            weight: l.weight,
            leading: l.leading,
            tracking: l.tracking,
            textRendering: l.textRendering,
            align: l.align,
            runs: l.textStyles,
          }
        : undefined,
      component: l.component
        ? { id: l.component, variant: l.variant ?? inheritedVariant(doc, l) ?? 'default' }
        : undefined,
      sharedStyle: l.sharedStyle,
      tokens: theme ? { mode: theme.mode, refs: theme.refs, resolved: theme.resolved } : undefined,
      export: {
        formats: entry.hidden ? [] : ['SVG', 'PNG'],
        assets: entry.hidden ? [] : assets(l, doc.images),
      },
    }
  })
  const [a, b] = layers
  const gap = (x: number, w: number, y: number, h: number) => Math.max(0, y - x - w, x - y - h)
  const distance =
    layers.length === 2 && a.page === b.page
      ? {
          x: gap(a.document.x, a.document.w, b.document.x, b.document.w),
          y: gap(a.document.y, a.document.h, b.document.y, b.document.h),
        }
      : undefined
  return { unit: 'px', layers, distance }
}
