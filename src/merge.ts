import { copyDoc, imageImporter } from './sharedImages.ts'
import { getLibrary, reconcile } from './library.ts'
import { treeLayers } from './componentTree.ts'
import { prepare, type Doc, type Layer } from './model.ts'
import { serialize } from './format.ts'
import type { Bindings, Component, TokenDefinition } from '../packages/design-system/catalog.ts'

export function normalized(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  )
}
export type MergeRow = {
  kind: 'token' | 'component' | 'style'
  id: string
  target: string
  reuse: boolean
}

export function mergeLibrary(
  target: Doc,
  source: Doc,
  selection?: string[],
  linked?: MergeRow[],
  roots?: Layer[],
  includeDefinitions = false,
) {
  if (!source.library) throw Error('원본에 라이브러리가 없습니다.')
  const from = getLibrary(source)
  const doc = copyDoc(target)
  const lib = (doc.library ??= {
    version: 1,
    scope: 'project',
    mode: source.library.mode ?? 'light',
    tokens: {},
    components: {},
  })
  const existing = getLibrary(doc)
  const raw = { ...source.library.tokens }
  for (const [key, t] of Object.entries(from.tokens)) raw[key] ??= t
  if (
    selection !== undefined &&
    (!Array.isArray(selection) ||
      !selection.length ||
      selection.some((id) => typeof id !== 'string' || !Object.hasOwn(from.components, id)))
  )
    throw Error('가져올 컴포넌트를 확인하세요.')
  const rows: MergeRow[] = []
  const pinned = new Map(linked?.map((row) => [row.kind + ':' + row.id, row.target]))
  const reserved = new Set(linked?.map((row) => row.kind + ':' + row.target))
  const tm = new Map<string, string>(),
    cm = new Map<string, string>()
  const known: Record<string, TokenDefinition> = { ...existing.tokens, ...lib.tokens }
  function assign<T>(
    kind: MergeRow['kind'],
    id: string,
    value: T,
    dict: Record<string, T>,
    reserve: Record<string, unknown>,
  ) {
    const mapped = pinned.get(kind + ':' + id)
    if (mapped) {
      const reuse = normalized(dict[mapped]) === normalized(value)
      if (!reuse) dict[mapped] = value
      rows.push({ kind, id, target: mapped, reuse })
      return mapped
    }
    let key = id
    const json = normalized(value)
    for (
      let n = 2;
      Object.hasOwn(dict, key) &&
      (normalized(dict[key]) !== json ||
        (linked &&
          (linked.length > 0 ||
            reserved.has(kind + ':' + key) ||
            lib.scope !== 'project' ||
            (kind === 'component' && lib.sources?.[key]))));
    ) {
      do {
        const suffix = '-' + n++
        key = id.slice(0, 50 - suffix.length) + suffix
      } while (Object.hasOwn(reserve, key))
    }
    const reuse = Object.hasOwn(dict, key)
    if (!reuse) dict[key] = value
    reserved.add(kind + ':' + key)
    rows.push({ kind, id, target: key, reuse })
    return key
  }
  function token(id: string): string {
    if (tm.has(id)) return tm.get(id)!
    const t = structuredClone(raw[id])
    if (t.alias) t.alias = token(t.alias)
    const key = assign('token', id, t, known, raw)
    if (!rows.at(-1)!.reuse) lib.tokens[key] = t
    tm.set(id, key)
    return key
  }
  function mapProps(props: Bindings) {
    for (const [key, value] of Object.entries(props)) props[key as keyof Bindings] = token(value)
  }
  const sm = new Map<string, string>()
  function style(id: string): string {
    if (sm.has(id)) return sm.get(id)!
    if (lib.scope !== 'project') throw Error('공유 스타일은 일반 프로젝트에만 병합할 수 있습니다.')
    const styles = source.library!.styles!
    const value = structuredClone(styles[id])
    mapProps(value.props)
    for (const ref of Object.values(value.variableRefs ?? {})) ref.token = token(ref.token)
    if (value.stroke) value.stroke = token(value.stroke)
    if (value.shadow) value.shadow = token(value.shadow)
    const key = assign('style', id, value, (lib.styles ??= {}), styles)
    sm.set(id, key)
    return key
  }
  function component(id: string): string {
    if (cm.has(id)) return cm.get(id)!
    const c: Component = structuredClone(from.components[id])
    mapProps(c.props)
    for (const v of Object.values(c.variants ?? {})) mapProps(v.props)
    for (const part of c.parts ?? []) part.component = component(part.component)
    if (c.tree) mapTree(c.tree)
    const key = assign('component', id, c, lib.components, from.components)
    cm.set(id, key)
    return key
  }
  const importImage = imageImporter(doc, source.images)
  function mapTree(root: Layer) {
    for (const layer of treeLayers(root)) {
      importImage(layer)
      if (layer.component) layer.component = component(layer.component)
      if (layer.bindings) mapProps(layer.bindings)
      for (const run of layer.textStyles ?? [])
        if (run.colorToken) run.colorToken = token(run.colorToken)
      for (const ref of Object.values(layer.variableRefs ?? {})) ref.token = token(ref.token)
      if (layer.additionalStyles) layer.additionalStyles = layer.additionalStyles.map(style)
      if (layer.sharedStyle) layer.sharedStyle = style(layer.sharedStyle)
    }
  }
  if (roots) roots.forEach(mapTree)
  if (includeDefinitions || (!roots && !selection)) {
    Object.keys(raw).forEach(token)
    Object.keys(source.library.styles ?? {}).forEach(style)
  }
  for (const key of selection ?? (roots ? [] : Object.keys(from.components))) component(key)
  if (linked?.length && rows.some((row) => !row.reuse)) reconcile(doc, target)
  prepare(doc)
  serialize(doc)
  return { doc, rows }
}
