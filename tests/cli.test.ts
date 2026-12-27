import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { studio } from '../examples/studio.ts'
import { apply } from '../src/ops.ts'
import { absolute, entries, validate } from '../src/model.ts'
import { svg } from '../src/render.ts'
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'forma-cli-'))
  const file = join(dir, 'workspace.json')
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        encoding: 'utf8',
        stdio: 'pipe',
        env: { ...process.env, FORMA_FILE: file },
      }),
    )
  return { cli, file, dir }
}
test('실패한 일괄 편집은 원본을 유지한다', () => {
  const doc = studio()
  const before = structuredClone(doc)
  assert.throws(
    () =>
      apply(doc, [
        { op: 'set', id: 'title', props: { text: 'updated' } },
        { op: 'add', id: 'title', type: 'rect' },
      ]),
    /id/,
  )
  assert.deepEqual(doc, before)
})
test('잘못된 색상, 좌표, 외부 이미지, 잠금 상태를 검사한다', () => {
  const doc = validate(studio())
  for (const props of [
    { fill: 'url(https://example.com)' },
    { x: NaN },
    { w: 0 },
    { src: 'https://example.com' },
  ]) {
    assert.throws(() => apply(doc, [{ op: 'set', id: 'artwork', props }]))
  }
  assert.throws(
    () =>
      apply(doc, [
        { op: 'set', id: 'desktop', props: { locked: true } },
        { op: 'remove', id: 'hero' },
      ]),
    /잠긴/,
  )
})
test('SVG에서 텍스트를 이스케이프하고 숨긴 레이어를 제외한다', () => {
  const { doc } = apply(studio(), [
    { op: 'set', id: 'title', props: { text: '<test> &' } },
    { op: 'set', id: 'artwork', props: { hidden: true } },
  ])
  const out = svg(doc.pages[0].children, 'knot.png')
  assert.match(out, /&lt;test&gt; &amp;/)
  assert.doesNotMatch(out, /knot.png/)
})
test('CLI에서 새 페이지 생성, 그룹 상대 좌표, 수정, SVG 내보내기, 삭제를 지원한다', () => {
  const { cli, dir } = setup()
  cli('apply', 'examples/login.json')
  const doc = cli('get')
  const label = entries(doc.pages[1]).find((e) => e.layer.id === 'submit-label')!
  assert.deepEqual(absolute(label), { x: 28, y: 549, w: 334, h: 20 })
  cli('set', 'submit-bg', '--fill', '#101010')
  assert.equal(cli('get', 'submit-bg').fill, '#101010')
  const path = join(dir, 'login.svg')
  cli('export', path, '--page', 'mobile')
  assert.match(readFileSync(path, 'utf8'), /다시 만나 반가워요/)
  cli('remove', 'submit')
  assert.throws(() => cli('get', 'submit-bg'))
})
test('CLI에서 오래된 버전으로 변경을 시도하면 덮어쓰지 않는다', () => {
  const { cli, file } = setup()
  const { revision } = cli('list')
  cli('set', 'title', '--text', 'saved', '--revision', revision)
  assert.throws(() => cli('set', 'title', '--text', 'outdated', '--revision', revision), /파일이 변경/)
  assert.equal(cli('get', 'title').text, 'saved')
  assert.equal(existsSync(file + '.lock.tmp'), false)
})

test('CLI 자동 줄 바꿈, 잘림 조회, 잘못된 변경과 지원하지 않는 버전에서 파일 보존', () => {
  const { cli, dir, file } = setup()
  cli(
    'add',
    'text',
    '--id',
    'terms',
    '--text',
    '이용약관을 확인하고 동의합니다',
    '--w',
    '88',
    '--h',
    '24',
    '--font-size',
    '16',
    '--leading',
    '1.5',
    '--text-wrap',
    'word',
  )
  const status = () => cli('list').pages[0].layers.find((l: { id: string }) => l.id === 'terms')
  assert.equal(status().textClipped, true)
  assert.equal(status().lineCount, 3)
  cli('set', 'terms', '--height-mode', 'hug')
  assert.equal(status().textClipped, false)
  assert.equal(cli('get', 'terms').h, 72)
  const before = readFileSync(file, 'utf8')
  const rev = cli('list').revision
  const ops = join(dir, 'ops.json')
  writeFileSync(
    ops,
    JSON.stringify([
      { op: 'set', id: 'terms', props: { text: 'changed' } },
      { op: 'set', id: 'desktop', props: { textWrap: 'word' } },
    ]),
  )
  assert.throws(() => cli('apply', ops), /textWrap/)
  assert.throws(() => cli('set', 'terms', '--text-wrap', 'unknown'), /textWrap/)
  assert.throws(
    () => cli('set', 'terms', '--font-size', '2000', '--leading', '10', '--text', 'a\nb\nc'),
    /속성/,
  )
  assert.equal(readFileSync(file, 'utf8'), before)
  assert.equal(cli('list').revision, rev)
  const future = JSON.stringify({ ...JSON.parse(before), version: 2 })
  writeFileSync(file, future)
  assert.throws(() => cli('set', 'terms', '--text', 'changed'), /새 버전.*문서 버전 2/)
  assert.equal(readFileSync(file, 'utf8'), future)
})

test('F02 CLI · 추가, 제한 변경, 선택 해제, 넘침과 잘못된 일괄 변경 거부', () => {
  const { cli, file, dir } = setup()
  cli('apply', 'examples/size-limits.json')
  const widths = () => cli('get', 'actions').children.map((c: { w: number }) => c.w)
  assert.deepEqual(widths(), [100, 208])
  cli('set', 'back-btn', '--max-w', 'none')
  assert.deepEqual(widths(), [154, 154])
  assert(!Object.hasOwn(cli('get', 'back-btn'), 'maxW'))
  cli('set', 'back-btn', '--min-w', '180')
  cli('set', 'next-btn', '--min-w', '160')
  assert.deepEqual(widths(), [180, 160])
  const list = () => cli('list').pages[1].layers
  assert.deepEqual(list()[0].overflow, { x: 32, y: 0 })
  assert(!Object.hasOwn(cli('get', 'actions'), 'overflow'))
  cli(
    'add',
    'rect',
    '--page',
    'limits',
    '--id',
    'free',
    '--min-w',
    '200',
    '--max-h',
    '40',
    '--min-h',
    '39',
  )
  const free = cli('get', 'free')
  assert.deepEqual([free.w, free.h], [200, 40])
  const ops = join(dir, 'limits.json')
  writeFileSync(
    ops,
    JSON.stringify([
      { op: 'set', id: 'back-btn', props: { minW: null } },
      { op: 'set', id: 'free', props: { maxH: null, maxW: 240 } },
    ]),
  )
  cli('apply', ops)
  assert.equal(list()[0].overflow, undefined)
  assert.equal(cli('get', 'free').minH, 39)
  assert(!Object.hasOwn(cli('get', 'free'), 'maxH'))
  const before = readFileSync(file, 'utf8'),
    rev = cli('list').revision
  writeFileSync(
    ops,
    JSON.stringify([
      { op: 'set', id: 'free', props: { minW: null } },
      { op: 'set', id: 'next-btn', props: { maxW: 130 } },
    ]),
  )
  assert.throws(() => cli('apply', ops), /최소 너비/)
  for (const v of ['0', '50001', 'bad', 'Infinity'])
    assert.throws(() => cli('set', 'free', '--max-h', v), /속성/)
  assert.equal(readFileSync(file, 'utf8'), before)
  assert.equal(cli('list').revision, rev)
})

test('F03 CLI · 고정점 설정과 해제, 시험 너비 조회와 SVG에서 원본 보존', () => {
  const { cli, file, dir } = setup()
  assert.throws(() => cli('preview', 'signup-screen', '--w', '430'), /문서/)
  assert(!existsSync(file))
  cli('apply', 'examples/responsive.json')
  cli(
    'add',
    'rect',
    '--parent',
    'signup-screen',
    '--id',
    'test-anchor',
    '--pin-x',
    'center',
    '--pin-y',
    'both',
  )
  cli('set', 'test-anchor', '--pin-x', 'scale', '--pin-y', 'none')
  assert.equal(cli('get', 'test-anchor').pinY, undefined)
  assert.equal(cli('get', 'test-anchor').pinBaseY, undefined)
  const before = readFileSync(file, 'utf8'),
    revision = cli('list').revision
  const trial = cli('preview', 'signup-screen', '--w', '430', '--h', '400')
  assert.equal(trial.revision, revision)
  assert.deepEqual(
    trial.frame.children.slice(0, 5).map((l: { x: number }) => l.x),
    [16, 165, 390, 20, 43],
  )
  const path = join(dir, 'trial.svg')
  cli('export', path, '--id', 'signup-screen', '--w', '430', '--h', '400')
  const svg = readFileSync(path, 'utf8')
  assert.match(svg, /width="430" height="400"/)
  assert.match(svg, /translate\(390 20\)/)
  assert.throws(() => cli('preview', 'signup-screen', '--w', '50001'))
  assert.throws(() => cli('set', 'nav-close', '--pin-x', 'unknown'))
  assert.throws(() => cli('set', 'policy-copy', '--pin-x', 'both'))
  assert.equal(cli('list').revision, revision)
  assert.equal(readFileSync(file, 'utf8'), before)
  cli('set', 'signup-screen', '--w', '430', '--h', '400', '--revision', revision)
  assert.deepEqual(cli('get', 'signup-screen'), trial.frame)
})
