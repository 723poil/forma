import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { Layer } from './model.ts'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import type {
  FigOrigin,
  FigID,
  Library,
  SharedStyle,
  TokenType,
  VariableRefs,
} from '../packages/design-system/catalog.ts'
import { variableKind } from './variableRefs.ts'
import { bindable } from './library.ts'

export function hex(p?: { color: { r: number; g: number; b: number } }) {
  if (!p) return 'none'
  return (
    '#' +
    [p.color.r, p.color.g, p.color.b]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v * 255)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  )
}

function origin(n: NodeChange): FigOrigin {
  const { key, version, sourceLibraryKey, publishID, userFacingVersion, isPublishable } = n
  const out: FigOrigin = {}
  if (isPublishable !== undefined) out.publishable = isPublishable
  if (typeof sourceLibraryKey === 'string' && typeof key === 'string' && typeof version === 'string') {
    out.asset = { key, version, sourceLibraryKey }
    if (publishID) out.asset.publishID = publishID as FigID
    if (typeof userFacingVersion === 'string') out.asset.userFacingVersion = userFacingVersion
  }
  return out
}
type Destination = Layer | SharedStyle
// IDs are independent of labels. Prefixes keep components, styles and variables apart.
export function importLibrary(
  graph: SceneGraph,
  lib: Library,
  layers: Map<SceneNode, Layer>,
  deleted: Set<string>,
  records: NodeChange[],
  sample: (n: SceneNode) => Layer,
) {
  const vars = graph.variables
  const byId = new Map<string, NodeChange>()
  const guid = (id: FigID) => id.sessionID + ':' + id.localID
  for (const n of records)
    if (n.guid && (n.type === 'VARIABLE' || n.type === 'VARIABLE_SET' || n.styleType))
      byId.set(guid(n.guid), n)
  const ids = new Map<string, string>()
  const names = (id: string, name: string) =>
    ((deleted.has(id) ? '[삭제됨] ' : '') + name).trim().slice(0, 80) || id
  const kinds = new Map<string, TokenType>()
  const root = (id: string) => {
    const seen = new Set<string>()
    while (true) {
      if (seen.has(id) || seen.size >= 64) throw Error('Figma 변수 별칭이 순환하거나 너무 깊습니다.')
      seen.add(id)
      const v = vars.get(id)
      if (!v) throw Error('Figma 변수 참조가 없습니다.')
      const val = v.valuesByMode[graph.variableCollections.get(v.collectionId)!.defaultModeId]
      if (typeof val === 'object' && 'aliasId' in val) {
        id = val.aliasId
        continue
      }
      return id
    }
  }
  for (const v of vars.values()) {
    ids.set(v.id, 'fig-var-' + (ids.size + 1))
    const value = graph.resolveVariable(v.id)
    if (typeof value === 'number') {
      const id = root(v.id)
      if (
        value >= 0 &&
        value <= 999 &&
        (v.scopes?.includes('CORNER_RADIUS') || /radius|모서리/i.test(v.name))
      )
        kinds.set(id, 'radius')
      else if (value >= 0 && value <= 40 && (v.scopes?.includes('GAP') || /space|간격/i.test(v.name)))
        kinds.set(id, 'space')
      else if (
        value >= 100 &&
        value <= 900 &&
        (v.scopes?.includes('FONT_STYLE') || /weight/i.test(v.name))
      )
        kinds.set(id, 'weight')
      else if (value >= 20 && value <= 64 && /height|높이|field|hit/i.test(v.name)) kinds.set(id, 'size')
      else if (value >= 1 && value <= 1600 && /width|너비/i.test(v.name)) kinds.set(id, 'measure')
    }
  }
  for (const n of layers.keys())
    for (const [field, id] of Object.entries(n.boundVariables)) {
      if (!vars.has(id)) continue
      const value = graph.resolveVariable(id)
      if (typeof value !== 'number') continue
      if (field === 'itemSpacing' && value >= 0 && value <= 40) kinds.set(root(id), 'space')
      if (field.endsWith('Radius') && value >= 0 && value <= 999) kinds.set(root(id), 'radius')
    }
  for (const v of vars.values()) {
    const collection = graph.variableCollections.get(v.collectionId)!
    const value = v.valuesByMode[collection.defaultModeId]
    const id = ids.get(v.id)!
    const name = names(v.id, collection.name + '/' + v.name)
    const type: TokenType =
      v.type === 'COLOR'
        ? 'color'
        : v.type === 'STRING'
          ? 'string'
          : v.type === 'BOOLEAN'
            ? 'boolean'
            : (kinds.get(root(v.id)) ?? 'number')
    if (typeof value === 'object' && 'aliasId' in value) {
      const alias = ids.get(value.aliasId)
      if (!alias) throw Error('Figma 변수 별칭의 대상을 찾을 수 없습니다.')
      lib.tokens[id] = { name, type, alias }
    } else {
      const resolved = graph.resolveVariable(v.id)
      if (typeof resolved === 'object' && 'r' in resolved) {
        const darkMode = collection.modes.find(
          (m) => m.modeId !== collection.defaultModeId && /dark|다크|어두/i.test(m.name),
        )
        const dark = darkMode && graph.resolveVariable(v.id, darkMode.modeId)
        lib.tokens[id] = {
          name,
          type,
          value: hex({ color: resolved }),
          ...(resolved.a !== 1 ? { alpha: resolved.a } : {}),
          ...(dark && typeof dark === 'object' && 'r' in dark ? { dark: hex({ color: dark }) } : {}),
        }
      } else if (
        typeof resolved === 'number' ||
        typeof resolved === 'string' ||
        typeof resolved === 'boolean'
      ) {
        lib.tokens[id] = {
          name,
          type,
          value: typeof resolved === 'boolean' ? String(resolved) : resolved,
        }
      } else throw Error('지원하지 않는 Figma 변수 값입니다. ' + name)
    }
    const source = byId.get(v.id),
      set = byId.get(v.collectionId)
    if ((source && set) || v.codeSyntax) {
      const light =
        set?.variableSetModes?.find((m) => guid(m.id) === collection.defaultModeId) ??
        set?.variableSetModes?.[0]
      const dark = set?.variableSetModes?.find((m) => m !== light && /dark|다크|어두/i.test(m.name))
      const info = origin(set ?? {})
      lib.tokens[id].fig = {
        ...origin(source ?? {}),
        ...(v.codeSyntax ? { codeSyntax: v.codeSyntax } : {}),
        ...(source?.variableScopes ? { scopes: source.variableScopes } : {}),
        collection: {
          ...info,
          name: collection.name,
          light: light?.name || '기본',
          ...(dark ? { dark: dark.name } : {}),
          ...(info.asset && light ? { lightID: light.id } : {}),
          ...(info.asset && dark ? { darkID: dark.id } : {}),
        },
      }
    }
  }
  function refs(n: SceneNode, target: Destination) {
    const extra: VariableRefs = {}
    for (const [rawField, source] of Object.entries(n.boundVariables)) {
      let field = rawField === 'text' ? 'characters' : rawField
      const fill = /^fills\/(\d+)\/color$/.exec(field)
      if (fill && 'type' in target && target.imageIndex !== undefined) {
        const index = Number(fill[1])
        if (index === target.imageIndex) continue
        if (index > target.imageIndex) field = 'fills/' + (index - 1) + '/color'
      }
      const token = ids.get(source)
      if (!token || !variableKind(field)) continue
      const def = lib.tokens[token]
      const slot =
        field === 'fills/0/color'
          ? n.type === 'TEXT'
            ? 'foreground'
            : 'background'
          : field === 'strokes/0/color'
            ? 'stroke'
            : field === 'itemSpacing'
              ? 'gap'
              : undefined
      let scale = n.variableBindingScales[field] ?? 1
      const val = graph.resolveVariable(source)
      if ('type' in target) {
        if (field === 'fontWeight' && def.type === 'weight' && target.type === 'text' && scale === 1) {
          ;(target.bindings ??= {}).weight = token
          continue
        }
        if (
          slot &&
          bindable(target).includes(slot) &&
          scale === 1 &&
          (slot === 'gap'
            ? def.type === 'space' && !!target.layout
            : def.type === 'color' &&
              typeof val === 'object' &&
              'a' in val &&
              val.a === 1 &&
              !target.fills)
        ) {
          ;(target.bindings ??= {})[slot] = token
          continue
        }
        if (typeof val === 'number' && field.startsWith('effects/') && target.effectScale)
          scale = target.effectScale
        // Figma stores scaled typography as float32. Keep the exact pixel value for glyph reuse.
        if (
          (field === 'letterSpacing' || field === 'lineHeight') &&
          typeof val === 'number' &&
          val &&
          n[field]?.unit === 'PIXELS'
        )
          scale = n[field]!.value / val
      }
      extra[field] = { token, ...(scale !== 1 ? { scale } : {}) }
    }
    if (Object.keys(extra).length) target.variableRefs = extra
  }
  const styles = new Map<string, string>()
  for (const n of graph.nodes.values()) {
    if (!n.sharedStyleType) continue
    const l = sample(n)
    const s: SharedStyle = { name: names(n.id, n.name), props: {} }
    if (n.sharedStyleType === 'TEXT' && l.type === 'text') {
      s.typography = {
        font: l.font!,
        fontSize: l.fontSize!,
        weight: l.weight!,
        leading: l.leading!,
        tracking: l.tracking!,
      }
    } else if (n.sharedStyleType === 'EFFECT') s.effects = l.effects ?? []
    else if (n.sharedStyleType === 'FILL')
      s.fills = l.fills ?? (l.fill === 'none' ? [] : [{ type: 'solid', color: l.fill }])
    else continue
    const source = byId.get(n.id)
    if (source && (source.sourceLibraryKey || source.isPublishable !== undefined)) s.fig = origin(source)
    refs(n, s)
    const id = 'fig-style-' + (styles.size + 1)
    styles.set(n.id, id)
    ;(lib.styles ??= {})[id] = s
  }
  for (const [n, l] of layers) {
    if (l.type === 'frame') {
      for (const [set, id] of Object.entries(n.variableModes)) {
        const collection = graph.variableCollections.get(set)
        if (!collection?.modes.some((m) => /dark|다크|어두/i.test(m.name))) continue
        const mode = collection.modes.find((m) => m.modeId === id)
        if (mode) l.frameMode = /dark|다크|어두/i.test(mode.name) ? 'dark' : 'light'
      }
    }
    for (const ref of [n.textStyleId, n.effectStyleId, n.fillStyleId]) {
      const id = ref && styles.get(ref)
      if (!id) continue
      if (!l.sharedStyle) l.sharedStyle = id
      else (l.additionalStyles ??= []).push(id)
      if (ref === n.effectStyleId) {
        const base = graph.getNode(ref)?.effects[0]?.radius,
          actual = n.effects[0]?.radius
        if (base && actual && base !== actual) l.effectScale = actual / base
      }
    }
    if (l.textStyles) {
      const ranges = new Map(n.styleRuns.map((r) => [r.start, r]))
      for (const run of l.textStyles) {
        const src = ranges.get(run.start)
        const variable = src?.style.boundVariables?.['fills/0/color']
        if (variable && ids.has(variable) && run.color) run.colorToken = ids.get(variable)!
      }
    }
    refs(n, l)
  }
}
