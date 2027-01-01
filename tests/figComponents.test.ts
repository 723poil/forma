import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFigBuffer } from '@open-pencil/fig'
import { SceneGraph } from '@open-pencil/scene-graph'
import { fromFigGraph, readFig, writeFig } from '../src/figFile.ts'
import { portion } from '../src/figmaScope.ts'
import { prepare } from '../src/model.ts'

function fixture() {
  const g = new SceneGraph()
  const p = g.getPages()[0].id
  const page = g.addPage('원본').id
  const set = g.createNode('COMPONENT_SET', page, { name: '배지' })
  const main = g.createNode('COMPONENT', set.id, { name: '상태=기본' })
  g.createNode('COMPONENT', set.id, { name: '상태=선택' })
  g.createNode('TEXT', main.id, { name: '문구', text: '기본' })
  const wrap = g.createNode('COMPONENT', page, { name: '카드' })
  const inner = g.createNode('INSTANCE', wrap.id, { name: '내용', componentId: main.id })
  g.createNode('TEXT', inner.id, { name: '문구', text: '기본' })
  g.createNode('TEXT', wrap.id, { name: '제목', text: '제목' })
  const card = g.createNode('INSTANCE', p, { name: '카드 1', componentId: wrap.id })
  const badge = g.createNode('INSTANCE', card.id, { name: '내용', componentId: main.id })
  g.createNode('TEXT', badge.id, { name: '문구', text: '변경' })
  g.createNode('TEXT', card.id, { name: '제목', text: '제목' })
  return fromFigGraph(g, '중첩.fig')
}

test('F41 뒤 페이지의 세트, 중첩 인스턴스와 문구를 유지하고 메인 변경을 반영한다', async () => {
  const d = fixture()
  const before = structuredClone(d)
  const file = Uint8Array.from(await writeFig(d)).buffer
  assert.deepEqual(d, before)
  const records = parseFigBuffer(file).nodeChanges
  assert.equal(records.filter((n) => n.type === 'SYMBOL').length, 3)
  assert.equal(records.filter((n) => n.type === 'INSTANCE').length, 2)
  assert.equal(records.filter((n) => n.isStateGroup).length, 1)
  const doc = await readFig(file, '중첩.fig')
  const [set, wrap] = doc.pages[1].children
  const card = doc.pages[0].children[0]
  assert.equal(doc.library!.sources![card.component!], wrap.id)
  assert.equal(doc.library!.sources![card.children![0].component!], set.children![0].id)
  assert.equal(card.children![0].children![0].text, '변경')
  assert.equal(wrap.children![0].children![0].text, '기본')
  wrap.opacity = 0.4
  prepare(doc)
  assert.equal(card.opacity, 0.4)
  assert.deepEqual(
    card.children!.map((l) => l.name),
    ['내용', '제목'],
  )
  set.children![0].opacity = 0.75
  prepare(doc)
  assert.equal(card.children![0].opacity, 0.75)
  wrap.radius = 3
  prepare(doc)
  assert.deepEqual(
    card.children!.map((l) => l.name),
    ['내용', '제목'],
  )
  const again = await readFig(Uint8Array.from(await writeFig(doc)).buffer, '재저장.fig')
  assert.equal(again.pages[0].children[0].children![0].children![0].text, '변경')
})

test('F41 선택한 인스턴스만 내보내도 범위 밖 원본과 중첩 참조를 유지한다', async () => {
  const d = fixture()
  const sub = portion(d, [d.pages[0]])
  const bytes = Uint8Array.from(await writeFig(sub)).buffer
  const doc = await readFig(bytes, '부분.fig')
  assert.equal(doc.pages.length, 1)
  const card = doc.pages[0].children[0]
  assert.ok(card.component)
  assert.equal(doc.library!.components[card.component].name, '카드')
  assert.equal(doc.library!.components[card.children![0].component!].name, '상태=기본')
  assert.equal(card.children![0].children![0].text, '변경')
})

test('F41 축소와 폭 변경을 구분해 인스턴스 안의 문구와 배치를 유지한다', async () => {
  const g = new SceneGraph(),
    page = g.getPages()[0].id
  const main = g.createNode('COMPONENT', page, { name: '단추', width: 200, height: 60 })
  g.createNode('TEXT', main.id, {
    name: '내용',
    text: '기본',
    x: 20,
    y: 10,
    width: 160,
    height: 40,
    fontSize: 24,
  })
  for (const [x, y] of [
    [0.5, 0.5],
    [0.75, 1],
  ]) {
    const copy = g.createNode('INSTANCE', page, {
      name: '단추',
      componentId: main.id,
      width: 200 * x,
      height: 60 * y,
    })
    g.createNode('TEXT', copy.id, {
      name: '내용',
      text: '선택',
      x: 20 * x,
      y: 10 * y,
      width: 160 * x,
      height: 40 * y,
      fontSize: 24 * y,
    })
  }
  const d = fromFigGraph(g, '버튼.fig')
  const file = Uint8Array.from(await writeFig(d)).buffer
  const copy = await readFig(file, '버튼.fig')
  const actual = copy.pages[0].children.map((l) => {
    const t = l.children![0]
    return [t.x, t.y, t.w, t.h, t.fontSize, t.text]
  })
  assert.deepEqual(actual, [
    [20, 10, 160, 40, 24, '기본'],
    [10, 5, 80, 20, 12, '선택'],
    [15, 10, 120, 40, 24, '선택'],
  ])
})

test('F41 인스턴스 구조가 어긋나면 잘못된 참조를 쓰지 않고 사본을 보존한다', async () => {
  const d = fixture()
  d.pages[0].children[0].children = []
  const before = structuredClone(d)
  await assert.rejects(writeFig(d), /자식 구성/)
  assert.deepEqual(d, before)
})
