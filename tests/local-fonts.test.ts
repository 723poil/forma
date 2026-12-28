import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pack, unpack } from '../application/bundle.ts'
import { make, prepare, type Doc } from '../src/model.ts'
import { renderSVG } from '../application/export.ts'
import { textLayout } from '../src/text.ts'
import { isLocalFont } from '../src/fontNames.ts'

test('F20 로컬 서체 원본 없이 이동용 문서와 SVG에 대체 서체를 포함한다', () => {
  const layer = make('text', {
    id: 'sample',
    text: '오늘의 Type',
    font: 'local:한글 본문',
    textStyles: [{ start: 4, end: 8, font: 'local:Studio-Bold' }],
  })
  const doc: Doc = { version: 1, name: '검사', pages: [{ id: 'p', name: '페이지', children: [layer] }] }
  const bytes = pack(prepare(doc))
  const { info, doc: restored } = unpack(bytes)
  assert.deepEqual(info.systemFonts, ['한글 본문', 'Studio-Bold'])
  assert.deepEqual(info.fonts, ['Pretendard'])
  assert.deepEqual(restored?.pages[0].children[0].textStyles, layer.textStyles)
  assert.equal(restored?.pages[0].children[0].font, layer.font)
  const svg = renderSVG([layer])
  assert.equal(svg.match(/@font-face\{/g)?.length, 3)
  assert(svg.includes('font-family:Pretendard'))
  assert(!svg.includes('font-family:FormaLocal_'))
  assert.equal(textLayout(layer).font, 'Pretendard')
})

test('F20 CLI에서 로컬 서체를 이름으로 연결하고 유효하지 않은 입력은 원본을 보존한다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-face-')), 'doc.json')
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        env: { ...process.env, FORMA_FILE: file },
        stdio: 'pipe',
        encoding: 'utf8',
      }),
    )
  cli(
    'set',
    'brand',
    '--text',
    '오늘의 Type',
    '--font',
    'local:한글 본문',
    '--text-styles',
    '[{"start":4,"end":8,"font":"local:Studio-Bold"}]',
  )
  const before = readFileSync(file)
  assert.equal(cli('get', 'brand').font, 'local:한글 본문')
  assert.equal(
    cli('list').pages[0].layers.find((l: { id: string }) => l.id === 'brand').fontFallbacks.length,
    2,
  )
  for (const invalid of [
    'local:',
    'local:../bad',
    'local:x",url(y)',
    'local:bad\nname',
    'local:https://example.org',
  ]) {
    assert(!isLocalFont(invalid))
  }
  assert.throws(() => cli('set', 'brand', '--font', 'local:../bad'))
  assert.throws(() =>
    cli('set', 'brand', '--text-styles', '[{"start":0,"end":2,"font":"local:../bad"}]'),
  )
  assert.deepEqual(readFileSync(file), before)
})
