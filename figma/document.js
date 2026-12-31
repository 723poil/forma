import { prepare, fonts } from '../src/model.ts'
import { capture, treeLayers } from '../src/componentTree.ts'
import { isLocalFont } from '../src/fontNames.ts'
import { textStrokeJoin } from '../src/appearance.ts'

export function frames(doc, ids) {
  const roots = structuredClone(doc.pages.flatMap((p) => p.children.filter((l) => ids.includes(l.id))))
  const seen = new Set()
  function enrich(root) {
    for (const l of treeLayers(root)) {
      const lib = doc.library
      if (l.component && !seen.has(l.component)) {
        seen.add(l.component)
        const tree = lib?.components[l.component]?.tree
        if (tree) {
          l.definition = structuredClone(tree)
          enrich(l.definition)
        }
      }
      const props = {
        ...lib?.components[l.component]?.props,
        ...lib?.styles?.[l.sharedStyle]?.props,
        ...l.bindings,
      }
      const slot = l.type === 'text' ? 'foreground' : 'background'
      l.token = props[slot]
      l.omitted = Object.keys(props).filter((k) => k !== slot)
      if (l.sharedStyle && !lib?.styles?.[l.sharedStyle]?.props?.[slot]) {
        l.omitted.push('sharedStyle')
        l.skipStyle = true
      }
      if (l.src === 'knot.png') l.src = KNOT
    }
  }
  roots.forEach(enrich)
  return roots
}
export function documentFrom(data) {
  const { tokens, styles, children, definitions = {} } = structuredClone(data)
  const components = {}
  for (const root of [...children, ...Object.values(definitions)])
    for (const l of treeLayers(root)) {
      if (l.type === 'text' && !fonts.includes(l.font)) {
        if (isLocalFont('local:' + l.font)) l.font = 'local:' + l.font
        else {
          data.warnings.push(l.name + ' 글꼴 → Inter')
          l.font = 'Inter'
        }
      }
    }
  for (const root of [...Object.values(definitions), ...children])
    for (const l of treeLayers(root).reverse()) {
      if (!l.component) continue
      const key = l.component
      if (!Object.hasOwn(components, key)) {
        const source = { ...(definitions[key] || l) }
        delete source.component
        components[key] = { name: source.name.slice(0, 80), props: {}, tree: capture(source) }
      }
      const nodes = treeLayers(components[key].tree)
      treeLayers(l).forEach((c, i) => {
        if (nodes[i]) c.sourceNode = nodes[i].id
      })
    }
  const page = { name: 'Figma', id: 'forma-page', children }
  while (children.some((l) => treeLayers(l).some((n) => n.id === page.id))) page.id += '-'
  return prepare({
    name: 'Figma',
    version: 1,
    pages: [page],
    library: { version: 1, scope: 'project', tokens, components, styles },
  })
}

function props(l) {
  const p = { ...l }
  for (const k of [
    'id',
    'children',
    'sourceNode',
    'face',
    'rangeFaces',
    'token',
    'padding',
    'omitted',
    'skipStyle',
    'definition',
  ])
    delete p[k]
  if (p.bindings && Object.keys(p.bindings).length === 0) delete p.bindings
  if (l.layout === 'none') delete p.layout
  if (p.layout) {
    for (const k of ['paddingLeft', 'paddingTop', 'paddingRight', 'paddingBottom'])
      p[k] = l[k] ?? l.padding ?? 0
    p.gap ??= 0
    p.justify ??= 'start'
    p.alignItems ??= 'start'
  }
  for (const k of ['widthMode', 'heightMode']) if (p[k] === 'fixed') delete p[k]
  for (const k of ['fill', 'stroke']) if (p[k]?.startsWith('#')) p[k] = p[k].toUpperCase()
  if (p.stroke === 'none') {
    delete p.strokeWidth
    delete p.strokeOpacity
    delete p.strokeAlign
    delete p.strokeJoin
  } else if (p.type === 'text') p.strokeJoin = textStrokeJoin(p)
  if (p.strokeAlign === 'center') delete p.strokeAlign
  if (p.strokeOpacity === 1) delete p.strokeOpacity
  if (p.type === 'text') p.font = p.font.replace(/^local:/, '')
  if (p.type === 'image') p.imageFit ??= 'cover'
  return p
}
export function compare(before, after, direction) {
  const out = []
  function report(path, key, a, b, kind) {
    out.push({ direction, path, key, before: a, after: b, kind })
  }
  function diff(a, b, path, key) {
    if (a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.001)) return
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
        diff(a[k], b[k], path, key ? key + '.' + k : k)
      return
    }
    report(
      path,
      key,
      a,
      b,
      b === undefined
        ? '누락'
        : a === undefined || ['type', 'font', 'component', 'sharedStyle'].includes(key)
          ? '대체'
          : '값 변경',
    )
  }
  function walk(a, b, path) {
    const ids = new Set([...a, ...b].map((n) => n.id))
    const left = new Map(a.map((n) => [n.id, n])),
      right = new Map(b.map((n) => [n.id, n]))
    if (left.size !== a.length || right.size !== b.length)
      return report(path, 'ID', null, null, '검사 불가, 중복 ID')
    if (a.length && b.length && !a.some((n) => right.has(n.id)))
      return report(
        path,
        'ID',
        a.map((n) => n.id),
        b.map((n) => n.id),
        '검사 불가, 대응 없음',
      )
    diff(
      a
        .filter((n) => right.has(n.id))
        .map((n) => n.id)
        .join(','),
      b
        .filter((n) => left.has(n.id))
        .map((n) => n.id)
        .join(','),
      path,
      '순서',
    )
    for (const id of ids) {
      const x = left.get(id),
        y = right.get(id),
        p = path + '/' + (x || y).name + ' [' + id + ']'
      if (!x || !y) report(p, '레이어', x?.name, y?.name, x ? '누락' : '대체')
      else {
        diff(props(x), props(y), p, '')
        walk(x.children || [], y.children || [], p)
      }
    }
  }
  walk(before, after, '')
  return out
}
