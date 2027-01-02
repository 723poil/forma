import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { fractionalPosition } from '@open-pencil/scene-graph/order-keys'
import { componentBinding } from './figExportLibrary.ts'
import { treeLayers } from './componentTree.ts'
import type { Doc, Layer } from './model.ts'

type Guid = NonNullable<NodeChange['guid']>
type Override = Partial<NodeChange> & { guidPath: { guids: Guid[] } }
type Records = Map<Layer, NodeChange>

// A component set and its variants all have library entries. The set itself
// is a frame in Kiwi, never a symbol that an instance can reference.
function variants(root: Layer, masters: Set<Layer>) {
  if (!root.children?.length || !root.children.every((l) => masters.has(l))) return
  const options = root.children.map((l) =>
    l.name.split(',').map((pair) => {
      const i = pair.indexOf('=')
      return i > 0 ? [pair.slice(0, i).trim(), pair.slice(i + 1).trim()] : []
    }),
  )
  const names = options[0].map(([key]) => key)
  if (
    !options.every(
      (row) => row.length === names.length && row.every(([k, v], i) => k && v && k === names[i]),
    )
  )
    return
  return { names, options }
}

function writeMasters(masters: Set<Layer>, records: Records) {
  let next = 0
  for (const layer of masters) {
    const n = records.get(layer)!
    const set = variants(layer, masters)
    if (!set) {
      Object.assign(n, { type: 'SYMBOL', isSymbolPublishable: true })
      continue
    }
    const defs = set.names.map((name, i) => ({
      id: { sessionID: 3, localID: ++next },
      name,
      type: 'VARIANT',
      initialValue: {},
      sortPosition: fractionalPosition(i),
      preferredValues: {},
      varValue: { value: { textValue: '' }, dataType: 'STRING', resolvedDataType: 'STRING' },
    }))
    Object.assign(n, {
      isStateGroup: true,
      isPublishable: true,
      componentPropDefs: defs,
      stateGroupPropertyValueOrders: set.names.map((property, i) => ({
        property,
        values: [...new Set(set.options.map((row) => row[i][1]))],
      })),
    })
    layer.children!.forEach((l, i) =>
      Object.assign(records.get(l)!, {
        variantPropSpecs: defs.map((def, j) => ({ propDefId: def.id, value: set.options[i][j][1] })),
      }),
    )
  }
}

const fields = [
  'name',
  'visible',
  'locked',
  'opacity',
  'fillPaints',
  'strokePaints',
  'strokeWeight',
  'strokeAlign',
  'borderStrokeWeightsIndependent',
  'borderTopWeight',
  'borderBottomWeight',
  'borderLeftWeight',
  'borderRightWeight',
  'dashPattern',
  'strokeCap',
  'textDecoration',
  'fontVariations',
  'cornerRadius',
  'effects',
  'fontName',
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'textData',
  'textAlignHorizontal',
  'textAlignVertical',
  'textAutoResize',
  'styleIdForText',
  'styleIdForEffect',
  'styleIdForFill',
  'stackPositioning',
] as const
function different(a: unknown, b: unknown) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) > 0.0001
  return a !== b && JSON.stringify(a) !== JSON.stringify(b)
}

// Forma stores placed dimensions. Figma first applies uniform scale, then
// resizes each constrained axis to the remaining difference.
function instanceScale(copy: Layer, base: Layer, records: Records) {
  const saved = copy.figStyle?.instance
  if (saved && copy.w === saved.w && copy.h === saved.h) return saved.scale
  const x = copy.w / base.w,
    y = copy.h / base.h
  if (!Number.isFinite(x + y) || x <= 0 || y <= 0 || !base.children?.length) return 1
  const close = (a: number, b: number) => Math.abs(a - b) < 0.5
  let uniform = close(copy.h, base.h * x) && close(copy.w, base.w * y)
  for (const [i, child] of base.children.entries()) {
    const placed = copy.children?.[i]
    if (!placed) return 1
    const record = records.get(child)!
    const horizontal = close(placed.x, child.x * x) && close(placed.w, child.w * x)
    const vertical = close(placed.y, child.y * y) && close(placed.h, child.h * y)
    if (!horizontal || !vertical) uniform = false
    if (x !== 1 && horizontal) record.horizontalConstraint = 'SCALE'
    if (y !== 1 && vertical && !record.targetAspectRatio) record.verticalConstraint = 'SCALE'
    // Image frames often have rounded master dimensions but the placed
    // image retains the precise aspect ratio of the original bitmap.
    if (
      child.type === 'image' &&
      x !== 1 &&
      horizontal &&
      vertical &&
      placed.h > 0 &&
      placed.w > 0 &&
      Math.abs(placed.h - child.h * y) > 0.01 &&
      !record.targetAspectRatio
    ) {
      record.targetAspectRatio = { value: { x: placed.w, y: placed.h } }
      delete record.verticalConstraint
    }
  }
  return uniform ? x : 1
}

// Overrides use component-space lengths. Avoid creating an override when
// the only difference is floating point error after scaling.
function unscale(n: NodeChange, scale: number) {
  if (scale === 1) return n
  const result = { ...n }
  for (const k of ['fontSize', 'strokeWeight', 'cornerRadius'] as const) {
    if (n[k] !== undefined) result[k] = n[k] / scale
  }
  for (const k of ['borderTopWeight', 'borderBottomWeight', 'borderLeftWeight', 'borderRightWeight'])
    if (typeof n[k] === 'number') result[k] = n[k] / scale
  if (n.dashPattern) result.dashPattern = n.dashPattern.map((v) => v / scale)
  for (const k of ['lineHeight', 'letterSpacing'] as const) {
    const v = n[k]
    if (v?.units === 'PIXELS') result[k] = { ...v, value: v.value / scale }
  }
  if (n.variableConsumptionMap?.entries)
    result.variableConsumptionMap = {
      entries: n.variableConsumptionMap.entries.map((entry) =>
        entry.variableData?.resolvedDataType === 'FLOAT' && entry.variableField !== 'OPACITY'
          ? { ...entry, variableData: componentBinding(entry.variableData, scale) }
          : entry,
      ),
    }
  if (n.effects)
    result.effects = n.effects.map((e) => {
      const effect = {
        ...e,
        ...(e.radius !== undefined ? { radius: e.radius / scale } : {}),
        ...(e.spread !== undefined ? { spread: e.spread / scale } : {}),
        ...(e.offset ? { offset: { x: e.offset.x / scale, y: e.offset.y / scale } } : {}),
      }
      for (const field of ['radiusVar', 'spreadVar', 'xVar', 'yVar'] as const) {
        const ref = e[field]
        if (ref) effect[field] = componentBinding(ref, scale)
      }
      return effect
    })
  return result
}

// Paths contain the nested instance IDs followed by the addressed layer ID.
// Ordinary parent frames are not part of a Figma override path.
function instance(layer: Layer, master: Layer, definitions: Map<string, Layer>, records: Records) {
  const definition = records.get(master)!
  if (definition.isStateGroup) throw Error(layer.name + ' 인스턴스의 세부 변형을 선택하세요.')
  const symbolID = definition.guid!
  const uniformScaleFactor = instanceScale(layer, master, records)
  const symbolOverrides: Override[] = []
  const derivedSymbolData: Override[] = []
  function visit(copy: Layer, base: Layer, target: Layer, path: Guid[]) {
    const current = records.get(copy)!,
      original = records.get(base)!,
      id = records.get(target)!.guid!
    const guidPath = { guids: [...path, id] }
    const override: Override = { guidPath }
    const props = unscale(current, uniformScaleFactor)
    for (const k of fields) {
      if (
        (k === 'lineHeight' || k === 'letterSpacing') &&
        props[k]?.units === 'PIXELS' &&
        original[k]?.units === 'PIXELS' &&
        !different(props[k].value, original[k].value)
      )
        continue
      if (props[k] !== undefined && different(props[k], original[k]))
        Object.assign(override, { [k]: props[k] })
    }
    // An empty paint array clears an inherited paint. Omitting the field inherits it.
    if (original.fillPaints?.length && !props.fillPaints) override.fillPaints = []
    const inherited = original.variableConsumptionMap?.entries ?? []
    const assigned = props.variableConsumptionMap?.entries ?? []
    const entries = assigned.filter((entry) =>
      different(
        entry,
        inherited.find((e) => e.variableField === entry.variableField),
      ),
    )
    // The reader does not expose all FONT_STYLE bindings on instances.
    // Only clear numeric bindings that have an editable counterpart.
    for (const { variableField, variableData } of inherited)
      if (
        variableData?.resolvedDataType === 'FLOAT' &&
        !assigned.some((entry) => entry.variableField === variableField)
      )
        entries.push({ variableField })
    if (entries.length) {
      override.variableConsumptionMap = { entries }
      override.parameterConsumptionMap = { entries }
    }
    if (original.textDecoration && !props.textDecoration) override.textDecoration = 'NONE'
    if (original.dashPattern && !props.dashPattern) override.dashPattern = []
    if (original.borderStrokeWeightsIndependent && !props.borderStrokeWeightsIndependent)
      override.borderStrokeWeightsIndependent = false
    if (original.fontVariations && !props.fontVariations) override.fontVariations = []
    if (Object.keys(override).length > 1) symbolOverrides.push(override)
    if (
      copy !== layer &&
      (different(current.size, original.size) || different(current.transform, original.transform))
    ) {
      derivedSymbolData.push({ guidPath, size: current.size, transform: current.transform })
    }
    const nested = target.component && definitions.get(target.component)
    const source = nested || target
    if (
      copy.type !== base.type ||
      (copy !== layer && copy.component !== base.component) ||
      (copy.sourceNode && !copy.component && copy.sourceNode !== target.id) ||
      (copy.children?.length ?? 0) !== (base.children?.length ?? 0) ||
      (copy.children?.length ?? 0) !== (source.children?.length ?? 0)
    ) {
      throw Error(layer.name + ' 인스턴스와 원본의 자식 구성이 다릅니다. 연결을 확인하세요.')
    }
    copy.children?.forEach((child, i) =>
      visit(child, base.children![i], source.children![i], nested ? guidPath.guids : path),
    )
  }
  visit(layer, master, master, [])
  Object.assign(records.get(layer)!, {
    type: 'INSTANCE',
    symbolData: { symbolID, symbolOverrides, uniformScaleFactor },
    derivedSymbolData,
    derivedSymbolDataLayoutVersion: 3,
  })
}

export function componentPlan(doc: Doc) {
  const records: Records = new Map()
  if (!doc.library || !Object.keys(doc.library.components).length)
    return { hidden: [] as Layer[], records, link: (changes: NodeChange[]) => changes }
  const nodes = doc.pages.flatMap((p) => p.children.flatMap(treeLayers))
  const byId = new Map(nodes.map((l) => [l.id, l]))
  const definitions = new Map<string, Layer>()
  const hidden: Layer[] = []
  for (const [key, id] of Object.entries(doc.library?.sources ?? {})) {
    const layer = byId.get(id)
    if (layer?.type === 'frame' && !layer.component) definitions.set(key, layer)
  }
  // Follow only reachable definitions, including nested instances in an off-page master.
  for (const layer of nodes) {
    const key = layer.component
    if (!key || definitions.has(key)) continue
    const tree = doc.library.components[key]?.tree
    if (!tree) continue
    hidden.push(tree)
    definitions.set(key, tree)
    for (const child of treeLayers(tree)) nodes.push(child)
  }
  function link(changes: NodeChange[]) {
    if (!definitions.size) return changes
    writeMasters(new Set(definitions.values()), records)
    const omit = new Set<NodeChange>()
    for (const l of nodes) {
      const source = l.component && definitions.get(l.component)
      if (!source || omit.has(records.get(l)!)) continue
      instance(l, source, definitions, records)
      for (const child of l.children ?? [])
        for (const desc of treeLayers(child)) omit.add(records.get(desc)!)
    }
    for (const master of definitions.values()) {
      if (omit.has(records.get(master)!))
        throw Error(master.name + ' 컴포넌트 원본을 인스턴스 밖으로 옮겨 주세요.')
    }
    return changes.filter((n) => !omit.has(n))
  }
  return { hidden, records, link }
}
