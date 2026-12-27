import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { make, type Doc } from '../src/model.ts'
import { nodePatch, pathText, readNodes, split, type Contour } from '../src/pathNodes.ts'
import { local, point } from '../src/transform.ts'
import { apply } from '../src/ops.ts'
import { write, revision } from '../store.ts'

function nodes(): Contour[] {
  return [
    {
      closed: false,
      points: [
        { x: 10, y: 100, out: { x: 10, y: 0 } },
        { x: 110, y: 100, in: { x: 110, y: 0 } },
      ],
    },
  ]
}
function document(): Doc {
  return { version: 1, name: '펜', pages: [{ id: 'p', name: '시안', children: [] }] }
}
test('F19 곡선의 실제 높이와 분할 전후 모양, 닫힌 선분 분할', () => {
  const parts = nodes()
  const patch = nodePatch(parts)
  assert.deepEqual([patch.x, patch.y, patch.w, patch.h], [10, 25, 100, 75])
  split(parts[0].points, 0)
  assert.deepEqual(parts[0].points[1], { x: 60, y: 25, in: { x: 35, y: 25 }, out: { x: 85, y: 25 } })
  assert.equal(pathText(parts), 'M10 100C10 50 35 25 60 25C85 25 110 50 110 100')
  parts[0].closed = true
  split(parts[0].points, 2)
  assert.match(pathText(parts), /L60 100Z$/)
})
test('F19 여러 윤곽과 2차 곡선, 타원호, 회전, 반전, 변경한 크기와 기준점', () => {
  const l = make('path', {
    x: 30,
    y: 70,
    w: 200,
    h: 150,
    rotation: 31,
    flipX: true,
    pivotY: 27,
    vector: {
      w: 100,
      h: 50,
      cap: 'square',
      join: 'bevel',
      rule: 'evenodd',
      d: 'M0 0H100V50H0Z M10 20Q20 0 30 20T50 20 A10 10 0 0 1 70 20Z',
    },
  })
  const before = structuredClone(l),
    parts = readNodes(l)
  assert.deepEqual(l, before)
  assert.equal(parts.length, 2)
  assert.equal(parts[1].points.length, 5)
  assert.equal(parts[1].points[0].x, 20)
  const fixed = point(local(l), 200, 150)
  parts[0].points[0].x = -24
  const next = { ...l, ...nodePatch(parts, l) }
  const p = readNodes(next)[0].points[2],
    after = point(local(next), p.x, p.y)
  assert(Math.hypot(fixed.x - after.x, fixed.y - after.y) < 1e-6)
  assert.deepEqual([next.vector.cap, next.vector.join, next.vector.rule], ['square', 'bevel', 'evenodd'])
  assert.deepEqual([next.w / next.vector.w, next.h / next.vector.h], [2, 3])
})
test('F19 잘못된 점, 빈 경로, 잠금 거부', () => {
  const doc = document()
  const add = { op: 'add', type: 'path' as const, id: 'a', props: { nodes: nodes() } }
  for (const invalid of [
    [],
    [{ closed: false, points: [] }],
    [
      {
        closed: true,
        points: [
          { x: 1, y: 2 },
          { x: 1, y: 2 },
        ],
      },
    ],
    [
      {
        closed: false,
        points: [
          { x: 1, y: 0 },
          { x: 1, y: 3, out: { x: 0, y: Infinity } },
        ],
      },
    ],
  ]) {
    assert.throws(() => apply(doc, [add, { op: 'set', id: 'a', props: { nodes: invalid } }]), /작업 2/)
  }
  assert.throws(
    () =>
      apply(doc, [
        add,
        { op: 'set', id: 'a', props: { locked: true } },
        { op: 'set', id: 'a', props: { nodes: nodes() } },
      ]),
    /잠긴/,
  )
  assert.equal(doc.pages[0].children.length, 0)
})
test('F19 CLI 점 조회와 변경, 계획과 실패 시 원본 보존', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-pen-cli-')), 'canvas.json')
  write(document(), null, file)
  const run = (args: string[], input?: unknown) =>
    spawnSync(process.execPath, ['cli.ts', ...args], {
      env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: undefined, FORMA_COPY: undefined },
      encoding: 'utf8',
      input: JSON.stringify(input),
    })
  const ok = (args: string[], input?: unknown) => {
    const r = run(args, input)
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  ok(['add', 'path', '--id', 'a', '--nodes', JSON.stringify(nodes())])
  const parts = ok(['get', 'a', '--nodes', 'true'])
  assert.deepEqual(parts[0].points[0], { x: 0, y: 75, out: { x: 0, y: -25 } })
  parts[0].closed = true
  const op = { op: 'set', id: 'a', props: { nodes: parts } }
  const rev = revision(file),
    raw = readFileSync(file)
  ok(['plan', '-'], [op])
  assert.equal(run(['apply', '-'], [op, { ...op, props: { nodes: [] } }]).status, 1)
  assert.equal(run(['set', 'a', '--nodes', '[]', '--x', '1']).status, 1)
  assert.equal(revision(file), rev)
  assert.deepEqual(readFileSync(file), raw)
  ok(['set', 'a', '--nodes', JSON.stringify(parts)])
  const saved = ok(['get', 'a'])
  assert.match(saved.vector.d, /z$/)
  assert(!('nodes' in saved))
})
