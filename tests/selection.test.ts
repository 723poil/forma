import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare, entries, absolute, type Doc } from '../src/model.ts'
import { apply, type Operation } from '../src/ops.ts'
import { inside } from '../src/selection.ts'
import { access, configure } from '../application/access.ts'
import { studio } from '../examples/studio.ts'
import { readExisting } from '../store.ts'

const ids = ['b', 'a']
const group = { op: 'group', ids, newId: 'pair' }
const item = (doc: Doc, id: string) => entries(doc.pages[0]).find((e) => e.layer.id === id)!
const box = (doc: Doc, id: string) => absolute(item(doc, id))
const order = (doc: Doc) => item(doc, 'board').layer.children!.map((l) => l.id)
function sample(): Doc {
  return prepare({
    version: 1,
    name: 'sample',
    pages: [
      {
        id: 'p',
        name: 'page',
        children: [
          make('frame', {
            id: 'board',
            x: 25,
            y: -40,
            w: 400,
            h: 220,
            children: [
              make('rect', { id: 'a', x: 50, y: 40, w: 60, h: 30, pinX: 'end' }),
              make('frame', {
                id: 'b',
                x: 150,
                y: 50,
                w: 70,
                h: 40,
                children: [make('rect', { id: 'child', x: 3, y: 7, w: 20, h: 12 })],
              }),
              make('rect', { id: 'hidden', hidden: true, w: 50, h: 60 }),
              make('rect', { id: 'locked', locked: true, w: 20, h: 10 }),
              make('rect', { id: 'c', x: 219, y: 10, w: 120, h: 50 }),
            ],
          }),
          make('rect', { id: 'other' }),
        ],
      },
    ],
  })
}
test('F05 · 문서 좌표 경계, 직계 형제와 숨김, 잠금, 부분 교차', () => {
  const d = sample(),
    p = d.pages[0]
  assert.deepEqual(inside(entries(p), item(d, 'board').layer, { x: 25, y: -40, w: 220, h: 90 }), [
    'a',
    'b',
  ])
  assert.deepEqual(inside(entries(p), p, { x: 0, y: -40, w: 425, h: 220 }), ['board', 'other'])
})
test('F05 · 이동, 고정점 갱신, 그룹 이동과 해제, 기존 그룹의 절대 좌표', () => {
  const start = sample()
  const moved = apply(start, [{ op: 'move', ids, dx: 16, dy: 0 }]).doc
  assert.deepEqual(order(moved), order(start))
  assert.equal(item(moved, 'a').layer.pinBaseX?.start, 66)
  assert.equal(box(moved, 'child').x, 194)
  const wrapped = apply(moved, [group]).doc
  assert.deepEqual(box(wrapped, 'pair'), { x: 91, y: 0, w: 170, h: 50 })
  for (const id of ['a', 'b', 'child']) assert.deepEqual(box(wrapped, id), box(moved, id))
  const shifted = apply(wrapped, [{ op: 'move', id: 'pair', dx: 20, dy: -10 }]).doc
  const after = apply(shifted, [{ op: 'ungroup', id: 'pair' }])
  assert.deepEqual(after.changed, ['a', 'b'])
  for (const id of ['a', 'b', 'child']) assert.deepEqual(box(after.doc, id), box(shifted, id))
  assert.deepEqual(order(after.doc), order(start))
  const existing = prepare(studio())
  const flat = apply(existing, [{ op: 'ungroup', id: 'hero' }]).doc
  for (const child of item(existing, 'hero').layer.children!)
    assert.deepEqual(box(flat, child.id), box(existing, child.id))
  assert.deepEqual(sample(), start)
})
test('F05 · 복제한 트리의 새 ID, 전체 속성 수정과 삭제', () => {
  const start = sample()
  const copies = ['new-a', 'new-b']
  const { doc, changed } = apply(start, [
    { op: 'duplicate', ids, newIds: copies },
    { op: 'set', ids: copies, props: { fill: '#112233' } },
  ])
  assert.deepEqual(changed, [...copies, ...copies])
  assert.notEqual(item(doc, 'new-b').layer.children![0].id, 'child')
  for (const [i, id] of ['a', 'b'].entries()) {
    assert.equal(box(doc, copies[i]).x, box(start, id).x + 20)
    assert.equal(item(doc, copies[i]).layer.fill, '#112233')
  }
  assert.deepEqual(apply(doc, [{ op: 'remove', ids: copies }]).doc, start)
})
test('F05 · 자동 배치 다중 이동, 숨김과 절대 위치 슬롯 유지', () => {
  const start = sample()
  const flow = apply(start, [
    { op: 'set', id: 'locked', props: { locked: false } },
    { op: 'set', id: 'locked', props: { absolute: true } },
    { op: 'set', id: 'board', props: { layout: 'horizontal' } },
  ]).doc
  const moved = apply(flow, [{ op: 'move', ids, dx: 300, dy: 0 }]).doc
  assert.deepEqual(order(moved), ['c', 'a', 'hidden', 'locked', 'b'])
  const back = apply(moved, [{ op: 'reorder', ids, delta: -1 }]).doc
  assert.deepEqual(order(back), order(flow))
  assert.throws(() => apply(flow, [{ op: 'move', ids: ['a', 'locked'], dx: 10, dy: 0 }]), /따로/)
})
test('F05 · 잘못된 선택과 잠긴 자손은 전체 작업을 취소한다', () => {
  const start = sample()
  const bad: Operation[] = [
    ...['missing', 'child', 'a', 'other', 'locked', 'hidden', 'board'].map((key) => ({
      op: 'group',
      ids: ['a', key],
    })),
    { op: 'set', ids, props: { children: [] } },
    { op: 'set', ids, props: { id: 'bad' } },
    { op: 'duplicate', ids, newIds: ['new'] },
    { op: 'duplicate', ids, newIds: ['a', 'b'] },
    { op: 'ungroup', id: 'board' },
    { op: 'remove', ids: [] },
    { op: 'move', ids, dx: 0, dy: NaN },
    { op: 'group', ids, newId: 'child' },
  ]
  for (const op of bad)
    assert.throws(() => apply(start, [{ op: 'set', id: 'a', props: { x: 1 } }, op]), /작업 2/)
  const locked = apply(start, [{ op: 'set', id: 'child', props: { locked: true } }]).doc
  assert.throws(() => apply(locked, [{ op: 'remove', ids }]), /잠긴/)
  assert(item(locked, 'a'))
  assert.deepEqual(start, sample())
})
test('F05 · CLI 그룹과 해제 권한, 실패 시 파일과 리비전 유지', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-multi-')), 'file.json')
  writeFileSync(file, JSON.stringify(sample()))
  const run = (...ops: Operation[]) =>
    spawnSync(process.execPath, ['cli.ts', 'apply', '-'], {
      env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: 'workspace', FORMA_COPY: undefined },
      encoding: 'utf8',
      input: JSON.stringify(ops),
    })
  function fail(op: Operation) {
    const before = readFileSync(file),
      rev = readExisting(file).revision
    const res = run({ op: 'set', id: 'a', props: { x: 7 } }, op)
    assert.equal(res.status, 1)
    assert.match(res.stderr, /작업 2/)
    assert.deepEqual(readFileSync(file), before)
    assert.equal(readExisting(file).revision, rev)
  }
  fail({ op: 'remove', ids: ['a', 'locked'] })
  configure(file, { ...access(file), allowed: ['edit'] })
  fail(group)
  configure(file, { ...access(file), allowed: ['create', 'edit'] })
  assert.equal(run(group).status, 0)
  const ungroup = { op: 'ungroup', id: 'pair' }
  fail(ungroup)
  configure(file, { ...access(file), allowed: ['edit', 'remove'] })
  assert.equal(run(ungroup).status, 0)
  assert.deepEqual(order(readExisting(file).doc), order(sample()))
})

test('F05 · 내용 맞춤 행 안의 기존 그룹을 해제해도 문서 좌표가 유지된다', () => {
  const rect = (id: string) => make('rect', { id, w: 40, h: 40 })
  for (const offset of [40, 32]) {
    const pair = make('group', {
      id: 'pair',
      w: 80,
      h: 40,
      children: [rect('a'), { ...rect('b'), x: offset }],
    })
    const row = make('frame', {
      id: 'row',
      widthMode: 'hug',
      layout: 'horizontal',
      h: 40,
      children: [pair, rect('c')],
    })
    const board = make('frame', {
      id: 'board',
      layout: 'horizontal',
      justify: 'center',
      w: 360,
      h: 100,
      children: [row],
    })
    const doc = prepare({ name: 'test', version: 1, pages: [{ id: 'p', name: 'p', children: [board] }] })
    const flat = apply(doc, [{ op: 'ungroup', id: 'pair' }]).doc
    assert.equal(box(flat, 'a').x, 120)
    assert.equal(box(flat, 'b').x, 120 + offset)
    assert.equal(item(flat, 'row').layer.widthMode, offset === 40 ? 'hug' : 'fixed')
    if (offset === 40) assert.equal(box(flat, 'c').x, 200)
    else assert.equal(item(flat, 'a').layer.absolute, true)
  }
})
