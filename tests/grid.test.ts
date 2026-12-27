import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare, type Layer, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { layoutOverflow } from '../src/layout.ts'

const rect = (props: Partial<Layer> = {}) => make('rect', { w: 60, h: 46, ...props })
function solve(props: Partial<Layer>, children: Layer[]) {
  const frame = make('frame', { w: 360, h: 100, ...props, children })
  const doc: Doc = { version: 1, name: 'test', pages: [{ id: 'p', name: 'p', children: [frame] }] }
  prepare(doc)
  const saved = structuredClone(doc)
  prepare(doc)
  assert.deepEqual(doc, saved)
  return frame
}
const boxes = (frame: Layer) => frame.children!.map((c) => [c.x, c.y, c.w, c.h])
test('F04 그리드의 마지막 행, 열 간격, 절대 위치, 크기 제한', () => {
  const frame = solve(
    { layout: 'grid', columns: 3, columnGap: 12, rowGap: 8, padding: 12, heightMode: 'hug', wrap: true },
    [
      rect({ widthMode: 'fill', h: 40 }),
      rect({ absolute: true, x: 4, y: 6 }),
      rect({ widthMode: 'fill', h: 60 }),
      rect({ hidden: true }),
      rect({ widthMode: 'fill', h: 48 }),
      rect({ widthMode: 'fill', h: 32 }),
    ],
  )
  assert.deepEqual(boxes(frame), [
    [12, 12, 104, 40],
    [4, 6, 60, 46],
    [128, 12, 104, 60],
    [0, 0, 60, 46],
    [244, 12, 104, 48],
    [12, 80, 104, 32],
  ])
  assert.equal(frame.h, 124)
  const row = solve({ layout: 'grid', columns: 2, w: 200, justify: 'end', alignItems: 'end' }, [
    rect({ maxW: 80, widthMode: 'fill', heightMode: 'fill' }),
    rect({ widthMode: 'fill', minW: 120 }),
  ])
  assert.deepEqual(boxes(row), [
    [20, 54, 80, 46],
    [100, 54, 120, 46],
  ])
  assert.deepEqual(layoutOverflow(row), { x: 20, y: 0 })
  const hug = solve({ layout: 'grid', columns: 3, widthMode: 'hug', gap: 5 }, [rect()])
  assert.equal(hug.w, 190)
  const fractional = solve(
    { layout: 'grid', columns: 3, w: 100 },
    [1, 2, 3].map(() => rect({ widthMode: 'fill' })),
  )
  assert.deepEqual(
    boxes(fractional).map(([x, , w]) => [x, w]),
    [
      [0, 33.333],
      [33.333, 33.334],
      [66.667, 33.333],
    ],
  )
})
test('F04 셀 너비를 정한 뒤 줄 수와 다음 행의 위치를 계산한다', () => {
  const frame = solve({ layout: 'grid', columns: 2, w: 188, gap: 12, heightMode: 'hug' }, [
    make('text', {
      text: '이용약관을 확인하고 동의합니다',
      fontSize: 16,
      leading: 1.5,
      widthMode: 'fill',
      heightMode: 'hug',
      textWrap: 'word',
    }),
    rect(),
    rect(),
  ])
  assert.equal(frame.children![0].h, 72)
  assert.equal(frame.children![2].y, 84)
  assert.equal(frame.h, 130)
})
test('F04 세로 줄 바꿈의 경계, 최소 높이, 기존 wrap 호환성', () => {
  const props = {
    layout: 'vertical',
    columnWrap: true,
    gap: 8,
    columnGap: 12,
    widthMode: 'hug',
  } as const
  const items = () => [rect(), rect(), rect()]
  const frame = solve(props, items())
  assert.equal(frame.w, 132)
  assert.deepEqual(boxes(frame), [
    [0, 0, 60, 46],
    [0, 54, 60, 46],
    [72, 0, 60, 46],
  ])
  assert.equal(solve({ ...props, maxH: 99 }, items()).w, 204)
  assert.equal(solve({ ...props, h: 110, rowGap: 9 }, items()).children![1].y, 55)
  const mixed = solve(props, [rect({ h: 70, maxH: 46 }), rect({ heightMode: 'fill', minH: 46 }), rect()])
  assert.deepEqual(boxes(mixed), boxes(frame))
  assert.equal(solve({ layout: 'vertical', wrap: true, gap: 8 }, items()).children![2].y, 108)
  for (const bad of [{ heightMode: 'hug' }, { heightMode: 'fill' }] as const)
    assert.throws(() => solve({ ...props, ...bad }, items()), /부모 높이/)
  assert.throws(() => solve(props, [make('text', { heightMode: 'hug' })]), /항목의 높이/)
  for (const columns of [0, -1, 1.2, 101])
    assert.throws(() => solve({ layout: 'grid', columns }, []), /열 수/)
})
test('F04 그리드를 가로질러 이동해도 숨김과 절대 위치의 순서는 유지된다', () => {
  const frame = solve({ layout: 'grid', columns: 2, w: 140, gap: 10 }, [
    rect({ id: 'a' }),
    rect({ id: 'b', hidden: true }),
    rect({ id: 'c' }),
    rect({ id: 'd', absolute: true }),
    rect({ id: 'e' }),
  ])
  const doc: Doc = { version: 1, name: 'test', pages: [{ id: 'p', name: 'p', children: [frame] }] }
  const moved = apply(doc, [{ op: 'move', id: 'a', dx: 30, dy: 56 }]).doc
  assert.deepEqual(
    moved.pages[0].children[0].children!.map((c) => c.id),
    ['c', 'b', 'e', 'd', 'a'],
  )
})
test('F04 CLI 설정, 재열기, SVG, 실패한 변경의 원본 보존', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-grid-'))
  const file = join(dir, 'test.json')
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        env: { ...process.env, FORMA_FILE: file },
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    )
  cli('apply', 'examples/grid.json')
  cli(
    'layout',
    'cards',
    '--direction',
    'grid',
    '--columns',
    '2',
    '--column-gap',
    '16',
    '--row-gap',
    '10',
  )
  assert.deepEqual(boxes(cli('get', 'cards'))[2], [12, 82, 160, 48])
  cli(
    'layout',
    'stack',
    '--direction',
    'vertical',
    '--column-wrap',
    'true',
    '--row-gap',
    '9',
    '--column-gap',
    '12',
  )
  assert.equal(cli('get', 'third-tile').x, 144)
  const path = join(dir, 'test.svg')
  cli('export', path, '--id', 'cards')
  assert.match(readFileSync(path, 'utf8'), /translate\(12 82\)/)
  const raw = readFileSync(file)
  const rev = cli('list').revision
  assert.throws(() => cli('layout', 'cards', '--columns', '2.5'), /열 수/)
  assert.throws(() => cli('set', 'stack', '--height-mode', 'hug'), /부모 높이/)
  assert.equal(cli('list').revision, rev)
  assert.deepEqual(readFileSync(file), raw)
})
