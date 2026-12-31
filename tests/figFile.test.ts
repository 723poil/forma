import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { readFig, writeFig } from '../src/figFile.ts'
import { make, prepare } from '../src/model.ts'
import { parseDocument } from '../src/format.ts'
import { portion } from '../src/figmaScope.ts'

test('F41 선택한 프레임의 위치와 편집 가능한 문구를 .fig로 전달한다', async () => {
  const doc = parseDocument(readFileSync('examples/figma.json'))
  const before = structuredClone(doc)
  const part = portion(doc, [doc.pages[1]], new Set(['button']))
  const file = await writeFig(part)
  const archive = unzipSync(file)
  assert.equal(new TextDecoder().decode(archive['canvas.fig'].slice(0, 8)), 'fig-kiwi')
  const result = await readFig(file.slice().buffer, 'test.fig')
  assert.equal(result.pages.length, 1)
  const [button] = result.pages[0].children
  assert.deepEqual(
    [button.name, button.x, button.y, button.w, button.h, button.fill],
    ['버튼', 32, 32, 86, 44, '#275BCE'],
  )
  assert.deepEqual(
    button.children!.map((l) => l.type),
    ['ellipse', 'text'],
  )
  assert.equal(button.children![1].text, 'Save')
  assert.deepEqual(doc, before)
})

test('F41 여러 페이지와 이미지, 벡터, 그라디언트를 변환한다', async () => {
  const src = 'data:image/png;base64,' + readFileSync('examples/knot.png').toString('base64')
  const doc = prepare({
    version: 1,
    name: '교환',
    pages: [
      { id: 'p1', name: '첫 화면', children: [make('image', { src, imageFit: 'contain' })] },
      {
        id: 'p2',
        name: '다음 화면',
        children: [
          make('path', {
            vector: {
              d: 'M0 0L10 0L10 10Z',
              w: 10,
              h: 10,
              cap: 'round',
              join: 'round',
              rule: 'nonzero',
            },
          }),
          make('rect', {
            fills: [
              {
                type: 'linear',
                angle: 45,
                stops: [
                  { offset: 0, color: '#AACCEE' },
                  { offset: 1, color: '#112233' },
                ],
              },
            ],
          }),
        ],
      },
    ],
  })
  const file = await writeFig(doc)
  const result = await readFig(file.slice().buffer, '교환.FIG')
  assert.deepEqual(
    result.pages.map((p) => p.name),
    ['첫 화면', '다음 화면'],
  )
  assert.equal(result.pages[0].children[0].src, src)
  const [path, rect] = result.pages[1].children
  assert(path.vector?.d.includes('M'))
  const fill = rect.fills?.[0]
  assert(fill?.type === 'linear')
  assert(Math.abs(fill.angle - 45) < 0.001)
  assert.equal(fill.stops[1].color, '#112233')
})

test('F41 손상된 파일과 확장자만 바꾼 JSON을 거부한다', async () => {
  const doc = readFileSync('examples/figma.json')
  await assert.rejects(readFig(Uint8Array.from(doc).buffer, 'wrong.fig'))
  const file = await writeFig(parseDocument(doc))
  await assert.rejects(readFig(file.slice(0, 300).buffer, 'broken.fig'))
})

test('F41 Arial에서 지원하지 않는 굵기는 일반 또는 굵게로 내보낸다', async () => {
  const children = [500, 800].map((weight) => make('text', { font: 'Arial', weight }))
  const file = await writeFig(
    prepare({ version: 1, name: '서체', pages: [{ id: 'p', name: '예제', children }] }),
  )
  const result = await readFig(file.slice().buffer, '서체.fig')
  assert.deepEqual(
    result.pages[0].children.map((l) => l.weight),
    [400, 700],
  )
})

test('F41 로컬 Pretendard를 Figma에서 표시할 수 있는 한글 글꼴로 내보낸다', async () => {
  const { parseFigBuffer } = await import('@open-pencil/fig')
  const children = [400, 500, 600, 700, 900].map((weight) =>
    make('text', { font: 'local:Pretendard', weight, text: '한글 디자인' }),
  )
  const source = prepare({ version: 1, name: '글꼴 검사', pages: [{ id: 'p', name: '개요', children }] })
  const before = structuredClone(source)
  const file = await writeFig(source)
  const text = parseFigBuffer(file.slice().buffer).nodeChanges.filter((l) => l.type === 'TEXT')
  assert.equal(text.length, 5)
  assert(
    text.every((l) => l.fontName?.family === 'Noto Sans KR' && l.textData?.characters === '한글 디자인'),
  )
  assert.deepEqual(
    text.map((l) => l.fontName?.style),
    ['Regular', 'Medium', 'Bold', 'Bold', 'Black'],
  )
  assert.deepEqual(source, before)
})

test('F41 한글 버튼 글자 폭을 맞추고 URL의 줄바꿈 후보를 보존한다', async () => {
  const label = make('text', {
    text: '버튼',
    font: 'local:Pretendard',
    weight: 700,
    fontSize: 18,
    w: 33,
    h: 24,
    textWrap: 'word',
  })
  const url = make('text', {
    text: 'https://example.com/long-name_' + 'a'.repeat(48),
    font: 'local:Pretendard',
    weight: 400,
    fontSize: 14,
    w: 400,
    h: 40,
    textWrap: 'word',
  })
  const source = prepare({
    version: 1,
    name: '폭 검사',
    pages: [{ id: 'p', name: '개요', children: [label, url] }],
  })
  const file = await writeFig(source)
  const [button, link] = (await readFig(file.slice().buffer, 'test.fig')).pages[0].children
  assert.equal(button.w, 33)
  assert.equal(button.text, '버튼')
  assert(button.fontSize! * 0.92 * 2 + button.tracking! < 33)
  assert.equal(link.text, url.text)
  assert.equal(link.w, 400)
  assert(link.fontSize! * 0.563 * 48 + link.tracking! * 47 < 400)
})

test('F41 .fig에서 편집 가능한 한글의 선 위치, 색상, 두께, 불투명도를 유지한다', async () => {
  const joins = ['miter', 'round', 'bevel', undefined, 'miter'] as const
  const children = [0, 0.5, 0.7, 0.8, 1].map((strokeOpacity, i) =>
    make('text', {
      text: '승리',
      fontSize: 38,
      fill: '#000000',
      stroke: '#FFFFFF',
      strokeAlign: 'outside',
      strokeWidth: 3,
      strokeOpacity,
      strokeJoin: joins[i],
      opacity: 0.7,
    }),
  )
  const file = await writeFig(
    prepare({ version: 1, name: '선', pages: [{ id: 'p', name: '검사', children }] }),
  )
  const { parseFigBuffer } = await import('@open-pencil/fig')
  const labels = parseFigBuffer(file.slice().buffer).nodeChanges.filter((l) => l.type === 'TEXT')
  assert.deepEqual(
    labels.map((l) => l.strokeJoin),
    ['MITER', 'ROUND', 'BEVEL', 'ROUND', 'MITER'],
  )
  const result = await readFig(file.slice().buffer, '선.fig')
  for (const [i, l] of result.pages[0].children.entries()) {
    assert.deepEqual(
      [l.type, l.text, l.stroke, l.strokeAlign, l.strokeWidth],
      ['text', '승리', '#FFFFFF', 'outside', 3],
    )
    assert.equal(l.strokeJoin, joins[i] ?? 'round')
    assert(Math.abs((l.strokeOpacity ?? 1) - children[i].strokeOpacity!) < 1e-6)
    assert(Math.abs(l.opacity - 0.7) < 1e-6)
  }
})

test('F41 등록명과 형식 접미사만 다른 패밀리를 .fig에서 맞추고 스타일을 유지한다', async () => {
  const { parseFigBuffer } = await import('@open-pencil/fig')
  const faces = new Map([
    ['local:Sample', { name: 'local:Sample', family: 'Sample TTF', weight: 400, style: 'Regular' }],
    ['local:Label', { name: 'local:Label', family: 'Other OTF', weight: 700, style: 'Bold' }],
  ] as const)
  const before = structuredClone(faces)
  const children = [...faces.keys()].map((font) => make('text', { font, text: '가나' }))
  const doc = prepare({ version: 1, name: '검사', pages: [{ id: 'p', name: '문구', children }] })
  const file = await writeFig(doc, undefined, faces)
  const text = parseFigBuffer(file.slice().buffer).nodeChanges.filter((n) => n.type === 'TEXT')
  assert.deepEqual(
    text.map((n) => [n.fontName?.family, n.fontName?.style]),
    [
      ['Sample', 'Regular'],
      ['Other OTF', 'Bold'],
    ],
  )
  const result = await readFig(file.slice().buffer, 'test.fig', faces)
  assert.deepEqual(
    result.pages[0].children.map((n) => n.font),
    [...faces.keys()],
  )
  assert.deepEqual(faces, before)
})

test('F41 손상된 WebP를 참조만 있는 파일로 내보내지 않는다', async () => {
  const image = make('image', { name: '테스트 사진', src: 'data:image/webp;base64,UklGRg==' })
  const doc = prepare({
    version: 1,
    name: '검사',
    pages: [{ id: 'p', name: '사진', children: [image] }],
  })
  const before = structuredClone(doc)
  await assert.rejects(writeFig(doc), /테스트 사진.*변환할 수 없습니다/)
  assert.deepEqual(doc, before)
})
