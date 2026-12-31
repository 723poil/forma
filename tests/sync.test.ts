import { draw } from '../src/render.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { access, configure, protectLibrary } from '../application/access.ts'
import { syncLibrary, syncStatus, pollLibrary } from '../application/sync.ts'
import { design } from '../application/design.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { changeLibrary, type LibraryOp } from '../src/library.ts'
import { prepare, entries, make, cloneLayer, type Doc } from '../src/model.ts'
import { mergeLibrary } from '../src/merge.ts'
import { apply } from '../src/ops.ts'
import { serialize, parseDocument } from '../src/format.ts'
import { Conflict } from '../store.ts'

function sample(): Doc {
  return prepare({
    version: 1,
    library: projectLibrary(),
    name: '버튼',
    pages: [
      {
        id: 'home',
        name: '홈',
        children: [
          make('frame', {
            id: 'source',
            x: 30,
            w: 200,
            h: 64,
            children: [
              make('text', { id: 'title', text: '예약', bindings: { foreground: 'action' } }),
              make('rect', { id: 'bar', h: 2 }),
            ],
          }),
        ],
      },
    ],
  })
}
const reg: LibraryOp = { op: 'register', layer: 'source', id: 'hero', name: '표지' }
const insert = (id: string): LibraryOp => ({ op: 'insert', id, page: 'home', component: 'hero' })
const item = (doc: Doc, id: string) => doc.pages.flatMap(entries).find((e) => e.layer.id === id)!.layer
test('F37 · 원본 변경, 복제, 개별 수정, 자식 추가와 삭제, 자동 반영 해제', () => {
  const start = changeLibrary(sample(), [reg, insert('one'), insert('two')])
  const copy = cloneLayer(item(start, 'two'))
  start.pages[0].children.push(copy)
  const local = item(start, 'one').children![0].id
  const tag = item(start, 'two').children![0].id
  const doc = apply(start, [
    { op: 'set', id: local, props: { text: '별도' } },
    { op: 'set', id: 'one', props: { x: 188 } },
    { op: 'set', id: 'source', props: { fill: '#eeccbb', w: 300 } },
    { op: 'set', id: 'title', props: { text: '변경' } },
    { op: 'remove', id: 'bar' },
    { op: 'add', type: 'ellipse', id: 'badge', parent: 'source' },
  ]).doc
  assert.equal(item(doc, 'one').x, 188)
  assert.equal(item(doc, local).text, '별도')
  assert.equal(item(doc, tag).text, '변경')
  assert.equal(item(doc, copy.id).children![0].text, '변경')
  assert.equal(item(doc, 'two').w, 300)
  assert.equal(item(doc, 'two').fill, '#eeccbb')
  assert.deepEqual(
    item(doc, 'two').children!.map((l) => l.type),
    ['text', 'ellipse'],
  )
  assert.equal(item(start, tag).text, '예약')
  const again = changeLibrary(parseDocument(Buffer.from(serialize(doc))), [
    insert('three'),
    { op: 'unlinkSource', id: 'hero' },
  ])
  assert.equal(
    item(apply(again, [{ op: 'set', id: 'title', props: { text: '무시' } }]).doc, 'three').children![0]
      .text,
    '변경',
  )
  const deleted = apply(doc, [{ op: 'remove', id: 'source' }]).doc
  assert.equal(deleted.library!.sources, undefined)
  assert.equal(item(deleted, tag).text, '변경')
  const manually = changeLibrary(sample(), [{ ...reg, auto: false } as LibraryOp, insert('manual')])
  assert.equal(
    item(apply(manually, [{ op: 'set', id: 'title', props: { text: '원본' } }]).doc, 'manual')
      .children![0].text,
    '예약',
  )
})
test('F37 · 단일 문구 원본을 안정된 프레임으로 감싸고 일회성 병합의 원본 ID를 격리한다', () => {
  const a = changeLibrary(sample(), [{ ...reg, layer: 'title' } as LibraryOp, insert('card1')])
  const b = apply(a, [{ op: 'set', id: 'title', props: { text: '바꿈' } }]).doc
  assert.equal(item(b, 'card1').children![0].text, '바꿈')
  assert.equal(a.library!.components.hero.tree!.id, b.library!.components.hero.tree!.id)
  assert.equal(serialize(b), serialize(prepare(structuredClone(b))))
  const c = mergeLibrary(sample(), b).doc
  assert.equal(c.library?.sources, undefined)
  assert.equal(c.library?.components.hero.tree!.children![0].text, '바꿈')
})
function pair() {
  const dir = mkdtempSync(join(tmpdir(), 'forma-live-'))
  const source = join(dir, 'a.json'),
    target = join(dir, 'b.json')
  const a = design(source),
    b = design(target)
  a.create(changeLibrary(sample(), [reg]))
  b.create(
    changeLibrary(sample(), [
      { op: 'token', id: 'accent', token: { type: 'color', value: '#000000', dark: '#ffffff' } },
    ]),
  )
  const enable = (path: string) =>
    configure(path, { ...access(path), allowed: ['read', 'edit', 'library', 'create', 'remove'] })
  const link = {
    action: 'link' as const,
    components: ['hero'],
    source,
    sourceRevision: a.revision(),
    revision: b.revision(),
  }
  return { a, b, source, target, enable, link }
}
test('F37 · 원본과 대상 권한, 양쪽 리비전, 순환, 손상된 파일, 개별 수정 충돌을 확인한다', () => {
  const { a, b, source, target, enable, link } = pair()
  assert.throws(() => syncLibrary(target, link, true), /허용/)
  enable(target)
  assert.throws(() => syncLibrary(target, { ...link, sourceRevision: 'old' }, true), Conflict)
  assert.throws(() => syncLibrary(target, { ...link, revision: 'old' }, true), Conflict)
  configure(source, { ...access(source), allowed: ['edit'] })
  assert.throws(() => syncLibrary(target, link, true), /허용/)
  const restricted = design(source, (before, after, library) =>
    protectLibrary(source, before, after, library),
  )
  assert.throws(
    () => restricted.changes.apply([{ op: 'set', id: 'title', props: { text: '금지' } }], a.revision()),
    /허용/,
  )
  assert.equal(a.revision(), link.sourceRevision)
  enable(source)
  const connected = syncLibrary(target, link, true)
  assert.throws(() => syncLibrary(source, { action: 'plan', source: target }, true), /순환/)
  assert.equal(syncStatus(target, true).connection, connected.connection)
  const from = readFileSync(source)
  renameSync(source, source + '.bak')
  assert.throws(() => pollLibrary(target, true))
  writeFileSync(source, '{')
  assert.throws(() => pollLibrary(target, true))
  assert(syncStatus(target, true).error)
  assert.equal(b.revision(), connected.revision)
  writeFileSync(source, from)
  b.changes.library(
    [{ op: 'token', id: 'accent-2', token: { type: 'color', value: '#999999', dark: '#aaaaaa' } }],
    b.revision(),
  )
  const rev = b.revision()
  a.changes.apply([{ op: 'set', id: 'title', props: { text: '갱신' } }], a.revision())
  assert.throws(() => pollLibrary(target), /accent-2/)
  assert.equal(b.revision(), rev)
  assert.match(syncStatus(target).error!, /accent-2/)
  assert.throws(
    () => syncLibrary(target, { action: 'unlink', connection: 'old', revision: rev }, true),
    Conflict,
  )
  syncLibrary(target, { action: 'unlink', connection: connected.connection!, revision: rev }, true)
  assert.equal(pollLibrary(target), undefined)
  assert.equal(b.revision(), rev)
})
test('F37 · 프로젝트 사이에서 트리, 토큰과 별칭을 같은 ID로 계속 갱신하고 기존 사본을 보존한다', () => {
  const { a, b, source, target, enable, link } = pair()
  enable(target)
  const plan = syncLibrary(target, { action: 'plan', source, components: link.components }, true)
  assert.equal(plan.rows.length, 3)
  assert.equal(b.revision(), link.revision)
  const live = syncLibrary(target, link, true)
  b.changes.library([insert('one'), insert('two')], b.revision())
  const layer = b.read().get('one').children![0].id
  b.changes.apply([{ op: 'set', id: layer, props: { text: '별도' } }], b.revision())
  for (const color of ['#554488', '#116688']) {
    a.changes.apply([{ op: 'set', id: 'title', props: { text: color } }], a.revision())
    a.changes.library(
      [{ op: 'token', id: 'accent', token: { type: 'color', value: color, dark: '#000000' } }],
      a.revision(),
    )
    assert.equal(pollLibrary(target, true)?.connection, live.connection)
    const saved = b.read()
    assert.equal(saved.get(layer).text, '별도')
    assert.equal(saved.get('two').children![0].text, color)
    assert.equal(saved.get('two').children![0].fill, color)
    assert.equal(saved.library().tokens['action-2'].alias, 'accent-2')
    assert.equal(saved.library().tokens.accent.value, '#000000')
    assert.equal(saved.library().tokens['accent-3'], undefined)
    assert.equal(saved.doc.library?.sources, undefined)
    assert.match(saved.exportSVG({ id: 'two' }), new RegExp(color))
    assert.equal(pollLibrary(target), undefined)
    assert.equal(b.revision(), saved.revision)
  }
})
test('F37 · 전체 연결의 새 정의, 중첩 문구와 슬롯은 기존 인스턴스에 반영하고 원본 삭제 후 마지막 값을 유지한다', () => {
  const { a, b, target, enable, link } = pair()
  enable(target)
  syncLibrary(target, { ...link, components: undefined }, true)
  const card = syncStatus(target).rows.find((r) => r.id === 'card')!.target
  b.changes.library([{ op: 'insert', component: card, id: 'tile', page: 'home' }], b.revision())
  const { primary, card: definition } = a.read().library().components
  a.changes.library(
    [
      { op: 'component', id: 'primary', component: { ...primary, icons: { start: 'heart' } } },
      {
        op: 'component',
        id: 'card',
        component: {
          ...definition,
          parts: definition.parts!.map((part) => ({ ...part, text: '신규 신청' })),
        },
      },
      { op: 'token', id: 'added', token: { type: 'size', value: 55 } },
    ],
    a.revision(),
  )
  pollLibrary(target)
  const child = b
    .read()
    .get('tile')
    .children!.find((l) => l.part)!
  assert.equal(child.children![0].glyph, 'heart')
  assert.equal(child.children![1].text, '신규 신청')
  assert.equal(b.read().library().tokens.added.value, 55)
  a.changes.library([{ op: 'deleteToken', id: 'added' }], a.revision())
  pollLibrary(target)
  assert.equal(b.read().library().tokens.added.value, 55)
  assert(!syncStatus(target).rows.some((r) => r.id === 'added'))
})

test('F37 원본 문구와 로컬 서체를 변경하면 인스턴스의 글자 외곽선도 갱신된다', () => {
  const start = changeLibrary(sample(), [reg, insert('one')])
  const props = {
    text: '000점',
    font: 'local:점수',
    stroke: '#000000',
    strokeOpacity: 0.7,
    strokeWidth: 1,
    strokeAlign: 'outside' as const,
  }
  const first = apply(start, [{ op: 'set', id: 'title', props }]).doc
  const label = (doc: Doc) => item(doc, 'one').children![0]
  for (const [key, value] of Object.entries(props)) assert.equal(Reflect.get(label(first), key), value)
  const second = apply(first, [
    { op: 'set', id: 'title', props: { text: '승리', font: 'local:제목', strokeWidth: 3 } },
  ]).doc
  const xml = draw(label(second))
  assert.equal(xml.match(/승리/g)?.length, 3)
  assert.doesNotMatch(xml, /000점/)
  assert.match(xml, /stroke-width="6" stroke-opacity="0.7"/)
  assert.equal(label(second).font, 'local:제목')
})
