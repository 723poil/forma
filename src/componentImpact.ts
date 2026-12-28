import { treeLayers } from './componentTree.ts'
import { entries, type Doc, type Layer } from './model.ts'

function values(layer: Layer, source?: Layer) {
  const changes: string[] = []
  if (layer.text !== undefined && layer.text !== source?.text) changes.push('문구 ' + layer.text)
  if (layer.variant) changes.push('변형 ' + layer.variant)
  for (const [slot, token] of Object.entries(layer.bindings ?? {})) changes.push(slot + ' ' + token)
  for (const [slot, icon] of Object.entries(layer.icons ?? {})) changes.push(slot + ' ' + icon)
  if (layer.sharedStyle) changes.push('스타일 ' + layer.sharedStyle)
  if (source) {
    for (const key of [
      'fill',
      'stroke',
      'radius',
      'fontSize',
      'weight',
      'paddingLeft',
      'paddingRight',
      'paddingTop',
      'paddingBottom',
      'gap',
      'opacity',
      'w',
      'h',
    ] as const)
      if (layer[key] !== source[key]) changes.push(key + ' ' + (layer[key] ?? '기본'))
  }
  return changes
}

export function componentImpact(doc: Doc, id: string) {
  const tree = doc.library?.components[id]?.tree
  const originals = new Map(tree && treeLayers(tree).map((node) => [node.id, node]))
  return doc.pages.flatMap((page) =>
    entries(page)
      .filter((e) => e.layer.component === id)
      .map(({ layer, locked }) => {
        const nodes = treeLayers(layer)
        return {
          page: page.name,
          name: layer.name,
          id: layer.id,
          locked: locked || nodes.some((node) => node.locked),
          values: nodes.flatMap((node) => values(node, originals.get(node.sourceNode ?? ''))),
        }
      }),
  )
}

// Compare a validated removal with the current document, using the same
// three-way merge as saving. A modified child survives without its source ID.
export function removedCopies(before: Doc, after: Doc) {
  const existing = new Map(before.pages.flatMap(entries).map(({ layer }) => [layer.id, layer]))
  const remaining = new Map(after.pages.flatMap(entries).map(({ layer }) => [layer.id, layer]))
  return before.pages.flatMap((page) =>
    entries(page).flatMap(({ layer }) => {
      if (!layer.sourceNode || !existing.has(layer.sourceNode) || remaining.has(layer.sourceNode))
        return []
      const next = remaining.get(layer.id)
      if (next?.sourceNode === layer.sourceNode) return []
      return [
        {
          id: layer.id,
          page: page.name,
          name: layer.name,
          kept: !!next,
          values: treeLayers(layer).flatMap((node) => values(node, existing.get(node.sourceNode ?? ''))),
        },
      ]
    }),
  )
}
