import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { importSVG, svgLimit } from '../src/svgImport.ts'
import { draw } from '../src/render.ts'
import { prepare, type Doc } from '../src/model.ts'
import { access, configure } from '../application/access.ts'
import { readExisting, write } from '../store.ts'
import { pack, unpack } from '../application/bundle.ts'
const parse = (body: string) => importSVG(Buffer.from(body), 'test.svg')
const wrap = (child: string) => '<svg viewBox="0 0 80 80">' + child + '</svg>'
const source = 'examples/badge.svg'
const fixture = (): Doc => ({
  version: 1,
  name: '가상 문서',
  pages: [{ id: 'p', name: '페이지', children: [] }],
})

test('F18 · SVG 좌표, 그룹 상속, 경로 변환과 프로젝트 이동', () => {
  const frame = parse(
    '<svg width="200px" height="120" viewBox="10 20 50 60"><g fill="#def" stroke="#123" opacity=".4"><ellipse cx="20" cy="30" rx="5" ry="3"/><path d="m10 20h20v20z" fill-rule="evenodd"/><polyline points="10,20 11,20 11,25"/><polygon points="10,20 12,21 12,22"/><line x1="40" y1="20" x2="20" y2="60"/></g></svg>',
  )
  const g = frame.children![0]
  assert.deepEqual([frame.w, frame.h, g.x, g.y, g.opacity], [200, 120, 50, 0, 0.4])
  const [ellipse, path, poly, polygon, line] = g.children!
  assert.deepEqual(
    [ellipse.x, ellipse.y, ellipse.w, ellipse.h, ellipse.fill, ellipse.strokeWidth],
    [10, 14, 20, 12, '#ddeeff', 2],
  )
  assert.equal(path.vector!.rule, 'evenodd')
  assert.match(polygon.vector!.d, /z$/)
  assert.doesNotMatch(poly.vector!.d, /z$/)
  assert.equal(line.vector!.d, 'M40 0L0 80')
  const doc = fixture()
  doc.pages[0].children.push(frame)
  assert.deepEqual(unpack(pack(doc)).doc, doc)
  assert.match(draw(frame), /fill-rule="evenodd"/)
})

test('F18 · 위험한 SVG와 미지원 문법은 전체 거부', () => {
  for (const source of [
    '<!DOCTYPE svg>' + wrap('<rect width="1" height="2"/>'),
    '<?xml-stylesheet href="style.css"?>' + wrap('<rect width="1" height="2"/>'),
    '<svg>',
    '<svg xmlns="wrong" width="1" height="2"><circle r="1"/></svg>',
    ...[
      '<image href="https://example.invalid/x"/>',
      '<use href="#foo"/>',
      '<script/>',
      '<foreignObject/>',
      '<style/>',
      '<text>hello</text>',
      '<g onclick="alert(1)"/>',
      '<rect width="2" height="2" style="fill:red"/>',
      '<circle r="1" fill="u&#114;l(#x)"/>',
      '<circle r="1" onload="x"/>',
      '<circle r="1" transform="rotate(30)"/>',
      '<path d="M1 1L"/>',
      '<circle r="' + '1'.repeat(10000) + 'x"/>',
      '<path d="M0 0L1e100 2"/>',
      '<rect width="2" height="2" width="3"/>',
      '<path d="M0 0L1 1&quot; onload=&quot;bad"/>',
      '<polygon points="1 2 3"/>',
      '<g>'.repeat(24) + '<circle r="1"/>' + '</g>'.repeat(24),
      '<circle r="1"/>'.repeat(2001),
      '<path d="M0 0' + 'L1 2'.repeat(4096) + '"/>',
    ].map((s) => wrap('<rect width="8" height="8"/>' + s)),
  ])
    assert.throws(() => parse(source), Error, source.slice(0, 100))
  assert.throws(() => importSVG(new Uint8Array(svgLimit + 1), 'big.svg'))
  assert.throws(() => importSVG(new Uint8Array([255]), 'bad.svg'))
})
test('F18 · 저장된 경로 속성도 다시 검사', () => {
  const doc = fixture()
  const frame = parse(wrap('<path d="M0 0L10 10"/>'))
  doc.pages[0].children.push(frame)
  const path = frame.children![0]
  for (const props of [
    { d: 'M0 0L10 10" onclick="test' },
    { cap: 'round"' },
    { w: 0 },
    { join: 'url(file)' },
    { rule: 'none' },
    { d: 'M1 2L' },
  ]) {
    const old = path.vector!
    path.vector = Object.assign({}, old, props)
    assert.throws(() => prepare(doc), /SVG 경로/)
    path.vector = old
  }
})
test('F18 · CLI 입력 실패, 추가 권한, 리비전과 원본 보존', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-svg-')),
    file = join(dir, 'doc.json'),
    bad = join(dir, 'bad.svg')
  const env = { ...process.env, FORMA_FILE: file, FORMA_PROJECT: undefined, FORMA_COPY: undefined }
  const run = (src: string, ...opts: string[]) =>
    execFileSync(process.execPath, ['cli.ts', 'add', 'svg', '--src', src, '--id', 'badge', ...opts], {
      env,
      stdio: 'pipe',
    })
  writeFileSync(bad, wrap('<image href="https://example.invalid/photo"/>'))
  assert.throws(() => run(bad))
  assert(!existsSync(file))
  write(fixture(), null, file)
  const before = readFileSync(file),
    rev = readExisting(file).revision
  assert.throws(() => run(bad))
  assert.throws(() => run(source, '--revision', 'stale'))
  assert.throws(() => run(source, '--parent', 'missing'))
  configure(file, { ...access(file), allowed: ['read'] })
  assert.throws(() => run(source))
  assert.deepEqual(readFileSync(file), before)
  assert.equal(readExisting(file).revision, rev)
  configure(file, { ...access(file), allowed: ['create'] })
  run(source, '--revision', rev, '--x', '12', '--y', '-5')
  const { doc } = readExisting(file)
  const root = doc.pages[0].children[0]
  assert.deepEqual(
    [root.id, root.type, root.x, root.y, root.w, root.h],
    ['badge', 'frame', 12, -5, 240, 160],
  )
  assert.equal(root.children![1].children![1].type, 'path')
})
