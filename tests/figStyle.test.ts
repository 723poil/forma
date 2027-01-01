import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFigBuffer } from '@open-pencil/fig'
import { SceneGraph } from '@open-pencil/scene-graph'
import { fromFigGraph, readFig, writeFig } from '../src/figFile.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { prepare, type Doc } from '../src/model.ts'
import { portion } from '../src/figmaScope.ts'
import { changeLibrary } from '../src/library.ts'

function sample() {
  const g = new SceneGraph()
  const page = g.getPages()[0].id
  const set = g.createCollection('Palette')
  const color = g.createVariable('Brand', 'COLOR', set.id, { r: 1, g: 0, b: 0, a: 1 })
  color.codeSyntax = { WEB: 'var(--brand)', iOS: 'Color.brand', ANDROID: 'R.color.brand' }
  const red = { type: 'SOLID' as const, color: { r: 1, g: 0, b: 0, a: 1 }, visible: true, opacity: 1 }
  g.createNode('ROUNDED_RECTANGLE', page, {
    name: '버튼',
    cornerRadius: 9,
    boundVariables: { 'fills/0/color': color.id },
    fills: [{ ...red, visible: false }],
    strokes: [{ ...red, weight: 2, align: 'OUTSIDE', dashPattern: [5, 3] }],
    independentStrokeWeights: true,
    borderTopWeight: 1,
    borderRightWeight: 2,
    borderBottomWeight: 3,
    borderLeftWeight: 0,
    exportSettings: [
      {
        format: 'png',
        scale: 2,
        suffix: '@2x',
        contentsOnly: false,
        useAbsoluteBounds: true,
        colorProfile: 'SRGB',
      },
      { format: 'png', scale: 1, size: { type: 'WIDTH', value: 360 } },
    ],
  })
  g.createNode('POLYGON', page, { name: '도형', pointCount: 6, cornerRadius: 4 })
  g.createNode('TEXT', page, {
    name: '제목',
    text: '새 글자',
    fontSize: 20,
    letterSpacing: { unit: 'PERCENT', value: 5 },
    textDecoration: 'UNDERLINE',
  })
  return parseDocument(Buffer.from(serialize(fromFigGraph(g, '예제.fig'))))
}
async function output(doc: Doc) {
  prepare(doc)
  const data = Uint8Array.from(await writeFig(doc)).buffer
  const records = parseFigBuffer(data).nodeChanges
  return {
    doc: await readFig(data, '사본.fig'),
    node: (name: string) => records.find((n) => n.name === name)!,
    variable: records.find((n) => n.type === 'VARIABLE')!,
  }
}

test('F43 PNG 출력 제약과 플랫폼 코드를 변수 편집 뒤에도 FIG 기본 필드에 쓴다', async () => {
  let doc = sample()
  const id = Object.keys(doc.library!.tokens)[0]
  doc = changeLibrary(doc, [{ op: 'token', id, token: { type: 'color', value: '#112233' } }])
  doc = portion(doc, doc.pages, new Set([doc.pages[0].children[0].id]))
  for (let i = 0; i < 2; i++) {
    const out = await output(doc)
    const settings = out.node('버튼').exportSettings as { constraint: unknown }[]
    assert.equal(settings?.length, 2)
    assert.partialDeepStrictEqual(settings[0], {
      imageType: 'PNG',
      suffix: '@2x',
      contentsOnly: false,
      useAbsoluteBounds: true,
      colorProfile: 'SRGB',
      constraint: { type: 'CONTENT_SCALE', value: 2 },
    })
    assert.deepEqual(settings[1].constraint, { type: 'CONTENT_WIDTH', value: 360 })
    assert.deepEqual(
      Object.fromEntries(out.variable.codeSyntax!.entries!.map((e) => [e.platform, e.value])),
      { WEB: 'var(--brand)', iOS: 'Color.brand', ANDROID: 'R.color.brand' },
    )
    doc = out.doc
    assert.equal(Object.values(doc.library!.tokens)[0].value, '#112233')
    assert.partialDeepStrictEqual(doc.pages[0].children[0].fills?.[0], {
      type: 'solid',
      color: '#112233',
      visible: false,
    })
  }
})
test('F43 숨긴 칠, 네 변 두께, 점선과 반경을 보존하고 칠과 공통 두께 편집을 반영한다', async () => {
  const { node, doc } = await output(sample())
  const n = node('버튼')
  assert.equal(n.fillPaints?.[0].visible, false)
  assert.equal(n.type, 'ROUNDED_RECTANGLE')
  assert.equal(n.strokeAlign, 'OUTSIDE')
  assert.deepEqual(n.dashPattern, [5, 3])
  assert.equal(n.borderStrokeWeightsIndependent, true)
  assert.deepEqual(
    [n.borderTopWeight, n.borderRightWeight, n.borderBottomWeight, n.borderLeftWeight],
    [1, 2, 3, 0],
  )
  const l = doc.pages[0].children[0]
  l.fills![0].visible = true
  l.strokeWidth = 7
  l.dash = [6, 1]
  l.radius = 24
  const edited = (await output(doc)).node('버튼')
  assert.equal(edited.fillPaints![0].visible, true)
  assert.equal(edited.strokeWeight, 7)
  assert.equal(edited.cornerRadius, 24)
  assert.deepEqual(edited.dashPattern, [6, 1])
  assert.ok(!edited.borderStrokeWeightsIndependent)
})
test('F43 다각형은 경로 자체를 편집하면 벡터로 바뀐다', async () => {
  const { node, doc } = await output(sample())
  assert.equal(node('도형').type, 'REGULAR_POLYGON')
  assert.equal(node('도형').count, 6)
  const l = doc.pages[0].children[1]
  l.radius = 7
  assert.equal((await output(doc)).node('도형').cornerRadius, 7)
  l.vector!.d = 'M0 0L50 0L25 30Z'
  assert.equal((await output(doc)).node('도형').type, 'VECTOR')
})
test('F43 전체 밑줄과 퍼센트 자간을 보존하고 구간 서식과 자간 편집을 우선한다', async () => {
  const { node, doc } = await output(sample())
  assert.equal(node('제목').textDecoration, 'UNDERLINE')
  assert.deepEqual(node('제목').letterSpacing, { units: 'PERCENT', value: 5 })
  const l = doc.pages[0].children[2]
  assert.equal(l.textStyles![0].underline, true)
  delete l.textStyles
  l.tracking = 2
  const edited = (await output(doc)).node('제목')
  assert.notEqual(edited.textDecoration, 'UNDERLINE')
  assert.deepEqual(edited.letterSpacing, { units: 'PIXELS', value: 2 })
})

test('F43 원본 배율과 프레임 너비를 구분해 인스턴스별 문구를 보존한다', async () => {
  const g = new SceneGraph()
  const page = g.getPages()[0].id
  const main = g.createNode('COMPONENT', page, { name: '기준', width: 100, height: 40 })
  g.createNode('TEXT', main.id, { name: '본문', text: '원본', fontSize: 20, width: 50, height: 20 })
  const copy = g.createNode('INSTANCE', page, {
    name: '사본',
    width: 80,
    height: 20,
    componentScale: 0.5,
    componentId: main.id,
  })
  g.createNode('TEXT', copy.id, {
    name: '본문',
    text: '개별',
    fontSize: 10,
    width: 25,
    height: 10,
    textDecoration: 'UNDERLINE',
  })
  let doc = fromFigGraph(g, '예제.fig')
  for (let i = 0; i < 2; i++) {
    const out = await output(doc)
    assert.partialDeepStrictEqual(out.node('사본').symbolData, { uniformScaleFactor: 0.5 })
    doc = out.doc
    const t = doc.pages[0].children[1].children![0]
    assert.equal(t.text, '개별')
    assert.equal(t.fontSize, 10)
    assert.equal(t.textStyles?.[0]?.underline, true)
  }
})

test('F43 원본 글꼴 스타일과 가변 축은 글꼴을 바꿀 때 해제한다', async () => {
  const g = new SceneGraph()
  g.createNode('TEXT', g.getPages()[0].id, {
    name: 'Regular',
    text: '글꼴',
    fontFamily: 'Sample',
    fontStyle: 'Book',
    fontWeight: 400,
    fontVariations: [{ axis: 'wght', value: 425 }],
  })
  const { doc, node } = await output(fromFigGraph(g, '글꼴.fig'))
  assert.equal(node('Regular').fontName?.style, 'Book')
  assert.equal(node('Regular').fontVariations?.[0].value, 425)
  doc.pages[0].children[0].font = 'Inter'
  const edited = (await output(doc)).node('Regular')
  assert.equal(edited.fontName?.family, 'Inter')
  assert.notEqual(edited.fontName?.style, 'Book')
  assert.equal(edited.fontVariations, undefined)
})

test('F43 원호와 회전 중심만 가져오고 참조를 확인하지 못한 상태, 플러그인 데이터는 복사하지 않는다', async () => {
  const g = new SceneGraph()
  const arcData = { startingAngle: 0, endingAngle: 2, innerRadius: 0.25 }
  const n = g.createNode('ELLIPSE', g.getPages()[0].id, { name: '원호', arcData })
  const [sessionID, localID] = n.id.split(':').map(Number)
  const rotationOrigin = { x: 0.25, y: 0.75 }
  const source = {
    guid: { sessionID, localID },
    rotationOrigin,
    handoffStatusMap: { entries: [{ guid: { sessionID: 99, localID: 1 } }] },
    pluginData: [{ pluginID: 'test', key: 'private', value: 'private' }],
  }
  const { node, doc } = await output(fromFigGraph(g, '원호.fig', new Map(), new Set(), [source]))
  assert.deepEqual(node('원호').arcData, arcData)
  assert.deepEqual(node('원호').rotationOrigin, rotationOrigin)
  assert.equal(node('원호').handoffStatusMap, undefined)
  assert.ok(!node('원호').pluginData?.some((p) => p.key === 'private'))
  assert.deepEqual((await output(doc)).node('원호').rotationOrigin, rotationOrigin)
})
test('F43 잘못된 내보내기, 코드 표기와 임의 속성은 JSON을 읽을 때 거부한다', () => {
  const doc = sample()
  for (const figStyle of [
    null,
    { guid: {} },
    { exports: [{ format: 'png', scale: Infinity }] },
    { exports: [{ format: 'png', scale: 1, pluginData: [] }] },
    { sides: { width: 1, weights: [1, 2, -1, 4] } },
    { polygon: { count: 500 } },
    { instance: { scale: 0, w: 2, h: 2 } },
    { rotationOrigin: { x: 1, y: 1, extra: 1 } },
  ]) {
    const copy = structuredClone(doc)
    Object.assign(copy.pages[0].children[0], { figStyle })
    assert.throws(() => parseDocument(Buffer.from(JSON.stringify(copy))), /figStyle/)
  }
  for (const codeSyntax of [{ WEB: 1 }, { other: 'bad' }, { ANDROID: 'bad\0string' }]) {
    const copy = structuredClone(doc)
    Object.assign(Object.values(copy.library!.tokens)[0].fig!, { codeSyntax })
    assert.throws(() => parseDocument(Buffer.from(JSON.stringify(copy))))
  }
  assert.doesNotThrow(() => prepare(doc))
})

test('F43 0 길이 둥근 점선과 선의 위치를 보존하고 점선 편집을 우선한다', async () => {
  const g = new SceneGraph()
  g.createNode('LINE', g.getPages()[0].id, {
    name: '점선',
    strokeCap: 'ROUND',
    strokes: [
      {
        type: 'SOLID',
        color: { r: 0, g: 0, b: 0, a: 1 },
        visible: true,
        opacity: 1,
        align: 'INSIDE',
        weight: 2,
        dashPattern: [0, 4],
      },
    ],
  })
  const { node, doc } = await output(fromFigGraph(g, '점선.fig'))
  assert.deepEqual(node('점선').dashPattern, [0, 4])
  assert.equal(node('점선').strokeCap, 'ROUND')
  assert.equal(node('점선').strokeAlign, 'INSIDE')
  doc.pages[0].children[0].dash = [5, 3]
  assert.deepEqual((await output(doc)).node('점선').dashPattern, [5, 3])
})
