import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { access, configure } from '../application/access.ts'
import { write, readExisting } from '../store.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { make, entries, prepare, type Doc } from '../src/model.ts'
import { changeLibrary, describeLibrary, layerTheme, type LibraryOp } from '../src/library.ts'
import { mergeLibrary } from '../src/merge.ts'
import { serialize, parseDocument } from '../src/format.ts'
import { previewFrame } from '../src/ops.ts'
import { draw } from '../src/render.ts'
import type { SharedStyle } from '../packages/design-system/catalog.ts'
const shared: SharedStyle = {
  name: '카드',
  props: { background: 'panel', foreground: 'ink', fontSize: 'body', weight: 'mediumweight' },
  stroke: 'edge',
  strokeWidth: 2,
  shadow: 'action',
  effects: [{ type: 'shadow', blur: 8, x: 0, y: 4, color: '#000000' }],
}
function base(): Doc {
  return prepare({
    version: 1,
    name: '모드',
    pages: [
      {
        id: 'home',
        name: '화면',
        children: [
          make('frame', {
            id: 'outer',
            children: [
              make('frame', {
                id: 'inner',
                children: [
                  make('text', { id: 'text', text: '본문' }),
                  make('rect', { id: 'icon', fill: '#dd1155' }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  })
}
function sample() {
  return changeLibrary(base(), [
    { op: 'init' },
    { op: 'token', id: 'edge', token: { type: 'color', value: '#9c9c9c' } },
    { op: 'style', id: 'card-style', style: shared },
    { op: 'useStyle', id: 'inner', style: 'card-style' },
    { op: 'frameMode', id: 'outer', mode: 'dark' },
  ])
}
function find(doc: Doc, id: string) {
  return doc.pages.flatMap(entries).find((e) => e.layer.id === id)!.layer
}
test('F22 상위 프레임 모드, 개별 연결, 다크 값 누락과 원래 참조 보존', () => {
  const doc = sample(),
    original = serialize(doc)
  const card = find(doc, 'inner'),
    text = find(doc, 'text')
  assert.equal(text.fill, '#fffefe')
  assert.equal(text.fontSize, 14)
  assert.equal(text.weight, 550)
  assert.equal(card.fill, '#342c31')
  assert.equal(card.stroke, '#9c9c9c')
  assert.equal(card.strokeWidth, 2)
  assert.equal(find(doc, 'icon').fill, '#dd1155')
  assert.equal(layerTheme(doc, 'text').refs.foreground, 'ink')
  assert.equal(layerTheme(doc, 'inner').modeSource, 'outer')
  assert.deepEqual(layerTheme(doc, 'inner').missingDark, ['edge'])
  assert.deepEqual(describeLibrary(doc).uses.edge, ['style:card-style.stroke'])
  assert.deepEqual(describeLibrary(doc).styleUses['card-style'], ['inner'])
  assert.equal(serialize(parseDocument(Buffer.from(original))), original)
  const next = changeLibrary(doc, [
    { op: 'mode', id: 'dark' },
    { op: 'frameMode', id: 'inner', mode: 'light' },
    { op: 'bind', id: 'inner', slot: 'background', token: 'accent' },
    { op: 'bind', id: 'text', slot: 'foreground', token: 'muted' },
  ])
  assert.equal(find(next, 'inner').fill, '#714757')
  assert.equal(find(next, 'text').fill, '#71676c')
  const inherited = changeLibrary(next, [{ op: 'frameMode', id: 'inner', mode: null }])
  assert.equal(find(inherited, 'inner').fill, '#e2b5c6')
  assert.equal(find(inherited, 'text').fill, '#b9aeb4')
  const trial = previewFrame(doc, 'outer', 420, undefined, 'light')
  assert.equal(find(trial.doc, 'inner').fill, '#ffffff')
  assert.match(draw(trial.frame), /#714757/)
  assert.equal(serialize(doc), original)
})
test('F22 잘못된 모드, 참조, 효과와 사용 중인 스타일 삭제를 거부한다', () => {
  const doc = sample(),
    original = serialize(doc)
  const invalid: LibraryOp[] = [
    { op: 'frameMode', id: 'icon', mode: 'dark' },
    { op: 'frameMode', id: 'inner', mode: 'x' } as unknown as LibraryOp,
    { op: 'useStyle', id: 'inner', style: 'none' },
    { op: 'useStyle', id: 'icon', style: 'card-style' },
    { op: 'style', id: 'bad', style: { ...shared, stroke: 'body' } },
    { op: 'style', id: 'bad', style: { ...shared, effects: [{ type: 'blur', blur: -2 }] } },
    { op: 'deleteStyle', id: 'card-style' },
    { op: 'deleteToken', id: 'edge' },
  ]
  for (const op of invalid) {
    assert.throws(() => changeLibrary(doc, [{ op: 'mode', id: 'dark' }, op]), JSON.stringify(op))
    assert.equal(serialize(doc), original)
  }
  const detached = changeLibrary(doc, [
    { op: 'useStyle', id: 'inner', style: null },
    { op: 'deleteStyle', id: 'card-style' },
  ])
  assert.equal(detached.library?.styles, undefined)
  assert.deepEqual(find(detached, 'inner').effects, find(doc, 'inner').effects)
  assert.equal(find(detached, 'inner').fill, '#342c31')
})
test('F22 공유 스타일과 연결한 트리를 병합할 때 충돌한 이름과 토큰을 함께 바꾼다', () => {
  const source = changeLibrary(sample(), [{ op: 'register', id: 'tile', layer: 'inner', name: '타일' }])
  const target = changeLibrary(sample(), [
    { op: 'token', id: 'edge', token: { type: 'color', value: '#fefefe' } },
    { op: 'style', id: 'card-style', style: { ...shared, name: '다른 카드' } },
  ])
  const { doc } = mergeLibrary(target, source, ['tile'])
  assert.equal(doc.library?.components.tile.tree?.sharedStyle, 'card-style-2')
  assert.equal(doc.library?.styles?.['card-style-2'].stroke, 'edge-2')
  assert.equal(doc.library?.styles?.['card-style'].stroke, 'edge')
  const next = changeLibrary(doc, [{ op: 'insert', id: 'copy', component: 'tile', page: 'home' }])
  assert.equal(find(next, 'copy').stroke, '#9c9c9c')
})

test('F22 CLI 스타일 생성, 모드 변경, 리비전 충돌과 원본 보존', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-mode-')), 'work.json')
  const seed = write(changeLibrary(base(), [{ op: 'init' }]), null, file)
  const run = (rev: string, ops: LibraryOp[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', 'library-apply', '-', '--revision', rev], {
        env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: 'workspace' },
        input: JSON.stringify(ops),
        stdio: 'pipe',
        encoding: 'utf8',
      }),
    )
  const ops: LibraryOp[] = [
    { op: 'token', id: 'edge', token: { type: 'color', value: '#9c9c9c' } },
    { op: 'style', id: 'card-style', style: shared },
    { op: 'useStyle', id: 'inner', style: 'card-style' },
    { op: 'frameMode', id: 'outer', mode: 'dark' },
  ]
  assert.throws(() => run(seed.revision, ops), /허용/)
  configure(file, { ...access(file), allowed: ['read', 'library', 'edit', 'remove'] })
  const { revision } = run(seed.revision, ops)
  const saved = readExisting(file)
  assert.equal(saved.revision, revision)
  assert.equal(find(saved.doc, 'inner').fill, '#342c31')
  const before = readFileSync(file)
  assert.throws(() => run(seed.revision, [{ op: 'mode', id: 'light' }]), /변경/)
  assert.throws(
    () =>
      run(revision, [
        { op: 'frameMode', id: 'outer', mode: null },
        { op: 'deleteStyle', id: 'card-style' },
      ]),
    /공유 스타일/,
  )
  assert.deepEqual(readFileSync(file), before)
})

test('F22 선 색과 두께는 컴포넌트, 공유 스타일, 개별 연결 순으로 적용한다', () => {
  const doc = changeLibrary(sample(), [
    { op: 'token', id: 'pen', token: { type: 'stroke', value: 1.75 } },
    {
      op: 'component',
      id: 'outlined',
      component: {
        name: '윤곽선',
        props: { stroke: 'ink', strokeWidth: 'pen' },
      },
    },
    { op: 'attach', id: 'inner', component: 'outlined' },
  ])
  assert.equal(find(doc, 'inner').stroke, '#9c9c9c')
  assert.equal(find(doc, 'inner').strokeWidth, 2)
  assert.equal(layerTheme(doc, 'inner').refs.strokeWidth, undefined)
  const bound = changeLibrary(doc, [
    { op: 'bind', id: 'inner', slot: 'stroke', token: 'action' },
    { op: 'bind', id: 'inner', slot: 'strokeWidth', token: 'pen' },
  ])
  assert.equal(find(bound, 'inner').stroke, '#e2b5c6')
  assert.equal(find(bound, 'inner').strokeWidth, 1.75)
  const reset = changeLibrary(bound, [
    { op: 'bind', id: 'inner', slot: 'stroke', token: null },
    { op: 'bind', id: 'inner', slot: 'strokeWidth', token: null },
  ])
  assert.equal(find(reset, 'inner').stroke, '#9c9c9c')
  assert.equal(find(reset, 'inner').strokeWidth, 2)
})

test('F34 자체 시안의 모드 상속과 선, 경로, 글자 토큰을 저장하고 출력한다', () => {
  const original = readExisting('projects/forma.json').doc
  const raw = serialize(original)
  const doc = changeLibrary(original, [
    { op: 'mode', id: 'dark' },
    { op: 'token', id: 'accent', token: { type: 'color', value: '#123456', dark: '#abcdef' } },
    { op: 'token', id: 'icon-stroke', token: { type: 'stroke', value: 2.25 } },
    { op: 'token', id: 'text-mini-2-97', token: { type: 'text', value: 1 } },
    { op: 'token', id: 'text-display-92-64', token: { type: 'text', value: 84 } },
  ])
  const saved = parseDocument(Buffer.from(serialize(doc)))
  assert.equal(find(saved, 'base-158').stroke, '#f3edf0')
  assert.equal(find(saved, 'base-art-contact-label').fill, '#ffffff')
  assert.equal(find(saved, 'document-tabs').fill, '#f3edf0')
  assert.equal(find(saved, 'design-mode').fill, '#f3edf0')
  assert.equal(find(saved, 'base-153').fill, '#abcdef')
  const light = previewFrame(saved, 'editor-screen', undefined, undefined, 'light')
  assert.equal(find(light.doc, 'base-153').fill, '#123456')
  assert.equal(find(light.doc, 'base-158').stroke, '#2b252a')
  assert.equal(find(saved, 'editor-screen').frameMode, undefined)
  assert.equal(find(saved, 'base-153').fill, '#abcdef')
  assert.equal(find(saved, 'design-mode').text, find(light.doc, 'design-mode').text)
  assert.doesNotMatch(find(saved, 'design-mode').text!, /라이트|다크/)
  assert.equal(find(saved, 'mini-base-56').fontSize, 1)
  assert.equal(find(saved, 'preview-art-title').fontSize, 84)
  assert.equal(find(saved, 'theme-demo-light-icon').stroke, '#123456')
  assert.equal(find(saved, 'theme-demo-dark-icon').stroke, '#abcdef')
  assert.equal(find(saved, 'theme-demo-dark-field').stroke, '#51474d')
  assert.equal(find(saved, 'theme-demo-light-field').stroke, '#d8d0d4')
  assert.match(draw(find(saved, 'theme-demo-dark-icon')), /stroke="#abcdef" stroke-width="2.25"/)
  const trial = previewFrame(saved, 'theme-demo-dark', undefined, undefined, 'light')
  assert.equal(find(trial.doc, 'theme-demo-dark-icon').stroke, '#123456')
  assert.equal(find(saved, 'theme-demo-dark-icon').stroke, '#abcdef')
  for (const op of [
    { op: 'bind', id: 'base-158', slot: 'stroke', token: 'icon-stroke' },
    { op: 'bind', id: 'base-158', slot: 'strokeWidth', token: 'accent' },
    { op: 'bind', id: 'token-light-ink', slot: 'background', token: 'accent' },
    { op: 'token', id: 'text-body', token: { type: 'text', value: 2001 } },
  ] as const)
    assert.throws(() => changeLibrary(original, [op]))
  assert.equal(serialize(original), raw)
})

test('F22 내장 아이콘은 기존 기본 두께와 연결한 선 굵기를 구분한다', () => {
  const start = base()
  const icon = find(start, 'icon')
  icon.glyph = 'search'
  assert.match(draw(icon), /stroke-width="2"/)
  const next = changeLibrary(start, [
    { op: 'init' },
    { op: 'token', id: 'pen', token: { type: 'stroke', value: 2.5 } },
    { op: 'bind', id: 'icon', slot: 'strokeWidth', token: 'pen' },
    { op: 'bind', id: 'icon', slot: 'background', token: 'action' },
    { op: 'mode', id: 'dark' },
  ])
  assert.match(draw(find(next, 'icon')), /stroke="#e2b5c6" stroke-width="2.5"/)
})
