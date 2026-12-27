import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { entries, type Doc } from '../src/model.ts'
import { apply, type Operation } from '../src/ops.ts'
import { access, configure } from '../application/access.ts'
import { changeLibrary } from '../src/library.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { readExisting } from '../store.ts'
import { palette } from './tree-fixture.ts'
const find = (doc: Doc, id: string) => doc.pages.flatMap(entries).find((e) => e.layer.id === id)!
const order = (doc: Doc, id: string) => find(doc, id).layer.children!.map((l) => l.id)
const move = { op: 'reparent', id: 'card', parent: 'free', index: 0 }
const copy = { op: 'copyToPage', id: 'card', targetPage: 'other' }
test('F06 · 자유 배치 부모 변경과 최상위 이동은 자손의 문서 좌표를 유지한다', () => {
  const d = palette()
  const next = apply(d, [move]).doc
  const e = find(next, 'card')
  assert.deepEqual([e.x, e.y, e.layer.x, e.layer.y], [150, 90, 50, 50])
  assert.equal(e.layer.pinX, undefined)
  assert.equal(e.layer.pinBaseX, undefined)
  assert.deepEqual(order(next, 'free'), ['card', 'mint'])
  const root = apply(next, [{ ...move, parent: 'home', index: 1 }]).doc
  assert.deepEqual(
    root.pages[0].children.map((l) => l.id),
    ['board', 'card'],
  )
  for (const doc of [d, next, root])
    assert.deepEqual([find(doc, 'dot').x, find(doc, 'dot').y], [166, 106])
  assert.deepEqual(d, palette())
})
test('F06 · 형제 순서로 자동 배치에 삽입하고 제거 후 순서로 재배치한다', () => {
  const op = { op: 'reparent', ids: ['coral', 'card'], parent: 'row', index: 1 }
  const a = apply(palette(), [op])
  assert.deepEqual(a.changed, ['card', 'coral'])
  assert.deepEqual(order(a.doc, 'row'), ['first', 'card', 'coral', 'last'])
  assert.deepEqual(
    find(a.doc, 'row').layer.children!.map((l) => l.x),
    [19, 103, 187, 271],
  )
  const b = apply(a.doc, [{ ...op, index: 2 }]).doc
  assert.deepEqual(order(b, 'row'), ['first', 'last', 'card', 'coral'])
  // Removing the first item shifts the receiving frame to the left.
  const c = apply(b, [{ op: 'reparent', id: 'first', parent: 'card', index: 0 }]).doc
  assert.equal(find(c, 'first').x, find(b, 'first').x)
  assert.equal(find(c, 'card').x, find(b, 'card').x - 84)
})
test('F06 · 다른 페이지로 복사한 자손과 선택 내부 참조는 새 ID를 쓴다', () => {
  const d = palette()
  d.library = projectLibrary()
  find(d, 'dot').layer.sourceNode = 'coral'
  const result = apply(d, [{ op: 'copyToPage', ids: ['coral', 'card'], targetPage: 'other' }])
  const [card, coral] = result.doc.pages[1].children
  assert.deepEqual(result.changed, [card.id, coral.id])
  assert.deepEqual([card.x, card.y, coral.x, coral.y], [150, 90, 250, 90])
  assert.equal(card.children![0].sourceNode, coral.id)
  assert.equal(card.pinX, undefined)
  assert.deepEqual(result.doc.pages[0], d.pages[0])
  assert.equal(
    new Set(result.doc.pages.flatMap(entries).map((e) => e.layer.id)).size,
    entries(d.pages[0]).length + 3,
  )
})
test('F06 · 원본과 인스턴스를 함께 복사해도 공용 정의와 자동 갱신 연결을 유지한다', () => {
  const d = palette()
  d.library = projectLibrary()
  const next = changeLibrary(d, [
    { op: 'register', layer: 'board', id: 'guide', name: '가이드' },
    { op: 'insert', id: 'instance', component: 'guide', page: 'home' },
  ])
  const result = apply(next, [{ op: 'copyToPage', ids: ['board', 'instance'], targetPage: 'other' }])
  const [source, instance] = result.doc.pages[1].children
  assert.equal(instance.sourceNode, 'board')
  assert.equal(instance.component, 'guide')
  assert.equal(result.doc.library?.sources?.guide, 'board')
  const updated = apply(result.doc, [{ op: 'set', id: 'coral', props: { fill: '#112233' } }]).doc
  assert.equal(find(updated, instance.id).layer.children![2].fill, '#112233')
  assert.equal(find(updated, source.id).layer.children![2].fill, '#FA805F')
})
test('F06 · 순환, 잠금, 숨김, 다른 부모와 페이지, 잘못된 인자 거부', () => {
  const d = palette()
  const invalid: Operation[] = [
    ...['card', 'free', 'lock', 'hide', 'nested', 'missing', 'other', 'dot'].map((parent) => ({
      ...move,
      id: 'board',
      parent,
    })),
    ...['lock', 'nested', 'hide', 'dot', 'missing'].map((parent) => ({ ...move, parent })),
    ...[undefined, -1, 0.2, 2, Infinity].map((index) => ({ ...move, index })),
    { ...move, ids: ['coral'] },
    { ...move, id: 'nested' },
    { ...move, id: 'lock' },
    { ...move, page: 'other' },
    { ...move, id: undefined, ids: ['card', 'mint'] },
    { ...copy, targetPage: 'home' },
    { ...copy, targetPage: 'gone' },
    { ...copy, index: 1 },
    { ...copy, parent: 'row' },
  ]
  for (const op of invalid)
    assert.throws(
      () => apply(d, [{ op: 'set', id: 'coral', props: { x: 0 } }, op]),
      /작업 2/,
      JSON.stringify(op),
    )
  assert.deepEqual(d, palette())
})
test('F06 · CLI 실패 전후 파일과 리비전, 변경과 조회 및 추가 권한 검사', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-tree-')), 'doc.json')
  writeFileSync(file, JSON.stringify(palette()))
  const run = (...ops: Operation[]) =>
    spawnSync(process.execPath, ['cli.ts', 'apply', '-'], {
      env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: 'workspace', FORMA_COPY: undefined },
      encoding: 'utf8',
      input: JSON.stringify(ops),
    })
  function fail(...ops: Operation[]) {
    const raw = readFileSync(file),
      rev = readExisting(file).revision
    const result = run(...ops)
    assert.equal(result.status, 1)
    assert.match(result.stderr, new RegExp('작업 ' + ops.length))
    assert.deepEqual(readFileSync(file), raw)
    assert.equal(readExisting(file).revision, rev)
  }
  fail(move, { ...copy, targetPage: 'gone' })
  fail(move, { ...move, id: 'free', parent: 'card' })
  fail(move, { ...move, parent: 'nested' })
  configure(file, { ...access(file), allowed: ['edit', 'create'] })
  fail(copy)
  assert.equal(run(move).status, 0)
  configure(file, { ...access(file), allowed: ['read', 'create'] })
  fail(move)
  assert.equal(run(copy).status, 0)
})
