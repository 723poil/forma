import { applyRefs } from './variableRefs.ts'
import { copyDoc } from './sharedImages.ts'
import {
  unit as tokenUnit,
  controls,
  icons,
  type Icon,
  type IconSlot,
  type IconSlots,
  defaults,
  families,
  levels,
  ranges,
  slots,
  swatches,
  type Component,
  type FigID,
  type FigOrigin,
  type FigToken,
  type TokenDefinition,
  type Bindings,
  type Library,
  type SharedStyle,
  type ThemeMode,
  type Slot,
  type Token,
} from '../packages/design-system/catalog.ts'
import { projectLibrary } from './projectLibrary.ts'
import { validateTransitions } from './transitions.ts'
import { arrangeIcons, capture, copyTree, syncTree, treeLayers } from './componentTree.ts'
import { validate, uid, entries, FileIssue, make, prepare, type Layer, type Doc } from './model.ts'

function check(ok: unknown, detail: string): asserts ok {
  if (!ok) throw new FileIssue('invalid', '라이브러리 설정을 확인하세요. ' + detail)
}
function record(value: unknown, keys?: string[]) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => (keys ? keys.includes(k) : validId(k))),
    '속성 또는 ID',
  )
}
function validId(id: string) {
  return (
    typeof id === 'string' && /^[a-z][a-z0-9-]{0,49}$/.test(id) && !Object.hasOwn(Object.prototype, id)
  )
}
function label(value: unknown) {
  return typeof value === 'string' && value.trim() && value.length <= 80
}
const color = (value: unknown) => typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value)
function validateOrigin(origin: FigOrigin, extra: string[] = []) {
  record(origin, ['asset', 'publishable', ...extra])
  check(origin.publishable === undefined || typeof origin.publishable === 'boolean', '게시 설정')
  if (origin.asset !== undefined) {
    const a = origin.asset
    record(a, ['key', 'version', 'sourceLibraryKey', 'publishID', 'userFacingVersion'])
    const version = (s: string) => typeof s === 'string' && /^\d{1,10}:\d{1,10}$/.test(s)
    check(
      typeof a.key === 'string' &&
        /^[a-f0-9]{40}$/i.test(a.key) &&
        typeof a.sourceLibraryKey === 'string' &&
        /^[a-z0-9_-]{1,512}$/i.test(a.sourceLibraryKey) &&
        version(a.version) &&
        (a.userFacingVersion === undefined || version(a.userFacingVersion)),
      'Figma 외부 자산',
    )
    if (a.publishID !== undefined) validateFigID(a.publishID)
  }
}
function validateFigID(id: FigID) {
  record(id, ['sessionID', 'localID'])
  check(
    [id.sessionID, id.localID].every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff),
    'Figma ID',
  )
}
function validateFigToken(f: FigToken) {
  validateOrigin(f, ['collection', 'scopes', 'codeSyntax'])
  if (f.codeSyntax !== undefined) {
    record(f.codeSyntax, ['WEB', 'ANDROID', 'iOS'])
    check(
      Object.values(f.codeSyntax).every(
        (v) => typeof v === 'string' && v.length > 0 && v.length <= 4096 && !v.includes('\0'),
      ),
      '변수 코드 표기',
    )
  }
  const c = f.collection
  validateOrigin(c, ['name', 'light', 'dark', 'lightID', 'darkID'])
  check(
    [c.name, c.light, ...(c.dark === undefined ? [] : [c.dark])].every(
      (n) => typeof n === 'string' && n.length > 0 && n.length <= 1024,
    ),
    '컬렉션과 모드 이름',
  )
  for (const id of [c.lightID, c.darkID]) if (id !== undefined) validateFigID(id)
  if (f.scopes !== undefined)
    check(
      Array.isArray(f.scopes) &&
        f.scopes.length <= 64 &&
        f.scopes.every((v) => typeof v === 'string' && /^[A-Z_0-9]{1,64}$/.test(v)),
      '변수 적용 범위',
    )
}
function validateToken(key: string, token: Token, project = false) {
  record(token, ['type', 'value', 'dark', 'name', 'alpha', 'fig'])
  const { type, value, dark, name } = token
  check(typeof type === 'string' && (name === undefined || label(name)), key)
  if (token.alpha !== undefined)
    check(
      project &&
        type === 'color' &&
        Number.isFinite(token.alpha) &&
        token.alpha >= 0 &&
        token.alpha <= 1,
      key,
    )
  if (type === 'color') check(color(value) && (color(dark) || (project && dark === undefined)), key)
  else {
    check(dark === undefined, key)
    if (type === 'boolean') check(project && (value === 'true' || value === 'false'), key)
    else if (type === 'string')
      check(project && typeof value === 'string' && value.length <= 100000, key)
    else if (type === 'font') check(typeof value === 'string' && families.includes(value), key)
    else {
      check(Object.hasOwn(ranges, type), key)
      const [min, max] = ranges[type]
      check(
        typeof value === 'number' &&
          Number.isFinite(value) &&
          value >= min &&
          value <= max &&
          (type !== 'level' || Number.isInteger(value)),
        key + ' ' + min + '~' + max,
      )
    }
  }
}

function resolveTokens(raw: Library['tokens'], project: boolean) {
  const result: Record<string, Token> = {}
  const path = new Set<string>()
  function visit(id: string): Token {
    check(validId(id) && Object.hasOwn(raw, id), '없는 토큰 ' + id)
    if (result[id]) return result[id]
    check(!path.has(id) && path.size < 64, '토큰 별칭 순환 또는 깊이 초과, ' + id)
    const item = raw[id]
    record(item, ['name', 'type', 'value', 'dark', 'alias', 'alpha', 'fig'])
    if (item.fig !== undefined) validateFigToken(item.fig)
    if (item.alias === undefined) {
      validateToken(id, item as Token, project)
      return (result[id] = item as Token)
    }
    record(item, ['name', 'type', 'alias', 'fig'])
    path.add(id)
    const target = visit(item.alias)
    path.delete(id)
    check(
      target.type === item.type && (item.name === undefined || label(item.name)),
      id + ' 별칭 타입 또는 이름',
    )
    return (result[id] = {
      ...item,
      value: target.value,
      ...(target.alpha !== undefined ? { alpha: target.alpha } : {}),
      ...(target.dark ? { dark: target.dark } : {}),
    })
  }
  for (const id of Object.keys(raw)) visit(id)
  return result
}

function checkProps(props: Bindings, tokens: Record<string, Token>, context: string) {
  record(props, Object.keys(slots))
  for (const [slot, key] of Object.entries(props))
    check(validId(key) && tokens[key]?.type === slots[slot as Slot], context + ', ' + slot + ' 토큰')
}
function checkVariant(component: Component, key?: string) {
  if (key !== undefined && key !== 'default')
    check(
      validId(key) && Object.hasOwn(component.variants ?? {}, key),
      component.name +
        '에서 선택할 수 있는 변형은 ' +
        ['기본', ...Object.keys(component.variants ?? {})].join(', ') +
        '입니다.',
    )
}
function validateIcons(value: IconSlots) {
  record(value, ['start', 'end'])
  for (const v of Object.values(value))
    check(typeof v === 'string' && Object.hasOwn(icons, v), '등록된 아이콘을 선택하세요.')
}
function validateComponents(
  components: Library['components'],
  tokens: Record<string, Token>,
  project: boolean,
  styles?: Library['styles'],
  images?: Doc['images'],
) {
  for (const [id, c] of Object.entries(components)) {
    record(c, ['name', 'props', 'parts', 'variants', 'tree', 'icons', 'transitions'])
    if (c.icons !== undefined) validateIcons(c.icons)
    try {
      validateTransitions(c)
    } catch (error) {
      check(false, (error as Error).message)
    }
    check(label(c.name), id)
    checkProps(c.props, tokens, id)
    const required = project ? [] : Object.keys(controls[id]?.props ?? {})
    check(
      (c.tree !== undefined || Object.keys(c.props).length > 0) &&
        (!required.length ||
          (required.length === Object.keys(c.props).length &&
            required.every((k) => Object.hasOwn(c.props, k)))),
      id + ' 속성',
    )
    if (c.variants !== undefined) {
      record(c.variants)
      for (const [key, v] of Object.entries(c.variants)) {
        record(v, ['name', 'props'])
        check(key !== 'default' && label(v.name), key)
        checkProps(v.props, tokens, key)
        check(
          Object.keys(v.props).every((k) => Object.hasOwn(c.props, k)),
          key + ' 기본 속성 누락',
        )
      }
    }
    if (c.parts !== undefined) {
      check(Array.isArray(c.parts) && c.parts.length <= 64, id + ' 중첩 항목')
      const keys = new Set<string>()
      for (const part of c.parts) {
        record(part, ['id', 'component', 'variant', 'text'])
        check(
          validId(part.id) &&
            !keys.has(part.id) &&
            validId(part.component) &&
            Object.hasOwn(components, part.component),
          id + ' 중첩 ID 또는 컴포넌트',
        )
        keys.add(part.id)
        check(
          part.text === undefined || (typeof part.text === 'string' && part.text.length <= 2000),
          part.id + ' 문구',
        )
        checkVariant(components[part.component], part.variant)
      }
    }
  }
  const dependencies = new Map<string, string[]>()
  for (const [key, c] of Object.entries(components)) {
    const refs = c.parts?.map((p) => p.component) ?? []
    if (c.tree !== undefined) {
      check(c.tree?.type === 'frame' && !c.tree.component, key + ' 원본 프레임')
      const probe: Doc = {
        version: 1,
        name: '구조 검사',
        images,
        library: {
          version: 1,
          components,
          tokens,
          ...(project ? { scope: 'project' as const, styles } : {}),
        },
        pages: [{ id: uid(), name: '트리', children: [c.tree] }],
      }
      validate(probe)
      const nodes = treeLayers(c.tree)
      check(nodes.length <= 4096, '등록 가능한 레이어 수는 4096개입니다.')
      for (const node of nodes) if (node.component) refs.push(node.component)
      // Only the probe's layers are mutated. Cloning its library here copies
      // every component tree once for each definition in the project.
      probe.pages[0].children = [structuredClone(c.tree)]
      resolveStyles(probe, tokens, components)
    }
    dependencies.set(key, refs)
  }
  const sizes = new Map<string, { depth: number; count: number }>()
  const path = new Set<string>()
  function size(id: string) {
    const cached = sizes.get(id)
    if (cached) return cached
    check(!path.has(id) && path.size < 16, '컴포넌트 순환 또는 깊이 초과, ' + id)
    path.add(id)
    let depth = 1,
      count = 1
    for (const ref of dependencies.get(id)!) {
      const child = size(ref)
      count += child.count
      depth = Math.max(depth, child.depth + 1)
      check(count <= 512 && depth <= 16, id + ' 중첩 한도 초과')
    }
    path.delete(id)
    const result = { depth, count }
    sizes.set(id, result)
    return result
  }
  for (const id of Object.keys(components)) size(id)
}

export function getLibrary(doc: Doc) {
  const library = doc.library
  if (library && library.version !== 1)
    throw new FileIssue('version', '지원하지 않는 라이브러리 버전입니다.')
  const project = library?.scope === 'project'
  if (library) {
    record(
      library,
      project
        ? ['version', 'scope', 'mode', 'tokens', 'components', 'sources', 'styles']
        : ['version', 'mode', 'tokens', 'components', 'sources'],
    )
    check(library.mode === undefined || library.mode === 'light' || library.mode === 'dark', '모드')
    record(library.tokens)
    record(library.components)
    if (library.sources !== undefined) {
      record(library.sources)
      for (const [id, source] of Object.entries(library.sources))
        check(
          library.components[id]?.tree &&
            typeof source === 'string' &&
            /^[a-zA-Z0-9_-]{1,80}$/.test(source),
          '원본 레이어 ' + id,
        )
    }
  }
  const raw = { ...(library?.tokens ?? defaults) }
  const components = library?.components ?? controls
  if (!project) {
    const layers = new Map(doc.pages.flatMap(entries).map(({ layer }) => [layer.id, layer]))
    function swatch(mode: string, key: string) {
      const id = 'token-' + mode + '-' + key
      const layer = layers.get(id)
      check(layer?.type === 'rect' && color(layer.fill) && !layer.bindings?.background, id)
      return layer.fill
    }
    for (const id of swatches) {
      check(!Object.hasOwn(raw, id), id)
      raw[id] = { type: 'color', value: swatch('light', id), dark: swatch('dark', id) }
    }
  }
  const tokens = resolveTokens(raw, project)
  if (library?.styles !== undefined) {
    record(library.styles)
    for (const [id, style] of Object.entries(library.styles)) {
      record(style, [
        'fig',
        'name',
        'props',
        'stroke',
        'strokeWidth',
        'shadow',
        'effects',
        'typography',
        'variableRefs',
        'fills',
      ])
      if (style.fig !== undefined) validateOrigin(style.fig)
      check(label(style.name), id + ' 스타일 이름')
      record(style.props, ['background', 'foreground', 'fontSize', 'weight', 'radius'])
      checkProps(style.props, tokens, id)
      for (const ref of [style.stroke, style.shadow])
        if (ref !== undefined) check(validId(ref) && tokens[ref]?.type === 'color', id + ' 색상 토큰')
      if (style.strokeWidth !== undefined)
        check(
          !!style.stroke &&
            Number.isFinite(style.strokeWidth) &&
            style.strokeWidth >= 0 &&
            style.strokeWidth <= 5000,
          id + ' 선 두께',
        )
      if (style.typography !== undefined) {
        record(style.typography, ['font', 'fontSize', 'weight', 'tracking', 'leading'])
        check(Object.keys(style.typography).length === 5, id + ' 글자 스타일')
      }
      const sample = make(style.typography ? 'text' : 'rect', {
        ...style.typography,
        ...(style.effects !== undefined ? { effects: structuredClone(style.effects) } : {}),
        ...(style.fills !== undefined ? { fills: structuredClone(style.fills) } : {}),
      })
      if (style.variableRefs !== undefined) applyRefs(sample, style.variableRefs, tokens, false, check)
      validate({
        version: 1,
        name: '스타일',
        pages: [{ id: 'sample', name: '스타일', children: [sample] }],
      })
      if (style.shadow !== undefined)
        check(
          style.effects?.some((e) => e.type === 'shadow'),
          id + ' 그림자 효과',
        )
      check(
        Object.keys(style.props).length ||
          style.stroke ||
          style.effects !== undefined ||
          style.typography ||
          style.fills,
        id + ' 스타일 속성',
      )
    }
  }
  if (!project) {
    for (const [key, value] of Object.entries(defaults))
      check(tokens[key]?.type === value.type, '필수 토큰 ' + key)
    for (const panel of ['layers', 'inspector'])
      check(tokens[panel + '-min'].value <= tokens[panel + '-max'].value, panel + ' 최소 폭과 최대 폭')
    levels.forEach((level, i) => {
      if (i)
        check(
          tokens['z-' + level].value > tokens['z-' + levels[i - 1]].value,
          '표시 순서 ' + levels.join(' < '),
        )
    })
    for (const id of Object.keys(controls)) check(Object.hasOwn(components, id), '필수 컴포넌트 ' + id)
  }
  validateComponents(components, tokens, project, library?.styles, doc.images)
  return { tokens, components }
}

export function bindable(layer: Layer, editor = false): Slot[] {
  const edge: Slot[] = ['stroke', 'strokeWidth']
  if (layer.type === 'text') return ['foreground', 'fontSize', 'weight', ...edge]
  if (layer.type === 'frame')
    return [
      'background',
      'foreground',
      'radius',
      'height',
      'padding',
      'gap',
      'fontSize',
      'weight',
      ...edge,
    ]
  if (
    editor &&
    layer.type === 'rect' &&
    swatches.some((key) => layer.id === 'token-light-' + key || layer.id === 'token-dark-' + key)
  )
    return ['radius', 'height', ...edge]
  if (layer.type === 'rect' && layer.glyph) return ['background', 'radius', 'height', 'strokeWidth']
  if (layer.type === 'rect') return ['background', 'radius', 'height', ...edge]
  if (layer.type === 'ellipse') return ['background', 'height', ...edge]
  if (layer.type === 'path')
    return layer.stroke !== 'none' && layer.fill === 'none'
      ? [...edge, 'background']
      : ['background', ...edge]
  if (layer.type === 'line') return edge
  return []
}

export function inheritedVariant(doc: Doc, layer?: Layer) {
  if (!layer?.part) return undefined
  const parent = doc.pages.flatMap(entries).find((e) => e.layer.id === layer.id)?.parent
  if (parent && 'component' in parent && parent.component)
    return doc.library?.components[parent.component].parts?.find((p) => p.id === layer.part)?.variant
}

function refIds(item: Pick<Layer, 'variableRefs' | 'textStyles'>) {
  const refs = Object.fromEntries(
    Object.entries(item.variableRefs ?? {}).map(([key, ref]) => [key, ref.token]),
  )
  for (const run of item.textStyles ?? [])
    if (run.colorToken) refs['text/' + run.start + '-' + run.end + '/color'] = run.colorToken
  return refs
}
export function layerTheme(
  doc: Doc,
  id: string,
  definitions = getLibrary(doc),
  byId = new Map(doc.pages.flatMap(entries).map((e) => [e.layer.id, e])),
) {
  const { tokens, components } = definitions
  const entry = byId.get(id)
  if (!entry) throw Error('레이어 ID를 확인하세요.')
  const layer = entry.layer
  let source = entry
  while (!source.layer.frameMode && 'type' in source.parent) source = byId.get(source.parent.id)!
  const mode = source.layer.frameMode ?? doc.library?.mode ?? 'light'
  const style = layer.sharedStyle ? doc.library?.styles?.[layer.sharedStyle] : undefined
  const component = layer.component ? components[layer.component] : undefined
  const variant = layer.variant ?? inheritedVariant(doc, layer)
  const parent = entry.parent
  const inherited: Bindings = {}
  if (layer.type === 'text' && 'type' in parent) {
    const c = parent.component ? components[parent.component] : undefined
    const v = parent.variant ?? inheritedVariant(doc, parent)
    const props = {
      ...c?.props,
      ...(v ? c?.variants?.[v]?.props : {}),
      ...(parent.sharedStyle ? doc.library?.styles?.[parent.sharedStyle]?.props : {}),
      ...parent.bindings,
    }
    for (const slot of ['foreground', 'fontSize', 'weight'] as const)
      if (props[slot]) inherited[slot] = props[slot]
  }
  const styleRefs = { ...style?.variableRefs }
  for (const key of layer.additionalStyles ?? [])
    Object.assign(styleRefs, doc.library?.styles?.[key]?.variableRefs)
  const refs = {
    ...inherited,
    ...component?.props,
    ...(variant ? component?.variants?.[variant]?.props : {}),
    ...style?.props,
    ...(style?.stroke ? { stroke: style.stroke } : {}),
    ...(style?.shadow ? { shadow: style.shadow } : {}),
    ...refIds({ variableRefs: styleRefs }),
    ...refIds(layer),
    ...layer.bindings,
  }
  if (style?.stroke && !layer.bindings?.strokeWidth) delete refs.strokeWidth
  const values = (dark: boolean) =>
    Object.fromEntries(
      Object.entries(refs).map(([k, ref]) => {
        const value = (dark ? tokens[ref].dark : undefined) ?? tokens[ref].value
        const scale =
          layer.variableRefs?.[k]?.scale ??
          (styleRefs[k]?.scale ?? 1) * (k.startsWith('effects/') ? (layer.effectScale ?? 1) : 1)
        return [k, typeof value === 'number' ? value * scale : value]
      }),
    )
  const missingDark = [
    ...new Set(
      Object.values(refs).filter(
        (ref) => tokens[ref].type === 'color' && tokens[ref].dark === undefined,
      ),
    ),
  ]
  return {
    id,
    mode,
    modeSource: source.layer.frameMode ? source.layer.id : null,
    frameMode: layer.frameMode ?? null,
    sharedStyle: layer.sharedStyle ?? null,
    ...(layer.additionalStyles ? { additionalStyles: layer.additionalStyles } : {}),
    refs,
    resolved: values(mode === 'dark'),
    light: values(false),
    dark: values(true),
    missingDark,
  }
}

// Binding and usage passes only need tree order, not world transforms.
function visitLayers(doc: Doc, visit: (layer: Layer, parent: Layer | Doc['pages'][number]) => void) {
  function walk(parent: Layer | Doc['pages'][number]) {
    for (const layer of parent.children ?? []) {
      visit(layer, parent)
      if (layer.children) walk(layer)
    }
  }
  for (const page of doc.pages) walk(page)
}

export function resolveComponents(doc: Doc) {
  const { tokens, components } = getLibrary(doc)
  resolveStyles(doc, tokens, components)
}
function resolveStyles(doc: Doc, tokens: Record<string, Token>, components: Library['components']) {
  const modes = new Map<Layer, ThemeMode>()
  const seen = new Set<string>()
  visitLayers(doc, (layer, parent) => {
    const mode =
      layer.frameMode ??
      ('type' in parent ? modes.get(parent) : undefined) ??
      doc.library?.mode ??
      'light'
    modes.set(layer, mode)
    const paint = (id: string) =>
      String(mode === 'dark' ? (tokens[id].dark ?? tokens[id].value) : tokens[id].value)
    for (const run of layer.textStyles ?? []) {
      if (run.colorToken !== undefined) {
        check(validId(run.colorToken) && tokens[run.colorToken]?.type === 'color', '문자 색상 토큰')
        run.color = paint(run.colorToken)
      }
    }
    let props: Bindings = {}
    if (layer.component !== undefined) {
      check(
        layer.type === 'frame' && validId(layer.component) && Object.hasOwn(components, layer.component),
        layer.id + ' 컴포넌트',
      )
      const c = components[layer.component]
      if (layer.icons !== undefined) {
        validateIcons(layer.icons)
        for (const key of Object.keys(layer.icons) as IconSlot[])
          check(c.icons?.[key], layer.id + ' 슬롯이 없습니다.')
      }
      let variant = layer.variant
      if (layer.part !== undefined) {
        const part =
          'component' in parent && parent.component
            ? components[parent.component].parts?.find((p) => p.id === layer.part)
            : undefined
        const key = parent.id + ':' + layer.part
        check(part && part.component === layer.component && !seen.has(key), layer.id + ' 중첩 연결')
        seen.add(key)
        variant ??= part.variant
      }
      checkVariant(c, variant)
      props = { ...c.props, ...(variant && variant !== 'default' ? c.variants![variant].props : {}) }
    }
    if (layer.additionalStyles !== undefined)
      check(
        layer.sharedStyle && Array.isArray(layer.additionalStyles) && layer.additionalStyles.length <= 3,
        '추가 스타일',
      )
    if (layer.effectScale !== undefined)
      check(
        layer.sharedStyle &&
          Number.isFinite(layer.effectScale) &&
          layer.effectScale > 0 &&
          layer.effectScale <= 1e6,
        '효과 배율',
      )
    for (const id of layer.sharedStyle === undefined
      ? []
      : [layer.sharedStyle, ...(layer.additionalStyles ?? [])]) {
      const style = doc.library?.styles?.[id]
      check(validId(id) && style, layer.id + ' 공유 스타일 ' + id)
      check(
        Object.keys(style.props).every((k) => bindable(layer).includes(k as Slot)),
        layer.id + '에 맞지 않는 스타일',
      )
      if (style.typography) {
        check(layer.type === 'text', '글자 스타일 연결')
        Object.assign(layer, style.typography)
      }
      if (style.fills) {
        layer.fills = structuredClone(style.fills)
        if (layer.fills[0]?.type === 'solid') layer.fill = layer.fills[0].color
      }
      Object.assign(props, style.props)
      if (style.stroke) {
        props.stroke = style.stroke
        delete props.strokeWidth
        layer.strokeWidth = style.strokeWidth ?? 1
      }
      if (style.effects !== undefined)
        layer.effects = style.effects.map((e) =>
          e.type === 'shadow' && style.shadow ? { ...e, color: paint(style.shadow) } : { ...e },
        )
      if (style.variableRefs) applyRefs(layer, style.variableRefs, tokens, mode === 'dark', check)
      if (style.effects && layer.effectScale)
        for (const f of layer.effects ?? []) {
          f.blur *= layer.effectScale
          if (f.type === 'shadow') {
            f.x *= layer.effectScale
            f.y *= layer.effectScale
            if (f.spread !== undefined) f.spread *= layer.effectScale
          }
        }
    }
    if (layer.variableRefs !== undefined)
      applyRefs(layer, layer.variableRefs, tokens, mode === 'dark', check)
    if (layer.bindings !== undefined) {
      checkProps(layer.bindings, tokens, layer.id)
      check(
        Object.keys(layer.bindings).every((k) => bindable(layer).includes(k as Slot)),
        layer.id + ' 연결 속성',
      )
      Object.assign(props, layer.bindings)
    }
    if (layer.component) {
      const used = new Set<string>()
      const c = components[layer.component]
      for (const child of layer.children ?? []) {
        if (!child.iconSlot) continue
        const slot = child.iconSlot
        check(!used.has(slot) && c.icons?.[slot], layer.id + ' 아이콘 슬롯 확인')
        used.add(slot)
        const glyph = layer.icons?.[slot] ?? c.icons![slot]!
        child.glyph = glyph
        child.hidden = glyph === 'none'
        child.fill = props.foreground
          ? paint(props.foreground)
          : (layer.children?.find((l) => l.type === 'text')?.fill ?? '#25272c')
        if (!layer.layout || layer.layout === 'none') {
          child.x = slot === 'start' ? 8 : Math.max(0, layer.w - 8 - child.w)
          child.y = ((props.height ? Number(tokens[props.height].value) : layer.h) - child.h) / 2
        }
      }
    }
    if (props.background) layer.fill = paint(props.background)
    if (props.stroke) layer.stroke = paint(props.stroke)
    if (props.strokeWidth) layer.strokeWidth = Number(tokens[props.strokeWidth].value)
    if (props.radius) layer.radius = Number(tokens[props.radius].value)
    if (props.height) layer.h = Number(tokens[props.height].value)
    if (layer.layout && layer.layout !== 'none') {
      if (props.padding) layer.paddingLeft = layer.paddingRight = Number(tokens[props.padding].value)
      if (props.gap) layer.gap = Number(tokens[props.gap].value)
    }
    for (const child of layer.type === 'text' ? [layer] : (layer.children ?? []))
      if (child.type === 'text') {
        if (
          layer.component &&
          !components[layer.component].tree &&
          child.name === '문구' &&
          child.align === 'center' &&
          child.textWrap === 'word' &&
          child.widthMode === 'fill' &&
          child.heightMode === 'hug'
        )
          child.labelFit ??= true
        if (props.foreground) child.fill = paint(props.foreground)
        if (props.fontSize) child.fontSize = Number(tokens[props.fontSize].value)
        if (props.weight) child.weight = Number(tokens[props.weight].value)
      }
  })
}

function detach(layer: Layer) {
  delete layer.icons
  delete layer.sourceNode
  for (const child of layer.children ?? []) delete child.iconSlot
  delete layer.component
  delete layer.variant
  delete layer.part
  delete layer.bindings
  for (const child of layer.children ?? []) if (child.part) detach(child)
}
function replaceLabel(label: Layer, text: string) {
  if (label.text !== text) {
    delete label.textStyles
    delete label.paragraphAlign
  }
  label.text = text
}
function instance(id: string, component: string, c: Component, text?: string): Layer {
  if (c.tree) {
    const root = copyTree(c.tree)
    root.id = id
    root.component = component
    root.name = c.name
    root.x = 0
    root.y = 0
    if (text !== undefined) {
      const label = treeLayers(root).find((l) => l.type === 'text')
      if (label) replaceLabel(label, text)
    }
    return root
  }
  const composite = !!c.parts?.length && !c.props.height
  return make('frame', {
    id,
    name: c.name,
    w: composite ? 280 : 180,
    h: 40,
    component,
    layout: composite ? 'vertical' : 'horizontal',
    alignItems: 'center',
    justify: 'center',
    ...(composite ? { padding: 12, heightMode: 'hug' as const } : {}),
    children: [
      make('text', {
        name: '문구',
        labelFit: true,
        text: text ?? c.name,
        fontSize: 14,
        textWrap: 'word',
        align: 'center',
        widthMode: 'fill',
        heightMode: 'hug',
      }),
    ],
  })
}

// Only expand parts during an explicit change. Reading a document never generates IDs.
export function reconcile(doc: Doc, before: Doc, fresh = new Set<string>()) {
  const { components } = getLibrary(doc)
  let created = 0
  function visit(layer: Layer) {
    if (layer.component) {
      check(
        validId(layer.component) && Object.hasOwn(components, layer.component),
        layer.id + ' 컴포넌트',
      )
      const def = components[layer.component]
      if (fresh.has(layer.id) && def.tree) {
        for (const node of treeLayers(layer)) if (node.component) fresh.add(node.id)
      }
      const prior = fresh.has(layer.id) ? undefined : before.library?.components[layer.component]
      if (
        layer.sourceNode &&
        prior?.tree &&
        def.tree &&
        JSON.stringify(prior.tree) !== JSON.stringify(def.tree)
      )
        syncTree(layer, prior.tree, def.tree)
      const prev = prior?.parts ?? []
      const parts = def.parts ?? []
      const children = layer.children!
      const linked = new Map<string, Layer>()
      for (const child of children)
        if (child.part) {
          if (parts.some((p) => p.id === child.part && p.component === child.component))
            linked.set(child.part, child)
          else detach(child)
        }
      if (parts.length) {
        const ordered = children.filter((c) => !c.part)
        for (const part of parts) {
          const old = prev.find((p) => p.id === part.id && p.component === part.component)
          let child = linked.get(part.id)
          if (!child) {
            if (old) continue // An instance detached this part locally.
            check(++created <= 4096, '한 번에 추가할 중첩 항목이 너무 많습니다.')
            child = instance(uid(), part.component, components[part.component], part.text)
            if (layer.layout === 'horizontal')
              child.w = Math.min(child.w, Math.max(48, Math.floor(layer.w / (parts.length + 2))))
            child.part = part.id
            fresh.add(child.id)
          } else if (old && old.text !== part.text) {
            const label = child.children?.find((c) => c.type === 'text')
            if (label && label.text === (old.text ?? before.library?.components[part.component].name))
              replaceLabel(label, part.text ?? components[part.component].name)
          }
          ordered.push(child)
        }
        layer.children = ordered
      }
      arrangeIcons(layer, def)
    }
    layer.children?.forEach(visit)
  }
  for (const page of doc.pages) page.children.forEach(visit)
}

// Called after style and layout resolution. A nested source may change again
// when its inner instance receives a new tree, so prepare checks for convergence.
export function refreshSources(doc: Doc) {
  const lib = doc.library
  if (!lib?.sources) return false
  const layers = new Map<string, Layer>()
  visitLayers(doc, (layer) => layers.set(layer.id, layer))
  const prior = { ...lib.components }
  let changed = false
  for (const [key, id] of Object.entries(lib.sources)) {
    const layer = layers.get(id)
    if (!layer) {
      delete lib.sources[key]
      continue
    }
    const def = prior[key]
    const tree = capture(layer)
    // A wrapper for a text, group or instance has no matching canvas ID.
    if (tree.id !== layer.id && def.tree!.id !== layer.id) tree.id = def.tree!.id
    if (JSON.stringify(tree) === JSON.stringify(def.tree)) continue
    lib.components[key] = { ...def, tree }
    changed = true
  }
  if (!Object.keys(lib.sources).length) delete lib.sources
  if (changed) reconcile(doc, { ...doc, library: { ...lib, components: prior } })
  return changed
}

export type LibraryOp =
  | { op: 'register'; id: string; layer: string; name: string; replace?: boolean; auto?: boolean }
  | { op: 'unlinkSource'; id: string }
  | { op: 'icon'; id: string; slot: IconSlot; icon: Icon | null }
  | { op: 'init'; id?: never }
  | { op: 'mode'; id: 'light' | 'dark' }
  | { op: 'frameMode'; id: string; mode: ThemeMode | null }
  | { op: 'style'; id: string; style: SharedStyle }
  | { op: 'deleteStyle'; id: string }
  | { op: 'useStyle'; id: string; style: string | null }
  | { op: 'token'; id: string; token: TokenDefinition }
  | { op: 'component'; id: string; component: Component }
  | { op: 'deleteToken' | 'deleteComponent'; id: string }
  | { op: 'detachAndDelete'; id: string }
  | { op: 'detach'; id: string }
  | { op: 'variant'; id: string; variant: string | null }
  | { op: 'bind'; id: string; slot: Slot; token: string | null }
  | { op: 'attach'; id: string; component: string; variant?: string }
  | { op: 'insert'; id: string; page: string; component: string; text?: string; variant?: string }

export function changeLibrary(doc: Doc, ops: LibraryOp[]) {
  check(Array.isArray(ops) && ops.length && ops.length <= 500, '작업 배열')
  const next = copyDoc(doc)
  const fresh = new Set<string>()
  for (const item of ops) {
    check(item && typeof item === 'object', '작업')
    if (item.op === 'init') {
      record(item, ['op'])
      check(!next.library, '이미 있는 라이브러리')
      next.library = projectLibrary()
      continue
    }
    const lib = next.library
    check(lib, '라이브러리가 없는 문서')
    const project = lib.scope === 'project'
    const { id } = item
    check(
      ['attach', 'detach', 'insert', 'variant', 'bind', 'icon', 'frameMode', 'useStyle'].includes(
        item.op,
      )
        ? typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id)
        : validId(id),
      '작업 ID',
    )
    switch (item.op) {
      case 'register': {
        record(item, ['op', 'id', 'layer', 'name', 'replace', 'auto'])
        check(item.auto === undefined || typeof item.auto === 'boolean', '원본 자동 반영')
        const source = next.pages.flatMap(entries).find((e) => e.layer.id === item.layer)
        check(
          source &&
            label(item.name) &&
            (item.replace === undefined || typeof item.replace === 'boolean'),
          '등록할 레이어와 이름',
        )
        const prev = lib.components[id]
        check(item.replace ? !!prev?.tree : !prev, '등록 ID와 기존 트리를 확인하세요.')
        lib.components[id] = {
          ...prev,
          props: prev?.props ?? {},
          name: item.name,
          tree: capture(source.layer),
        }
        if (item.auto === false) delete lib.sources?.[id]
        else (lib.sources ??= {})[id] = item.layer
        break
      }
      case 'unlinkSource': {
        record(item, ['op', 'id'])
        check(lib.sources?.[id], '연결된 원본이 없습니다.')
        delete lib.sources[id]
        break
      }
      case 'icon': {
        record(item, ['op', 'id', 'slot', 'icon'])
        const entry = next.pages.flatMap(entries).find((e) => e.layer.id === id)
        check(
          entry &&
            !entry.locked &&
            entry.layer.component &&
            ['start', 'end'].includes(item.slot) &&
            lib.components[entry.layer.component]?.icons?.[item.slot] &&
            (item.icon === null || (typeof item.icon === 'string' && Object.hasOwn(icons, item.icon))),
          '교체할 아이콘 슬롯을 확인하세요.',
        )
        const l = entry.layer
        l.icons ??= {}
        if (item.icon === null) delete l.icons[item.slot]
        else l.icons[item.slot] = item.icon
        if (!Object.keys(l.icons).length) delete l.icons
        break
      }
      case 'style':
        record(item, ['op', 'id', 'style'])
        check(project && item.style, '공유 스타일')
        lib.styles ??= {}
        lib.styles[id] = structuredClone({
          ...(lib.styles[id]?.fig ? { fig: lib.styles[id].fig } : {}),
          ...item.style,
        })
        break
      case 'deleteStyle':
        record(item, ['op', 'id'])
        check(project && lib.styles && Object.hasOwn(lib.styles, id), '삭제할 스타일')
        delete lib.styles[id]
        if (!Object.keys(lib.styles).length) delete lib.styles
        break
      case 'frameMode':
      case 'useStyle': {
        const entry = next.pages.flatMap(entries).find((e) => e.layer.id === id)
        check((project || item.op === 'frameMode') && entry && !entry.locked, '편집할 레이어 ' + id)
        if (item.op === 'frameMode') {
          record(item, ['op', 'id', 'mode'])
          check(
            entry.layer.type === 'frame' &&
              (item.mode === null || item.mode === 'light' || item.mode === 'dark'),
            '프레임 모드',
          )
          if (item.mode === null) delete entry.layer.frameMode
          else entry.layer.frameMode = item.mode
        } else {
          record(item, ['op', 'id', 'style'])
          check(item.style === null || validId(item.style), '스타일 ID')
          delete entry.layer.effectScale
          delete entry.layer.additionalStyles
          if (item.style === null) delete entry.layer.sharedStyle
          else entry.layer.sharedStyle = item.style
        }
        break
      }
      case 'mode':
        record(item, ['op', 'id'])
        check(id === 'light' || id === 'dark', '시안 모드')
        lib.mode = item.id
        break
      case 'token':
        record(item, ['op', 'id', 'token'])
        if (!project && swatches.includes(id)) {
          validateToken(id, item.token as Token)
          check(item.token.type === 'color' && !item.token.name, id)
          for (const mode of ['light', 'dark']) {
            const entry = next.pages
              .flatMap(entries)
              .find((e) => e.layer.id === 'token-' + mode + '-' + id)
            check(entry && !entry.locked, '색상 견본 ' + id)
            entry.layer.fill = String(mode === 'light' ? item.token.value : item.token.dark)
          }
        } else {
          const previous = lib.tokens[id]
          lib.tokens[id] = structuredClone({
            ...(previous?.fig && previous.type === item.token.type ? { fig: previous.fig } : {}),
            ...item.token,
          })
        }
        break
      case 'component':
        record(item, ['op', 'id', 'component'])
        lib.components[id] = structuredClone(item.component)
        break
      case 'deleteToken':
        record(item, ['op', 'id'])
        check(
          Object.hasOwn(lib.tokens, id) && (project || !Object.hasOwn(defaults, id)),
          '삭제할 수 없는 토큰 ' + id,
        )
        delete lib.tokens[id]
        break
      case 'detachAndDelete':
      case 'deleteComponent':
        record(item, ['op', 'id'])
        check(
          Object.hasOwn(lib.components, id) && (project || !Object.hasOwn(controls, id)),
          '삭제할 수 없는 컴포넌트 ' + id,
        )
        if (item.op === 'detachAndDelete') {
          check(project, '프로젝트 컴포넌트만 분리할 수 있습니다.')
          const refs = next.pages.flatMap(entries).filter((e) => e.layer.component === id)
          for (const { layer, locked } of refs) {
            check(!locked && !treeLayers(layer).some((node) => node.locked), '잠긴 프레임 ' + layer.id)
            detach(layer)
          }
        }
        delete lib.sources?.[id]
        delete lib.components[id]
        break
      case 'bind':
      case 'variant':
      case 'attach':
      case 'detach': {
        const entry = next.pages.flatMap(entries).find((e) => e.layer.id === id)
        check(entry && !entry.locked, '편집할 레이어 ' + id)
        const l = entry.layer
        if (item.op === 'bind') {
          record(item, ['op', 'id', 'slot', 'token'])
          check(
            bindable(l, !project).includes(item.slot) && (item.token === null || validId(item.token)),
            id + ' 연결 속성',
          )
          l.bindings ??= {}
          if (item.token === null) delete l.bindings[item.slot]
          else l.bindings[item.slot] = item.token
          if (!Object.keys(l.bindings).length) delete l.bindings
          break
        }
        check(l.type === 'frame', '편집할 프레임 ' + id)
        if (item.op === 'detach') {
          record(item, ['op', 'id'])
          check(l.component, id)
          detach(l)
        } else if (item.op === 'variant') {
          record(item, ['op', 'id', 'variant'])
          check(l.component && (item.variant === null || validId(item.variant)), id + ' Variant')
          if (item.variant === null) delete l.variant
          else l.variant = item.variant
        } else {
          record(item, ['op', 'id', 'component', 'variant'])
          check(validId(item.component), id)
          check(
            !lib.components[item.component]?.tree || l.component === item.component,
            '트리 정의는 페이지에 삽입하세요.',
          )
          if (l.component !== item.component) {
            if (l.component) detach(l)
            fresh.add(id)
          }
          l.component = item.component
          if (item.variant !== undefined) l.variant = item.variant
          else delete l.variant
        }
        break
      }
      case 'insert': {
        record(item, ['op', 'id', 'page', 'component', 'text', 'variant'])
        const page = next.pages.find((p) => p.id === item.page)
        check(
          page &&
            validId(item.component) &&
            lib.components[item.component] &&
            (item.text === undefined || typeof item.text === 'string'),
          id,
        )
        const frame = instance(id, item.component, lib.components[item.component], item.text)
        frame.x = page.children.reduce((n, l) => Math.max(n, l.x + l.w + 32), 0)
        if (item.variant !== undefined) frame.variant = item.variant
        page.children.push(frame)
        fresh.add(id)
        break
      }
      default:
        throw Error('지원하지 않는 라이브러리 작업입니다.')
    }
  }
  reconcile(next, doc, fresh)
  return prepare(next)
}

// Preview drafts can point at trees and nested parts anywhere in the library.
// Keep only that dependency graph, including back edges for cycle validation.
export function previewComponent(
  id: string,
  item: Component,
  variant: string,
  library: Pick<Library, 'components' | 'tokens' | 'styles' | 'mode'>,
  images?: Doc['images'],
) {
  let key = id || 'preview'
  while (!id && Object.hasOwn(library.components, key)) key += 'x'
  const components: Library['components'] = Object.create(null)
  const pending = [key]
  while (pending.length) {
    const name = pending.pop()!
    if (Object.hasOwn(components, name)) continue
    const definition = name === key ? item : library.components[name]
    check(validId(name) && definition, '컴포넌트 ' + name)
    components[name] = definition
    for (const part of definition.parts ?? []) pending.push(part.component)
    if (definition.tree)
      for (const node of treeLayers(definition.tree)) if (node.component) pending.push(node.component)
  }
  const preview = changeLibrary(
    {
      name: '미리보기',
      images,
      version: 1,
      pages: [{ id: 'preview', name: '미리보기', children: [] }],
      library: { ...library, version: 1, scope: 'project', components },
    },
    [{ op: 'insert', id: 'example', page: 'preview', component: key, variant: variant || undefined }],
  )
  return preview.pages[0].children[0]
}

export function describeLibrary(doc: Doc) {
  const { tokens, components } = doc.library
    ? getLibrary(doc)
    : { tokens: {} as Record<string, Token>, components: {} as Library['components'] }
  const styles = doc.library?.styles ?? {}
  const styleUses: Record<string, string[]> = Object.fromEntries(
    Object.keys(styles).map((id) => [id, []]),
  )
  const uses: Record<string, string[]> = Object.fromEntries(Object.keys(tokens).map((id) => [id, []]))
  const instances: Record<string, string[]> = Object.fromEntries(
    Object.keys(components).map((id) => [id, []]),
  )
  const parents: Record<string, string[]> = Object.fromEntries(
    Object.keys(components).map((id) => [id, []]),
  )
  for (const [id, style] of Object.entries(styles)) {
    for (const [key, ref] of Object.entries({
      ...style.props,
      ...refIds(style),
      stroke: style.stroke,
      shadow: style.shadow,
    }))
      if (ref) uses[ref].push('style:' + id + '.' + key)
  }
  for (const [id, t] of Object.entries(tokens)) if (t.alias) uses[t.alias].push('alias:' + id)
  for (const [id, c] of Object.entries(components)) {
    for (const [prop, key] of Object.entries(c.props)) uses[key].push(id + '.' + prop)
    for (const [v, variant] of Object.entries(c.variants ?? {}))
      for (const [prop, key] of Object.entries(variant.props)) uses[key].push(id + '.' + v + '.' + prop)
    if (c.tree)
      for (const node of treeLayers(c.tree)) {
        for (const key of node.sharedStyle ? [node.sharedStyle, ...(node.additionalStyles ?? [])] : [])
          styleUses[key].push(id + '.tree.' + node.id)
        if (node.component) parents[node.component].push(id + '.tree.' + node.id)
        for (const [prop, key] of Object.entries({ ...node.bindings, ...refIds(node) }))
          uses[key].push(id + '.tree.' + node.id + '.' + prop)
      }
    for (const part of c.parts ?? []) parents[part.component].push(id + '.' + part.id)
  }
  visitLayers(doc, (layer) => {
    for (const key of layer.sharedStyle ? [layer.sharedStyle, ...(layer.additionalStyles ?? [])] : [])
      styleUses[key].push(layer.id)
    if (layer.component) instances[layer.component].push(layer.id)
    for (const [prop, key] of Object.entries({ ...layer.bindings, ...refIds(layer) }))
      uses[key].push('layer:' + layer.id + '.' + prop)
  })
  return {
    styles,
    styleUses,
    sources: doc.library?.sources ?? {},
    initialized: !!doc.library,
    scope: doc.library?.scope ?? (doc.library ? 'editor' : null),
    mode: doc.library?.mode ?? 'light',
    tokens,
    components,
    uses,
    instances,
    parents,
  }
}

export function themeCSS(doc: Doc) {
  if (doc.library?.scope === 'project') return ''
  const { tokens, components } = getLibrary(doc)
  const lines = ['/* npm run design:tokens */', ':root {']
  for (const key of [...swatches, ...Object.keys(defaults)]) {
    const { value, type, dark } = tokens[key]
    const unit = tokenUnit(type)
    lines.push(
      '  --' +
        key +
        ': ' +
        (type === 'color' ? 'light-dark(' + value + ', ' + dark + ')' : value + unit) +
        ';',
    )
  }
  for (const id of Object.keys(controls))
    for (const [prop, key] of Object.entries(components[id].props)) {
      const token = tokens[key]
      const unit = tokenUnit(token.type)
      const val =
        Object.hasOwn(defaults, key) || swatches.includes(key)
          ? 'var(--' + key + ')'
          : token.type === 'color'
            ? 'light-dark(' + token.value + ', ' + token.dark + ')'
            : token.value + unit
      lines.push('  --ds-' + id + '-' + prop + ': ' + val + ';')
    }
  return lines.join('\n') + '\n}\n'
}
