import test from 'node:test'
import assert from 'node:assert/strict'
import { make, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { draw } from '../src/render.ts'
import { pack, unpack } from '../application/bundle.ts'

test('F18 · 같은 자산의 구도와 이동용 파일 복원', () => {
  const avatar = make('image', { id: 'avatar', w: 100, h: 100, src: 'knot.png' })
  const banner = make('image', { id: 'banner', w: 300, h: 100, src: 'knot.png', imageFocus: 'bottom' })
  const doc: Doc = {
    version: 1,
    name: '사진',
    pages: [{ id: 'p', name: '사진', children: [avatar, banner] }],
  }
  assert.match(draw(avatar), /xMidYMid slice/)
  const { doc: next } = apply(doc, [
    { op: 'set', id: 'avatar', props: { imageFit: 'crop', imageZoom: 200, imageFocus: 'top-right' } },
  ])
  assert.equal(avatar.imageFit, undefined)
  const bytes = pack(next)
  const restored = unpack(bytes)
  assert.equal(restored.info.images.length, 1)
  const [a, b] = restored.doc!.pages[0].children
  assert.equal(a.src, b.src)
  assert.deepEqual({ ...b, src: banner.src }, banner)
  assert.deepEqual({ ...a, src: avatar.src }, next.pages[0].children[0])
  assert.match(draw(a), /x="-100" y="0".*width="200" height="200" preserveAspectRatio="xMaxYMin slice"/)
  assert.match(draw(b), /xMidYMax slice/)
  for (const props of [
    { imageFit: 'bad' },
    { imageFocus: null },
    { imageZoom: 99 },
    { imageZoom: 1001 },
    { imageZoom: '200' },
  ]) {
    assert.throws(() =>
      apply(doc, [{ op: 'set', id: 'avatar', props: JSON.parse(JSON.stringify(props)) }]),
    )
  }
})
