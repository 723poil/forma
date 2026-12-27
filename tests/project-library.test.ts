import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { design } from '../application/design.ts'
import { access, configure, protectLibrary } from '../application/access.ts'
import { changeLibrary as change, describeLibrary, themeCSS, type LibraryOp } from '../src/library.ts'
import { entries, make, prepare, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { serialize, parseDocument } from '../src/format.ts'
import { draw } from '../src/render.ts'
import { readExisting, designFile } from '../store.ts'

function plain(): Doc {
  return prepare({
    version: 1,
    name: '테스트',
    pages: [{ id: 'home', name: '홈', children: [make('rect', { id: 'box' })] }],
  })
}
function start() {
  return change(plain(), [{ op: 'init' }])
}
function find(doc: Doc, id: string) {
  return doc.pages.flatMap(entries).find((e) => e.layer.id === id)!.layer
}
const insert = (id: string, component = 'card'): LibraryOp => ({
  op: 'insert',
  id,
  page: 'home',
  component,
})
const brand: LibraryOp = {
  op: 'token',
  id: 'accent',
  token: { name: '새 이름', type: 'color', value: '#123456', dark: '#abcdef' },
}
test('F35 · 생성은 명시적으로 하고 기존 시안과 프로젝트를 격리한다', () => {
  const doc = plain()
  const before = serialize(doc)
  assert.equal(describeLibrary(doc).initialized, false)
  const a = change(doc, [{ op: 'init' }, brand])
  assert.equal(themeCSS(a), '')
  assert.equal(describeLibrary(a).tokens.action.value, '#123456')
  assert.equal(describeLibrary(start()).tokens.accent.value, '#714757')
  assert.throws(() => change(a, [{ op: 'init' }]))
  assert.equal(serialize(doc), before)
  const editor = readExisting(designFile).doc
  const next = change(editor, [
    { op: 'token', id: 'radius-input', token: { type: 'radius', alias: 'radius-row' } },
  ])
  assert.match(themeCSS(next), /--radius-input: 10px/)
  assert.equal(next.library?.tokens['radius-input'].value, undefined)
})
test('F35 · 다단 별칭, 개별 속성 해제, 모드와 부모 높이 재계산', () => {
  const a = change(start(), [
    { op: 'token', id: 'link', token: { type: 'color', alias: 'action' } },
    { op: 'token', id: 'spacing', token: { type: 'space', alias: 'medium' } },
    { op: 'bind', id: 'box', slot: 'background', token: 'link' },
    insert('a'),
    insert('b'),
    insert('c'),
    { op: 'bind', id: 'a', slot: 'gap', token: 'spacing' },
  ])
  const old = find(a, 'a').h
  const b = change(a, [
    { op: 'bind', id: 'box', slot: 'background', token: null },
    { op: 'detach', id: 'c' },
  ])
  const c = change(b, [
    brand,
    { op: 'mode', id: 'dark' },
    { op: 'token', id: 'medium', token: { type: 'space', value: 20 } },
  ])
  assert.equal(find(c, 'box').fill, '#714757')
  assert.equal(find(c, 'a').h, old + 8)
  assert.equal(find(c, 'c').children![1].fill, '#714757')
  for (const id of ['a', 'b']) assert.equal(find(c, id).children![1].fill, '#abcdef')
  assert.equal(describeLibrary(c).tokens.link.value, '#123456')
  assert.deepEqual(describeLibrary(c).uses.spacing, ['layer:a.gap'])
  assert.equal(serialize(parseDocument(Buffer.from(serialize(c)))), serialize(c))
})
test('F35 · 중첩 정의와 Variant 변경, 문구와 ID 유지, 속성 하나씩 초기화', () => {
  const doc = start()
  const { primary, card } = doc.library!.components
  const a = change(doc, [
    {
      op: 'component',
      id: 'primary',
      component: { ...primary, parts: [{ id: 'badge', component: 'badge', text: '새 항목' }] },
    },
    {
      op: 'component',
      id: 'card',
      component: {
        ...card,
        parts: [{ id: 'action', component: 'primary', variant: 'compact', text: '확인' }],
      },
    },
    insert('left'),
    insert('right'),
  ])
  const { instances } = describeLibrary(a)
  assert.equal(new Set(instances.badge).size, 2)
  const [id, other] = instances.primary
  const child = find(a, id)
  assert.equal(child.h, 30)
  const edited = apply(a, [{ op: 'set', id: child.children![0].id, props: { text: '결제' } }]).doc
  const b = change(edited, [
    { op: 'variant', id, variant: 'disabled' },
    { op: 'bind', id, slot: 'radius', token: 'pill' },
    { op: 'bind', id, slot: 'background', token: 'ink' },
    {
      op: 'component',
      id: 'card',
      component: {
        ...card,
        parts: [{ id: 'action', component: 'primary', variant: 'compact', text: '가입' }],
      },
    },
  ])
  assert.equal(find(b, id).children![0].text, '결제')
  assert.equal(find(b, other).children![0].text, '가입')
  assert.equal(find(b, id).h, 40)
  assert.equal(find(b, id).fill, '#2b252a')
  assert.match(draw(find(b, id)), /rx="20"/)
  const c = change(b, [{ op: 'bind', id, slot: 'background', token: null }])
  assert.equal(find(c, id).fill, '#f2ebee')
  assert.equal(find(c, id).radius, 999)
  const d = change(c, [{ op: 'variant', id, variant: null }])
  assert.equal(find(d, id).h, 30)
  assert.deepEqual(describeLibrary(d).instances.badge, instances.badge)
  const detached = change(d, [{ op: 'component', id: 'card', component: { ...card, parts: [] } }])
  assert.equal(find(detached, id).component, undefined)
  assert.equal(find(detached, id).children![0].text, '결제')
})
test('F35 · 누락, 타입 불일치, 순환과 사용 중인 정의 삭제는 일괄 저장을 막는다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-project-unit-')), 'work.json')
  const api = design(file)
  const doc = change(start(), [
    insert('card1'),
    { op: 'insert', id: 'p', page: 'home', component: 'primary', variant: 'loading' },
  ])
  api.create(doc)
  const original = readFileSync(file)
  const revision = api.revision()
  const { primary } = doc.library!.components
  for (const op of [
    { op: 'token', id: 'accent', token: { type: 'color', alias: 'action' } },
    { op: 'token', id: 'other', token: { type: 'color', alias: 'missing' } },
    { op: 'token', id: 'other', token: { type: 'color', alias: 'corner' } },
    { op: 'deleteToken', id: 'action' },
    { op: 'deleteComponent', id: 'primary' },
    { op: 'variant', id: 'p', variant: 'bogus' },
    { op: 'component', id: 'primary', component: { ...primary, variants: {} } },
    {
      op: 'component',
      id: 'primary',
      component: { ...primary, parts: [{ id: 'self', component: 'primary' }] },
    },
    {
      op: 'component',
      id: 'primary',
      component: { ...primary, parts: [{ id: 'indirect', component: 'card' }] },
    },
    {
      op: 'component',
      id: 'primary',
      component: { ...primary, parts: [{ id: 'bad', component: 'unknown' }] },
    },
    {
      op: 'component',
      id: 'loop',
      component: { ...primary, parts: [{ id: 'self', component: 'loop' }] },
    },
    { op: 'bind', id: 'box', slot: 'gap', token: 'medium' },
  ]) {
    assert.throws(() => api.changes.library([brand, op as LibraryOp], revision))
    assert.deepEqual(readFileSync(file), original)
  }
})
test('F35 · CLI 권한을 일반 작업과 중첩 자식 생성에도 적용한다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-project-unit-')), 'work.json')
  const service = design(file, (a, b, library) => protectLibrary(file, a, b, library))
  const doc = change(start(), [insert('btn', 'primary')])
  const { revision } = service.create(doc)
  assert.throws(
    () => service.changes.apply([{ op: 'set', id: 'btn', props: { variant: 'compact' } }], revision),
    /권한/,
  )
  configure(file, { ...access(file), allowed: ['library'] })
  const component = { ...doc.library!.components.primary, parts: [{ id: 'note', component: 'badge' }] }
  assert.throws(
    () => service.changes.library([{ op: 'component', id: 'primary', component }], revision),
    /add/,
  )
  assert.equal(service.revision(), revision)
})
