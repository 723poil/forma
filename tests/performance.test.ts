import { test } from 'node:test'
import assert from 'node:assert/strict'
import { make, prepare, type Layer, type Page } from '../src/model.ts'
import { layoutPage } from '../src/layout.ts'
import { editPage, type Operation } from '../src/ops.ts'
import { previewPage } from '../src/previewPage.ts'
import { svg } from '../src/render.ts'

function createPage(children: Layer[]) {
  return prepare({ version: 1, name: '시험', pages: [{ id: 'p', name: '페이지', children }] }).pages[0]
}
function compare(page: Page, op: Operation) {
  const original = structuredClone(page)
  const expected = structuredClone(page)
  editPage(expected, op)
  layoutPage(expected)
  const result = previewPage(page, op)
  assert.deepEqual(result, expected)
  assert.deepEqual(page, original)
  assert.equal(svg(result.children, 'knot.png'), svg(expected.children, 'knot.png'))
  return result
}

test('F12 선택한 도형이 속한 트리만 복제하고 나머지 순서와 참조를 보존한다', () => {
  const page = createPage(
    Array.from({ length: 5000 }, (_, i) => make('rect', { id: 'box' + i, x: i * 2 })),
  )
  const result = compare(page, { op: 'move', ids: ['box11', 'box4999'], dx: 8, dy: 15 })
  result.children.forEach((l, i) => assert.equal(l === page.children[i], i !== 11 && i !== 4999))
})

test('F12 중첩된 자동 배치, 순서 변경과 고정점을 전체 페이지와 똑같이 계산한다', () => {
  const page = createPage([
    make('frame', {
      id: 'root',
      children: [
        make('frame', {
          id: 'row',
          layout: 'horizontal',
          w: 360,
          children: [make('rect', { id: 'a', w: 80 }), make('rect', { id: 'b', widthMode: 'fill' })],
        }),
        make('rect', { id: 'close', pinX: 'end', x: 100 }),
      ],
    }),
    make('rect', { id: 'outside' }),
  ])
  for (const op of [
    { op: 'set', id: 'a', props: { w: 124 } },
    { op: 'move', id: 'a', dx: 350, dy: 0 },
    { op: 'set', id: 'root', props: { w: 500 } },
  ] as Operation[]) {
    const result = compare(page, op)
    assert.equal(result.children[1], page.children[1])
    assert.notEqual(result.children[0], page.children[0])
  }
})

test('F12 이동을 거부할 때 확정본에 일부 변경을 남기지 않는다', () => {
  const page = createPage([make('rect', { id: 'a' }), make('rect', { id: 'b', locked: true })])
  const original = structuredClone(page)
  assert.throws(() => previewPage(page, { op: 'move', ids: ['a', 'b'], dx: 10, dy: 0 }))
  assert.throws(() => previewPage(page, { op: 'set', id: 'missing', props: { h: 45 } }))
  assert.deepEqual(page, original)
})
