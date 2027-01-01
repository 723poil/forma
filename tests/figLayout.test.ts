import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFigBuffer } from '@open-pencil/fig'
import { SceneGraph } from '@open-pencil/scene-graph'
import { fromFigGraph, readFig, writeFig } from '../src/figFile.ts'
import { serialize, parseDocument } from '../src/format.ts'
import { prepare, type Doc } from '../src/model.ts'

function sample() {
  const graph = new SceneGraph()
  const f = graph.createNode('FRAME', graph.getPages()[0].id, {
    name: '행',
    layoutMode: 'HORIZONTAL',
    primaryAxisAlign: 'SPACE_BETWEEN',
    strokesIncludedInLayout: true,
    shrinksPastPadding: true,
  })
  f.source.fig.layout = { stackMode: 'HORIZONTAL', stackPrimaryAlignItems: 'SPACE_EVENLY' }
  graph.createNode('TEXT', f.id, { name: '제목', text: '제목', textAutoResize: 'WIDTH_AND_HEIGHT' })
  graph.createNode('TEXT', f.id, {
    name: '안내',
    text: '첫줄\n둘째줄',
    textAutoResize: 'HEIGHT',
    horizontalConstraint: 'CENTER',
    layoutGrow: 1,
    textParagraphs: [
      { listType: 'UNORDERED', indentation: 1 },
      { listType: 'ORDERED', indentation: 1 },
    ],
  })
  graph.createNode('TEXT', f.id, { name: '고정', text: '고정', textAutoResize: 'NONE' })
  return parseDocument(Buffer.from(serialize(fromFigGraph(graph, '배치.fig'))))
}
async function output(doc: Doc) {
  const data = Uint8Array.from(await writeFig(doc)).buffer
  const nodes = parseFigBuffer(data).nodeChanges
  return { data, node: (name: string) => nodes.find((n) => n.name === name)! }
}

test('F41 자동 크기, 선 포함, 이전 패딩 규칙과 주축 정렬을 두 번 왕복한다', async () => {
  let doc = sample()
  for (let i = 0; i < 2; i++) {
    const { node, data } = await output(doc)
    assert.equal(node('제목').textAutoResize, 'WIDTH_AND_HEIGHT')
    assert.equal(node('안내').textAutoResize, 'HEIGHT')
    assert.equal(node('안내').stackChildPrimaryGrow, 1)
    assert.equal(node('안내').horizontalConstraint, 'CENTER')
    assert.deepEqual(
      node('안내').textData?.lines?.map((l) => l.lineType),
      ['UNORDERED_LIST', 'ORDERED_LIST'],
    )
    assert.equal(node('고정').textAutoResize ?? 'NONE', 'NONE')
    assert.equal(node('행').bordersTakeSpace, true)
    assert.equal(node('행').stackLayoutVersion ?? 0, 0)
    assert.equal(node('행').stackPrimaryAlignItems, 'SPACE_EVENLY')
    doc = await readFig(data, '다시.fig')
  }
})
test('F41 명시한 정렬과 고정 크기가 원본보다 우선하고 잘못된 설정을 거부한다', async () => {
  const doc = sample(),
    f = doc.pages[0].children[0]
  f.justify = 'end'
  f.children![0].widthMode = 'fixed'
  f.children![1].heightMode = 'fixed'
  f.children![2].heightMode = 'hug'
  prepare(doc)
  const { node } = await output(doc)
  assert.equal(node('행').stackPrimaryAlignItems, 'MAX')
  assert.equal(node('제목').textAutoResize, 'HEIGHT')
  assert.equal(node('안내').textAutoResize ?? 'NONE', 'NONE')
  assert.equal(node('고정').textAutoResize, 'HEIGHT')
  for (const figLayout of [
    null,
    { textAutoResize: 'WIDTH' },
    { unknown: true },
    { textParagraphs: [null] },
    { targetAspectRatio: { x: 0, y: 1 } },
  ]) {
    Object.assign(f.children![0], { figLayout })
    assert.throws(() => prepare(doc), /figLayout/)
  }
})

test('F41 자유 배치의 크기 제약, 종횡비와 비활성 배치 설정도 보존한다', async () => {
  const graph = new SceneGraph()
  const panel = graph.createNode('FRAME', graph.getPages()[0].id, { name: '보관' })
  graph.createNode('RECTANGLE', panel.id, {
    name: '그림',
    horizontalConstraint: 'SCALE',
    verticalConstraint: 'MAX',
    targetAspectRatio: { x: 800, y: 200 },
    layoutPositioning: 'ABSOLUTE',
  })
  graph.createNode('FRAME', panel.id, { name: '행', layoutGrow: 1, layoutAlignSelf: 'STRETCH' })
  const doc = fromFigGraph(graph, '보관.fig')
  const { node } = await output(doc)
  assert.equal(node('그림').horizontalConstraint, 'SCALE')
  assert.equal(node('그림').verticalConstraint, 'MAX')
  assert.deepEqual(node('그림').targetAspectRatio?.value, { x: 800, y: 200 })
  assert.equal(node('그림').stackPositioning, 'ABSOLUTE')
  assert.equal(node('행').stackChildPrimaryGrow, 1)
  assert.equal(node('행').stackChildAlignSelf, 'STRETCH')
  const root = doc.pages[0].children[0]
  root.layout = 'vertical'
  const changed = await output(doc)
  assert.notEqual(changed.node('행').stackChildAlignSelf, 'STRETCH')
  assert.notEqual(changed.node('그림').stackPositioning, 'ABSOLUTE')
})

test('F41 자동 줄 높이를 고정 픽셀로 바꾸지 않고 사용자가 바꾼 행간은 적용한다', async () => {
  const graph = new SceneGraph()
  graph.createNode('TEXT', graph.getPages()[0].id, {
    name: '자동',
    text: '모바일',
    fontSize: 22,
    lineHeight: null,
    textAutoResize: 'WIDTH_AND_HEIGHT',
  })
  const doc = fromFigGraph(graph, '줄.fig')
  const initial = await output(doc)
  assert.deepEqual(initial.node('자동').lineHeight, { units: 'PERCENT', value: 100 })
  doc.pages[0].children[0].leading = 1.5
  assert.deepEqual((await output(doc)).node('자동').lineHeight, { units: 'PIXELS', value: 33 })
})

test('F41 문구를 따라가는 레이어 이름과 직접 붙인 이름을 구분한다', async () => {
  const graph = new SceneGraph()
  for (const autoRename of [true, false]) {
    const name = autoRename ? '자동' : '수동'
    graph.createNode('TEXT', graph.getPages()[0].id, { name, text: name, autoRename })
  }
  const { node } = await output(fromFigGraph(graph, '이름.fig'))
  assert.equal(node('자동').autoRename, true)
  assert.equal(node('수동').autoRename, false)
})
