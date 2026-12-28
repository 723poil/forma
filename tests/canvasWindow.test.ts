import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canvasIndex, renderWindow } from '../src/canvasWindow.ts'
import { make } from '../src/model.ts'
import { draw } from '../src/render.ts'

const area = { x: 0, y: 0, w: 100, h: 100 }
test('F12 화면 주변을 재사용하고 확대 후에는 범위를 줄인다', () => {
  const a = renderWindow({ x: 0, y: 0, z: 1 }, 800, 600)
  assert.equal(renderWindow({ x: -300, y: 100, z: 1 }, 800, 600, a), a)
  assert.notEqual(renderWindow({ x: -400, y: 0, z: 1 }, 800, 600, a), a)
  assert.notEqual(renderWindow({ x: 0, y: 0, z: 2 }, 800, 600, a), a)
  assert.notEqual(renderWindow({ x: 0, y: 0, z: 1 }, 1400, 600, a), a)
})
test('F12 중첩된 형제의 순서, 원본과 미리보기 사본을 구분한다', () => {
  const visible = canvasIndex()
  const children = Array.from({ length: 2000 }, (_, i) =>
    make('rect', { id: 'r' + i, x: i * 50, w: 40 }),
  )
  const root = make('frame', { children, w: 100000 })
  const original = draw(root)
  const layers = [root]
  const [first] = visible(layers, area)
  assert.deepEqual(first.children, children.slice(0, 3))
  assert.equal(visible(layers, area)[0], first)
  assert.deepEqual(visible(layers, { ...area, x: 99950 })[0].children, children.slice(-1))
  const moved = { ...root, children: [{ ...children[0], x: 800 }, ...children.slice(1)] }
  assert.deepEqual(visible([moved], area)[0].children, children.slice(1, 3))
  assert.equal(draw(root), original)
})
test('F12 회전과 반전, 그룹 밖 자식, 텍스트와 그림자가 보이는 범위', () => {
  const visible = canvasIndex()
  const rect = make('rect', { x: -500, w: 10 })
  const group = make('group', { x: 520, children: [rect] })
  const turned = make('frame', {
    rotation: 90,
    flipX: true,
    pivotX: 0,
    pivotY: 0,
    x: 100,
    y: 100,
    w: 900,
    h: 900,
    children: [make('rect', { w: 10, h: 10 }), make('rect', { x: 600 })],
  })
  const text = make('text', { x: -1000, text: '가'.repeat(100) })
  const shadow = make('rect', {
    x: 500,
    effects: [{ type: 'shadow', x: -460, y: 0, blur: 10, color: '#000000' }],
  })
  const path = make('path', {
    x: 1000,
    w: 100,
    h: 100,
    vector: { d: 'M-980 0 L-950 40', w: 100, h: 100, rule: 'nonzero', join: 'round', cap: 'round' },
  })
  const word = make('text', { x: 900, textWrap: 'word' })
  const output = visible([group, turned, text, shadow, path, word], area)
  assert.deepEqual(
    output.map((l) => l.id),
    [group, turned, text, shadow, path].map((l) => l.id),
  )
  assert.deepEqual(output[1].children, turned.children!.slice(0, 1))
})
test('F12 마스크와 필터 입력은 하나의 SVG로 유지한다', () => {
  const mask = make('ellipse', { id: 'mask' })
  const children = [mask, make('rect', { x: 5000 })]
  const layers = [
    make('group', { maskId: 'mask', children }),
    make('frame', { children, effects: [{ type: 'blur', blur: 2 }] }),
  ]
  const output = canvasIndex()(layers, area)
  assert.equal(output[0], layers[0])
  assert.equal(output[1], layers[1])
})
