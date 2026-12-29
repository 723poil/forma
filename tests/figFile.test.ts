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
