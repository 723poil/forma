import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { make, prepare, entries, type Doc, type Layer } from '../src/model.ts'
import { apply, previewFrame, wrapSelection, type Operation } from '../src/ops.ts'

function example() {
  const blank: Doc = { version: 1, name: 'test', pages: [{ id: 'p', name: 'p', children: [] }] }
  return apply(blank, JSON.parse(readFileSync('examples/responsive.json', 'utf8'))).doc
}
const get = (doc: Doc, id: string) => doc.pages.flatMap(entries).find((e) => e.layer.id === id)!.layer
const set = (doc: Doc, id: string, props: Operation['props']) =>
  apply(doc, [{ op: 'set', id, props }]).doc

test('F03 · 양축의 다섯 모드와 소수점 왕복, 기준 보존', () => {
  const children = (['start', 'end', 'both', 'center', 'scale'] as const).map((pin) =>
    make('rect', { x: 39, y: 36, w: 78, h: 72, pinX: pin, pinY: pin }),
  )
  const parent = make('frame', { id: 'frame', w: 390, h: 360, children })
  const doc = prepare({ version: 1, name: 'test', pages: [{ name: 'p', id: 'p', children: [parent] }] })
  const before = structuredClone(doc)
  const sized = previewFrame(doc, 'frame', 430, 400)
  assert.deepEqual(
    sized.frame.children!.map((l) => [l.x, l.y, l.w, l.h]),
    [
      [39, 36, 78, 72],
      [79, 76, 78, 72],
      [39, 36, 118, 112],
      [59, 56, 78, 72],
      [43, 40, 86, 80],
    ],
  )
  assert.deepEqual(doc, before)
  let next = doc
  for (let i = 0; i < 10; i++) {
    next = set(next, 'frame', { w: 427.25, h: 311.77 })
    next = set(next, 'frame', { w: 390, h: 360 })
  }
  assert.deepEqual(next, before)
})
test('F03 · 상하좌우 기준과 F02 크기 제한을 적용하고 해제한다', () => {
  const doc = example()
  for (const [mode, x] of [
    ['start', 350],
    ['end', 374],
    ['center', 362],
    ['both', 350],
    ['scale', 385.897],
  ] as const) {
    const pinned = set(doc, 'nav-close', { pinX: mode })
    const limited = set(pinned, 'nav-close', { minW: 40, maxW: 40 })
    const resized = set(limited, 'signup-screen', { w: 430 })
    const icon = get(resized, 'nav-close')
    assert.deepEqual([icon.x, icon.w], [x, 40])
  }
  const capped = previewFrame(doc, 'signup-screen', 540).doc
  assert.deepEqual([get(capped, 'policy-card').w, get(capped, 'policy-card').x], [390, 20])
  const original = previewFrame(capped, 'signup-screen', 390).doc
  assert.deepEqual(original, doc)
})
test('F03 · 가로 고정 후 F02 재분배, F01 높이 측정 후 절대 위치 계산', () => {
  const doc = example()
  for (const [w, cardW, termsW, h] of [
    [430, 390, 238, 24],
    [390, 350, 198, 48],
    [300, 260, 108, 72],
    [250, 240, 94, 72],
  ]) {
    const { doc: next } = previewFrame(doc, 'signup-screen', w)
    const card = get(next, 'policy-card'),
      copy = get(next, 'policy-copy'),
      dot = get(next, 'policy-dot')
    assert.deepEqual(
      [card.x, card.w, card.h, copy.w, copy.h, dot.x, dot.y],
      [20, cardW, h + 40, termsW, h, cardW - 16, h + 24],
    )
    assert.equal(get(next, 'policy-title').w, Math.min(100, (cardW - 52) / 2))
    assert.deepEqual(prepare(structuredClone(next)), next)
  }
})
test('F03 · 직접 편집한 축만 갱신하고 고정 해제와 자동 배치 전환을 처리한다', () => {
  const doc = set(example(), 'signup-screen', { w: 430, h: 400 })
  const moved = set(doc, 'signup-btn', { x: 25, w: 375 })
  assert.deepEqual(get(moved, 'signup-btn').pinBaseX, { parent: 430, start: 25, size: 375 })
  assert.deepEqual(get(moved, 'signup-btn').pinBaseY, { parent: 360, start: 300, size: 40 })
  const back = set(moved, 'signup-screen', { w: 390, h: 360 })
  assert.equal(get(back, 'signup-btn').w, 335)
  const free = set(back, 'signup-btn', { pinX: null })
  assert(!Object.hasOwn(get(free, 'signup-btn'), 'pinBaseX'))
  const flow = set(free, 'signup-screen', { layout: 'vertical' })
  assert(!get(flow, 'nav-close').pinX)
  const wrapped = wrapSelection(free.pages[1], ['nav-close', 'nav-back'])
  assert(!entries(wrapped.page).find((e) => e.layer.id === 'nav-close')!.layer.pinX)
  const relative = set(doc, 'policy-dot', { absolute: false })
  assert(!get(relative, 'policy-dot').pinY)
  assert.throws(() => set(doc, 'policy-copy', { pinX: 'end' }), /고정점/)
  assert.throws(() => set(doc, 'signup-screen', { pinY: 'both' }), /고정점/)
})
test('F03 · 잘못된 기준, 시험 크기, 잠금, 일괄 지정', () => {
  const doc = example(),
    before = structuredClone(doc)
  for (const base of [
    null,
    {},
    { parent: 0, start: 1, size: 20 },
    { parent: 390, start: Infinity, size: 10 },
    { parent: 1, start: 1, size: 1, other: 1 },
  ]) {
    const bad = structuredClone(doc)
    get(bad, 'nav-close').pinBaseX = base as Layer['pinBaseX']
    assert.throws(() => prepare(bad), /pinBaseX/)
  }
  assert.throws(() => previewFrame(doc, 'signup-screen', 0))
  assert.throws(() => previewFrame(doc, 'nav-title', 320))
  assert.deepEqual(doc, before)
  const locked = set(doc, 'signup-screen', { locked: true })
  assert.equal(previewFrame(locked, 'signup-screen', 430).locked, true)
  assert.throws(() => set(locked, 'signup-screen', { w: 430 }), /잠긴/)
  const result = apply(doc, [
    { op: 'set', id: 'nav-close', props: { x: 340, pinX: 'end' } },
    { op: 'set', id: 'signup-screen', props: { w: 430 } },
  ]).doc
  assert.equal(get(result, 'nav-close').x, 380)
})

test('F03 · 부모 크기를 바꾼 뒤 고정점을 변경하는 일괄 편집도 순차 편집과 같다', () => {
  const doc = example()
  for (const props of [{ pinX: 'center' }, { pinX: null }, { w: 30 }] as const) {
    const batch = apply(doc, [
      { op: 'set', id: 'signup-screen', props: { w: 430 } },
      { op: 'set', id: 'nav-close', props },
    ]).doc
    const separate = set(set(doc, 'signup-screen', { w: 430 }), 'nav-close', props)
    assert.equal(get(batch, 'nav-close').x, 390)
    assert.deepEqual(batch, separate)
  }
})

test('F03 · 내용 맞춤과 고정점 전환, 높이를 비운 중첩 프레임 미리보기', () => {
  const doc = example()
  const { frame } = previewFrame(doc, 'policy-card', 260)
  assert.deepEqual([frame.h, frame.heightMode], [112, 'hug'])
  const pinned = set(doc, 'policy-card', { pinY: 'both' })
  assert.equal(get(pinned, 'policy-card').heightMode, 'fixed')
  const hug = set(pinned, 'policy-card', { heightMode: 'hug' })
  assert.equal(get(hug, 'policy-card').pinY, undefined)
  assert.equal(get(hug, 'policy-card').pinBaseY, undefined)
  assert.throws(() => set(doc, 'policy-card', { pinY: 'scale', heightMode: 'hug' }), /고정/)
})
