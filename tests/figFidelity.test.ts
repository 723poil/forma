import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SceneGraph } from '@open-pencil/scene-graph'
import { make, prepare, type Layer } from '../src/model.ts'
import { readFig, writeFig } from '../src/figFile.ts'
import { drawLayers, draw } from '../src/render.ts'
import { serialize, parseDocument } from '../src/format.ts'
import { portion } from '../src/figmaScope.ts'

const src = 'data:image/png;base64,' + readFileSync('examples/knot.png').toString('base64')
const docOf = (...children: Layer[]) => ({
  version: 1 as const,
  name: '원본',
  pages: [{ id: 'p', name: '화면', children }],
})
test('프레임 배경과 같은 원본의 자르기, 불투명도를 저장하고 SVG로 표시한다', async () => {
  const image = make('image', {
    src,
    w: 100,
    h: 50,
    imageMatrix: [0.5, 0, 0.25, 0, 0.5, 0],
    imageOpacity: 0.6,
  })
  const frame = make('frame', {
    src,
    imageMatrix: [1, 0, 0, 0, 1, 0],
    fill: 'none',
    children: [image],
    clipContent: false,
  })
  const data = await writeFig(docOf(frame))
  const doc = await readFig(data.slice().buffer, '화면.fig')
  const copy = parseDocument(Buffer.from(serialize(portion(doc, doc.pages))))
  const [root] = copy.pages[0].children,
    child = root.children![0]
  assert.ok(root.src?.startsWith('asset:'))
  assert.equal(child.src, root.src)
  assert.deepEqual(child.imageMatrix, image.imageMatrix)
  assert.ok(Math.abs(child.imageOpacity! - 0.6) < 1e-5)
  assert.equal(root.clipContent, false)
  const svg = drawLayers([root], copy.images)
  assert.match(svg, /matrix\(200 0 0 100 -50 0\)/)
  assert.equal(svg.match(/<use /g)?.length, 2)
  assert.equal(svg.match(/data:image/g)?.length, 1)
})
test('자르기 행렬과 표시 경로의 잘못된 값을 거부한다', () => {
  for (const imageMatrix of [
    [0, 0, 0, 0, 0, 0],
    [1, 0, 0, 0, NaN, 0],
    [1, 0],
  ])
    assert.throws(() => prepare(docOf(make('image', { src, imageMatrix } as Partial<Layer>))))
  assert.throws(() => prepare(docOf(make('frame', { src: 'file:///secret' }))))
})
test('마스크 뒤의 레이어만 자르고 안쪽 그림자와 세로 정렬을 유지한다', () => {
  const bg = make('rect', { fill: '#ABABAB' })
  const mask = make('ellipse', { maskStart: true })
  const text = make('text', {
    text: 'A',
    h: 100,
    fontSize: 20,
    leading: 1,
    verticalAlign: 'center',
    effects: [{ type: 'shadow', inner: true, x: 0, y: 1, blur: 2, color: '#000000' }],
  })
  const f = make('frame', { children: [bg, mask, text], clipContent: false })
  prepare(docOf(f))
  const svg = draw(f)
  assert.ok(svg.indexOf('#ABABAB') < svg.indexOf('<g mask='))
  assert.match(svg, /mask-type="alpha"/)
  assert.match(svg, /operator="out"/)
  assert.match(svg, /translate\(0 40\)/)
})

test('자동 배치, 겹침, 컴포넌트 원본과 인스턴스가 가져온 뒤에도 편집된다', async () => {
  const g = new SceneGraph(),
    p = g.getPages()[0].id
  const source = g.createNode('COMPONENT', p, {
    name: '원본',
    width: 120,
    height: 30,
    layoutMode: 'HORIZONTAL',
    itemSpacing: -4,
  })
  g.createNode('RECTANGLE', source.id, { width: 20, height: 20 })
  g.createNode('RECTANGLE', source.id, { x: 17, width: 20, height: 20 })
  const instance = g.createNode('INSTANCE', p, { name: '인스턴스', componentId: source.id })
  const { fromFigGraph } = await import('../src/figFile.ts')
  const result = fromFigGraph(g, 'sample.fig')
  const doc = portion(result, result.pages)
  const [master, copy] = doc.pages[0].children
  assert.equal(master.layout, 'horizontal')
  assert.equal(master.children![1].x, 17)
  assert.equal(master.stackOverlap, 4)
  assert.ok(copy.component)
  assert.equal(doc.library?.sources?.[copy.component], master.id)
  delete master.stackOverlap
  master.gap = 10
  master.radius = 6
  prepare(doc)
  assert.equal(master.children![1].x, 30)
  assert.equal(copy.radius, 6)
  assert.ok(instance)
})

test('글꼴이 없어도 저장된 글자 윤곽을 표시하고 문구 편집 시 지운다', async () => {
  const g = new SceneGraph()
  const blob = new Uint8Array(28)
  const view = new DataView(blob.buffer)
  for (const [i, x, y] of [
    [0, 0, 0],
    [9, 1, 0],
    [18, 0, 1],
  ]) {
    blob[i] = i === 0 ? 1 : 2
    view.setFloat32(i + 1, x, true)
    view.setFloat32(i + 5, y, true)
  }
  g.createNode('TEXT', g.getPages()[0].id, {
    name: '가'.repeat(250),
    fontFamily: 'Sample KR',
    text: 'A',
    fontSize: 12,
    derivedTextGlyphs: [
      { commandsBlob: blob, x: 1, y: 14, fontSize: 12, firstCharacter: 0, rotation: 0, advance: 10 },
    ],
  })
  const { fromFigGraph } = await import('../src/figFile.ts')
  const doc = fromFigGraph(g, 'test.fig')
  const [t] = doc.pages[0].children
  assert.equal(t.font, 'local:Sample KR')
  assert.equal(t.name.length, 250)
  assert.match(draw(t), /M1 14L13 14L1 2Z/)
  t.text = '새 문구'
  prepare(doc)
  assert.match(draw(t), /새 문구/)
  assert.ok(!t.figText)
})

test('합집합은 경계 상자 대신 두 피연산자의 모양을 표시한다', async () => {
  const g = new SceneGraph()
  const root = g.createNode('BOOLEAN_OPERATION', g.getPages()[0].id, { booleanOperation: 'UNION' })
  g.createNode('RECTANGLE', root.id, { width: 8, height: 30 })
  g.createNode('RECTANGLE', root.id, { width: 30, height: 8 })
  const { fromFigGraph } = await import('../src/figFile.ts')
  const doc = fromFigGraph(g, 'test.fig')
  const [u] = doc.pages[0].children
  assert.equal(u.children?.length, 2)
  assert.match(draw(u), /clip-path="url\(#union-/)
})

test('등록한 Light 글꼴과 패밀리 뒤에 붙은 OTF를 맞추고 구간 크기와 링크를 유지한다', async () => {
  const g = new SceneGraph()
  g.createNode('TEXT', g.getPages()[0].id, {
    fontFamily: 'SampleOTF',
    fontStyle: 'Light',
    text: 'abc',
    styleRuns: [
      {
        start: 0,
        length: 1,
        style: { fontSize: 32, hyperlink: { type: 'URL', value: 'https://example.org/' } },
      },
    ],
  })
  const { fromFigGraph } = await import('../src/figFile.ts')
  const doc = fromFigGraph(
    g,
    'test.fig',
    new Map([
      [
        'local:Sample Light',
        { name: 'local:Sample Light', family: 'Sample', style: 'Light', weight: 300 },
      ],
    ]),
  )
  const [t] = doc.pages[0].children
  assert.equal(t.font, 'local:Sample Light')
  assert.equal(t.textStyles?.[0].hyperlink, 'https://example.org/')
  assert.match(draw(t), /font-size="32"/)
  assert.doesNotMatch(draw(t), /example.org/)
})
