import type { SceneNode } from '@open-pencil/scene-graph'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import type { Layer } from './model.ts'

// Only the layout information that the editor cannot express directly.
export type FigLayout = {
  textAutoResize?: 'WIDTH_AND_HEIGHT' | 'HEIGHT'
  autoLineHeightAt?: number
  autoRename?: boolean
  textParagraphs?: SceneNode['textParagraphs']
  strokesIncludedInLayout?: true
  shrinksPastPadding?: true
  spaceEvenly?: true
  horizontalConstraint?: SceneNode['horizontalConstraint']
  verticalConstraint?: SceneNode['verticalConstraint']
  targetAspectRatio?: { x: number; y: number }
  // Figma retains child settings even outside a stack.
  absolute?: true
  grow?: number
  stretch?: true
}

function paragraph(p: SceneNode['textParagraphs'][number]) {
  return (
    p &&
    typeof p === 'object' &&
    ['NONE', 'ORDERED', 'UNORDERED', 'CHECKLIST'].includes(p.listType) &&
    Number.isInteger(p.indentation) &&
    p.indentation >= 0 &&
    p.indentation <= 5 &&
    Object.entries(p).every(
      ([key, v]) =>
        key === 'listType' ||
        key === 'indentation' ||
        (key === 'checked' && typeof v === 'boolean') ||
        (['listSpacing', 'paragraphSpacing', 'paragraphIndent'].includes(key) &&
          Number.isFinite(v) &&
          Math.abs(Number(v)) <= 50000),
    )
  )
}

export function validFigLayout(l: Layer) {
  const f = l.figLayout
  if (!f || typeof f !== 'object' || Array.isArray(f)) return false
  return Object.entries(f).every(([k, v]) => {
    switch (k) {
      case 'textAutoResize':
        return l.type === 'text' && (v === 'WIDTH_AND_HEIGHT' || v === 'HEIGHT')
      case 'autoRename':
        return l.type === 'text' && typeof v === 'boolean'
      case 'autoLineHeightAt':
        return l.type === 'text' && typeof v === 'number' && v >= 0.1 && v <= 10
      case 'textParagraphs':
        return l.type === 'text' && Array.isArray(v) && v.every(paragraph)
      case 'horizontalConstraint':
      case 'verticalConstraint':
        return typeof v === 'string' && ['MIN', 'MAX', 'CENTER', 'STRETCH', 'SCALE'].includes(v)
      case 'targetAspectRatio':
        return (
          !!f.targetAspectRatio &&
          Object.keys(f.targetAspectRatio).length === 2 &&
          [f.targetAspectRatio.x, f.targetAspectRatio.y].every((n) => Number.isFinite(n) && n > 0)
        )
      case 'grow':
        return typeof v === 'number' && Number.isFinite(v) && v > 0
      case 'spaceEvenly':
      case 'strokesIncludedInLayout':
      case 'shrinksPastPadding':
        return (l.type === 'frame' || l.type === 'group') && v === true
      case 'stretch':
      case 'absolute':
        return v === true
      default:
        return false
    }
  })
}

export function importFigLayout(l: Layer, n: SceneNode, parent?: SceneNode) {
  const f: FigLayout = {}
  if (l.type === 'text') {
    f.autoRename = n.autoRename
    if (n.textAutoResize !== 'NONE') f.textAutoResize = n.textAutoResize
    if (n.lineHeight === null) f.autoLineHeightAt = l.leading
    if (n.textParagraphs.length) f.textParagraphs = n.textParagraphs
  }
  if (l.type === 'frame' || l.type === 'group') {
    if (n.strokesIncludedInLayout) f.strokesIncludedInLayout = true
    if (n.shrinksPastPadding) f.shrinksPastPadding = true
    if (n.source.fig.layout?.stackPrimaryAlignItems === 'SPACE_EVENLY') f.spaceEvenly = true
  }
  if (n.horizontalConstraint !== 'MIN') f.horizontalConstraint = n.horizontalConstraint
  if (n.verticalConstraint !== 'MIN') f.verticalConstraint = n.verticalConstraint
  if (n.targetAspectRatio) f.targetAspectRatio = { ...n.targetAspectRatio }
  if (parent?.layoutMode !== 'HORIZONTAL' && parent?.layoutMode !== 'VERTICAL') {
    if (n.layoutPositioning === 'ABSOLUTE') f.absolute = true
    if (n.layoutGrow > 0) f.grow = n.layoutGrow
    if (n.layoutAlignSelf === 'STRETCH') f.stretch = true
  }
  if (Object.keys(f).length) l.figLayout = f
}

const constraints = {
  start: 'MIN',
  end: 'MAX',
  center: 'CENTER',
  both: 'STRETCH',
  scale: 'SCALE',
} as const
export function exportFigLayout(props: Partial<SceneNode>, l: Layer, parent?: Layer) {
  const f = l.figLayout
  if (l.type === 'text') {
    if (l.heightMode === 'fixed' || l.heightMode === 'fill') props.textAutoResize = 'NONE'
    else if (f?.textAutoResize === 'WIDTH_AND_HEIGHT' && !l.widthMode)
      props.textAutoResize = 'WIDTH_AND_HEIGHT'
    else if (l.heightMode === 'hug' || f?.textAutoResize) props.textAutoResize = 'HEIGHT'
    if (f?.textParagraphs) props.textParagraphs = f.textParagraphs
  }
  if (l.pinX) props.horizontalConstraint = constraints[l.pinX]
  else if (f?.horizontalConstraint) props.horizontalConstraint = f.horizontalConstraint
  if (l.pinY) props.verticalConstraint = constraints[l.pinY]
  else if (f?.verticalConstraint) props.verticalConstraint = f.verticalConstraint
  if (!f) return
  if (f.targetAspectRatio) props.targetAspectRatio = f.targetAspectRatio
  if (f.shrinksPastPadding) props.shrinksPastPadding = true
  if (f.strokesIncludedInLayout) props.strokesIncludedInLayout = true
  if (!parent?.layout || parent.layout === 'none') {
    if (f.absolute && l.absolute === undefined) props.layoutPositioning = 'ABSOLUTE'
    if (f.grow) props.layoutGrow = f.grow
    if (f.stretch) props.layoutAlignSelf = 'STRETCH'
  }
}

// The scene serializer normalizes both gap modes to SPACE_BETWEEN and
// skips bordersTakeSpace outside active stacks. Restore those distinctions.
export function finishFigLayout(record: NodeChange, l: Layer) {
  // Figma needs an explicit true to keep a layer name following its text.
  if (l.type === 'text' && l.figLayout?.autoRename !== undefined)
    record.autoRename = l.figLayout.autoRename
  if (l.figLayout?.spaceEvenly && record.stackPrimaryAlignItems === 'SPACE_BETWEEN')
    record.stackPrimaryAlignItems = 'SPACE_EVENLY'
  if (l.figLayout?.strokesIncludedInLayout) record.bordersTakeSpace = true
}
