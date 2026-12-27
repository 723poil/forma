import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { design } from '../application/design.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { entries, make, prepare, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { changeLibrary as change, describeLibrary, type LibraryOp } from '../src/library.ts'
import { simulate } from '../src/transitions.ts'
import { mergeLibrary } from '../src/merge.ts'
import { draw } from '../src/render.ts'
function initial(): Doc {
  return prepare({
    version: 1,
    name: '작업',
    library: projectLibrary(),
    pages: [
      {
        id: 'home',
        name: '홈',
        children: [
          make('frame', {
            id: 'frame',
            name: '원본',
            x: 75,
            y: 48,
            w: 360,
            h: 220,
            layout: 'vertical',
            children: [
              make('text', { id: 'heading', text: '제목', bindings: { foreground: 'accent' } }),
              make('group', {
                id: 'group',
                children: [make('image', { id: 'art', src: 'knot.png' }), make('rect', { id: 'line' })],
              }),
            ],
          }),
        ],
      },
    ],
  })
}
const register: LibraryOp = { op: 'register', id: 'poster', name: '포스터', layer: 'frame' }
const insert = (id: string, component = 'primary'): LibraryOp => ({
  op: 'insert',
  id,
  component,
  page: 'home',
})
const get = (doc: Doc, id: string) => doc.pages.flatMap(entries).find((e) => e.layer.id === id)!.layer
test('F36 · 전체 트리 복제, 중복 ID 방지와 원본 갱신 시 개별 문구 유지', () => {
  const a = initial()
  const b = change(a, [register, insert('copy1', 'poster'), insert('copy2', 'poster')])
  assert.deepEqual(get(b, 'frame'), get(a, 'frame'))
  const first = get(b, 'copy1'),
    second = get(b, 'copy2')
  assert.equal(first.children![1].children![0].src, 'knot.png')
  assert.notEqual(first.children![0].id, second.children![0].id)
  const custom = first.children![0].id
  const edited = apply(b, [
    { op: 'set', id: custom, props: { text: '개별 문구' } },
    { op: 'set', id: 'heading', props: { text: '변경한 원본' } },
    { op: 'add', id: 'tag', parent: 'frame', type: 'ellipse' },
  ]).doc
  const refreshed = change(edited, [{ ...register, replace: true } as LibraryOp])
  assert.equal(get(refreshed, custom).text, '개별 문구')
  assert.equal(get(refreshed, 'copy2').children![0].text, '변경한 원본')
  assert.equal(get(refreshed, 'copy1').children![2].type, 'ellipse')
  assert.equal(serialize(parseDocument(Buffer.from(serialize(refreshed)))), serialize(refreshed))
  assert.throws(() => change(b, [register]))
  assert.throws(
    () => change(b, [{ op: 'register', layer: 'copy1', name: '순환', id: 'poster', replace: true }]),
    /순환/,
  )
})
test('F36 · 교체한 아이콘을 전환, 지연, 분리 후에도 보존하고 기본값으로 초기화한다', () => {
  const base = initial()
  const primary = base.library!.components.primary
  const a = change(base, [
    {
      op: 'component',
      id: 'primary',
      component: {
        ...primary,
        icons: { start: 'check', end: 'arrow' },
        transitions: [
          ...primary.transitions!,
          { from: 'default', on: 'enter', to: 'compact' },
          { from: 'compact', on: 'leave', to: 'default' },
        ],
      },
    },
    insert('btn'),
    { op: 'icon', id: 'btn', slot: 'start', icon: 'heart' },
  ])
  const serialized = serialize(a)
  const hover = simulate(a, [{ id: 'btn', on: 'enter' }])
  assert.equal(get(hover, 'btn').h, 30)
  const load = simulate(hover, [
    { id: 'btn', on: 'leave' },
    { id: 'btn', on: 'click' },
    { id: 'btn', on: 'delay', ms: 799 },
  ])
  assert.equal(get(load, 'btn').variant, 'loading')
  const done = simulate(load, [{ id: 'btn', on: 'delay', ms: 800 }])
  assert.equal(get(done, 'btn').variant, 'default')
  assert.equal(get(done, 'btn').children![0].glyph, 'heart')
  assert.equal(serialize(a), serialized)
  assert.equal(draw(get(change(a, [{ op: 'detach', id: 'btn' }]), 'btn')), draw(get(a, 'btn')))
  const b = change(a, [
    { op: 'icon', id: 'btn', slot: 'start', icon: null },
    { op: 'icon', id: 'btn', slot: 'end', icon: 'none' },
  ])
  assert.equal(get(b, 'btn').children![0].glyph, 'check')
  assert(get(b, 'btn').children!.at(-1)!.hidden)
  assert.throws(() =>
    change(a, [{ op: 'icon', id: 'btn', slot: 'end', icon: 'bad' } as unknown as LibraryOp]),
  )
})
test('F36 · 잘못된 상태와 대기 순환, 트리 참조를 저장하지 않는다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-rules-')), 'project.json')
  const api = design(file)
  const doc = initial()
  const { revision } = api.create(doc)
  const bytes = readFileSync(file)
  const step = { from: 'default', on: 'delay', ms: 100, to: 'pressed' }
  for (const patch of [
    { transitions: [step, step] },
    { transitions: [step, { ...step, from: 'pressed', to: 'default' }] },
    { transitions: [{ ...step, ms: 1 }] },
    { transitions: [{ ...step, to: 'invalid' }] },
    { transitions: [{ ...step, on: 'wrong' }] },
    { icons: { start: '<script>' } },
    { tree: make('frame', { children: [make('frame', { component: 'primary' })] }) },
    { tree: make('frame', { children: [make('rect', { bindings: { background: 'missing' } })] }) },
  ]) {
    assert.throws(() =>
      api.changes.library(
        [
          {
            op: 'component',
            id: 'primary',
            component: { ...doc.library!.components.primary, ...patch },
          } as LibraryOp,
        ],
        revision,
      ),
    )
    assert.deepEqual(readFileSync(file), bytes)
  }
})
test('F36 · 선택 병합은 트리, 별칭, 변형, 부분 참조를 다시 연결하고 재병합은 동일하다', () => {
  const original = initial()
  const source = change(original, [
    { op: 'token', id: 'accent', token: { type: 'color', value: '#ccee55', dark: '#000011' } },
    { op: 'attach', id: 'frame', component: 'card' },
    register,
  ])
  const target = change(initial(), [insert('local')])
  const before = serialize(target)
  const { doc, rows } = mergeLibrary(target, source, ['poster'])
  assert.equal(serialize(target), before)
  assert(!rows.some((r) => r.id === 'badge'))
  const { tokens, components } = describeLibrary(doc)
  assert.equal(tokens['action-2'].alias, 'accent-2')
  assert.equal(components.poster.tree!.children![0].component, 'card-2')
  assert.equal(components['card-2'].parts![0].component, 'primary-2')
  assert.equal(components['primary-2'].props.background, 'action-2')
  const placed = change(doc, [insert('new', 'poster')])
  assert.equal(get(placed, 'local').fill, '#714757')
  assert.equal(get(placed, 'new').children![0].children![0].fill, '#ccee55')
  assert(mergeLibrary(doc, source, ['poster']).rows.every((r) => r.reuse))
  assert.throws(() => mergeLibrary(target, source, ['missing']))
  const all = mergeLibrary(
    { ...original, library: undefined, pages: [{ id: 'empty', name: '빈 화면', children: [] }] },
    source,
  )
  assert(all.doc.library!.components.badge)
  assert.equal(all.doc.pages[0].children.length, 0)
})
