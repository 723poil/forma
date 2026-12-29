import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { make, type Doc } from '../src/model.ts'
import { checkSize } from '../src/format.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-space-test-'))
process.env.FORMA_FILE = join(dir, 'base.json')
delete process.env.FORMA_PROJECT
delete process.env.FORMA_COPY
const { catalog, organize, filePath } = await import('../application/catalog.ts')
const { createProject } = await import('../application/projects.ts')
const { pack, unpack } = await import('../application/bundle.ts')
const { readExisting, write } = await import('../store.ts')
const sample = (): Doc => ({
  version: 1,
  name: '화면',
  pages: [{ id: 'p', name: '첫 화면', children: [] }],
})

test('F10 프로젝트 이동, 복제, 이름 충돌, 복원과 CLI 조회', () => {
  write({ ...sample(), name: '기본' }, null, process.env.FORMA_FILE!)
  const cli = (...args: string[]) =>
    JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { encoding: 'utf8', stdio: 'pipe' }))
  assert.throws(() => cli('files'), /허용되지/)
  const base = readExisting(filePath('workspace'))
  organize({ action: 'trash', id: 'workspace', value: true })
  assert.equal(catalog().files.find((f) => f.id === 'workspace')?.trash, true)
  assert(!catalog(true).files.some((f) => f.id === 'workspace'))
  assert.throws(() => organize({ action: 'trash', id: 'forma', value: true }), /파일 ID/)
  organize({ action: 'trash', id: 'workspace', value: false })
  assert.equal(catalog().files.find((f) => f.id === 'workspace')?.trash, false)
  assert.equal(readExisting(filePath('workspace')).revision, base.revision)
  const folder = organize({ action: 'folder', name: '제품' }).id
  assert.throws(() => organize({ action: 'folder', name: ' 제품 ' }), /이미/)
  assert.throws(() => createProject(sample(), 'none'), /확인/)
  const { id, revision } = createProject(sample(), folder)
  assert.equal(catalog().files.length, 2)
  const copy = organize({ action: 'duplicate', id, revision, name: '화면' }).id
  assert.throws(() => cli('get', '--file', '화면'), /여러/)
  organize({ action: 'move', id: copy, folder: '' })
  assert.equal(cli('get', '--file', '화면', '--project', '제품').name, '화면')
  organize({ action: 'favorite', id, value: true })
  organize({ action: 'trash', id, value: true })
  assert.throws(() => organize({ action: 'remove-folder', id: folder }), /휴지통/)
  assert(!catalog(true).files.some((f) => f.id === id))
  organize({ action: 'trash', id, value: false })
  const row = catalog().files.find((f) => f.id === id)!
  assert(row.favorite && row.folder === folder && row.revision === revision)
  organize({ action: 'rename', id, revision, name: '변경' })
  assert.throws(() => organize({ action: 'rename', id, revision, name: '충돌' }), /변경/)
  assert.equal(readExisting(filePath(id)).doc.name, '변경')
})
test('F10 32MiB를 넘는 문서와 이동용 파일 왕복', () => {
  const doc = sample()
  for (let i = 0; i < 3; i++) {
    const png = Buffer.alloc(9 * 1024 * 1024, i)
    png.write('89504e470d0a1a0a', 0, 'hex')
    doc.pages[0].children.push(
      make('image', { id: 'i' + i, src: 'data:image/png;base64,' + png.toString('base64') }),
    )
  }
  const path = join(dir, 'large.json')
  write(doc, null, path)
  assert(statSync(path).size > 32 * 1024 * 1024)
  const bundle = pack(readExisting(path).doc)
  assert(bundle.length > 32 * 1024 * 1024)
  const result = unpack(bundle).doc!
  assert(result.pages[0].children.every((l, i) => l.src === doc.pages[0].children[i].src))
  assert.throws(() => checkSize(128 * 1024 * 1024 + 1), /128MiB/)
})
