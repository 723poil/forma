import { copyDoc, imageImporter } from './sharedImages.ts'
import { bounds, entries, prepare, uid, type Doc, type Layer, type Page } from './model.ts'
import { treeLayers } from './componentTree.ts'
import { place, extentOf } from './transform.ts'
import { clearPins } from './layout.ts'
import { mergeLibrary } from './merge.ts'
import { serialize } from './format.ts'
import { remapFigFlow } from './figFlow.ts'

function combine(target: Doc, source: Doc, pages: Page[]) {
  const roots = pages.flatMap((p) => p.children)
  const nodes = roots.flatMap(treeLayers)
  const ids = new Set(nodes.map((n) => n.id))
  const fullLibrary =
    source.library?.scope === 'project' &&
    pages.length === source.pages.length &&
    source.pages.every(
      (p, i) =>
        p.id === pages[i].id &&
        p.children.length === pages[i].children.length &&
        p.children.every((l) => ids.has(l.id)),
    )
  const sources = Object.entries(source.library?.sources ?? {}).filter(([, id]) => ids.has(id))
  if (
    source.library &&
    (fullLibrary ||
      sources.length ||
      nodes.some(
        (l) =>
          l.component ||
          l.bindings ||
          l.variableRefs ||
          l.textStyles?.some((run) => run.colorToken) ||
          l.sharedStyle ||
          l.frameMode ||
          l.sourceNode,
      ))
  ) {
    const { doc, rows } = mergeLibrary(
      target,
      source,
      sources.length ? sources.map(([key]) => key) : undefined,
      undefined,
      roots,
      fullLibrary,
    )
    const lib = doc.library!
    for (const [key, id] of sources) {
      const row = rows.find((r) => r.kind === 'component' && r.id === key)
      if (row && !row.reuse) (lib.sources ??= {})[row.target] = id
    }
    return doc
  }
  const doc = copyDoc(target)
  if (source.images) roots.flatMap(treeLayers).forEach(imageImporter(doc, source.images))
  return doc
}

// The editor selects siblings. Promote nested selections into page coordinates.
export function portion(source: Doc, pages: Page[], ids?: Set<string>): Doc {
  const picked = pages
    .map((page) => {
      const children = ids
        ? entries(page)
            .filter((e) => ids.has(e.layer.id))
            .map((e) => {
              const l = structuredClone(e.layer)
              if ('type' in e.parent) {
                place(l, e.world)
                clearPins(l)
                delete l.absolute
                delete l.part
                delete l.iconSlot
                if (!l.component) delete l.sourceNode
                if (l.widthMode === 'fill') delete l.widthMode
                if (l.heightMode === 'fill') delete l.heightMode
              }
              return l
            })
        : structuredClone(page.children)
      return { ...page, ...(page.figFlow ? { figFlow: structuredClone(page.figFlow) } : {}), children }
    })
    .filter((p) => !ids || p.children.length)
  if (!picked.length) throw Error('가져올 항목을 선택하세요.')
  const nodes = picked.flatMap((p) => p.children.flatMap(treeLayers))
  const kept = new Map(nodes.map((l) => [l.id, l.id]))
  for (const p of picked) remapFigFlow(p, kept)
  for (const l of nodes) remapFigFlow(l, kept)
  const doc = combine(
    { version: 1, name: source.name, pages: [{ ...picked[0], children: [] }] },
    source,
    picked,
  )
  doc.pages = picked
  return prepare(doc)
}

export function appendDesign(target: Doc, source: Doc, current?: string) {
  const pages = structuredClone(source.pages)
  const doc = combine(target, source, pages)
  const nodes = pages.flatMap((p) => p.children.flatMap(treeLayers))
  const used = new Set(target.pages.flatMap((p) => [p.id, ...entries(p).map((e) => e.layer.id)]))
  function newId() {
    let id = uid()
    while (used.has(id)) id = uid()
    used.add(id)
    return id
  }
  const ids = new Map(nodes.map((l) => [l.id, newId()]))
  for (const p of pages) {
    const start = p.children.flatMap(treeLayers).find((l) => l.flowStart)
    if (start && !current) (p.figFlow ??= {}).start = start.id
    remapFigFlow(p, ids)
  }
  for (const l of nodes) {
    l.id = ids.get(l.id)!
    remapFigFlow(l, ids)
    delete l.flowStart
    if (l.maskId) l.maskId = ids.get(l.maskId)!
  }
  if (doc.library?.sources) {
    for (const [key, id] of Object.entries(doc.library.sources)) {
      if (!ids.has(id) || target.library?.sources?.[key]) continue
      doc.library.sources[key] = ids.get(id)!
      const tree = doc.library.components[key].tree!
      for (const c of treeLayers(tree)) {
        c.id = ids.get(c.id) ?? c.id
        remapFigFlow(c, ids)
        if (c.maskId) c.maskId = ids.get(c.maskId) ?? c.maskId
      }
    }
    for (const l of nodes) if (l.sourceNode) l.sourceNode = ids.get(l.sourceNode) ?? l.sourceNode
  }
  let page = pages.find((p) => p.children.length) ?? pages[0]
  const inserted: Layer[] = []
  if (current) {
    const destination = doc.pages.find((p) => p.id === current)
    if (!destination) throw Error('현재 페이지를 확인하세요.')
    page = destination
    const area = bounds(page.children.map((l) => extentOf(l)))
    let x = page.children.length ? area.x + area.w + 64 : 0
    for (const p of pages) {
      if (!p.children.length) continue
      const box = bounds(p.children.map((l) => extentOf(l)))
      for (const l of p.children) {
        l.x += x - box.x
        l.y += (page.children.length ? area.y : 0) - box.y
        inserted.push(l)
      }
      x += box.w + 64
    }
    page.children.push(...inserted)
  } else {
    for (const p of pages) {
      p.id = newId()
      doc.pages.push(p)
    }
    inserted.push(...page.children)
  }
  prepare(doc)
  serialize(doc)
  return { doc, page, ids: inserted.map((l) => l.id) }
}
