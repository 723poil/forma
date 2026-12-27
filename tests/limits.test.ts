import { test } from 'node:test'
import assert from 'node:assert/strict'
import { make, prepare, type Layer, type Doc } from '../src/model.ts'
import { layoutOverflow } from '../src/layout.ts'
import { apply } from '../src/ops.ts'
import { readFileSync } from 'node:fs'
import { studio } from '../examples/studio.ts'

const fill = (props: Partial<Layer> = {}) =>
  make('rect', { widthMode: 'fill', heightMode: 'fill', ...props })
function solve(children: Layer[], props: Partial<Layer> = {}) {
  const row = make('frame', { layout: 'horizontal', w: 300, h: 100, children, ...props })
  const doc: Doc = { version: 1, name: 'limits', pages: [{ id: 'p', name: 'p', children: [row] }] }
  prepare(doc)
  const again = prepare(structuredClone(doc))
  assert.deepEqual(again, doc)
  return row
}

test('F02 · 최소와 최대가 동시에 걸려도 확정 순서에 무관하게 재분배한다', () => {
  for (const [limits, widths] of [
    [
      [{ minW: 120 }, { maxW: 40 }, {}],
      [130, 40, 130],
    ],
    [
      [{ maxW: 90 }, {}, { minW: 180 }],
      [60, 60, 180],
    ],
    [
      [{ maxW: 75 }, { minW: 125 }, {}],
      [75, 125, 100],
    ],
    [
      [{ maxW: 40 }, { maxW: 110 }, {}],
      [40, 110, 150],
    ],
    [
      [{ minW: 200 }, { minW: 80 }, {}],
      [200, 80, 20],
    ],
    [
      [{ minW: 180 }, { minW: 160 }, {}],
      [180, 160, 1],
    ],
  ] as [Partial<Layer>[], number[]][]) {
    const row = solve(limits.map(fill))
    assert.deepEqual(
      row.children!.map((c) => c.w),
      widths,
    )
    const reversed = solve(limits.slice().reverse().map(fill))
    assert.deepEqual(
      reversed.children!.map((c) => c.w),
      widths.slice().reverse(),
    )
  }
})
test('F02 · 세로 채우기, 반대 축 정렬, 남는 공간과 넘침', () => {
  const a = fill({ maxH: 100, maxW: 120 }),
    b = fill({ minH: 180, minW: 340 })
  const row = solve([a, b], {
    layout: 'vertical',
    h: 360,
    w: 360,
    padding: 20,
    gap: 12,
    alignItems: 'end',
  })
  assert.deepEqual([a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h], [220, 20, 120, 100, 20, 132, 340, 208])
  assert.deepEqual(layoutOverflow(row), { x: 20, y: 0 })
  b.minH = 230
  assert.deepEqual(layoutOverflow(solve([a, b], { layout: 'vertical', h: 200 })), { x: 40, y: 31 })
  const pair = [fill({ maxW: 100 }), fill({ maxW: 50 })]
  solve(pair, { justify: 'center' })
  assert.deepEqual(
    pair.map((c) => c.x),
    [75, 175],
  )
  solve(pair, { justify: 'space-between', gap: 12 })
  assert.deepEqual(
    pair.map((c) => c.x),
    [0, 250],
  )
})
test('F02 · 고정과 내용 맞춤, 가로 줄 바꿈은 최소 너비와 최대 부모 너비를 따른다', () => {
  const fixed = make('rect', { w: 300, h: 20, maxW: 140, minH: 40 })
  const a = fill({ minW: 140, minH: 35 })
  const b = fill({ minW: 80, minH: 20, maxW: 220 })
  const row = solve([fixed, a, b], {
    widthMode: 'hug',
    maxW: 300,
    heightMode: 'hug',
    wrap: true,
    gap: 10,
    rowGap: 8,
  })
  assert.deepEqual(
    [row.w, row.h, fixed.w, fixed.h, a.x, a.w, b.y, b.w],
    [300, 68, 140, 40, 150, 150, 48, 220],
  )
  assert.equal(layoutOverflow(row), undefined)
  const hidden = fill({ hidden: true, minW: 500 }),
    abs = fill({ absolute: true, minH: 300 })
  const parent = solve([a, b, hidden, abs], {
    widthMode: 'hug',
    heightMode: 'hug',
    padding: 10,
    gap: 10,
  })
  assert.deepEqual([parent.w, parent.h, a.w, b.w], [250, 55, 140, 80])
  assert.equal(layoutOverflow(parent), undefined)
  const empty = solve([], { widthMode: 'hug', minW: 200, heightMode: 'hug', minH: 80 })
  assert.deepEqual([empty.w, empty.h], [200, 80])
})
test('F02 · 소수점 경계, 크기 범위, 원본 보존', () => {
  const pair = [100.2, 100.4].map((minW) => fill({ minW, heightMode: 'fixed', h: 25 }))
  solve(pair, { w: 200.6, wrap: true })
  assert.deepEqual(
    pair.map((c) => [c.w, c.y]),
    [
      [100.2, 0],
      [100.4, 0],
    ],
  )
  solve(pair, { w: 200.599, wrap: true })
  assert.equal(pair[1].y, 25)
  const items = [fill({ maxW: 50.5 }), fill(), fill(), fill()]
  solve(items)
  assert.deepEqual(
    items.map((c) => c.w),
    [50.5, 83.167, 83.166, 83.167],
  )
  for (const props of [
    { minW: 0 },
    { maxH: 50001 },
    { minH: NaN },
    { maxW: Infinity },
    { maxH: 4, minH: 5 },
    { minW: 11, maxW: 10 },
  ]) {
    assert.throws(() => solve([fill(props)]), /속성/)
  }
  const original = studio()
  const before = structuredClone(original)
  assert.throws(() => apply(original, [{ op: 'set', id: 'title', props: { minW: 250, maxW: 120 } }]))
  assert.deepEqual(original, before)
})
test('F02 + F01 · 열 너비가 약관과 다음 버튼에 전파되고 높이 제한을 해제할 수 있다', () => {
  let { doc } = apply(studio(), JSON.parse(readFileSync('examples/size-limits.json', 'utf8')))
  for (const [maxW, minW, w, h] of [
    [100, null, 208, 24],
    [null, null, 154, 48],
    [null, 220, 88, 72],
  ] as const) {
    doc = apply(doc, [{ op: 'set', id: 'category', props: { minW, maxW } }]).doc
    const card = doc.pages.at(-1)!.children[1]
    const [row, btn] = card.children!
    const t = row.children![1]
    assert.deepEqual([t.w, t.h, row.h, btn.y, card.h], [w, h, h + 40, h + 52, h + 100])
  }
  for (const [maxH, h] of [
    [24, 24],
    [null, 72],
  ] as const) {
    doc = apply(doc, [{ op: 'set', id: 'terms', props: { maxH } }]).doc
    assert.equal(doc.pages.at(-1)!.children[1].children![0].children![1].h, h)
  }
})
