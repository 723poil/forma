import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { apply, type Operation } from '../src/ops.ts'
import { make, prepare, type Doc } from '../src/model.ts'
import { access, configure } from '../application/access.ts'
import { readExisting } from '../store.ts'

function fixture(): Doc {
  return prepare({
    version: 1,
    name: 'test',
    pages: [
      {
        id: 'p',
        name: 'page',
        children: [
          make('frame', {
            id: 'outer',
            children: [
              make('group', { id: 'inner', children: [make('rect', { id: 'box', x: 10, y: 20 })] }),
              make('rect', { id: 'other' }),
            ],
          }),
        ],
      },
    ],
  })
}
const lock = (id: string, locked = true): Operation => ({ op: 'set', id, props: { locked } })
test('F13 · 상위 잠금과 단독 해제, 부모를 통한 자식 교체', () => {
  const both = apply(fixture(), [lock('box'), lock('outer')]).doc
  for (const op of [
    lock('box', false),
    { op: 'set', id: 'box', props: { locked: false, name: 'changed' } },
    { op: 'move', id: 'box', dx: 1, dy: 0 },
    { op: 'duplicate', id: 'inner' },
    { op: 'reorder', id: 'inner', delta: 1 },
    { op: 'remove', id: 'box' },
    { op: 'add', parent: 'inner', type: 'rect' },
  ] as Operation[])
    assert.throws(() => apply(both, [op]), /잠긴/)
  const child = apply(both, [lock('outer', false)]).doc
  assert.throws(() => apply(child, [{ op: 'set', id: 'box', props: { locked: false, x: 2 } }]), /잠긴/)
  assert.throws(() => apply(child, [{ op: 'set', id: 'outer', props: { children: [] } }]), /잠긴/)
  assert.throws(() => apply(child, [{ op: 'remove', id: 'outer' }]), /잠긴/)
  const unlocked = apply(child, [lock('box', false), { op: 'set', id: 'box', props: { x: 2 } }])
  assert.equal(unlocked.doc.pages[0].children[0].children![0].children![0].x, 2)
})
test('F13 · 이동, 트리 복제, 형제 순서와 자동 배치 이동', () => {
  const before = fixture()
  const ops: Operation[] = [
    { op: 'move', id: 'box', dx: 4, dy: -2 },
    { op: 'duplicate', id: 'inner', newId: 'copy' },
    { op: 'reorder', id: 'copy', delta: -1 },
  ]
  const { doc, changed } = apply(before, ops)
  const siblings = doc.pages[0].children[0].children!
  assert.deepEqual(changed, ['box', 'copy', 'copy'])
  assert.deepEqual(
    siblings.map((l) => l.id),
    ['inner', 'copy', 'other'],
  )
  const copied = siblings[1].children![0]
  assert.notEqual(copied.id, 'box')
  assert.deepEqual([copied.x, copied.y], [14, 18])
  assert.deepEqual(before, fixture())
  const flow = apply(before, [
    { op: 'set', id: 'outer', props: { layout: 'horizontal' } },
    { op: 'move', id: 'inner', dx: 500, dy: 0 },
  ])
  assert.deepEqual(
    flow.doc.pages[0].children[0].children!.map((l) => l.id),
    ['other', 'inner'],
  )
  assert.throws(() => apply(before, [{ op: 'duplicate', id: 'inner', newId: 'box' }]), /중복/)
})
test('F13 · CLI 3번째 작업 오류, 원본과 리비전 보존, 작업별 권한', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-ops-')), 'test.json')
  writeFileSync(file, JSON.stringify(fixture()))
  const before = readFileSync(file)
  const { revision } = readExisting(file)
  const run = (third: unknown) =>
    spawnSync(process.execPath, ['cli.ts', 'apply', '-', '--revision', revision], {
      env: { ...process.env, FORMA_FILE: file, FORMA_COPY: undefined, FORMA_PROJECT: 'workspace' },
      encoding: 'utf8',
      input: JSON.stringify([lock('other'), lock('other', false), third, lock('inner'), lock('outer')]),
    })
  const fail = (third: unknown, id: string) => {
    const result = run(third)
    assert.equal(result.status, 1)
    assert.match(result.stderr, new RegExp('작업 3 .*' + id))
    assert.deepEqual(readFileSync(file), before)
    assert.equal(readExisting(file).revision, revision)
  }
  for (const props of [
    { id: 'new' },
    { type: 'line' },
    { pinBaseX: {} },
    { constructor: true },
    { w: 0 },
    JSON.parse('{"__proto__":1}'),
  ])
    fail({ op: 'set', id: 'box', props }, 'box')
  fail({ op: 'remove', id: 'missing' }, 'missing')
  fail({ op: 'add', type: 'rect', id: 'box' }, 'box')
  fail({ op: 'add', type: 'rect', parent: 'missing' }, 'missing')
  fail({ op: 'move', id: 'box', dx: '0', dy: 1 }, 'box')
  fail({ op: 'reorder', id: 'box', delta: 0 }, 'box')
  fail({ op: 'duplicate', id: 'box', newID: 'typo' }, 'box')
  fail({ op: 'add', type: 'rect', id: 'outer', page: 'absent' }, 'outer')
  fail({ op: 'invalid', id: 'box' }, 'box')
  configure(file, { ...access(file), allowed: ['edit'] })
  fail({ op: 'duplicate', id: 'box' }, 'box')
  const result = run({ op: 'move', id: 'box', dx: 3, dy: 0 })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readExisting(file).doc.pages[0].children[0].children![0].children![0].x, 13)
})
