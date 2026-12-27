import assert from 'node:assert/strict'
import test from 'node:test'
import { arrange, distances, measure, snapMove, targets, type Targets } from '../src/guides.ts'
import { apply } from '../src/ops.ts'
import { entries, make, prepare, type Doc } from '../src/model.ts'
const box = { x: 0, y: 0, w: 80, h: 48 }
const input: Targets = { box, peers: [{ ...box, x: 300, y: 100 }] }

test('F07 · 화면 6px을 반올림 전 판정하며 보정은 움직인 축에만 적용한다', () => {
  for (const z of [0.5, 1, 2, 6]) {
    for (const sign of [-1, 1]) {
      const edge = snapMove(input, 220 + (sign * 6) / z, 0, z, [], false)
      assert.equal(edge.dx, 220)
      assert.equal(edge.marks[0].at, 300)
      assert.equal(edge.dy, 0)
      const outside = snapMove(input, 220 + (sign * 6.01) / z, 0, z, [], false)
      assert.equal(outside.marks.length, 0)
    }
  }
  assert.equal(snapMove(input, 216, 0, 1, [], false, false).dx, 216)
  const y = snapMove(input, 0, 54, 1, [], false)
  assert.deepEqual([y.dx, y.dy], [0, 52])
})
test('F07 · 가까운 후보 우선, 같은 거리에서 가이드, 경계와 중심, 격자 순서', () => {
  const t = { box, peers: [{ ...box, x: 300, y: 160 }] }
  const guide = { axis: 'x' as const, at: 224 }
  assert.equal(snapMove(t, 222, 0, 1, [guide], true).marks[0].kind, 'guide')
  assert.equal(snapMove(t, 222, 0, 1, [], true).marks[0].kind, 'edge')
  assert.equal(snapMove(t, 223, 0, 1, [], true).marks[0].kind, 'grid')
  assert.equal(snapMove(t, 221, 0, 1, [guide], true).dx, 220)
  assert.equal(snapMove(t, 299, 0, 1, [], false).dx, 300)
  assert.equal(snapMove({ box, peers: [] }, -15, 0, 1, [], true).dx, -16)
})
test('F07 · 부모와 직계 형제, 잠금은 기준으로만 사용하고 숨김과 자손은 제외한다', () => {
  const frame = make('frame', {
    x: 23,
    y: 48,
    children: [
      make('rect', { x: 2, y: 2 }),
      make('rect', { x: 202, y: 2 }),
      make('rect', { hidden: true }),
      make('group', { locked: true, children: [make('rect')] }),
    ],
  })
  const all = entries({ id: 'p', name: '화면', children: [frame, make('rect')] })
  const t = targets(all, [all[1], all[2]])
  assert.deepEqual(t.box, { x: 25, y: 50, w: 360, h: 100 })
  assert.equal(t.peers.length, 1)
  assert.equal(t.parent!.x, 23)
  assert.equal(snapMove(t, -3, -3, 1, [], false).dx, -2)
})
test('F07 · 두 축의 거리, 부모 여백, 양쪽 간격을 문서 단위로 표시한다', () => {
  assert.deepEqual(
    measure(box, { ...box, x: 100, y: 60 }).map((g) => g.end - g.start),
    [20, 12],
  )
  assert.deepEqual(
    measure({ ...box, x: 12, y: 10 }, { ...box, w: 100, h: 80 }, true).map((g) => g.end - g.start),
    [12, 8, 10, 22],
  )
  const t = { box: { ...box, x: 60 }, peers: [box, { ...box, x: 240 }] }
  const result = snapMove(t, 56, 0, 1, [], false)
  assert.equal(result.dx, 60)
  assert.deepEqual(
    result.gaps.map((g) => [g.equal, g.end - g.start]),
    [
      [true, 40],
      [true, 40],
    ],
  )
  assert.equal(
    distances({ ...box, x: 100 }, t.peers).some((g) => g.equal),
    false,
  )
})
function sample(): Doc {
  return prepare({
    version: 1,
    name: '정렬',
    pages: [
      {
        id: 'p',
        name: '홈',
        children: [
          make('frame', {
            id: 'board',
            w: 400,
            h: 400,
            children: [
              make('rect', { id: 'a', x: 0, y: 0, w: 40, h: 30 }),
              make('rect', { id: 'b', x: 70, y: 40, w: 40, h: 50, pinX: 'end' }),
              make('rect', { id: 'c', x: 200, y: 160, w: 40, h: 40 }),
              make('rect', { id: 'd', x: 300, w: 40, locked: true }),
            ],
          }),
        ],
      },
    ],
  })
}
const ids = ['c', 'a', 'b']
test('F07 · 양끝 고정, 서로 다른 크기의 동일 여백과 여섯 방향 정렬', () => {
  const doc = sample(),
    p = doc.pages[0]
  const place = (axis: Parameters<typeof arrange>[2], how: Parameters<typeof arrange>[3]) =>
    apply(doc, arrange(p, ids, axis, how)).doc.pages[0].children[0].children!
  const row = place('x', 'distribute')
  assert.deepEqual(
    row.map((l) => l.x),
    [0, 100, 200, 300],
  )
  assert.equal(row[1].pinBaseX?.start, 100)
  assert.deepEqual(
    place('y', 'distribute').map((l) => l.y),
    [0, 70, 160, 0],
  )
  for (const k of ['x', 'y'] as const)
    for (const [i, mode] of (['start', 'center', 'end'] as const).entries()) {
      const shifted = place(k, mode)
      const edges = shifted.slice(0, 3).map((l) => l[k] + (i / 2) * (k === 'x' ? l.w : l.h))
      assert.equal(new Set(edges).size, 1)
      assert.deepEqual(shifted[3], p.children[0].children![3])
    }
  assert.deepEqual(doc, sample())
})
test('F07 · 다른 부모, 잠금과 자동 배치 흐름은 정렬하지 않는다', () => {
  const p = sample().pages[0]
  assert.throws(() => arrange(p, ['a', 'board'], 'x', 'start'), /부모/)
  assert.throws(() => arrange(p, ['a', 'd'], 'x', 'start'), /잠긴/)
  assert.throws(() => arrange(p, ['a', 'b'], 'x', 'distribute'), /수/)
  p.children[0].layout = 'horizontal'
  assert.throws(() => arrange(p, ids, 'y', 'start'), /자동 배치/)
  p.children[0].children!.forEach((l) => (l.absolute = true))
  assert.equal(arrange(p, ids, 'x', 'distribute').length, 1)
})
