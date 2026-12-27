import test from 'node:test'
import assert from 'node:assert/strict'
import { entries, make, absolute, prepare, type Doc, type Layer } from '../src/model.ts'
import { local, point, contains, forExport } from '../src/transform.ts'
import { exportBounds } from '../src/paint.ts'
import { apply } from '../src/ops.ts'
import { inside } from '../src/selection.ts'
import { draw } from '../src/render.ts'

const card = () => make('rect', { id: 'card', x: 20, y: 50, w: 100, h: 40, rotation: 90 })
const documentWith = (...children: Layer[]): Doc =>
  prepare({ version: 1, name: '변환', pages: [{ id: 'p', name: '시안', children }] })
test('F19 중심과 피벗, 배치 크기와 출력 경계', () => {
  const l = card()
  const doc = documentWith(l)
  const box = { x: 50, y: 20, w: 40, h: 100 }
  assert.deepEqual(absolute(entries(doc.pages[0])[0]), box)
  assert.deepEqual(exportBounds([l]), box)
  assert.deepEqual(point(local(l), 50, 20), { x: 70, y: 70 })
  assert.deepEqual([l.w, l.h], [100, 40])
  assert.deepEqual(exportBounds([{ ...l, pivotX: 0, pivotY: 0 }]), { x: -20, y: 50, w: 40, h: 100 })
  assert.deepEqual(exportBounds([{ ...l, stroke: '#000000', strokeWidth: 4 }], 'effects'), {
    x: 48,
    y: 18,
    w: 44,
    h: 104,
  })
  assert.match(draw(l), /matrix\(0 1 -1 0 90 20\)/)
})
test('F19 반전한 부모의 자식 선택, 내보내기, 이동과 그룹 해제', () => {
  const group = make('group', {
    id: 'g',
    x: 30,
    y: 70,
    w: 200,
    h: 200,
    rotation: 27,
    flipY: true,
    children: [card()],
  })
  const doc = documentWith(group)
  const all = entries(doc.pages[0])
  const e = all[1],
    box = absolute(e)
  const center = point(e.world, 50, 20)
  assert(contains(e, center.x, center.y))
  assert(!contains(e, box.x, box.y))
  assert.deepEqual(inside(all, group, box), ['card'])
  assert.deepEqual(inside(all, group, { ...box, w: box.w - 1 }), [])
  const layers = [
    forExport(e),
    ...[
      { op: 'ungroup', id: 'g' },
      { op: 'reparent', id: 'card', parent: 'p', index: 0 },
    ].map((op) => apply(doc, [op]).doc.pages[0].children.find((l) => l.id === 'card')!),
  ]
  for (const layer of layers)
    for (const [x, y] of [
      [0, 0],
      [100, 0],
      [0, 40],
    ]) {
      const a = point(local(layer), x, y),
        b = point(e.world, x, y)
      assert(Math.hypot(a.x - b.x, a.y - b.y) < 1e-8)
    }
})
test('F19 잘못된 변환은 앞선 변경과 함께 거부한다', () => {
  const doc = documentWith(card())
  for (const props of [{ pivotX: -1 }, { pivotY: 101 }, { rotation: Infinity }, { rotation: NaN }]) {
    assert.throws(() =>
      apply(doc, [
        { op: 'set', id: 'card', props: { flipX: true } },
        { op: 'set', id: 'card', props },
      ]),
    )
    assert.equal(doc.pages[0].children[0].flipX, undefined)
  }
})
