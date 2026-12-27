import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare, type Doc, type Layer } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { draw } from '../src/render.ts'
import { exportBounds } from '../src/paint.ts'
import { copyTree, syncTree } from '../src/componentTree.ts'
import { pack, unpack } from '../application/bundle.ts'
import { write } from '../store.ts'

function fixture(): Doc {
  const children = [
    make('image', {
      id: 'photo',
      src: 'knot.png',
      x: 10,
      y: 30,
      w: 300,
      h: 140,
      imageFit: 'crop',
      imageZoom: 180,
    }),
    make('rect', {
      id: 'shape',
      x: 70,
      y: 40,
      w: 80,
      h: 90,
      corners: [10, 20, 30, 40],
      fill: '#deadbe',
    }),
    make('text', { id: 'label', x: 75, y: 45 }),
  ]
  return prepare({
    version: 1,
    name: '사진',
    pages: [
      { id: 'p', name: '시안', children },
      { id: 'q', name: '사본', children: [] },
    ],
  })
}
const group = { op: 'group', ids: ['label', 'photo', 'shape'], maskId: 'shape', newId: 'masked' }
const masked = () => apply(fixture(), [group]).doc
test('F18 · 도형 이동과 순서, 모서리, 숨김, 해제 후 좌표', () => {
  const doc = masked()
  const layer = doc.pages[0].children[0]
  assert.deepEqual(exportBounds([layer], 'effects'), { x: 70, y: 40, w: 80, h: 90 })
  assert.match(draw(layer), /<path d="M10 0/)
  assert.doesNotMatch(draw(layer), /#deadbe/)
  const moved = apply(doc, [
    { op: 'move', id: 'shape', dx: 3, dy: -2 },
    { op: 'reorder', id: 'shape', delta: 1 },
  ]).doc
  const changed = moved.pages[0].children[0]
  assert.match(draw(changed, false, '', 'preview-'), /id="preview-shape-masked".*translate\(3 -2\)/)
  assert.deepEqual(exportBounds([changed], 'effects'), { x: 73, y: 38, w: 80, h: 90 })
  const hidden = apply(moved, [{ op: 'set', id: 'shape', props: { hidden: true } }]).doc
  assert.equal(draw(hidden.pages[0].children[0]), '')
  assert.deepEqual(apply(doc, [{ op: 'ungroup', id: 'masked' }]).doc, fixture())
})
test('F18 · 복제, 다른 페이지와 컴포넌트에 복사한 도형 참조', () => {
  const doc = masked()
  const root = doc.pages[0].children[0]
  const copies = apply(doc, [
    { op: 'duplicate', id: 'masked', newId: 'clone' },
    { op: 'copyToPage', id: 'masked', targetPage: 'q' },
  ]).doc
  function verify(copy: Layer) {
    assert.notEqual(copy.maskId, 'shape')
    assert.equal(copy.maskId, copy.children![1].id)
    assert.match(draw(copy), /clip-path="url\(#shape-/)
  }
  verify(copies.pages[0].children[1])
  verify(copies.pages[1].children[0])
  const live = copyTree(root)
  verify(live)
  const next = structuredClone(root)
  next.children![1].id = 'newShape'
  next.maskId = 'newShape'
  syncTree(live, root, next)
  verify(live)
  assert.equal(live.children![1].sourceNode, 'newShape')
})
test('F18 · 잠금, 빠진 내용, 잘못된 도형과 분리된 형제 거부', () => {
  const doc = fixture()
  const before = structuredClone(doc)
  for (const op of [
    { ...group, maskId: 'photo' },
    { ...group, maskId: 'missing' },
    { ...group, ids: ['photo', 'label'], maskId: 'shape' },
  ])
    assert.throws(() => apply(doc, [op]), /마스크/)
  assert.throws(() => apply(doc, [{ op: 'set', id: 'shape', props: { locked: true } }, group]), /잠긴/)
  assert.throws(() => apply(doc, [group, { op: 'remove', ids: ['photo', 'label'] }]), /마스크/)
  assert.throws(
    () => apply(doc, [group, { op: 'reparent', id: 'shape', parent: 'p', index: 0 }]),
    /마스크/,
  )
  const gap = fixture()
  gap.pages[0].children.splice(1, 0, make('rect', { id: 'gap' }))
  assert.throws(() => apply(gap, [group]), /연속/)
  assert.deepEqual(doc, before)
})
test('F18 · CLI 적용과 잘못된 마스크 삭제 시 파일 보존', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-mask-')), 'mask.json')
  write(fixture(), null, file)
  const run = (ops: unknown[]) =>
    execFileSync(process.execPath, ['cli.ts', 'apply', '-'], {
      env: { ...process.env, FORMA_FILE: file, FORMA_COPY: undefined, FORMA_PROJECT: undefined },
      input: JSON.stringify(ops),
      stdio: 'pipe',
    })
  run([group])
  const saved = readFileSync(file)
  assert.deepEqual(JSON.parse(saved.toString()), masked())
  assert.throws(() =>
    run([
      { op: 'move', id: 'photo', dx: 3, dy: 4 },
      { op: 'remove', id: 'shape' },
    ]),
  )
  assert.deepEqual(readFileSync(file), saved)
  run([{ op: 'ungroup', id: 'masked' }])
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), fixture())
})

test('F18 · 자동 배치 흐름 보호와 절대 위치, 이동용 파일 복원', () => {
  const doc = fixture()
  const children = doc.pages[0].children
  const frame = make('frame', { id: 'row', layout: 'horizontal', x: 80, y: 120, children })
  doc.pages[0].children = [frame]
  assert.throws(() => apply(prepare(structuredClone(doc)), [group]), /절대 위치/)
  for (const child of children) child.absolute = true
  prepare(doc)
  const wrapped = apply(doc, [group]).doc
  const restored = unpack(pack(wrapped)).doc!
  const copy = restored.pages[0].children[0].children![0]
  assert.equal(copy.absolute, true)
  assert.equal(copy.maskId, 'shape')
  assert.match(draw(copy), /url\(#shape-masked\)/)
  assert.equal(copy.children![0].imageZoom, 180)
  assert.deepEqual(apply(wrapped, [{ op: 'ungroup', id: 'masked' }]).doc, doc)
})
