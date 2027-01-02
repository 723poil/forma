// Read-only inventory. A field difference is a lead for inspection, not a verdict.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { vectorNetworkToSVGPaths } from '@open-pencil/scene-graph/vector-network'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { preferParameterBindings } from '../src/figBindings.ts'
import { materializeDocument, parseFigBuffer } from '@open-pencil/fig'

const files = process.argv.slice(2)
if (files.length !== 4)
  throw Error('원본, 원본 재저장, Forma 출력, 출력 재저장 순으로 FIG 파일 네 개를 지정하세요.')
await initCodec()
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const guid = (id) => id.sessionID + ':' + id.localID
const increment = (counts, key) => (counts[key] = (counts[key] ?? 0) + 1)

function inspect(file) {
  const bytes = readFileSync(file)
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const { nodeChanges, blobs, images: assets } = parseFigBuffer(buffer)
  const raw = {},
    records = new Map(),
    types = {},
    fields = new Set(),
    layers = [],
    pages = []
  for (const node of nodeChanges) {
    records.set(guid(node.guid), node)
    for (const key of Object.keys(node)) increment(raw, key)
  }
  preferParameterBindings(nodeChanges)
  const { graph } = materializeDocument(nodeChanges, blobs, { images: new Map(assets) })
  const paths = new Map()
  function visit(node, path, insideSections) {
    paths.set(node.id, path)
    const page = node.type === 'CANVAS'
    if (page) {
      const record = records.get(node.id)
      const start = record?.prototypeStartNodeID
      pages.push({
        device: record?.prototypeDevice?.presetIdentifier ?? record?.prototypeDevice?.type ?? null,
        start: start ? (records.has(guid(start)) ? 'present' : 'unresolved') : 'absent',
        frameCandidates: 0,
      })
    } else if (insideSections && node.type === 'FRAME') pages.at(-1).frameCandidates++
    layers.push({ node, path })
    increment(types, node.type)
    for (const key of Object.keys(node)) fields.add(key)
    graph
      .getChildren(node.id)
      .forEach((child, i) =>
        visit(child, path + '.' + (i + 1), page || (insideSections && node.type === 'SECTION')),
      )
  }
  graph
    .getPages()
    .filter((n) => !n.internalOnly)
    .forEach((n, i) => visit(n, String(i + 1), false))
  const images = new Map([...graph.images].map(([id, bytes]) => [id, hash(bytes)]))
  // A saved literal can disagree with a live binding. Report both without
  // treating the resolved scene as proof of what Figma displayed.
  const polygonRadii = { count: 0, examples: [] }
  for (const { node, path } of layers) {
    if (node.type !== 'POLYGON') continue
    const saved = records.get(node.id)?.cornerRadius
    if (!Number.isFinite(saved) || Math.abs(saved - node.cornerRadius) <= 0.001) continue
    polygonRadii.count++
    if (polygonRadii.examples.length < 5)
      polygonRadii.examples.push({ path, saved, resolved: node.cornerRadius })
  }
  const referenced = new Set(),
    settings = {}
  for (const { node } of layers) {
    for (const paint of [...node.fills, ...node.strokes])
      if (paint.imageHash) referenced.add(paint.imageHash)
    for (const setting of node.exportSettings ?? []) increment(settings, setting.format)
  }
  const variables = nodeChanges.filter((n) => n.type === 'VARIABLE')
  return {
    summary: {
      sha256: hash(bytes),
      pages,
      polygonRadii,
      types,
      raw,
      sceneFields: [...fields].sort(),
      images: images.size,
      referenced: referenced.size,
      missing: [...referenced].filter((id) => !images.has(id)).length,
      settings,
      hiddenFills: layers.reduce(
        (total, { node }) => total + node.fills.filter((f) => f.visible === false).length,
        0,
      ),
      perSideStrokes: layers.filter(({ node }) => node.independentStrokeWeights).length,
      underline: layers.filter(({ node }) => node.type === 'TEXT' && node.textDecoration === 'UNDERLINE')
        .length,
      dashed: layers.filter(({ node }) => node.dashPattern?.length).length,
      scaledInstances: layers.filter(
        ({ node }) => node.type === 'INSTANCE' && Math.abs(node.componentScale - 1) > 0.001,
      ).length,
      hyperlinkRuns: layers.reduce((sum, { node }) => sum + links(node).length, 0),
      activeVariables: variables.filter((n) => !n.isSoftDeleted).length,
      activeCodeSyntax: variables.filter((n) => !n.isSoftDeleted && n.codeSyntax?.entries?.length)
        .length,
      variables: graph.variables.size,
      collections: graph.variableCollections.size,
      colorSpace: graph.documentColorSpace,
    },
    layers,
    paths,
    images,
  }
}

const generated = new Set(['id', 'parentId', 'childIds'])
function normalized(value, refs, key) {
  if (key === 'componentId' && value) return refs.paths.get(value) ?? value
  if (key === 'imageHash' && value) return refs.images.get(value) ?? value
  if (ArrayBuffer.isView(value)) return hash(value)
  if (Array.isArray(value)) return value.map((v) => normalized(v, refs))
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, normalized(value[k], refs, k)]),
    )
  return value
}
function imageRefs(node, stage) {
  return [...node.fills, ...node.strokes]
    .filter((f) => f.imageHash)
    .map((f) => stage.images.get(f.imageHash) ?? f.imageHash)
}
function links(node) {
  return (node.styleRuns ?? [])
    .filter((r) => r.style?.hyperlink)
    .map((r) => [r.start, r.length, r.style.hyperlink.type, r.style.hyperlink.value])
}
function compare(a, b) {
  const fields = {},
    conversions = {},
    byPath = new Map(b.layers.map((row) => [row.path, row.node]))
  const added = b.layers.length - a.layers.filter((row) => byPath.has(row.path)).length
  const unmatched = a.layers.filter(({ node, path }) => node.name !== byPath.get(path)?.name)
  if (added || unmatched.length)
    return {
      status: 'unmatched',
      added,
      differentOrMissing: unmatched.length,
      examples: unmatched.slice(0, 5).map((r) => r.path),
    }
  let geometry = 0
  const checks = {},
    vectors = {}
  for (const { node: left, path } of a.layers) {
    const right = byPath.get(path)
    if (left.type !== right.type) increment(conversions, left.type + ' → ' + right.type)
    if (['x', 'y', 'width', 'height'].some((k) => Math.abs(left[k] - right[k]) > 0.001)) geometry++
    for (const [key, changed] of Object.entries({
      hiddenFillCount:
        left.fills.filter((f) => f.visible === false).length !==
        right.fills.filter((f) => f.visible === false).length,
      visibleFillCount:
        left.fills.filter((f) => f.visible !== false).length !==
        right.fills.filter((f) => f.visible !== false).length,
      visibleStrokeAlignment:
        left.strokes.some((f) => f.visible !== false) && left.strokeAlign !== right.strokeAlign,
      instanceScale:
        left.type === 'INSTANCE' && Math.abs(left.componentScale - right.componentScale) > 0.001,
      lineHeightValue:
        left.type === 'TEXT' && Math.abs(left.lineHeight?.value - right.lineHeight?.value) > 0.001,
      letterSpacingValue:
        left.type === 'TEXT' && Math.abs(left.letterSpacing?.value - right.letterSpacing?.value) > 0.001,
      imageContent: JSON.stringify(imageRefs(left, a)) !== JSON.stringify(imageRefs(right, b)),
      linkRanges: JSON.stringify(links(left)) !== JSON.stringify(links(right)),
    }))
      if (changed) increment(checks, key)
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (generated.has(key)) continue
      if (Object.is(left[key], right[key]) && key !== 'componentId') continue
      if (
        JSON.stringify(normalized(left[key], a, key)) === JSON.stringify(normalized(right[key], b, key))
      )
        continue
      if (key === 'vectorNetwork') {
        const counts = (vectors[left.type] ??= {})
        if (!left[key] || !right[key]) increment(counts, left[key] ? 'removed' : 'added')
        else {
          // Compare commands separately from how Figma groups subpaths.
          const a = vectorNetworkToSVGPaths(left[key], 3)
          const b = vectorNetworkToSVGPaths(right[key], 3)
          if (a.join('') !== b.join('')) increment(counts, 'changedPath')
          else if (JSON.stringify(a) !== JSON.stringify(b)) increment(counts, 'regrouped')
          else increment(counts, 'samePath')
        }
      }
      const diff = (fields[key] ??= { count: 0, examples: [] })
      diff.count++
      if (diff.examples.length < 5) diff.examples.push(path)
    }
  }
  const hashes = new Set(b.images.values())
  return {
    status: 'compared',
    geometry,
    checks,
    vectors,
    conversions,
    missingImageBytes: [...a.images.values()].filter((v) => !hashes.has(v)).length,
    fields,
  }
}

const [original, baseline, output, saved] = files.map(inspect)
const stages = { original, baseline, output, saved }
const comparisons = {
  figmaOnly: compare(original, baseline),
  forma: compare(original, output),
  reopen: compare(output, saved),
  result: compare(baseline, saved),
}
console.log(
  JSON.stringify(
    { stages: Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, v.summary])), comparisons },
    null,
    2,
  ),
)
if (Object.values(comparisons).some((c) => c.status !== 'compared')) process.exitCode = 2
