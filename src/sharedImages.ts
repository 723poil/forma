import type { Doc, Layer } from './model.ts'

export type Images = Readonly<Record<string, string>>

// History and previews own their layer trees. Image bytes are immutable.
export function copyDoc(doc: Doc): Doc {
  if (!doc.images) return structuredClone(doc)
  const { images, ...rest } = doc
  return { ...structuredClone(rest), images }
}

export function imageSource(src: string, images?: Images) {
  if (!src.startsWith('asset:')) return src
  const key = src.slice(6)
  if (!images || !Object.hasOwn(images, key)) throw Error('이미지 원본을 찾을 수 없습니다.')
  return images[key]
}

// A destination can already use the same ID for a different source. Only
// import assets reached from the selected layers and component definitions.
export function imageImporter(doc: Doc, source?: Images) {
  const images = { ...doc.images }
  const keys = new Map(Object.entries(images).map(([key, value]) => [value, key]))
  let next = 1
  return (layer: Layer) => {
    if (layer.type !== 'image' || !layer.src?.startsWith('asset:')) return
    const value = imageSource(layer.src, source)
    let key = keys.get(value)
    if (!key) {
      while (Object.hasOwn(images, 'image-' + next)) next++
      key = 'image-' + next++
      images[key] = value
      doc.images = images
      keys.set(value, key)
    }
    layer.src = 'asset:' + key
  }
}

function eachImage(doc: Doc, visit: (layer: Layer) => void) {
  function walk(layer: Layer) {
    if (layer.type === 'image') visit(layer)
    layer.children?.forEach(walk)
  }
  for (const page of doc.pages) page.children.forEach(walk)
  for (const item of Object.values(doc.library?.components ?? {})) if (item.tree) walk(item.tree)
}

// Deleting the last use must not leave a private image in the saved file.
export function withoutUnusedImages(doc: Doc): Doc {
  if (!doc.images) return doc
  const used = new Set<string>()
  eachImage(doc, (layer) => {
    if (layer.src?.startsWith('asset:')) used.add(layer.src.slice(6))
  })
  const { images, ...rest } = doc
  if (used.size === Object.keys(images).length) return doc
  if (!used.size) return rest
  return { ...rest, images: Object.fromEntries(Object.entries(images).filter(([key]) => used.has(key))) }
}

// Run on the owned import tree before JSON.stringify or structured cloning.
export function shareImages(doc: Doc) {
  const groups = new Map<string, Layer[]>()
  eachImage(doc, (layer) => {
    if (!layer.src?.startsWith('data:')) return
    const group = groups.get(layer.src) ?? []
    group.push(layer)
    groups.set(layer.src, group)
  })
  if (![...groups.values()].some((layers) => layers.length > 1)) return
  const images: Record<string, string> = {}
  let count = 0
  for (const [src, layers] of groups) {
    const key = 'image-' + ++count
    images[key] = src
    for (const layer of layers) layer.src = 'asset:' + key
  }
  if (count) doc.images = images
}
