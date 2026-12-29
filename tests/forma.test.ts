import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { access, configure } from '../application/access.ts'
import { Conflict, readExisting } from '../store.ts'
import { palette } from '../scripts/design-tokens.ts'
import { entries } from '../src/model.ts'
import { textLayout } from '../src/text.ts'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'forma-access-'))
  const file = join(dir, 'project.json')
  copyFileSync('projects/forma.json', file)
  const run = (args: string[], ops?: unknown[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: 'workspace', FORMA_COPY: undefined },
        encoding: 'utf8',
        stdio: 'pipe',
        input: JSON.stringify(ops),
      }),
    )
  return { file, run }
}
test('F33 · 디자인 프로젝트의 실제 견본과 배포 색상이 일치하며 잘못된 견본을 거부한다', () => {
  const { file } = setup()
  const { doc } = readExisting(file)
  assert.deepEqual(
    doc.pages.map((p) => p.id),
    [
      'editor',
      'system',
      'files',
      'tools',
      'inspect',
      'library',
      'preview',
      'delivery',
      'figma',
      'versions',
      'access',
      'desktop',
      'narrow',
      'night',
      'shared-file',
    ],
  )
  const layers = doc.pages.flatMap(entries).map((e) => e.layer)
  for (const l of layers) if (l.type === 'text') assert.ok(textLayout(l).height <= l.h, l.id)
  for (const page of doc.pages) {
    for (const screen of page.children) {
      assert.equal(screen.type, 'frame', screen.id)
      assert.ok(screen.children?.length, screen.id)
      for (const other of page.children) {
        if (screen === other) continue
        assert.ok(
          screen.x + screen.w <= other.x ||
            other.x + other.w <= screen.x ||
            screen.y + screen.h <= other.y ||
            other.y + other.h <= screen.y,
          page.id + ' 프레임 겹침 ' + screen.id + ', ' + other.id,
        )
      }
    }
  }
  for (const [id, width, height] of [
    ['editor-screen', 1440, 900],
    ['mobile-screen', 390, 844],
    ['mac-screen', 1440, 900],
  ] as const) {
    const screen = layers.find((l) => l.id === id)
    assert.deepEqual([screen?.w, screen?.h], [width, height], id)
  }
  const css = readFileSync('packages/design-system/palette.css', 'utf8')
  assert.equal(palette(doc), css)
  const swatch = layers.find((l) => l.id === 'token-dark-ink')!
  swatch.fill = '#123456'
  assert.match(palette(doc), /--ink: light-dark\(#[0-9a-f]{6}, #123456\)/)
  const cwd = dirname(file)
  const target = join(cwd, 'packages/design-system/palette.css')
  mkdirSync(dirname(target), { recursive: true })
  const extract = () =>
    execFileSync(process.execPath, [resolve('scripts/design-tokens.ts')], {
      cwd,
      stdio: 'pipe',
      env: { ...process.env, FORMA_DESIGN_FILE: file },
    })
  writeFileSync(file, JSON.stringify(doc))
  extract()
  const applied = readFileSync(target, 'utf8')
  assert.equal(applied, palette(doc))
  swatch.fill = 'none'
  writeFileSync(file, JSON.stringify(doc))
  assert.throws(extract, /token-dark-ink/)
  assert.equal(readFileSync(target, 'utf8'), applied)
  assert.throws(() => palette(doc), /token-dark-ink/)
  swatch.id = 'other'
  assert.throws(() => palette(doc), /token-dark-ink/)
})
test('F33 · 설정에서 해제한 별칭, 하위 교체와 일괄 작업은 실행하지 않는다', () => {
  const { file, run } = setup()
  const initial = access(file)
  const before = readFileSync(file)
  const partial = configure(file, { ...initial, allowed: ['read', 'create'] })
  assert.throws(() => configure(file, initial), Conflict)
  assert.throws(() => configure(file, { ...partial, allowed: ['other' as never] }), /기능/)
  assert.deepEqual(access(file), partial)
  assert.throws(() => run(['layout', 'toolbar', '--direction', 'vertical']), /허용/)
  const add = { op: 'add', type: 'rect', id: 'new' }
  assert.throws(() => run(['apply', '-'], [add, { op: 'remove', id: 'brand' }]), /허용/)
  assert.throws(() => run(['apply', '-'], [add, { op: 'unknown' }]), /허용/)
  assert.throws(() => run(['apply', '-', '--dry-run', 'true'], [add]))
  assert.throws(() => run(['restore', 'file.json']), /허용/)
  configure(file, { ...partial, allowed: ['edit'] })
  assert.throws(
    () => run(['apply', '-'], [{ op: 'set', id: 'toolbar', props: { children: [] } }]),
    /삭제/,
  )
  assert.deepEqual(readFileSync(file), before)
  assert.deepEqual(run(['tools']).commands, ['set', 'layout', 'apply'])
  assert.deepEqual(run(['apply', '-'], [{ op: 'set', id: 'brand', props: { text: 'new' } }]).changed, [
    'brand',
  ])
  assert.throws(() => run(['get', 'brand']), /허용/)
})
test('F33 · 손상된 설정은 CLI 실행과 설정 교체를 차단한다', () => {
  const { file, run } = setup()
  const before = readFileSync(file)
  const initial = access(file)
  writeFileSync(file + '.cli-access', '{')
  assert.throws(() => run(['page', '새 페이지']))
  assert.throws(() => configure(file, initial))
  assert.deepEqual(readFileSync(file), before)
  assert.equal(readFileSync(file + '.cli-access', 'utf8'), '{')
})
