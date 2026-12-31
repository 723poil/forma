import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { metadata } from '../application/fontMetadata.ts'
import { register, unregister, listFonts, fontBytes, checkFonts } from '../application/fonts.ts'
import { make, prepare } from '../src/model.ts'
import { pluginDocument, figFace } from '../src/figFonts.ts'
import { frames } from '../figma/document.js'
import { inspect, insert } from '../figma/bridge.js'
import { writeFig } from '../src/figFile.ts'
import { parseFigBuffer } from '@open-pencil/fig'
import { commands, legacy } from '../src/api/commands.ts'

const inter = readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')
const pretendard = readFileSync('assets/pretendard.woff2')
const light = { name: 'local:서체 A', family: 'Studio Sans', style: 'Light', weight: 300 } as const
const medium = { name: 'local:서체 B', family: 'Studio Sans', style: 'Medium', weight: 500 } as const
const doc = prepare({
  version: 1,
  name: '서체',
  pages: [
    {
      id: 'p',
      name: '본문',
      children: [
        make('text', {
          id: 'text',
          text: '한글 서체',
          font: light.name,
          weight: 400,
          textStyles: [{ start: 3, end: 5, font: medium.name }],
        }),
      ],
    },
  ],
})

test('F20 가변 글꼴의 이름과 굵기를 읽고 손상된 입력을 거부한다', () => {
  const info = metadata(inter)
  assert.equal(info.name, 'local:Inter')
  assert.deepEqual(info.range, [100, 900])
  assert.equal(figFace(info.name, 700, new Map([[info.name, info]])).fontWeight, 700)
  assert.throws(() => metadata(inter.subarray(0, 300)), /글꼴/)
  assert.throws(() => metadata(inter, 'local:../파일'), /이름/)
  assert(!commands(legacy).includes('font-add'))
  assert(!commands(['fonts']).includes('font-check'))
})

test('F28 기존 이름 이전, 중복 파일, 이름 충돌, 이전 ID로 해제와 원본 보존', () => {
  const old = process.env.FORMA_HOME
  process.env.FORMA_HOME = mkdtempSync(join(tmpdir(), 'forma-font-store-'))
  try {
    const before = JSON.stringify(doc)
    const first = register(inter, light.name, true)
    assert.deepEqual(register(inter, light.name, true), first)
    assert.throws(() => register(inter, medium.name), /이미 등록/)
    assert.throws(() => register(pretendard, light.name, true), /같은 이름/)
    assert.deepEqual(checkFonts(doc).missing, [medium.name])
    assert.deepEqual(checkFonts(doc).fonts[1].layers, ['text'])
    const second = register(pretendard, medium.name)
    assert.deepEqual(checkFonts(doc).missing, [])
    assert.throws(() => unregister(first.name, second.id))
    assert.equal(listFonts().length, 2)
    assert(fontBytes(first.id).equals(inter))
    unregister(first.name)
    assert.throws(() => fontBytes(first.id))
    assert(fontBytes(second.id).equals(pretendard))
    assert.deepEqual(checkFonts(doc).missing, [light.name])
    assert.equal(JSON.stringify(doc), before)
  } finally {
    if (old === undefined) delete process.env.FORMA_HOME
    else process.env.FORMA_HOME = old
  }
})

test('F38, F41 등록 별칭 대신 실제 패밀리와 스타일을 문자 범위까지 전달한다', async () => {
  const faces = new Map([light, medium].map((f) => [f.name, f]))
  const before = JSON.stringify(doc)
  const bytes = await writeFig(doc, undefined, faces)
  const row = parseFigBuffer(bytes.slice().buffer).nodeChanges.find((r) => r.type === 'TEXT')!
  assert.equal(row.fontName?.family, light.family)
  assert.equal(row.fontName?.style, light.style)
  assert.equal(row.textData?.styleOverrideTable?.[0].fontName?.style, medium.style)
  const roots = frames(prepare(pluginDocument(doc, faces)), ['text'])
  const calls: unknown[] = []
  const node = {
    resize() {},
    setPluginData() {},
    setRangeFontName(...args: unknown[]) {
      calls.push(args)
    },
  }
  const api = {
    currentPage: { selection: [], appendChild() {} },
    createText: () => node,
    loadFontAsync: async () => {},
  }
  assert.deepEqual(await inspect(api, roots), [])
  await insert(api, roots)
  assert.deepEqual(calls, [[3, 5, { family: 'Studio Sans', style: 'Medium' }]])
  assert.equal(JSON.stringify(doc), before)
})
