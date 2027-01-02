import { clearPins } from './layout.ts'
import { make, uid, type Layer } from './model.ts'
import type { Component, IconSlot } from '../packages/design-system/catalog.ts'

export function treeLayers(root: Layer) {
  // Tree operations need document order, not the world transforms of each node.
  const nodes: Layer[] = []
  function visit(layer: Layer) {
    nodes.push(layer)
    layer.children?.forEach(visit)
  }
  visit(root)
  return nodes
}

// Keep local coordinates below the root. Top-level pins belong to the source parent.
export function capture(layer: Layer) {
  const root = structuredClone(layer)
  root.x = root.y = 0
  clearPins(root)
  delete root.absolute
  delete root.part
  delete root.iconSlot
  if (root.widthMode === 'fill') delete root.widthMode
  if (root.heightMode === 'fill') delete root.heightMode
  for (const node of treeLayers(root)) {
    delete node.sourceNode
    delete node.flowStart
  }
  if (root.type === 'frame' && !root.component) return root
  return make('frame', { name: root.name, w: root.w, h: root.h, fill: 'none', children: [root] })
}

export function copyTree(root: Layer): Layer {
  const copy = structuredClone(root)
  const nodes = treeLayers(copy)
  const ids = new Map(nodes.map((node) => [node.id, uid()]))
  for (const node of nodes) {
    delete node.flowStart
    node.sourceNode = node.id
    node.id = ids.get(node.id)!
    if (node.maskId) node.maskId = ids.get(node.maskId)!
  }
  return copy
}

function sourceMask(layer: Layer) {
  return layer.maskId && (layer.children?.find((c) => c.id === layer.maskId)?.sourceNode ?? layer.maskId)
}

function untouched(live: Layer, old: Layer): boolean {
  const { id, sourceNode, children, ...values } = live
  const { id: original, children: prior, ...before } = old
  return (
    sourceNode === original &&
    JSON.stringify(live.maskId ? { ...values, maskId: sourceMask(live) } : values) ===
      JSON.stringify(before) &&
    children?.length === prior?.length &&
    (children?.every((child, i) => untouched(child, prior![i])) ?? true)
  )
}

// Three-way update: preserve local edits, keep live IDs and release removed nodes.
export function syncTree(live: Layer, old: Layer, next: Layer, root = true) {
  const keep = new Set([
    'id',
    'children',
    'type',
    'sourceNode',
    'maskId',
    ...(root ? ['x', 'y', 'component', 'part', 'variant', 'icons'] : []),
  ])
  // A detached instance can have exactly the same literal as its master.
  // Compare the source of a value as well as its previously resolved value.
  // A hidden solid and a cleared paint both have fill = 'none'. Treat
  // the fallback color and paint stack as a single instance override.
  if (live.fill !== old.fill || JSON.stringify(live.fills) !== JSON.stringify(old.fills)) {
    keep.add('fill')
    keep.add('fills')
  }
  if (old.bindings)
    for (const [field, token] of Object.entries(old.bindings)) {
      if (live.bindings?.[field as keyof typeof old.bindings] === token) continue
      if (field === 'foreground' || field === 'background') keep.add('fill')
      else if (field === 'padding') {
        keep.add('paddingLeft')
        keep.add('paddingRight')
      } else keep.add(field === 'height' ? 'h' : field)
    }
  if (old.variableRefs)
    for (const [field, ref] of Object.entries(old.variableRefs)) {
      if (JSON.stringify(live.variableRefs?.[field]) === JSON.stringify(ref)) continue
      if (field.startsWith('effects/')) keep.add('effects')
      else if (field.startsWith('fills/')) {
        keep.add('fill')
        keep.add('fills')
      } else if (field.startsWith('strokes/')) {
        keep.add('stroke')
        keep.add('strokeOpacity')
      } else if (field.endsWith('Radius') && field !== 'cornerRadius') keep.add('corners')
      else
        keep.add(
          (
            {
              itemSpacing: 'gap',
              cornerRadius: 'radius',
              letterSpacing: 'tracking',
              lineHeight: 'leading',
              fontWeight: 'weight',
              width: 'w',
              height: 'h',
              strokeWeight: 'strokeWidth',
              visible: 'hidden',
              characters: 'text',
            } as Record<string, string>
          )[field] ?? field,
        )
    }
  if (old.sharedStyle && old.sharedStyle !== live.sharedStyle)
    for (const key of [
      'font',
      'weight',
      'fontSize',
      'tracking',
      'leading',
      'effects',
      'fills',
      'fill',
      'radius',
      'stroke',
      'strokeWidth',
    ])
      keep.add(key)
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)]) as Set<keyof Layer>) {
    if (keep.has(key) || JSON.stringify(live[key]) !== JSON.stringify(old[key])) continue
    if (next[key] === undefined) delete live[key]
    else Object.assign(live, { [key]: structuredClone(next[key]) })
  }
  if (!live.children) return
  const prior = new Map(old.children?.map((child) => [child.id, child]))
  const actual = new Map(live.children.filter((c) => c.sourceNode).map((c) => [c.sourceNode, c]))
  const result: Layer[] = []
  for (const child of next.children ?? []) {
    const prev = prior.get(child.id)
    const current = actual.get(child.id)
    if (!prev || prev.type !== child.type) result.push(copyTree(child))
    else if (current) {
      syncTree(current, prev, child, false)
      result.push(current)
    }
  }
  for (const child of live.children)
    if (!result.includes(child)) {
      if (child.sourceNode && prior.has(child.sourceNode)) {
        if (untouched(child, prior.get(child.sourceNode)!)) continue
        delete child.sourceNode
        delete child.part
        delete child.iconSlot
      }
      result.push(child)
    }
  if (sourceMask(live) === old.maskId) {
    if (next.maskId) live.maskId = result.find((c) => c.sourceNode === next.maskId)?.id ?? next.maskId
    else delete live.maskId
  }
  live.children = result
  // Nested instances can be children of another master. Preserve the outer
  // child ID when refreshing the inner definition.
  if (root && (!live.sourceNode || live.sourceNode === old.id)) live.sourceNode = next.id
}

export function arrangeIcons(layer: Layer, def: Component) {
  for (const slot of ['start', 'end'] as IconSlot[]) {
    const list = layer.children!
    const node = list.find((c) => c.iconSlot === slot)
    if (!def.icons?.[slot]) {
      if (node) list.splice(list.indexOf(node), 1)
      if (layer.icons) delete layer.icons[slot]
      continue
    }
    if (!node) {
      const glyph = make('rect', {
        name: slot === 'start' ? '시작 아이콘' : '끝 아이콘',
        iconSlot: slot,
        w: 16,
        h: 16,
      })
      if (slot === 'start') list.unshift(glyph)
      else list.push(glyph)
    }
  }
}
