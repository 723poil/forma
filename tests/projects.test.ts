import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  readdirSync,
  symlinkSync,
  linkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { access, configure } from '../application/access.ts'
import { pack, unpack } from '../application/bundle.ts'
import { currentProject } from '../application/projects.ts'
import { make, prepare } from '../src/model.ts'
import { changeLibrary } from '../src/library.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { readExisting, write } from '../store.ts'
import { studio } from '../examples/studio.ts'

function space() {
  const dir = mkdtempSync(join(tmpdir(), 'forma-projects-'))
  const file = join(dir, 'base.json')
  const path = (id: string) => join(dir, 'forma-project-' + id + '.json')
  const command =
    (id?: string) =>
    (...args: string[]) =>
      JSON.parse(
        execFileSync(process.execPath, [resolve('cli.ts'), ...args], {
          cwd: dir,
          env: { ...process.env, FORMA_FILE: file, FORMA_COPY: undefined, FORMA_PROJECT: id },
          encoding: 'utf8',
          stdio: 'pipe',
        }),
      )
  const enable = () => {
    const settings = access(file)
    configure(file, { ...settings, allowed: [...settings.allowed, 'projects'] })
  }
  return { file, dir, path, command, enable, cli: command() }
}
test('F10 프로젝트 생성, 사본, 리비전 충돌과 조회 권한', () => {
  const { file, dir, path, cli, command, enable } = space()
  const { revision } = write(studio(), null, file)
  assert.throws(() => cli('project', 'list'), /허용되지/)
  enable()
  const before = readFileSync(file)
  assert.throws(() => cli('project', 'save-as', '복사', '--revision', 'old'), /원본/)
  assert.throws(() => cli('project', 'new', '  '), /이름/)
  assert.equal(cli('project', 'list').length, 1)
  const a = cli('project', 'new', '화면'),
    b = cli('project', 'save-as', '화면', '--revision', revision)
  assert.notEqual(a.id, b.id)
  assert.deepEqual(readExisting(path(a.id)).doc.pages[0].children, [])
  assert.equal(command(b.id)('list').pages.length, studio().pages.length)
  assert.throws(() => command(b.id)('project', 'list'), /허용되지/)
  assert.deepEqual(readFileSync(file), before)
  const copy = randomUUID()
  copyFileSync(file, join(dir, 'forma-copy-' + copy + '.json'))
  writeFileSync(join(dir, 'note.json'), '{}')
  const symlink = randomUUID(),
    hardlink = randomUUID()
  symlinkSync(path(b.id), path(symlink))
  linkSync(join(dir, 'note.json'), path(hardlink))
  for (const id of [symlink, hardlink, '../base.json'])
    assert.throws(() => command(id)('list'), /ID|연결된 파일/)
  configure(path(a.id), { revision: 'initial', allowed: [] })
  assert.deepEqual(
    cli('project', 'list')
      .map((r: { id: string }) => r.id)
      .sort(),
    ['workspace', b.id, 'copy:' + copy].sort(),
  )
  assert.equal(currentProject(file, revision).name, studio().name)
})

test('F10 별도 폴더에서 이미지와 글꼴을 복원하고 SVG를 만든다', () => {
  const from = space(),
    to = space()
  const { revision } = write(studio(), null, from.file)
  from.enable()
  to.enable()
  const name = '이사.forma.json'
  from.cli('project', 'pack', name, '--revision', revision)
  assert.throws(() => from.cli('project', 'pack', name), /EEXIST/)
  const target = join(to.dir, name)
  copyFileSync(join(from.dir, name), target)
  const raw = readFileSync(target, 'utf8')
  assert(!raw.includes(from.dir))
  const bundle = JSON.parse(raw)
  assert(bundle.fonts.Inter.license.length > 100)
  assert(bundle.systemFonts.includes('Arial'))
  assert.match(bundle.images['image-1'], /^data:image\/png;base64,/)
  const initial = readdirSync(to.dir)
  const check = to.cli('project', 'check', name)
  assert.deepEqual(readdirSync(to.dir), initial)
  const opened = to.cli('project', 'open', name)
  assert.equal(check.name, opened.name)
  const run = to.command(opened.id)
  run('export', 'result.svg')
  assert(readFileSync(join(to.dir, 'result.svg'), 'utf8').includes(bundle.images['image-1']))
  const result = readExisting(to.path(opened.id)).doc
  assert.deepEqual(
    result,
    JSON.parse(
      JSON.stringify(studio()).replaceAll('"knot.png"', JSON.stringify(bundle.images['image-1'])),
    ),
  )
  assert.equal(access(to.path(opened.id)).revision, 'initial')
  delete bundle.images['image-1']
  delete bundle.fonts.Inter
  writeFileSync(target, JSON.stringify(bundle))
  const missing = to.cli('project', 'check', name)
  assert(missing.images[0].missing)
  assert.deepEqual(missing.localFonts, ['Inter'])
  const prior = readdirSync(to.dir)
  assert.throws(() => to.cli('project', 'open', name), /빠진 이미지/)
  assert.deepEqual(readdirSync(to.dir), prior)
  const open = (path: string) =>
    to.cli('project', 'open', name, '--replace', JSON.stringify({ 'image-1': path }))
  symlinkSync(resolve('examples/knot.png'), join(to.dir, 'link.png'))
  assert.throws(() => open('link.png'), /파일/)
  assert.throws(() => open('../knot.png'), /현재 폴더/)
  copyFileSync(resolve('examples/knot.png'), join(to.dir, '사진.png'))
  const second = open('사진.png')
  assert.notEqual(second.id, opened.id)
  assert.deepEqual(readExisting(to.path(second.id)).doc, result)
})

test('F10 숨긴 레이어, 컴포넌트 원본과 인스턴스가 같은 이미지를 공유한다', () => {
  const start = prepare({
    version: 1,
    name: '사진',
    library: projectLibrary(),
    pages: [
      {
        id: 'p',
        name: '홈',
        children: [
          make('frame', {
            id: 'cover',
            children: [
              make('image', { id: 'photo', src: 'knot.png', hidden: true }),
              make('text', { textWrap: 'word', font: 'Space Grotesk' }),
            ],
          }),
        ],
      },
    ],
  })
  const doc = changeLibrary(start, [
    { op: 'register', layer: 'cover', id: 'cover-card', name: '표지' },
    { op: 'insert', id: 'another', component: 'cover-card', page: 'p' },
  ])
  const raw = pack(doc)
  const { info, doc: restored } = unpack(raw)
  assert.equal(info.images.length, 1)
  assert.deepEqual(info.fonts, ['Space Grotesk', 'Pretendard'])
  assert.equal(raw.toString().split('asset:image-1').length - 1, 3)
  assert(!JSON.stringify(restored).includes('asset:'))
  assert.equal(doc.pages[0].children[0].children![0].src, 'knot.png')
})

test('F10 새 버전, 외부 참조, 위조된 글꼴과 잘못된 이미지 거부', () => {
  const raw = pack(studio())
  const reject = (edit: (data: any) => void) => {
    const data = JSON.parse(raw.toString())
    edit(data)
    assert.throws(() => unpack(Buffer.from(JSON.stringify(data))))
  }
  reject((b) => (b.version = 2))
  reject((b) => (b.document.version = 2))
  reject((b) => (b.document.pages = []))
  reject((b) => (b.images['image-1'] = 'https://example.invalid/photo.png'))
  reject((b) => (b.images['image-1'] = 'data:image/png;base64,PHN2Zy8+'))
  reject((b) => (b.images['../image-1'] = 'knot.png'))
  reject((b) => (b.fonts.Inter.data = 'AA=='))
  reject((b) => (b.fonts.Inter.license = ''))
  reject((b) => (b.fonts.Unknown = {}))
  reject((b) => (b.path = '../out.json'))
  assert.throws(() => unpack(Buffer.alloc(144 * 1024 * 1024 + 1)), /144MiB/)
  assert.throws(() => unpack(Buffer.from([255])), /JSON/)
})
