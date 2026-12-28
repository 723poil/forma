import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, renameSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare, withLayerIds, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { changeLibrary, describeLibrary, previewComponent } from '../src/library.ts'
import { draw, needsKnot } from '../src/render.ts'
import { createRefreshReader } from '../application/refresh.ts'
import { projectSummary } from '../application/catalog.ts'
import { Conflict, write, readExisting } from '../store.ts'

function plain(): Doc {
  return { name: 'test', version: 1, pages: [{ id: 'home', name: 'test', children: [] }] }
}

test('F12 각 트리 검사는 다른 컴포넌트의 원본을 반복해서 읽지 않는다', () => {
  const library = projectLibrary()
  let reads = 0
  const tree = make('frame', { id: 'source', fill: '#112233', bindings: { background: 'panel' } })
  Object.defineProperty(tree, 'fill', {
    enumerable: true,
    get() {
      reads++
      return '#112233'
    },
  })
  for (let i = 0; i < 100; i++) {
    library.components['template-' + i] = {
      name: '카드',
      props: {},
      tree: i === 0 ? tree : make('frame'),
    }
  }
  const doc = { ...plain(), library }
  describeLibrary(doc)
  assert(reads > 0 && reads < 10, '한 트리의 채우기 조회 횟수 ' + reads)
  assert.equal(tree.fill, '#112233')
  library.components['template-98'].tree!.w = -1
  assert.throws(() => prepare(doc), /잘못된 디자인 속성/)
})

test('F12 중첩 트리, 하위 항목과 변형 미리보기는 실제 삽입과 일치하고 원본을 바꾸지 않는다', () => {
  const library = projectLibrary()
  library.mode = 'dark'
  library.components.card.parts![0].variant = 'compact'
  library.components.box = {
    name: '외곽',
    props: {},
    tree: make('frame', { id: 'outer', children: [make('frame', { id: 'inner', component: 'card' })] }),
  }
  const doc = { ...plain(), library }
  const before = structuredClone(doc)
  const stable = <T>(fn: () => T) => {
    let i = 0
    return withLayerIds(() => 'generated' + ++i, fn)
  }
  const expected = stable(
    () =>
      changeLibrary(doc, [{ op: 'insert', component: 'box', page: 'home', id: 'example' }]).pages[0]
        .children[0],
  )
  Object.defineProperty(library.components, 'unrelated', {
    enumerable: true,
    configurable: true,
    get() {
      throw Error('관련 없는 정의를 읽었습니다.')
    },
  })
  const preview = stable(() => previewComponent('box', library.components.box, '', library))
  assert.equal(draw(preview), draw(expected))
  assert.equal(preview.children![0].children![0].h, 30)
  assert.equal(preview.children![0].children![0].fill, '#e2b5c6')
  const edited = { ...library.components.primary, name: '수정한 버튼' }
  assert.equal(previewComponent('primary', edited, 'pressed', library).fill, '#fffefe')
  assert.throws(
    () =>
      previewComponent(
        'card',
        { ...library.components.card, parts: [{ id: 'cycle', component: 'box' }] },
        '',
        library,
      ),
    /순환/,
  )
  assert.throws(
    () =>
      previewComponent(
        'card',
        { ...library.components.card, parts: [{ id: 'missing', component: 'absent' }] },
        '',
        library,
      ),
    /컴포넌트/,
  )
  delete library.components.unrelated
  assert.deepEqual(doc, before)
})

test('F12 다중 변경은 각 레이어의 독립된 값과 문서 순서, 잠긴 자식을 보존한다', () => {
  const doc = plain()
  doc.pages[0].children = [
    make('frame', { id: 'a', children: [make('rect', { locked: true })] }),
    make('frame', { id: 'b' }),
    make('frame', { id: 'c' }),
  ]
  const ids = ['c', 'a']
  const before = structuredClone(doc)
  const { doc: next, changed } = apply(doc, [
    { op: 'set', ids, props: { effects: [{ type: 'blur', blur: 6 }] } },
  ])
  assert.deepEqual(changed, ['a', 'c'])
  const [a, b, c] = next.pages[0].children
  assert.notEqual(a.effects, c.effects)
  assert.equal(c.effects![0].blur, 6)
  assert.equal(b.effects, undefined)
  assert.throws(() => apply(doc, [{ op: 'remove', ids }]), /잠긴 자식/)
  assert.deepEqual(doc, before)
  assert.deepEqual(apply(doc, [{ op: 'remove', ids: ['c', 'b'] }]).doc.pages[0].children, [
    before.pages[0].children[0],
  ])
})

test('F12 조건부 읽기와 목록은 동일 크기 수정, 교체와 손상을 감지하고 충돌 저장을 막는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-refresh-')),
    path = join(dir, 'work.json')
  const reader = createRefreshReader()
  const { revision } = write(plain(), null, path)
  assert.equal(reader.read(path)?.revision, revision)
  assert.equal(reader.read(path, revision), undefined)
  assert.equal(projectSummary('workspace', path).name, 'test')
  const original = readFileSync(path, 'utf8')
  writeFileSync(path, original.replace('"test"', '"edit"'))
  utimesSync(path, 1, 1)
  const edited = reader.read(path, revision)!
  assert.equal(edited.doc?.name, 'edit')
  assert.equal(projectSummary('workspace', path).name, 'edit')
  assert.throws(() => write(plain(), revision, path), Conflict)
  assert.equal(readExisting(path).revision, edited.revision)
  const copy = join(dir, 'next')
  writeFileSync(copy, original)
  renameSync(copy, path)
  assert.equal(reader.read(path, edited.revision)?.revision, revision)
  writeFileSync(path, '{')
  assert.equal(reader.read(path, revision)?.error?.code, 'json')
  assert.equal(readFileSync(path, 'utf8'), '{')
})

test('F12 예제 이미지는 보이는 하위 레이어가 실제로 쓸 때만 내보내기에 필요하다', () => {
  const frame = make('frame', { children: [make('image', { src: 'knot.png' })] })
  assert(needsKnot([frame]))
  assert(!needsKnot([{ ...frame, hidden: true }]))
  assert(!needsKnot([make('rect'), make('image', { src: 'data:image/png;base64,AAAA' })]))
})

test('F12 큰 문서를 목록에서 열 때 검증된 JSON만 재사용하고 원본 교체와 손상은 다시 읽는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-display-'))
  const path = join(dir, 'large.json')
  const doc = plain()
  doc.pages[0].children = [make('image', { src: 'data:image/png;base64,' + 'A'.repeat(1024 * 1024) })]
  const { revision } = write(doc, null, path)
  const reader = createRefreshReader()
  assert.equal(projectSummary('example', path).revision, revision)
  const opened = reader.read(path)!
  opened.doc!.name = 'modified'
  const next = reader.read(path)!
  assert.equal(next.doc!.name, 'test')
  assert.deepEqual(JSON.parse(next.json!), next.doc)
  writeFileSync(path, readFileSync(path, 'utf8').replace('"test"', '"edit"'))
  assert.equal(reader.read(path, revision)?.doc?.name, 'edit')
  writeFileSync(path, '{')
  assert.equal(reader.read(path)?.error?.code, 'json')
})
