import test from 'node:test'
import assert from 'node:assert/strict'
import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { parseFigBuffer } from '@open-pencil/fig'
import { SceneGraph } from '@open-pencil/scene-graph'
import { fromFigGraph, readFig, writeFig } from '../src/figFile.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { make, prepare, type Doc } from '../src/model.ts'

const overridesOf = (n: NodeChange) =>
  (n.symbolData as { symbolOverrides?: NodeChange[] }).symbolOverrides ?? []
async function roundtrip(d: Doc) {
  const before = structuredClone(d)
  const bytes = Uint8Array.from(await writeFig(d)).buffer
  assert.deepEqual(d, before)
  return {
    nodes: parseFigBuffer(bytes).nodeChanges,
    doc: parseDocument(Buffer.from(serialize(await readFig(bytes, '편집.fig')))),
  }
}

function fixture() {
  const g = new SceneGraph()
  const page = g.getPages()[0].id
  const set = g.createCollection('Metrics')
  const tracking = g.createVariable('Tracking', 'FLOAT', set.id, 0.5)
  const height = g.createVariable('Leading', 'FLOAT', set.id, 24)
  const radius = g.createVariable('Radius', 'FLOAT', set.id, 3)
  const blur = g.createVariable('Shadow', 'FLOAT', set.id, 4)
  const shadow = {
    type: 'DROP_SHADOW' as const,
    color: { r: 0, g: 0, b: 0, a: 1 },
    offset: { x: 0, y: 4 },
    radius: 4,
    spread: 0,
    visible: true,
  }
  const style = g.createNode('RECTANGLE', page, {
    name: 'Depth',
    sharedStyleType: 'EFFECT',
    effects: [shadow],
    boundVariables: { 'effects/0/radius': blur.id, 'effects/0/offsetY': blur.id },
  })
  const main = g.createNode('COMPONENT', page, { name: 'Base', width: 200, height: 100 })
  for (const factor of [0, 1, Math.fround(0.65), Math.fround(0.6)]) {
    const s = factor || 1
    const parent = !factor
      ? main
      : g.createNode('INSTANCE', page, {
          name: 'Copy',
          componentId: main.id,
          componentScale: s,
          width: 200 * s,
          height: 100 * s,
        })
    g.createNode('TEXT', parent.id, {
      name: 'Label',
      text: 'Example',
      width: 180 * s,
      height: 40 * s,
      fontSize: Math.fround(32 * s),
      letterSpacing: { unit: 'PIXELS', value: Math.fround(0.5 * s) },
      lineHeight: { unit: 'PIXELS', value: Math.fround(24 * s) },
      boundVariables: { letterSpacing: tracking.id, lineHeight: height.id },
      variableBindingScales: { letterSpacing: s, lineHeight: s },
    })
    g.createNode('RECTANGLE', parent.id, {
      name: 'Shape',
      width: 40 * s,
      height: 40 * s,
      cornerRadius: 3 * s,
      effectStyleId: style.id,
      effects: [{ ...shadow, radius: 4 * s, offset: { x: 0, y: 4 * s } }],
      boundVariables: {
        cornerRadius: radius.id,
        'effects/0/radius': blur.id,
        'effects/0/offsetY': blur.id,
      },
      variableBindingScales: { cornerRadius: s },
    })
  }
  const d = fromFigGraph(g, 'test.fig')
  const label = d.pages[0].children.at(-1)!.children![0]
  for (const [i, ref] of Object.values(label.variableRefs!).entries()) {
    d.library!.tokens[ref.token].fig = {
      collection: { name: 'Metrics', light: 'Default' },
      asset: {
        key: (i ? 'b' : 'a').repeat(40),
        version: '4:2',
        sourceLibraryKey: 'lk-' + 'a'.repeat(128),
        publishID: { sessionID: 4, localID: i + 1 },
        userFacingVersion: '4:2',
      },
    }
  }
  return prepare(d)
}

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0001, a + ' != ' + b)
test('F43 축소 문구는 외부 변수와 원본 배율을 한 번만 적용한다', async () => {
  let d = fixture()
  for (let i = 0; i < 2; i++) {
    const { nodes, doc } = await roundtrip(d)
    const copies = doc.pages[0].children.filter((l) => l.component)
    const label = copies[1].children![0]
    near(label.tracking!, 0.325)
    near(label.leading! * label.fontSize!, 15.6)
    near(copies[0].children![0].tracking!, 0.5)
    const source = nodes.find((n) => n.name === 'Label')!
    assert.deepEqual(source.parameterConsumptionMap, source.variableConsumptionMap)
    assert.equal(
      source.variableConsumptionMap!.entries!.filter((e) => e.variableData?.value?.alias?.assetRef)
        .length,
      2,
    )
    for (const n of nodes.filter((n) => n.type === 'INSTANCE'))
      for (const o of overridesOf(n)) {
        assert.equal(o.variableConsumptionMap, undefined)
        assert.equal(o.lineHeight, undefined)
        assert.equal(o.letterSpacing, undefined)
      }
    doc.library!.tokens[label.variableRefs!.letterSpacing.token].value = 1
    const edited = prepare(structuredClone(doc))
    near(edited.pages[0].children.filter((l) => l.component)[1].children![0].tracking!, 0.65)
    doc.library!.tokens[label.variableRefs!.letterSpacing.token].value = 0.5
    d = doc
  }
})

test('F43 외부 참조 사본의 값 변경은 연결된 문구에만 배율대로 전파된다', async () => {
  const source = fixture()
  const labels = (d: Doc) => d.pages[0].children.filter((l) => l.component).map((l) => l.children![0])
  const custom = labels(source)[2]
  delete custom.variableRefs
  custom.tracking = 0.6
  custom.leading = 16.8 / custom.fontSize!
  const { doc } = await roundtrip(prepare(source))
  const refs = labels(doc)[0].variableRefs!
  const tokens = doc.library!.tokens
  const tracking = tokens[refs.letterSpacing.token]
  const height = tokens[refs.lineHeight.token]
  assert.ok(tracking.fig?.asset && height.fig?.asset)
  tracking.value = 3
  height.value = 32
  const edited = await roundtrip(prepare(doc))
  const [full, small, fixed] = labels(edited.doc)
  for (const [i, label] of [full, small].entries()) {
    const scale = i ? 0.65 : 1
    near(label.tracking!, 3 * scale)
    near(label.leading! * label.fontSize!, 32 * scale)
    for (const field of ['letterSpacing', 'lineHeight'] as const) {
      const token = edited.doc.library!.tokens[label.variableRefs![field].token]
      assert.deepEqual(token.fig?.asset, tokens[refs[field].token].fig?.asset)
    }
  }
  near(fixed.tracking!, 0.6)
  near(fixed.leading! * fixed.fontSize!, 16.8)
  assert.equal(fixed.variableRefs?.lineHeight, undefined)
  assert.equal(fixed.variableRefs?.letterSpacing, undefined)
})

test('F43 축소 도형의 저장된 치수는 배율의 단정밀도 오차로 달라지지 않는다', async () => {
  const g = new SceneGraph()
  const page = g.getPages()[0].id
  const base = g.createNode('COMPONENT', page, { width: 200, height: 200 })
  const copy = g.createNode('INSTANCE', page, {
    componentId: base.id,
    componentScale: 0.65,
    width: 130,
    height: 130,
  })
  g.createNode('RECTANGLE', base.id, { width: 180, height: 180 })
  g.createNode('RECTANGLE', copy.id, { width: 117, height: 117 })
  let doc = fromFigGraph(g, 'Size.fig')
  for (let i = 0; i < 2; i++) {
    const result = await roundtrip(doc)
    const layer = result.doc.pages[0].children.find((l) => l.component)!.children![0]
    assert.deepEqual([layer.w, layer.h], [117, 117])
    doc = result.doc
  }
})

test('F43 축소 도형의 반경과 그림자가 왕복할 때 작아지지 않는다', async () => {
  let d = fixture()
  for (let i = 0; i < 2; i++) {
    const { doc } = await roundtrip(d)
    const shape = doc.pages[0].children.at(-1)!.children![1]
    near(shape.radius, 1.8)
    near(shape.effects![0].blur, 1.2)
    assert.equal(shape.effects![0].type, 'shadow')
    near(shape.effects![0].y, 2.4)
    d = doc
  }
  const refs = d.pages[0].children.at(-1)!.children![1].variableRefs!
  d.library!.tokens[refs['effects/0/radius'].token].value = 8
  d.library!.tokens[refs.cornerRadius.token].value = 5
  const { doc } = await roundtrip(prepare(d))
  const copies = doc.pages[0].children.filter((l) => l.component)
  for (const [i, scale] of [1, 0.65, 0.6].entries()) {
    const shape = copies[i].children![1]
    near(shape.radius, 5 * scale)
    near(shape.effects![0].blur, 4 * scale)
    assert.equal(shape.effects![0].type, 'shadow')
    near(shape.effects![0].y, 8 * scale)
  }
})

test('F43 숨긴 채우기를 물려받은 경우와 지운 경우를 구별한다', async () => {
  const g = new SceneGraph(),
    page = g.getPages()[0].id
  const fills = [
    { type: 'SOLID' as const, visible: false, opacity: 1, color: { r: 1, g: 0, b: 0, a: 1 } },
  ]
  const master = g.createNode('COMPONENT', page, { name: 'Main', fills })
  g.createNode('INSTANCE', page, { name: 'Inherit', componentId: master.id, fills })
  g.createNode('INSTANCE', page, { name: 'Empty', componentId: master.id, fills: [] })
  let d = fromFigGraph(g, 'fills.fig')
  for (const visible of [false, true, false]) {
    const main = d.pages[0].children[0]
    main.fills = [{ type: 'solid', color: '#FF0000', opacity: 1, visible }]
    main.fill = visible ? '#FF0000' : 'none'
    const { doc, nodes } = await roundtrip(prepare(d))
    const [base, linked, empty] = doc.pages[0].children
    assert.equal(empty.fill, 'none')
    assert.equal(empty.fills, undefined)
    assert.deepEqual(linked.fills, base.fills)
    assert.equal(linked.fill, base.fill)
    const overrides = overridesOf(nodes.find((n) => n.name === 'Empty')!)
    assert.ok(overrides.some((o) => o.fillPaints?.length === 0))
    d = doc
  }
})

test('F43 직접 입력한 자간은 분리하고 다른 변수와 개별 배율은 유지한다', async () => {
  const d = fixture()
  const label = d.pages[0].children.at(-1)!.children![0]
  const refs = label.variableRefs!
  delete refs.letterSpacing
  label.tracking = 0.9
  const shape = d.pages[0].children.at(-1)!.children![1]
  refs.lineHeight = { token: shape.variableRefs!.cornerRadius.token, scale: 3 }
  const { doc, nodes } = await roundtrip(prepare(d))
  const override = overridesOf(nodes.filter((n) => n.type === 'INSTANCE').at(-1)!).find(
    (o) => o.variableConsumptionMap,
  )!
  assert.deepEqual(override.parameterConsumptionMap, override.variableConsumptionMap)
  const copy = doc.pages[0].children.at(-1)!.children![0]
  near(copy.tracking!, 0.9)
  assert.equal(copy.variableRefs?.letterSpacing, undefined)
  near(copy.leading! * copy.fontSize!, 9)
  doc.library!.tokens[copy.variableRefs!.lineHeight.token].value = 4
  prepare(doc)
  near(copy.leading! * copy.fontSize!, 12)
})

test('F43 벡터의 소수점 아래 셋째 자리와 점 편집을 유지한다', async () => {
  const layer = make('path', {
    w: 100,
    h: 100,
    vector: {
      w: 100,
      h: 100,
      d: 'M0 0L12.34567 0L100 100Z',
      rule: 'nonzero',
      cap: 'butt',
      join: 'miter',
    },
  })
  const { doc } = await roundtrip(
    prepare({ version: 1, name: 'Precision', pages: [{ id: 'p', name: 'Page', children: [layer] }] }),
  )
  const path = doc.pages[0].children[0].vector!
  assert.match(path.d, /12\.3456/)
  path.d = 'M0 0L18.76543 0L100 100Z'
  const out = await roundtrip(doc)
  assert.match(out.doc.pages[0].children[0].vector!.d, /18\.7654/)
})

test('F43 Figma에서 반경 연결을 해제하면 이전 목록의 별칭으로 되돌리지 않는다', async () => {
  const { writeFigArchive } = await import('@open-pencil/fig')
  const { encodeMessage, getSchemaBytes } = await import('@open-pencil/kiwi/fig/codec')
  const { deflateSync } = await import('fflate')
  const g = new SceneGraph()
  const set = g.createCollection('Corners')
  const r = g.createVariable('Radius', 'FLOAT', set.id, 3)
  g.createNode('POLYGON', g.getPages()[0].id, {
    name: 'Polygon',
    cornerRadius: 3,
    pointCount: 5,
    boundVariables: { cornerRadius: r.id },
  })
  const { nodes } = await roundtrip(fromFigGraph(g, 'Corner.fig'))
  const polygon = nodes.find((n) => n.type === 'REGULAR_POLYGON')!
  polygon.cornerRadius = 4
  async function reopen() {
    const bytes = writeFigArchive({
      schemaDeflated: deflateSync(getSchemaBytes()),
      kiwiData: encodeMessage({ type: 'NODE_CHANGES', sessionID: 0, ackID: 0, nodeChanges: nodes }),
      thumbnailPNG: new Uint8Array(),
      metaJSON: '{}',
    })
    return (await readFig(bytes.slice().buffer, 'Corner.fig')).pages[0].children[0]
  }
  polygon.parameterConsumptionMap = { entries: [] }
  const edited = await reopen()
  assert.equal(edited.radius, 4)
  assert.equal(edited.figStyle?.polygon?.radius, 4)
  assert.equal(edited.variableRefs?.cornerRadius, undefined)
  delete polygon.parameterConsumptionMap
  const old = await reopen()
  assert.equal(old.radius, 3)
  assert.ok(old.variableRefs?.cornerRadius)
})
