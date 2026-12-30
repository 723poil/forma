import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, copyFileSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { access, configure, protectLibrary } from '../application/access.ts'
import { design } from '../application/design.ts'
import { readExisting } from '../store.ts'
import { changeLibrary, describeLibrary, themeCSS, type LibraryOp } from '../src/library.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { studio } from '../examples/studio.ts'
import { entries, prepare } from '../src/model.ts'
import { controls, defaults } from '../packages/design-system/catalog.ts'
function setup() {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-library-unit-')), 'forma.json')
  copyFileSync('projects/forma.json', file)
  return { file, ...readExisting(file) }
}
test('F34 · 토큰 변경은 연결된 인스턴스에만 반영하고 분리한 문구와 채우기는 유지한다', () => {
  const doc = changeLibrary(setup().doc, [{ op: 'mode', id: 'light' }])
  const before = structuredClone(doc)
  const copy = changeLibrary(doc, [
    { op: 'detach', id: 'primary' },
    { op: 'token', id: 'brand-color', token: { type: 'color', value: '#445566', dark: '#ddeeff' } },
    {
      op: 'component',
      id: 'primary',
      component: { name: '저장 버튼', props: { ...controls.primary.props, background: 'brand-color' } },
    },
    { op: 'insert', page: 'editor', id: 'inserted', component: 'primary', text: '결제 확인' },
  ])
  const data = describeLibrary(copy)
  assert.deepEqual(data.uses['brand-color'], ['primary.background'])
  assert.deepEqual(data.instances.primary, ['export', 'inserted', 'save'])
  const find = (id: string) => copy.pages.flatMap(entries).find((e) => e.layer.id === id)!.layer
  assert.equal(find('export').fill, '#445566')
  assert.equal(find('primary').fill, '#2b252a')
  assert.equal(find('inserted').children![0].text, '결제 확인')
  assert.match(themeCSS(copy), /--ds-primary-background: light-dark\(#445566, #ddeeff\)/)
  assert.deepEqual(doc, before)
  assert.deepEqual(parseDocument(Buffer.from(serialize(copy))), copy)
  assert.throws(() => changeLibrary(copy, [{ op: 'deleteToken', id: 'brand-color' }]), /토큰/)
})
test('F34 · 잘못된 타입과 참조, 필수 정의 삭제, 임의 CSS, 충돌 시 원문 보존', () => {
  const { file, revision, doc } = setup()
  const bytes = readFileSync(file)
  const api = design(file)
  const valid: LibraryOp = { op: 'token', id: 'tree-indent', token: { type: 'space', value: 19 } }
  for (const invalid of [
    { op: 'token', id: 'z-menu', token: { type: 'level', value: 0 } },
    { op: 'token', id: 'text-title', token: { type: 'space', value: 20 } },
    { op: 'token', id: 'bad', token: { type: 'font', value: 'url(file)' } },
    { op: 'token', id: 'ink', token: { type: 'color', value: 'red', dark: '#333333' } },
    {
      op: 'component',
      id: 'custom',
      component: { name: '버튼', props: { background: 'radius-input' } },
    },
    { op: 'component', id: 'custom', component: { name: '버튼', props: { height: 'unknown' } } },
    { op: 'attach', id: 'export', component: 'unknown' },
    { op: 'deleteComponent', id: 'button' },
    { op: 'deleteToken', id: 'space-8' },
    { op: 'insert', page: 'system', id: 'export', component: 'primary' },
    { op: 'token', id: '__proto__', token: { type: 'space', value: 14 } },
    { op: 'unknown' },
  ]) {
    assert.throws(() => api.changes.library([valid, invalid as LibraryOp], revision))
    assert.deepEqual(readFileSync(file), bytes)
  }
  assert.throws(() => api.changes.library([valid], 'old'), /변경/)
  assert.deepEqual(readFileSync(file), bytes)
  const locked = structuredClone(doc)
  locked.pages[0].children[0].locked = true
  assert.throws(() => changeLibrary(locked, [{ op: 'detach', id: 'export' }]))
  assert.throws(() => changeLibrary(locked, [{ op: 'deleteToken', id: 'ink' }]))
})
test('F34 · 기존 v1 호환, 새 라이브러리 버전 거부와 CSS 생성 격리', () => {
  const plain = prepare(studio())
  assert.deepEqual(parseDocument(Buffer.from(serialize(plain))), plain)
  const { doc } = setup()
  const original = structuredClone(doc)
  const old = structuredClone(doc)
  delete old.library
  for (const { layer } of old.pages.flatMap(entries)) {
    delete layer.component
    delete layer.frameMode
    delete layer.variant
    delete layer.bindings
  }
  assert.deepEqual(parseDocument(Buffer.from(serialize(old))), old)
  assert.equal(themeCSS(old), themeCSS(original))
  const next = { ...doc, library: { ...doc.library, version: 2 } }
  assert.throws(() => parseDocument(Buffer.from(JSON.stringify(next))), /버전/)
  assert.deepEqual(doc, original)
})
test('F34 · 공개 설정은 기본 작업으로 견본과 참조를 우회 변경하는 경우도 검사한다', () => {
  const { doc, file, revision } = setup()
  const service = design(file, (a, b) => protectLibrary(file, a, b))
  const board = doc.pages[1].children[0]
  const children = structuredClone(board.children!)
  children.find((child) => child.id === 'token-light-accent')!.fill = '#334455'
  const ops = [{ op: 'set', id: board.id, props: { children } }]
  assert.throws(() => service.changes.apply(ops, revision), /권한/)
  assert.throws(
    () => service.changes.apply([{ op: 'set', id: 'primary', props: { component: 'input' } }], revision),
    /권한/,
  )
  assert.equal(service.revision(), revision)
  configure(file, { ...access(file), allowed: ['read', 'edit', 'library'] })
  assert.throws(() =>
    service.changes.apply([{ op: 'set', id: 'primary', props: { component: 'missing' } }], revision),
  )
  service.changes.apply([{ op: 'set', id: 'token-light-accent', props: { fill: '#334455' } }], revision)
  assert.equal(service.read().library().tokens.accent.value, '#334455')
})
test('F34 · 화면은 공통 컨트롤과 정의된 토큰만 사용한다', () => {
  const source = (file: string) => readFileSync(file, 'utf8')
  for (const name of readdirSync('src').filter((name) => name.endsWith('.tsx')))
    assert.doesNotMatch(
      source('src/' + name),
      /<(?:button|input|textarea|select|aside)\b|role="dialog"/,
      name,
    )
  const root = 'packages/design-system/'
  const sheets = [
    'src/style.css',
    'src/library.css',
    root + 'foundation.css',
    ...readdirSync(root + 'components')
      .filter((n) => n.endsWith('.css'))
      .map((n) => root + 'components/' + n),
  ]
  const app = sheets.map(source).join('\n')
  assert.doesNotMatch(
    app.replaceAll(/@(media|container).*\{/g, ''),
    /\d(px|ms)\b|#[0-9a-f]{6}|z-index:\s*\d|font-weight:\s*\d/,
  )
  const all = app + ['tokens', 'palette'].map((n) => source(root + n + '.css')).join('\n')
  const declared = new Set(Array.from(all.matchAll(/(--[\w-]+):/g), (m) => m[1]))
  for (const [, name] of all.matchAll(/var\((--[\w-]+)/g)) assert(declared.has(name), name)
  for (const [id, component] of Object.entries(controls))
    for (const slot of Object.keys(component.props))
      assert(
        (app + source(root + 'tokens.css')).includes('var(--ds-' + id + '-' + slot + ')'),
        id + '.' + slot,
      )
  for (const key of Object.keys(defaults))
    assert(
      all.includes('var(--' + key + ')') || source('src/app.tsx').includes('var(--' + key + ')'),
      key,
    )
})

test('F34 · 자체 시안의 프레임, 글자와 채우기는 공통 정의를 참조한다', () => {
  const { doc } = setup()
  const { components } = describeLibrary(doc)
  for (const page of doc.pages) {
    for (const { layer, parent } of entries(page)) {
      if (layer.type === 'frame') assert.ok(layer.component, layer.id)
      if (layer.stroke !== 'none') {
        assert.ok(layer.bindings?.stroke && layer.bindings.strokeWidth, layer.id)
      }
      if (/^token-(light|dark)-/.test(layer.id)) {
        assert.equal(layer.bindings?.background, undefined, layer.id)
        continue
      }
      const owner = layer.type === 'text' && 'type' in parent ? parent : layer
      const component = owner.component && components[owner.component]
      const refs = {
        ...(component ? component.props : {}),
        ...owner.bindings,
        ...layer.bindings,
      }
      if (layer.type === 'text') {
        assert.ok(refs.foreground && refs.weight, layer.id)
        assert.ok(refs.fontSize, layer.id)
      } else if (['frame', 'rect', 'ellipse', 'path'].includes(layer.type) && layer.fill !== 'none') {
        assert.ok(refs.background, layer.id)
      }
    }
  }
})

test('F34 · 동작 버튼의 색, 높이와 문구가 재열기 후에도 연결되고 가운데에 놓인다', () => {
  const { doc } = setup()
  const changed = changeLibrary(doc, [
    { op: 'mode', id: 'light' },
    { op: 'token', id: 'accent', token: { type: 'color', value: '#664499', dark: '#ffeedd' } },
    { op: 'token', id: 'control-action', token: { type: 'size', value: 44 } },
  ])
  const layers = new Map(changed.pages.flatMap(entries).map(({ layer }) => [layer.id, layer]))
  layers.get('shared-20')!.text = '저장하기'
  const reopened = parseDocument(Buffer.from(serialize(prepare(changed))))
  const buttons = reopened.pages
    .flatMap(entries)
    .map(({ layer }) => layer)
    .filter((layer) => layer.component === 'action' && layer.variant === 'accent')
  assert.ok(buttons.length >= 4)
  for (const button of buttons) {
    const label = button.children![0]
    assert.equal(button.fill, '#664499')
    assert.equal(button.h, 44)
    assert.equal(label.align, 'center')
    assert.equal(label.labelFit, true)
    assert.equal(label.x * 2 + label.w, button.w)
    assert.equal(label.y * 2 + label.h, button.h)
  }
  assert.equal(buttons.find((x) => x.id === 'shared-19')?.children![0].text, '저장하기')
  assert.equal(buttons.find((x) => x.id === 'shared-22')?.children![0].text, '파일 열기…')
})

test('F34 · 본문 토큰 변경이 모든 페이지의 연결된 문구에 반영된다', () => {
  const { doc } = setup()
  const changed = changeLibrary(doc, [
    { op: 'token', id: 'text-body', token: { type: 'text', value: 12 } },
    { op: 'token', id: 'radius-input', token: { type: 'radius', value: 7 } },
  ])
  for (const page of changed.pages) {
    const layers = entries(page).map(({ layer }) => layer)
    const labels = layers.filter(
      (layer) => layer.type === 'text' && layer.bindings?.fontSize === 'text-body',
    )
    assert.ok(labels.length, page.id)
    for (const label of labels) assert.equal(label.fontSize, 12, label.id)
    for (const field of layers.filter((layer) => layer.component === 'number')) {
      assert.equal(field.radius, 7, field.id)
    }
  }
})
