import { VARIABLE_BINDING_FIELDS, makeCanvasNodeChange } from '@open-pencil/fig/node-change'
import type { NodeChange, VariableDataEntry } from '@open-pencil/kiwi/fig/codec'
import { fractionalPosition } from '@open-pencil/scene-graph/order-keys'
import type {
  FigOrigin,
  FigCollection,
  Token,
  VariableRefs,
  Bindings,
} from '../packages/design-system/catalog.ts'
import { getLibrary } from './library.ts'
import { entries, make, type Doc, type Layer } from './model.ts'

type Guid = NonNullable<NodeChange['guid']>
function assetFields(info?: FigOrigin) {
  return {
    ...info?.asset,
    ...(info?.publishable !== undefined ? { isPublishable: info.publishable } : {}),
  }
}
function reference(guid: Guid, info?: FigOrigin): NonNullable<NodeChange['styleIdForEffect']> {
  if (!info?.asset) return { guid }
  const { key, version } = info.asset
  return { assetRef: { key, version } }
}
const effectKeys = {
  color: 'colorVar',
  radius: 'radiusVar',
  spread: 'spreadVar',
  offsetX: 'xVar',
  offsetY: 'yVar',
} as const
const styleKeys = { TEXT: 'styleIdForText', EFFECT: 'styleIdForEffect', FILL: 'styleIdForFill' } as const
type Kind = keyof typeof styleKeys
const deleted = '[삭제됨] '
function definition(label: string) {
  const archived = label.startsWith(deleted)
  return {
    name: archived ? label.slice(deleted.length) : label,
    ...(archived ? { isSoftDeleted: true } : {}),
  }
}
function variableType(t: Token) {
  return t.type === 'color'
    ? 'COLOR'
    : t.type === 'boolean'
      ? 'BOOLEAN'
      : t.type === 'string' || t.type === 'font'
        ? 'STRING'
        : 'FLOAT'
}
function literal(t: Token, dark = false): VariableDataEntry {
  const dataType = variableType(t)
  const rgb = dataType === 'COLOR' ? parseInt(String((dark && t.dark) || t.value).slice(1), 16) : 0
  const value =
    dataType === 'COLOR'
      ? {
          colorValue: {
            r: (rgb >> 16) / 255,
            g: ((rgb >> 8) & 255) / 255,
            b: (rgb & 255) / 255,
            a: t.alpha ?? 1,
          },
        }
      : dataType === 'BOOLEAN'
        ? { boolValue: t.value === 'true' }
        : dataType === 'STRING'
          ? { textValue: String(t.value) }
          : { floatValue: Number(t.value) }
  return { value, dataType, resolvedDataType: dataType }
}
function scaledAlias(ref: VariableDataEntry, scale: number): VariableDataEntry {
  if (scale === 1) return ref
  return {
    dataType: 'EXPRESSION',
    resolvedDataType: 'FLOAT',
    value: {
      expressionValue: {
        expressionFunction: 'MULTIPLY',
        expressionArguments: [literal({ type: 'number', value: scale }), ref],
      },
    },
  }
}

// Only called on aliases and products created above. An override lives in
// component coordinates, while Forma references use the placed layer's units.
export function componentBinding(data: VariableDataEntry, factor: number) {
  const args = data.value?.expressionValue?.expressionArguments
  const scale = (args?.[0]?.value?.floatValue ?? 1) / factor
  return scaledAlias(args?.[1] ?? data, Math.abs(scale - 1) < 1e-6 ? 1 : scale)
}

function slots(bindings: Bindings = {}, text: boolean) {
  const refs: VariableRefs = {}
  const fields = {
    background: 'fills/0/color',
    foreground: text ? 'fills/0/color' : '',
    stroke: 'strokes/0/color',
    strokeWidth: 'strokeWeight',
    radius: 'cornerRadius',
    gap: 'itemSpacing',
    weight: 'fontWeight',
    fontSize: 'fontSize',
    height: 'height',
  }
  for (const [key, token] of Object.entries(bindings)) {
    if (!token) continue
    if (key === 'padding') {
      refs.paddingLeft = { token }
      refs.paddingRight = { token }
    } else if (!text && (key === 'weight' || key === 'fontSize')) continue
    else {
      const field = fields[key as keyof typeof fields]
      if (field) refs[field] = { token }
    }
  }
  return refs
}

// Definitions live on Figma's internal canvas. Session 0 holds pages and session 1 holds visible nodes.
export function exportLibrary(doc: Doc, changes: NodeChange[], sample: (l: Layer) => NodeChange) {
  if (!doc.library) return
  const { tokens, components } = getLibrary(doc)
  const styles = doc.library.styles ?? {}
  if (!Object.keys(tokens).length && !Object.keys(styles).length) return
  let localID = 0
  const guid = () => ({ sessionID: 2, localID: ++localID })
  const canvas = guid()
  changes.push({
    ...makeCanvasNodeChange(
      canvas,
      changes[0].guid!,
      fractionalPosition(doc.pages.length),
      'Internal Only Canvas',
      { backgroundColor: { r: 1, g: 1, b: 1, a: 1 }, backgroundEnabled: true, backgroundOpacity: 1 },
    ),
    internalOnly: true,
    visible: false,
  })
  let order = 0
  const parent = () => ({ guid: canvas, position: fractionalPosition(order++) })
  const ids = new Map(Object.keys(tokens).map((k) => [k, guid()]))
  function alias(key: string, scale = 1): VariableDataEntry {
    const id = ids.get(key)
    if (!id) throw Error('변수 참조를 찾을 수 없습니다. ' + key)
    const ref: VariableDataEntry = {
      dataType: 'ALIAS',
      resolvedDataType: variableType(tokens[key]),
      value: { alias: reference(id, tokens[key].fig) },
    }
    return scaledAlias(ref, scale)
  }
  type Group = { id: Guid; name: string; info?: FigCollection; light: Guid; dark?: Guid }
  const groups = new Map<string, Group>()
  const vars = Object.entries(tokens).map(([key, t]) => {
    const def = definition(t.name || key)
    const source = t.fig?.collection
    const split =
      source && def.name.startsWith(source.name + '/')
        ? source.name.length
        : def.name.endsWith('/')
          ? -1
          : def.name.indexOf('/')
    const collection = split > 0 ? def.name.slice(0, split) : 'Forma'
    if (split > 0) def.name = def.name.slice(split + 1)
    const info = source?.name === collection ? source : undefined
    const groupKey = info?.asset ? 'asset:' + info.asset.key : 'local:' + collection
    const group: Group = groups.get(groupKey) ?? {
      id: guid(),
      name: collection,
      info,
      light: info?.lightID ?? guid(),
    }
    if (!group.info && info) group.info = info
    if (t.dark) group.dark ??= info?.darkID ?? guid()
    groups.set(groupKey, group)
    return { key, t, def, group }
  })
  for (const { name, id, light, dark, info } of groups.values()) {
    const modes = [{ id: light, name: info?.light ?? '기본', sortPosition: '!' }]
    if (dark) modes.push({ id: dark, name: info?.dark ?? '다크', sortPosition: '"' })
    changes.push({
      type: 'VARIABLE_SET',
      phase: 'CREATED',
      guid: id,
      parentIndex: parent(),
      name,
      ...assetFields(info),
      variableSetModes: modes,
    })
  }
  for (const { key, t, def, group } of vars) {
    const values = [{ modeID: group.light, variableData: t.alias ? alias(t.alias) : literal(t) }]
    if (group.dark)
      values.push({ modeID: group.dark, variableData: t.alias ? alias(t.alias) : literal(t, true) })
    changes.push({
      type: 'VARIABLE',
      phase: 'CREATED',
      guid: ids.get(key),
      parentIndex: parent(),
      ...def,
      ...assetFields(t.fig),
      variableSetID: reference(group.id, group.info),
      variableResolvedType: variableType(t),
      variableDataValues: { entries: values },
      ...(t.fig?.codeSyntax
        ? {
            codeSyntax: {
              entries: Object.entries(t.fig.codeSyntax).map(([platform, value]) => ({
                platform,
                value,
              })),
            },
          }
        : {}),
      variableScopes: t.fig?.scopes ?? [
        t.type === 'radius'
          ? 'CORNER_RADIUS'
          : t.type === 'space'
            ? 'GAP'
            : t.type === 'weight'
              ? 'FONT_STYLE'
              : t.type === 'text'
                ? 'FONT_SIZE'
                : 'ALL_SCOPES',
      ],
    })
  }
  function bind(n: NodeChange, refs: VariableRefs) {
    for (const [key, { token, scale }] of Object.entries(refs)) {
      const ref = alias(token, scale)
      const [group, index, property] = key.split('/')
      if (group === 'effects') {
        const effect = n.effects?.[Number(index)]
        if (!effect) throw Error('효과 변수의 대상을 찾을 수 없습니다. ' + n.name)
        effect[effectKeys[property as keyof typeof effectKeys]] = ref
      } else if (group === 'fills' || group === 'strokes') {
        const paint = (group === 'fills' ? n.fillPaints : n.strokePaints)?.[Number(index)]
        if (!paint) throw Error('색상 변수의 대상을 찾을 수 없습니다. ' + n.name)
        paint.colorVar = ref
      } else {
        const weight = key === 'fontWeight'
        const variableField = weight
          ? 'FONT_STYLE'
          : VARIABLE_BINDING_FIELDS[key === 'characters' ? 'text' : key]
        if (!variableField) throw Error('지원하지 않는 변수 속성입니다. ' + key)
        const variableData = weight
          ? {
              dataType: 'FONT_STYLE',
              resolvedDataType: 'FONT_STYLE',
              value: { fontStyleValue: { asFloat: ref } },
            }
          : ref
        const map = (n.variableConsumptionMap ??= {})
        ;(map.entries ??= []).push({ variableField, variableData })
        // Figma's editor uses the parameter map for the variable controls.
        n.parameterConsumptionMap = map
      }
    }
  }
  const definitions = new Map<string, Partial<Record<Kind, Guid>>>()
  for (const [key, s] of Object.entries(styles)) {
    const links: Partial<Record<Kind, Guid>> = {}
    definitions.set(key, links)
    const refs = { ...slots(s.props, !s.props.background), ...s.variableRefs }
    if (s.props.fontSize) refs.fontSize = { token: s.props.fontSize }
    if (s.props.weight) refs.fontWeight = { token: s.props.weight }
    if (s.shadow)
      s.effects?.forEach((e, i) => {
        if (e.type === 'shadow') refs['effects/' + i + '/color'] = { token: s.shadow! }
      })
    function emit(kind: Kind, layer: Layer) {
      const n = sample(layer)
      n.guid = links[kind] = guid()
      Object.assign(n, definition(s.name), assetFields(s.fig), {
        parentIndex: parent(),
        styleType: kind,
      })
      bind(
        n,
        Object.fromEntries(
          Object.entries(refs).filter(
            ([field]) =>
              (field.startsWith('effects/')
                ? 'EFFECT'
                : field.startsWith('fills/')
                  ? 'FILL'
                  : 'TEXT') === kind,
          ),
        ),
      )
      changes.push(n)
    }
    if (s.typography || s.props.fontSize || s.props.weight) {
      const l = make('text', { text: 'Ag', ...s.typography })
      if (s.props.fontSize) l.fontSize = Number(tokens[s.props.fontSize].value)
      if (s.props.weight) l.weight = Number(tokens[s.props.weight].value)
      emit('TEXT', l)
    }
    if (s.effects)
      emit(
        'EFFECT',
        make('rect', {
          effects: s.effects.map((e) =>
            e.type === 'shadow' && s.shadow ? { ...e, color: String(tokens[s.shadow].value) } : e,
          ),
        }),
      )
    const color = s.props.background ?? s.props.foreground
    if (s.fills || color)
      emit('FILL', make('rect', { fills: s.fills, fill: color ? String(tokens[color].value) : 'none' }))
  }
  // A Forma frame can supply text tokens to its direct children. In Figma
  // those references must live on the text node, not on the frame paint.
  const bindings = new Map<Layer, Bindings>()
  const inherited = new Map<Layer, Bindings>()
  for (const page of doc.pages)
    for (const { layer, parent } of entries(page)) {
      const c = layer.component ? components[layer.component] : undefined
      const part =
        layer.part && 'component' in parent && parent.component
          ? components[parent.component].parts?.find((p) => p.id === layer.part)
          : undefined
      const variant = layer.variant ?? part?.variant
      const own = {
        ...c?.props,
        ...(variant && variant !== 'default' ? c?.variants?.[variant]?.props : {}),
        ...layer.bindings,
      }
      bindings.set(layer, own)
      if (layer.children?.length) {
        const props = { ...own }
        for (const key of [layer.sharedStyle, ...(layer.additionalStyles ?? [])])
          if (key) Object.assign(props, styles[key].props)
        Object.assign(props, layer.bindings)
        const { foreground, fontSize, weight } = props
        if (foreground || fontSize || weight)
          for (const child of layer.children)
            if (child.type === 'text') inherited.set(child, { foreground, fontSize, weight })
      }
    }
  return (n: NodeChange, l: Layer, root: boolean) => {
    const mode = l.frameMode ?? (root ? doc.library?.mode : undefined)
    if (mode) {
      const modes = [...groups.values()].flatMap((g) =>
        g.dark
          ? [{ variableSetID: { guid: g.id }, variableModeID: mode === 'dark' ? g.dark : g.light }]
          : [],
      )
      if (modes.length) n.variableModeBySetMap = { entries: modes }
    }
    const refs = slots({ ...inherited.get(l), ...bindings.get(l) }, l.type === 'text')
    for (const key of [l.sharedStyle, ...(l.additionalStyles ?? [])]) {
      if (!key) continue
      const style = styles[key]
      const links = definitions.get(key)!
      for (const kind of Object.keys(links) as Kind[]) {
        if (kind === 'TEXT' && l.type !== 'text') continue
        if (kind === 'FILL' && !style.fills && !style.props.background && l.type !== 'text') continue
        n[styleKeys[kind]] = reference(links[kind]!, style.fig)
        if (kind === 'FILL') delete refs['fills/0/color']
        if (kind === 'TEXT') {
          delete refs.fontSize
          delete refs.fontWeight
        }
      }
      if (style.stroke) refs['strokes/0/color'] = { token: style.stroke }
      if (style.props.radius) refs.cornerRadius = { token: style.props.radius }
    }
    Object.assign(refs, slots(l.bindings, l.type === 'text'), l.variableRefs)
    if (l.glyph && refs['fills/0/color']) {
      refs['strokes/0/color'] = refs['fills/0/color']
      delete refs['fills/0/color']
    }
    // Image paints are inserted between the layer's ordinary fills.
    if (l.src && l.imageIndex !== undefined) {
      for (let i = 15; i >= l.imageIndex; i--) {
        const old = 'fills/' + i + '/color'
        if (refs[old]) {
          refs['fills/' + (i + 1) + '/color'] = refs[old]
          delete refs[old]
        }
      }
    }
    bind(n, refs)
    for (const run of l.textStyles ?? []) {
      if (!run.colorToken) continue
      const id = n.textData?.characterStyleIDs?.[run.start]
      const entry = n.textData?.styleOverrideTable?.find((x) => x.styleID === id)
      const paint = entry?.fillPaints?.[0]
      if (!paint) throw Error('문자 구간의 색상 변수를 내보낼 수 없습니다.')
      paint.colorVar = alias(run.colorToken)
    }
  }
}
