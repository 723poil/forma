import test from 'node:test'
import assert from 'node:assert/strict'
import { make, type Layer, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { studio } from '../examples/studio.ts'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const rect = (id: string, w: number, h: number, props: Partial<Layer> = {}) =>
  make('rect', { id, w, h, ...props })
const doc = (frame: Layer): Doc => ({
  version: 1,
  name: 'proof',
  pages: [{ id: 'page', name: 'proof', children: [frame] }],
})
const frame = (props: Partial<Layer> = {}) =>
  make('frame', {
    id: 'row',
    w: 320,
    h: 120,
    children: [rect('a', 60, 40), rect('b', 50, 20)],
    ...props,
  })
const solve = (root: Layer, props: Partial<Layer> = {}) =>
  apply(doc(root), [{ op: 'set', id: root.id, props }]).doc.pages[0].children[0]
const boxes = (f: Layer) => f.children!.map((l) => [l.x, l.y, l.w, l.h])
test('L1 · 가로, 세로, 개별 패딩, 중앙과 끝 정렬', () => {
  const row = solve(frame(), {
    layout: 'horizontal',
    paddingLeft: 20,
    paddingRight: 10,
    paddingTop: 10,
    paddingBottom: 20,
    gap: 10,
    justify: 'end',
    alignItems: 'center',
  })
  assert.deepEqual(boxes(row), [
    [190, 35, 60, 40],
    [260, 45, 50, 20],
  ])
  assert.deepEqual(boxes(solve(row, { layout: 'vertical', justify: 'center', alignItems: 'end' })), [
    [250, 20, 60, 40],
    [260, 70, 50, 20],
  ])
})
test('L2 · 중첩 hug 측정 후 fill 분배, 부모 크기 변경과 반복 적용', () => {
  const inner = make('group', {
    id: 'inner',
    layout: 'vertical',
    gap: 4,
    padding: 8,
    widthMode: 'fill',
    heightMode: 'hug',
    children: [rect('i', 20, 30, { widthMode: 'fill' }), rect('j', 50, 10)],
  })
  const row = solve(
    frame({
      children: [rect('a', 60, 40), inner, rect('b', 10, 10, { widthMode: 'fill', heightMode: 'fill' })],
    }),
    { layout: 'horizontal', gap: 10, padding: 10, heightMode: 'hug', alignItems: 'center' },
  )
  assert.equal(row.h, 80)
  assert.deepEqual(boxes(row), [
    [10, 20, 60, 40],
    [80, 10, 110, 60],
    [200, 10, 110, 60],
  ])
  assert.deepEqual(boxes(row.children![1]), [
    [8, 8, 94, 30],
    [8, 42, 50, 10],
  ])
  const wider = solve(row, { w: 400 })
  assert.equal(wider.children![1].children![0].w, 134)
  assert.deepEqual(solve(wider), wider)
})
test('L3 · 숨김 및 절대 위치 제외, 잠긴 항목 포함, space-between', () => {
  const row = solve(
    frame({
      children: [
        rect('a', 40, 10, { locked: true }),
        rect('b', 64, 22, { absolute: true, x: 17, y: 32 }),
        rect('c', 80, 80, { hidden: true }),
        rect('d', 40, 20),
      ],
    }),
    { layout: 'horizontal', justify: 'space-between', padding: 12 },
  )
  assert.deepEqual(boxes(row), [
    [12, 12, 40, 10],
    [17, 32, 64, 22],
    [0, 0, 80, 80],
    [268, 12, 40, 20],
  ])
  assert.deepEqual(boxes(solve(row, { layout: 'none' })), boxes(row))
})
test('L4 · 빈 컨테이너, 크기 부족, 단일 항목, 소수점과 음수 방지', () => {
  const empty = solve(frame({ children: [] }), {
    layout: 'vertical',
    padding: 8,
    widthMode: 'hug',
    heightMode: 'hug',
  })
  assert.deepEqual([empty.w, empty.h], [16, 16])
  const small = solve(
    frame({ w: 12, children: [rect('x', 30, 20), rect('y', 10, 20, { widthMode: 'fill' })] }),
    { layout: 'horizontal', gap: 6 },
  )
  assert.deepEqual(boxes(small), [
    [0, 0, 30, 20],
    [36, 0, 1, 20],
  ])
  const one = solve(frame({ children: [rect('a', 15, 13)] }), {
    layout: 'vertical',
    justify: 'space-between',
    alignItems: 'center',
  })
  assert.deepEqual(boxes(one), [[152.5, 0, 15, 13]])
})
test('L5 · 기존 문서 유지 및 비정상 입력 거부', () => {
  const original = studio()
  assert.deepEqual(apply(original, [{ op: 'set', id: 'title', props: {} }]).doc, original)
  for (const props of [
    { layout: 'wrong' },
    { gap: -1 },
    { paddingTop: Infinity },
    { justify: 'typo' },
    { absolute: 4 },
    { widthMode: 'bad' },
  ]) {
    assert.throws(() => solve(frame(), props as Partial<Layer>))
  }
  assert.throws(() => solve(rect('r', 20, 20), { layout: 'vertical' }))
})
test('L6 · CLI 설정과 SVG 일치, 잘못된 명령으로 원본이 바뀌지 않음', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-cli-layout-')),
    file = join(dir, 'design.json')
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        stdio: 'pipe',
        encoding: 'utf8',
        env: { ...process.env, FORMA_FILE: file },
      }),
    )
  cli('add', 'frame', '--id', 'card', '--w', '300', '--h', '200')
  cli('add', 'rect', '--id', 'a', '--parent', 'card', '--w', '100', '--h', '40')
  cli('add', 'rect', '--id', 'b', '--parent', 'card', '--width-mode', 'fill', '--h', '20')
  cli(
    'layout',
    'card',
    '--direction',
    'horizontal',
    '--gap',
    '12',
    '--padding',
    '16',
    '--align-items',
    'center',
  )
  assert.deepEqual(boxes(cli('get', 'card')), [
    [16, 80, 100, 40],
    [128, 90, 156, 20],
  ])
  const path = join(dir, 'out.svg')
  cli('export', path, '--id', 'card')
  assert.match(readFileSync(path, 'utf8'), /translate\(128 90\)/)
  const before = readFileSync(file, 'utf8')
  assert.throws(() => cli('set', 'card', '--gap', '-1'))
  assert.equal(readFileSync(file, 'utf8'), before)
})
test('L7 · 줄 바꿈을 적용한 중첩 프레임의 너비가 바뀌면 상위 높이도 바뀐다', () => {
  const chips = make('frame', {
    id: 'chips',
    layout: 'horizontal',
    wrap: true,
    widthMode: 'fill',
    heightMode: 'hug',
    gap: 10,
    rowGap: 14,
    alignItems: 'center',
    children: [rect('a', 90, 28), rect('b', 80, 32), rect('c', 70, 24)],
  })
  const outer = solve(frame({ w: 220, children: [chips, rect('next', 60, 30)] }), {
    layout: 'vertical',
    heightMode: 'hug',
    padding: 10,
    gap: 8,
  })
  assert.deepEqual(boxes(outer.children![0]), [
    [0, 2, 90, 28],
    [100, 0, 80, 32],
    [0, 46, 70, 24],
  ])
  assert.deepEqual(boxes(outer), [
    [10, 10, 200, 70],
    [10, 88, 60, 30],
  ])
  assert.equal(outer.h, 128)
  const wider = solve(outer, { w: 280 })
  assert.equal(wider.h, 90)
  assert.deepEqual(boxes(wider.children![0]), [
    [0, 2, 90, 28],
    [100, 0, 80, 32],
    [190, 4, 70, 24],
  ])
  assert.deepEqual(solve(wider, { w: 220 }), outer)
})
test('L8 · 균등 분배 줄 바꿈에서 초과 너비와 항목이 하나인 줄을 구분한다', () => {
  const cards = frame({ w: 200, children: [rect('a', 250, 26), rect('b', 54, 32), rect('c', 70, 24)] })
  const result = solve(cards, {
    layout: 'horizontal',
    wrap: true,
    heightMode: 'hug',
    gap: 8,
    justify: 'space-between',
    padding: 10,
  })
  assert.deepEqual(boxes(result), [
    [10, 10, 250, 26],
    [10, 44, 54, 32],
    [120, 44, 70, 24],
  ])
  assert.equal(result.h, 86)
})
test('L9 · 두 축의 고정·채우기 분배와 반복 안정성 (240개 조합)', () => {
  for (const layout of ['horizontal', 'vertical'] as const) {
    for (let count = 1; count <= 5; count++)
      for (let gap = 0; gap < 12; gap++)
        for (const pad of [0, 13]) {
          const children = Array.from({ length: count }, (_, i) =>
            rect('child-' + i, 13, 13, {
              widthMode: i % 2 === 0 ? 'fill' : 'fixed',
              heightMode: i % 2 === 0 ? 'fill' : 'fixed',
            }),
          )
          const result = solve(frame({ w: 411, h: 307, children }), {
            layout,
            gap,
            padding: pad,
            alignItems: 'end',
          })
          const horizontal = layout === 'horizontal',
            size = horizontal ? 'w' : 'h',
            pos = horizontal ? 'x' : 'y'
          const cells = result.children!
          assert.equal(cells[0][pos], pad)
          const last = cells.at(-1)!
          assert.ok(Math.abs(last[pos] + last[size] + pad - result[size]) < 0.002)
          for (const [i, cell] of cells.entries()) {
            if (i > 0)
              assert.ok(Math.abs(cell[pos] - cells[i - 1][pos] - cells[i - 1][size] - gap) < 0.002)
            if (i % 2 === 1) assert.equal(cell[size], 13)
            else assert.ok(Math.abs(cell[size] - cells[0][size]) < 0.002)
          }
          assert.deepEqual(solve(result), result)
        }
  }
})
