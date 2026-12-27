import assert from 'node:assert/strict'
import test from 'node:test'
import { bounds, entries, make, type Page } from '../src/model.ts'
import { frameView, selectionView, restoreView, pageKey } from '../src/navigation.ts'

const page: Page = {
  id: 'p',
  name: '카드',
  children: [
    make('frame', {
      id: 'frame',
      x: 500,
      y: 250,
      w: 1000,
      h: 900,
      children: [
        make('rect', { id: 'a', x: 30, y: 50, w: 40, h: 20 }),
        make('rect', { id: 'b', x: 110, y: 50, w: 40, h: 20 }),
        make('rect', { id: 'gone', hidden: true }),
      ],
    }),
  ],
}
const [, a, b, hidden] = entries(page)
test('F08 · 선택의 절대 경계와 배율 제한, 빈 선택과 숨김', () => {
  assert.deepEqual(selectionView([a, b], 694, 600), { x: 347 - 590 * 5, y: 300 - 18 - 310 * 5, z: 5 })
  assert.equal(selectionView([a], 694, 600)?.z, 6)
  assert.equal(selectionView([], 694, 600), undefined)
  assert.equal(selectionView([hidden], 694, 600), undefined)
  assert.equal(frameView(bounds(page.children), 2400, 1400).z, 1)
})
test('F08 · 브라우저별 화면 복원, 창 크기 차이만큼 중심 이동, 잘못된 설정 무시', () => {
  const saved = { id: 'b', w: 500, h: 400, view: { x: -32, y: 41, z: 2 } }
  assert.deepEqual(restoreView(page, saved, 600, 500), { id: 'b', view: { x: 18, y: 91, z: 2 } })
  const initial = { id: 'frame', view: frameView(bounds(page.children), 600, 500) }
  for (const state of [
    null,
    {},
    { ...saved, id: 'deleted' },
    { ...saved, w: -10 },
    { ...saved, view: { ...saved.view, z: 0 } },
    { ...saved, view: { ...saved.view, x: Infinity } },
  ]) {
    assert.deepEqual(restoreView(page, state, 600, 500), initial)
  }
  assert.equal(restoreView(page, { ...saved, id: '' }, 600, 500).id, '')
  assert.notEqual(
    pageKey({ project: 'workspace', filename: 'a' }, 'p'),
    pageKey({ project: 'forma', filename: 'a' }, 'p'),
  )
  assert.notEqual(
    pageKey({ project: 'copy', copy: '1', filename: 'a' }, 'p'),
    pageKey({ project: 'copy', copy: '2', filename: 'a' }, 'p'),
  )
})
