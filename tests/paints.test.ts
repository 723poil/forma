import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { make, prepare, type Layer, type Doc } from '../src/model.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { apply } from '../src/ops.ts'
import { draw, svg } from '../src/render.ts'
import { exportBounds, outline } from '../src/paint.ts'
import { studio } from '../examples/studio.ts'

const cards = JSON.parse(readFileSync('examples/paints.json', 'utf8'))
const base = (): Doc =>
  prepare({
    version: 1,
    name: '그림',
    pages: [{ id: 'p', name: '원본', children: [make('rect', { id: 'card', fill: '#CA7965' })] }],
  })

test('F17 단색 v1과 새 채우기를 같은 파일에서 열고 복제한 카드의 색을 따로 바꾼다', () => {
  const original = base()
  const doc = apply(original, cards).doc
  assert.deepEqual(doc.pages[0], original.pages[0])
  assert.deepEqual(parseDocument(Buffer.from(serialize(doc))), JSON.parse(serialize(doc)))
  const [a, b] = doc.pages[1].children
  assert.notDeepEqual(a.fills, b.fills)
  const xml = svg([a, b], '')
  const ids = [...xml.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(ids.length, new Set(ids).size)
  assert.equal(ids.filter((id) => id.startsWith('paint-')).length, 2)
  for (const m of xml.matchAll(/url\(#([^)]+)\)/g)) assert(ids.includes(m[1]))
  assert.match(draw(b, false, '', 'preview-'), /url\(#preview-paint-0-dusk\)/)
  const reset = apply(doc, [{ op: 'set', id: 'dusk', props: { radius: 8, fill: '#111122' } }]).doc
    .pages[1].children[1]
  assert.equal(reset.fills, undefined)
  assert.equal(reset.corners, undefined)
  assert.match(draw(reset), /rx="8" fill="#111122"/)
  assert.equal(draw(original.pages[0].children[0]).includes('defs'), false)
  const example = prepare(studio())
  assert.equal(serialize(parseDocument(Buffer.from(serialize(example)))), serialize(example))
})

test('F17 겹친 채우기와 흐림은 배열 순서를 따르고 숨긴 항목은 무시한다', () => {
  const layer = make('rect', {
    id: 'layers',
    fills: [
      { type: 'solid', color: '#DDDDDD', visible: false },
      { type: 'solid', color: '#112233' },
      { type: 'solid', color: '#445566', opacity: 0.3 },
    ],
    effects: [
      { type: 'shadow', x: 20, y: 0, blur: 10, color: '#AA3399', visible: false },
      { type: 'blur', blur: 4, opacity: 0.4 },
      { type: 'shadow', x: -4, y: 0, blur: 2, color: '#330000', opacity: 0.7 },
    ],
  })
  const xml = draw(layer)
  assert.doesNotMatch(xml, /DDDDDD|AA3399/)
  assert.match(xml, /#112233.*#445566.*opacity="0.3"/)
  assert.match(xml, /feGaussianBlur.*feComposite.*k2="0.4".*feDropShadow in="step0"/)
  assert.deepEqual(exportBounds([layer], 'effects'), { x: -22, y: -18, w: 196, h: 136 })
  assert.deepEqual(exportBounds([layer]), { x: 0, y: 0, w: 160, h: 100 })
})

test('F17 자식 그림자는 프레임 경계에서 잘리고 그룹 경계 밖으로는 이어진다', () => {
  const child = make('rect', {
    x: 50,
    y: 20,
    w: 50,
    h: 40,
    effects: [{ type: 'shadow', x: 10, y: 20, blur: 4, color: '#112233' }],
  })
  const props = { w: 100, h: 60, x: -5, y: 8, children: [child] }
  const frame = make('frame', {
    ...props,
    stroke: '#222222',
    strokeWidth: 3,
    strokeAlign: 'outside',
    dash: [4, 2],
    corners: [60, 60, 0, 0],
  })
  assert.match(outline(frame), /A50 50/)
  assert.match(draw(frame), /maskUnits="userSpaceOnUse".*stroke-width="6" stroke-dasharray="4 2"/)
  assert.deepEqual(exportBounds([frame], 'effects'), { x: -8, y: 5, w: 106, h: 66 })
  assert.deepEqual(exportBounds([make('group', props)], 'effects'), { x: -5, y: 8, w: 122, h: 92 })
  frame.strokeAlign = 'inside'
  assert.deepEqual(exportBounds([frame], 'effects'), exportBounds([frame]))
})

test('F17 잘못된 스타일과 외부 참조는 저장 전에 거부한다', () => {
  const doc = base()
  const before = serialize(doc)
  const stop = { offset: 0.5, color: '#124456' }
  const linear = { type: 'linear', angle: 30, stops: [stop, stop] }
  for (const props of [
    { corners: [1, 2, 3, -1] },
    { corners: [1, 2, 3] },
    { dash: [3] },
    { dash: [1, 0] },
    { strokeAlign: 'mid' },
    { strokeJoin: 'miter' },
    { fills: [null] },
    { fills: [{ ...linear, angle: NaN }] },
    { fills: [{ ...linear, stops: [stop] }] },
    { fills: [{ ...linear, stops: [stop, { ...stop, offset: 0.2 }] }] },
    { fills: [{ ...linear, stops: [stop, { ...stop, offset: 1.1 }] }] },
    { fills: [{ ...linear, stops: [stop, { ...stop, color: 'url(#bad)' }] }] },
    { fills: [{ type: 'solid', color: '#FFFFFF', opacity: 1.2 }] },
    { fills: [{ type: 'solid', color: '#FFFFFF', href: 'bad' }] },
    { effects: [{ type: 'blur', blur: -1 }] },
    { effects: [{ type: 'blur', blur: 5, visible: 1 }] },
    { effects: [{ type: 'shadow', color: 'none', x: 1, y: 2, blur: 5 }] },
  ]) {
    assert.throws(
      () =>
        apply(doc, [
          { op: 'move', id: 'card', dx: 1, dy: 0 },
          { op: 'set', id: 'card', props: props as Partial<Layer> },
        ]),
      /작업 2/,
    )
    assert.equal(serialize(doc), before)
  }
})

test('F17 CLI 계획, 적용, 출력 범위와 잘못된 작업의 파일 보존', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-paints-cli-'))
  const file = join(dir, 'work.json')
  const env = { ...process.env, FORMA_FILE: file, FORMA_PROJECT: undefined, FORMA_COPY: undefined }
  const cli = (...args: string[]) =>
    execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8', stdio: 'pipe' })
  const raw = () => readFileSync(file, 'utf8')
  writeFileSync(file, serialize(base()))
  const before = raw()
  cli('plan', 'examples/paints.json')
  assert.equal(raw(), before)
  cli('apply', 'examples/paints.json')
  const out = join(dir, 'dusk.svg')
  cli('export', out, '--id', 'dusk', '--extent', 'effects')
  assert.match(readFileSync(out, 'utf8'), /width="300" height="204"/)
  cli(
    'set',
    'dawn',
    '--corners',
    '[8,0,8,0]',
    '--fills',
    '[{"type":"solid","color":"#002244"}]',
    '--dash',
    '[5,2]',
    '--strokeAlign',
    'outside',
    '--effects',
    '[{"type":"blur","blur":2}]',
  )
  const saved = raw()
  const card = JSON.parse(cli('get', 'dawn'))
  assert.equal(card.effects[0].blur, 2)
  assert.equal(card.fills[0].color, '#002244')
  assert.deepEqual(card.corners, [8, 0, 8, 0])
  assert.equal(card.strokeAlign, 'outside')
  assert.deepEqual(card.dash, [5, 2])
  const bad = join(dir, 'bad.json')
  writeFileSync(
    bad,
    JSON.stringify([
      { op: 'move', id: 'dawn', dx: 15, dy: 0 },
      { op: 'set', id: 'dusk', props: { corners: [4, -2, 3, 4] } },
    ]),
  )
  assert.throws(() => cli('apply', bad))
  assert.throws(() => cli('set', 'dusk', '--fills', '[{"type":"linear","angle":0,"stops":[]}]'))
  assert.throws(() => cli('export', out, '--id', 'dusk', '--extent', 'bad'))
  assert.equal(raw(), saved)
})

test('F17, F20 텍스트의 마스크, 본문, 선은 같은 글자와 줄 배치를 사용한다', () => {
  const label = make('text', {
    id: 'win',
    text: '승리\n다음',
    fontSize: 38,
    font: 'local:제목',
    fill: '#000000',
    stroke: '#FFFFFF',
    strokeWidth: 3,
    strokeOpacity: 0.8,
    strokeAlign: 'outside',
    textWrap: 'word',
    w: 120,
    h: 40,
    textStyles: [{ start: 1, end: 2, font: 'local:다른체', color: '#FF0000', weight: 700 }],
  })
  const xml = draw(label, false, '', 'preview-')
  assert.match(xml, /mask id="preview-outside-win".*<text .*fill="black"/)
  assert.match(xml, /fill="none" stroke="#FFFFFF" stroke-width="6" stroke-opacity="0.8"/)
  assert.equal(xml.match(/#FF0000/g)?.length, 1)
  assert.equal(xml.match(/font-weight="700"/g)?.length, 3)
  assert.equal(xml.match(/FormaLocal_/g)?.length, 6)
  assert.equal(xml.split('y="' + 38 * 0.82 + '"').length - 1, 3)
  assert.doesNotMatch(xml, /feDropShadow/)
  label.strokeAlign = 'inside'
  const inner = draw(label)
  assert.equal(inner.match(/id="clip-win"/g)?.length, 1)
  assert.match(inner, /mask id="inside-win".*<text .*fill="white"/)
  label.strokeOpacity = 0
  label.strokeAlign = 'outside'
  assert.deepEqual(exportBounds([label], 'effects'), exportBounds([label]))
})

test('F17 CLI 텍스트 바깥선 계획을 적용하고 잘못된 위치와 불투명도를 거부한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-outline-'))
  const file = join(dir, 'work.json')
  const env = {
    ...process.env,
    FORMA_HOME: dir,
    FORMA_FILE: file,
    FORMA_PROJECT: undefined,
    FORMA_COPY: undefined,
  }
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8', stdio: 'pipe' }),
    )
  const doc = base()
  doc.pages[0].children = [
    make('text', { id: 'win', text: '승리', font: 'local:제목', fontSize: 38, fill: '#000000' }),
  ]
  const before = serialize(doc)
  writeFileSync(file, before)
  const ops = join(dir, 'ops.json')
  const props = {
    stroke: '#FFFFFF',
    strokeWidth: 3,
    strokeAlign: 'outside',
    strokeOpacity: 0.8,
    strokeJoin: 'miter',
  }
  writeFileSync(ops, JSON.stringify([{ op: 'set', id: 'win', props }]))
  const plan = cli('plan', ops)
  assert.equal(readFileSync(file, 'utf8'), before)
  cli('apply', ops, '--revision', plan.baseRevision, '--plan', plan.planId)
  const saved = cli('get', 'win')
  for (const [key, value] of Object.entries(props)) assert.equal(saved[key], value)
  for (const join of ['bevel', 'round', 'miter']) {
    cli('set', 'win', '--strokeJoin', join)
    assert.equal(cli('get', 'win').strokeJoin, join)
  }
  cli('set', 'win', '--strokeOpacity', '0.5')
  assert.equal(cli('get', 'win').strokeOpacity, 0.5)
  const current = readFileSync(file)
  for (const bad of [
    { strokeAlign: 'outer' },
    { strokeJoin: 'sharp' },
    { strokeOpacity: -0.1 },
    { strokeOpacity: 1.1 },
    { strokeOpacity: '0.8' },
  ]) {
    writeFileSync(
      ops,
      JSON.stringify([
        { op: 'set', id: 'win', props: { text: '변경' } },
        { op: 'set', id: 'win', props: bad },
      ]),
    )
    assert.throws(() => cli('apply', ops))
    assert.deepEqual(readFileSync(file), current)
  }
  assert.throws(
    () => apply(doc, [{ op: 'set', id: 'win', props: { strokeOpacity: NaN } }]),
    /선 불투명도/,
  )
})

test('F17 텍스트 선 연결 생략 시 0.14.0의 기본값과 기준선을 유지한다', () => {
  for (const strokeAlign of [undefined, 'center', 'inside', 'outside'] as const) {
    const doc = base()
    const l = make('text', {
      id: 't',
      text: '승리',
      fontSize: 38,
      stroke: '#FFFFFF',
      strokeWidth: 3,
      strokeAlign,
      strokeOpacity: 0.8,
    })
    doc.pages[0].children = [l]
    const previous = serialize(doc)
    const xml = draw(l)
    if (strokeAlign === 'inside' || strokeAlign === 'outside')
      assert.match(xml, /stroke-linejoin="round"/)
    else assert.doesNotMatch(xml, /stroke-linejoin/)
    assert.equal(serialize(parseDocument(Buffer.from(previous))), previous)
    for (const strokeJoin of ['miter', 'round', 'bevel'] as const) {
      const next = apply(doc, [{ op: 'set', id: 't', props: { strokeJoin } }]).doc.pages[0].children[0]
      const rendered = draw(next)
      assert.equal(rendered.split('stroke-linejoin="' + strokeJoin + '"').length - 1, 1)
      assert(rendered.includes('y="' + 38 * 0.82 + '"'))
      assert.equal(next.strokeOpacity, 0.8)
      assert.equal(next.strokeAlign, strokeAlign)
    }
  }
})
