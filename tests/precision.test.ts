import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { serialize } from '../src/format.ts'
import { draw } from '../src/render.ts'
import { textLayout } from '../src/text.ts'

function fixture() {
  const title = make('text', {
    id: 'title',
    text: '가나다 라마바 사아자\n시험',
    fontSize: 19.25,
    tracking: 0.35,
    stroke: '#445566',
    strokeWidth: 2,
    strokeAlign: 'outside',
    strokeOpacity: 0.8,
    strokeJoin: 'miter',
    w: 80,
    h: 24,
    textWrap: 'word',
  })
  const photo = make('image', {
    id: 'photo',
    src: 'knot.png',
    imageFit: 'crop',
    imageZoom: 140,
    imageFocus: 'top-right',
  })
  return prepare({
    version: 1,
    name: '정밀도',
    pages: [{ id: 'p', name: '페이지', children: [title, photo] }],
  })
}

test('F20 정밀 렌더링은 줄 배치와 잘림, 외곽선을 유지하고 동일한 마스크를 쓴다', () => {
  for (const align of ['left', 'center', 'right'] as const) {
    const doc = fixture()
    const title = doc.pages[0].children[0]
    title.align = align
    const before = draw(title)
    assert.doesNotMatch(before, /text-rendering/)
    const next = apply(doc, [
      { op: 'set', id: 'title', props: { textRendering: 'geometricPrecision' } },
    ]).doc
    const after = next.pages[0].children[0]
    const xml = draw(after)
    assert.deepEqual(textLayout(after), textLayout(title))
    assert(textLayout(after).lines.length > 2)
    assert.match(xml, /clip-path="url\(#clip-title\)"/)
    assert.match(xml, /stroke-linejoin="miter"/)
    assert.equal(xml.match(/text-rendering="geometricPrecision"/g)?.length, 3)
    assert.match(xml, /stroke-width="4" opacity="0.8" stroke-linejoin="miter"/)
    assert.equal(
      xml
        .replaceAll(' text-rendering="geometricPrecision"', '')
        .replace(' opacity="0.8"', ' stroke-opacity="0.8"'),
      before,
    )
    assert.equal(draw(after, true).match(/text-rendering="geometricPrecision"/g)?.length, 3)
  }
})

test('F18 이미지 음영은 원본과 구도를 유지하고 미리보기 필터 ID를 분리한다', () => {
  const doc = fixture()
  const photo = doc.pages[0].children[1]
  assert.doesNotMatch(draw(photo), /feColorMatrix/)
  const changed = apply(doc, [
    { op: 'set', id: 'photo', props: { imageTint: [0.123, 0.234, 0.345, 0.5] } },
  ]).doc.pages[0].children[1]
  assert.deepEqual({ ...changed, imageTint: undefined }, { ...photo, imageTint: undefined })
  const xml = draw(changed, true, 'knot.png', 'demo-')
  assert.match(xml, /filter="url\(#demo-tint-photo\)"/)
  assert.match(xml, /color-interpolation-filters="sRGB"/)
  assert.match(xml, /feColorMatrix type="matrix" values="0.5 0 0 0 0.0615 /)
  assert.equal(draw({ ...photo, imageTint: [1, 0, 1, 0] }), draw(photo))
})

test('F17 CLI 정밀도 설정, 잘못된 입력 차단, 두 속성 해제와 구버전 호환', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-precision-'))
  const file = join(dir, 'work.json')
  const ops = join(dir, 'ops.json')
  const original = serialize(fixture())
  writeFileSync(file, original)
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        encoding: 'utf8',
        stdio: 'pipe',
        env: {
          ...process.env,
          FORMA_HOME: dir,
          FORMA_FILE: file,
          FORMA_PROJECT: undefined,
          FORMA_COPY: undefined,
        },
      }),
    )
  const tint = [0.123, 0.234, 0.345, 0.5]
  writeFileSync(
    ops,
    JSON.stringify([
      { op: 'set', id: 'title', props: { textRendering: 'geometricPrecision' } },
      { op: 'set', id: 'photo', props: { imageTint: tint } },
    ]),
  )
  const plan = cli('plan', ops)
  assert.equal(readFileSync(file, 'utf8'), original)
  cli('apply', ops, '--revision', plan.baseRevision, '--plan', plan.planId)
  assert.equal(cli('get', 'title').textRendering, 'geometricPrecision')
  assert.deepEqual(cli('get', 'photo').imageTint, tint)
  const saved = readFileSync(file, 'utf8')
  assert.throws(() => cli('apply', ops, '--revision', plan.baseRevision, '--plan', plan.planId))
  assert.throws(() => cli('set', 'title', '--textRendering', 'wrong'))
  assert.throws(() => cli('set', 'photo', '--textRendering', 'geometricPrecision'))
  assert.throws(() => cli('set', 'title', '--imageTint', JSON.stringify(tint)))
  for (const v of [
    [1, 1, 1],
    [-1, 0, 0, 0],
    [0, 1, 1, 1.1],
    ['1', 1, 1, 1],
  ])
    assert.throws(() => cli('set', 'photo', '--imageTint', JSON.stringify(v)))
  assert.equal(readFileSync(file, 'utf8'), saved)
  cli('set', 'title', '--textRendering', 'none')
  cli('set', 'photo', '--imageTint', 'none')
  assert.equal(readFileSync(file, 'utf8'), original)
  cli('set', 'title', '--textRendering', 'geometricPrecision')
  cli('set', 'photo', '--imageTint', JSON.stringify(tint))
  assert.equal(readFileSync(file, 'utf8'), saved)
  cli('set', 'title', '--text', '다시 편집')
  assert.equal(cli('get', 'title').textRendering, 'geometricPrecision')
})
