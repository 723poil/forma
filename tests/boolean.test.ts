import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, type Doc, type Layer } from '../src/model.ts'
import { apply, type Operation } from '../src/ops.ts'
import { readNodes, nodePatch } from '../src/pathNodes.ts'
import type { BooleanMode } from '../src/boolean.ts'
import { access, configure } from '../application/access.ts'
import { revision, write } from '../store.ts'

const a = () => make('rect', { id: 'a', x: 20, y: 30, w: 100, h: 80, fill: '#414294', opacity: 0.7 })
const b = () => make('rect', { id: 'b', x: 70, y: 50, w: 100, h: 80, fill: '#FFBB55' })
const doc = (...children: Layer[]): Doc => ({
  version: 1,
  name: '도형',
  pages: [{ id: 'p', name: '시안', children }],
})
const op = (mode: BooleanMode, ids = ['b', 'a']): Operation => ({
  op: 'boolean',
  mode,
  ids,
  newId: 'result',
})
const result = (mode: BooleanMode, ...layers: Layer[]) =>
  apply(doc(...layers), [
    op(
      mode,
      layers.map((l) => l.id),
    ),
  ]).doc.pages[0].children[0]
function area(l: Layer) {
  let sum = 0
  for (const { points, closed } of readNodes(l)) {
    assert(closed)
    for (const [i, p] of points.entries()) {
      const q = points[(i + 1) % points.length]
      sum += p.x * q.y - q.x * p.y
    }
  }
  return Math.abs(sum / 2)
}
test('F19 두 사각형의 면적과 위치, 목록 순서, 원본 불변', () => {
  const untouched = make('rect', { id: 'middle' })
  const original = doc(a(), untouched, b()),
    before = structuredClone(original)
  for (const [mode, box] of [
    ['union', [20, 30, 150, 100, 13000]],
    ['difference', [20, 30, 100, 80, 5000]],
    ['intersection', [70, 50, 50, 60, 3000]],
  ] as const) {
    const { doc: next, changed } = apply(original, [op(mode)])
    assert.deepEqual(changed, ['result'])
    const [l, other] = next.pages[0].children
    assert.equal(next.pages[0].children.length, 2)
    assert.deepEqual(other, untouched)
    assert.deepEqual([l.x, l.y, l.w, l.h, area(l)], box)
    assert.equal(l.type, 'path')
    assert.equal(l.fill, a().fill)
    assert.equal(l.opacity, 0.7)
    assert.deepEqual(original, before)
  }
})
test('F19 구멍과 떨어진 윤곽, 다시 연산할 때의 채우기 규칙', () => {
  const hole = { ...b(), x: 40, y: 40, w: 40, h: 40 }
  const third = make('rect', { id: 'c', x: 90, y: 40, w: 10, h: 10 })
  const ring = result('difference', a(), hole, third)
  assert.equal(area(ring), 6300)
  assert.equal(readNodes(ring).length, 3)
  assert.equal(ring.vector?.rule, 'evenodd')
  const island = { ...third, x: 50, y: 50 }
  assert.throws(() => result('intersection', { ...ring, id: 'ring' }, island), /비어/)
  assert.equal(area(result('union', { ...ring, id: 'ring' }, island)), 6400)
  const disjoint = result('union', a(), { ...b(), x: 120 })
  assert.equal(area(disjoint), 16000)
  const apart = result('union', a(), { ...b(), x: 130 })
  assert.equal(readNodes(apart).length, 2)
})
test('F19 회전한 부모와 반전, 타원, 둥근 모서리, 펜 곡선', () => {
  const frame = make('frame', {
    id: 'f',
    rotation: 31,
    flipY: true,
    children: [{ ...a(), rotation: 90, flipX: true }, b()],
  })
  const next = apply(doc(frame), [op('intersection')]).doc.pages[0].children[0]
  assert.equal(next.rotation, 31)
  const l = next.children![0]
  assert.deepEqual([l.x, l.y, l.w, l.h], [70, 50, 40, 70])
  const ellipse = make('ellipse', { id: 'b', x: 40, y: 40, w: 40, h: 40 })
  assert(Math.abs(area(result('intersection', a(), ellipse)) - 400 * Math.PI) < 10)
  const rounded = { ...a(), corners: [10, 20, 10, 20] as [number, number, number, number] }
  assert(Math.abs(area(result('union', rounded, ellipse)) - (8000 - 1000 * (1 - Math.PI / 4))) < 10)
  const curve = make('path', {
    id: 'b',
    ...nodePatch([
      {
        closed: true,
        points: [
          { x: 30, y: 90, out: { x: 30, y: 40 } },
          { x: 90, y: 90, in: { x: 90, y: 40 } },
        ],
      },
    ]),
  })
  const clipped = result('intersection', a(), curve)
  assert(Math.abs(area(clipped) - 1800) < 10)
  assert(readNodes(clipped)[0].points.length > 10)
})
test('F19 빈 결과, 잠금, 마스크, 열린 경로와 잘못된 작업은 원본 보존', () => {
  const open = make('path', {
    id: 'b',
    ...nodePatch([
      {
        closed: false,
        points: [
          { x: 10, y: 10 },
          { x: 20, y: 30 },
        ],
      },
    ]),
  })
  for (const source of [
    doc(a(), { ...b(), x: 120 }),
    doc(a(), { ...b(), locked: true }),
    doc(a(), { ...b(), hidden: true }),
    doc(a(), open),
    doc(a(), make('frame', { children: [b()] })),
    doc(make('group', { maskId: 'b', children: [a(), b()] })),
    doc(make('frame', { layout: 'horizontal', children: [a(), b()] })),
  ]) {
    const before = structuredClone(source)
    assert.throws(() => apply(source, [op('intersection')]))
    assert.deepEqual(source, before)
  }
  assert.throws(() => result('difference', a(), { ...a(), id: 'b' }), /비어/)
  for (const patch of [
    { newId: 'a' },
    { ids: ['a'] },
    { ids: ['b', 'b'] },
    { mode: 'xor' },
    { mode: undefined },
    { props: { x: 0 } },
  ]) {
    assert.throws(() => apply(doc(a(), b()), [{ ...op('union'), ...patch } as Operation]))
  }
})
test('F19 CLI plan, apply, 조회와 추가와 삭제 권한, 두 번째 실패 시 전체 거부', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-boolean-cli-')), 'doc.json')
  write(doc(a(), b()), null, file)
  const before = readFileSync(file),
    base = revision(file)
  function run(args: string[], ops: Operation[]) {
    return spawnSync(process.execPath, ['cli.ts', ...args], {
      encoding: 'utf8',
      env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: undefined, FORMA_COPY: undefined },
      input: JSON.stringify(ops),
    })
  }
  const ops = [op('difference')]
  const plan = run(['plan', '-'], ops)
  assert.equal(plan.status, 0, plan.stderr)
  const data = JSON.parse(plan.stdout)
  assert.deepEqual(data.direct.sort(), ['a', 'b', 'result'])
  const args = ['apply', '-', '--revision', base, '--plan', data.planId]
  const bad = run(['apply', '-'], [{ op: 'move', id: 'a', dx: 400, dy: 0 }, op('intersection')])
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /작업 2/)
  for (const missing of ['read', 'create', 'remove']) {
    configure(file, {
      ...access(file),
      allowed: (['read', 'create', 'edit', 'remove'] as const).filter((v) => v !== missing),
    })
    const failed = run(['apply', '-'], ops)
    assert.equal(failed.status, 1)
    assert.match(failed.stderr, /권한/)
  }
  assert.equal(revision(file), base)
  assert.deepEqual(readFileSync(file), before)
  configure(file, { ...access(file), allowed: ['read', 'create', 'remove'] })
  const saved = run(args, ops)
  assert.equal(saved.status, 0, saved.stderr)
  assert.equal(area(JSON.parse(readFileSync(file, 'utf8')).pages[0].children[0]), 5000)
})
