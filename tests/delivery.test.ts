import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { connections } from '../src/prototype.ts'
import { inspectLayers } from '../src/inspection.ts'
import { apply } from '../src/ops.ts'
import { make, prepare, type Doc } from '../src/model.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { changeLibrary } from '../src/library.ts'
import { draw } from '../src/render.ts'

const example = (name: string) =>
  apply(
    { version: 1, name: '예제', pages: [] },
    JSON.parse(readFileSync('examples/' + name + '.json', 'utf8')),
  ).doc
const set = (doc: Doc, id: string, props: Record<string, unknown>) =>
  apply(doc, [{ op: 'set', id, props }]).doc
test('F25 시작 프레임, 복제와 이동, 이름 변경, 연결 해제와 목적지 누락', () => {
  const doc = example('prototype')
  const before = serialize(doc)
  assert.equal(connections(doc).start, 'welcome')
  assert.equal(connections(doc).links.length, 5)
  assert(!draw(doc.pages[0].children[0]).includes('interaction'))
  const renamed = set(doc, 'feed', { name: '목록' })
  const copy = apply(renamed, [{ op: 'duplicate', id: 'welcome', newId: 'second' }]).doc
  assert.equal(connections(copy).start, 'welcome')
  assert.equal(connections(copy).links.filter((l) => l.target === 'feed' && !l.broken).length, 2)
  const removed = apply(renamed, [{ op: 'remove', id: 'feed' }]).doc
  assert.deepEqual(
    connections(removed)
      .links.filter((l) => l.broken)
      .map((l) => l.source),
    ['enter'],
  )
  assert(
    !connections(set(removed, 'enter', { interaction: null })).links.some((l) => l.source === 'enter'),
  )
  assert.throws(() => set(doc, 'feed', { flowStart: true }), /시작 화면/)
  assert.throws(() => set(doc, 'logo', { flowStart: true }))
  assert.equal(serialize(parseDocument(Buffer.from(before))), before)
  assert.equal(serialize(doc), before)
})
test('F26 전환 값 검증과 잘못된 링크의 원본 보존', () => {
  const doc = example('prototype')
  const before = serialize(doc)
  const base = { action: 'overlay', trigger: 'click', target: 'detail' }
  for (const patch of [
    { duration: 5001 },
    { duration: -1 },
    { duration: 1.5 },
    { position: 'up' },
    { transition: 'jump' },
    { trigger: 'enter' },
    { target: '../bad' },
    { action: 'back' },
    { url: 'external' },
  ]) {
    assert.throws(() => set(doc, 'details', { interaction: { ...base, ...patch } }))
  }
  assert.equal(serialize(doc), before)
})
test('F27 크기와 채우기, 문서 좌표, 두 레이어 간격, 색과 토큰', () => {
  const doc = example('auto-layout')
  const before = serialize(doc)
  const [button, label] = inspectLayers(doc, ['plan-action', 'plan-action-label']).layers
  assert.deepEqual(button.local, { x: 32, y: 303, w: 356, h: 54 })
  assert.equal(button.layout.widthMode, 'fill')
  assert.equal(button.insets?.right, 32)
  assert.equal(label.typography?.size, 17)
  assert.equal(label.document.x, label.local.x + 32)
  assert.equal(button.style.fill, '#345BFA')
  assert.equal(inspectLayers(doc, ['plan-benefits', 'plan-action']).distance?.y, 24)
  const wider = set(doc, 'plan', { w: 480 })
  const result = inspectLayers(wider, ['plan-action']).layers[0]
  assert.equal(result.local.w, 416)
  assert.equal(result.layout.widthMode, 'fill')
  const linked = changeLibrary(doc, [
    { op: 'init' },
    { op: 'bind', id: 'plan-action', slot: 'background', token: 'accent' },
  ])
  const resolved = inspectLayers(linked, ['plan-action']).layers[0]
  assert.equal(resolved.tokens?.refs.background, 'accent')
  assert.equal(resolved.tokens?.resolved.background, resolved.style.fill)
  assert.equal(serialize(doc), before)
})
test('F27 명세는 이미지 본문, 사용자 경로와 텍스트를 포함하지 않는다', () => {
  const doc = prepare({
    version: 1,
    name: '문서',
    pages: [
      {
        name: '홈',
        id: 'home',
        children: [
          make('frame', {
            id: 'f',
            name: '/Users/private',
            children: [
              make('image', { id: 'img', src: 'data:image/png;base64,QUJDRA==' }),
              make('text', { id: 't', text: '/Users/example' }),
            ],
          }),
        ],
      },
    ],
  })
  const spec = inspectLayers(doc, ['f', 'img', 't'])
  assert.equal(spec.layers[0].export.assets[0].format, 'png')
  assert.doesNotMatch(JSON.stringify(spec), /QUJDRA|data:image|\/Users\//)
  assert.throws(() => inspectLayers(doc, ['missing']))
})
