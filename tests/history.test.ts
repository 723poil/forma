import assert from 'node:assert/strict'
import test from 'node:test'
import fs, {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { access, configure } from '../application/access.ts'
import { historyAction, listHistory } from '../application/history.ts'
import { catalog, version, expiredAutomatic } from '../application/versions.ts'
import { make, type Doc } from '../src/model.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { checkpoint, Conflict, readExisting, write } from '../store.ts'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'forma-history-'))
  const file = join(dir, 'work.json')
  const doc: Doc = {
    version: 1,
    name: '원본',
    pages: [
      {
        id: 'home',
        name: '처음',
        children: [
          make('text', { id: 'heading', text: '봄' }),
          make('image', { id: 'photo', src: 'knot.png' }),
        ],
      },
    ],
  }
  const { revision } = write(doc, null, file)
  const raw = () => readFileSync(file, 'utf8')
  const save = (label = '편집 전') => checkpoint(file, revision, label)
  const edit = (name = '수정') => write({ ...doc, name }, readExisting(file).revision, file)
  const records = () => catalog(file).versions
  const cli = (...args: string[]) => {
    const r = spawnSync(process.execPath, ['cli.ts', 'history', ...args], {
      env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: undefined, FORMA_COPY: undefined },
      encoding: 'utf8',
    })
    return JSON.parse(r.status ? r.stderr : r.stdout)
  }
  return { dir, file, doc, revision, raw, save, edit, records, cli }
}

test('F11 충돌한 파일과 초안을 따로 열고 복원 직전으로 되돌린다', () => {
  const { doc, file, revision, edit, raw, records } = setup()
  const newer = edit('먼저 저장')
  const winner = raw()
  assert.throws(
    () => write({ ...doc, name: '초안' }, revision, file),
    (e) => e instanceof Conflict && !!e.pair,
  )
  assert.equal(raw(), winner)
  const disk = records().find((v) => v.kind === 'disk')!,
    draft = records().find((v) => v.kind === 'draft')!
  assert.equal(disk.id.slice(0, -1), draft.id.slice(0, -1))
  assert.equal(version(file, disk.id).name, '먼저 저장')
  assert.equal(version(file, draft.id).name, '초안')
  const result = historyAction(file, { action: 'restore', revision: newer.revision, id: draft.id })
  assert('prior' in result && result.prior)
  assert.equal(readExisting(file).doc.name, '초안')
  assert.equal(version(file, result.prior).name, '먼저 저장')
  historyAction(file, { action: 'restore', revision: result.revision, id: result.prior })
  assert.equal(raw(), winner)
  assert.equal(records().filter((v) => v.kind === 'restore').length, 2)
})

test('F11 CLI 권한, 여러 프로세스의 조회, 비교와 복원, 다른 문서의 기록 차단', () => {
  const { file, cli, doc, raw, revision, records } = setup()
  const original = raw()
  assert.match(cli('list').error, /허용/)
  configure(file, { ...access(file), allowed: ['history', 'read'] })
  assert.equal(cli('save', '   ', '--revision', revision).valid, false)
  assert.equal(cli('save', '잘못된 입력', '--revision', revision, '--path', '../file').valid, false)
  assert.deepEqual(cli('list').versions, [])
  const saved = cli('save', '초안', '--revision', revision)
  assert.equal(cli('list').versions[0].id, saved.id)
  assert.equal(raw(), original)
  const next = structuredClone(doc)
  next.pages[0].children[0].text = '여름'
  next.pages[0].children[1].src = 'data:image/gif;base64,QUJDRA=='
  next.pages.push({ id: 'other', name: '둘째', children: [make('rect', { id: 'box' })] })
  const changed = write(next, revision, file)
  const second = cli('save', '새 문구', '--revision', changed.revision)
  const before = raw()
  const delta = cli('compare', saved.id, second.id, '--revision', changed.revision)
  assert.equal(delta.changes[0].fields.find((f: { key: string }) => f.key === 'text').before, '봄')
  assert.equal(delta.changes.filter((r: { action: string }) => r.action === 'add').length, 2)
  assert(!JSON.stringify(delta).includes('QUJDRA=='))
  assert.equal(
    cli('compare', second.id, saved.id).changes.filter((r: { action: string }) => r.action === 'remove')
      .length,
    2,
  )
  assert.equal(cli('compare', saved.id, '--revision', revision).code, 'conflict')
  assert.equal(cli('restore', saved.id).valid, false)
  assert.match(cli('restore', saved.id, '--revision', changed.revision).error, /허용/)
  configure(file, { ...access(file), allowed: ['history', 'read', 'transfer'] })
  assert.equal(cli('restore', saved.id, '--revision', revision).code, 'conflict')
  assert.equal(cli('restore', '../work.json', '--revision', changed.revision).valid, false)
  assert.equal(cli('restore', setup().save().id, '--revision', changed.revision).valid, false)
  assert.equal(raw(), before)
  assert.equal(records().length, 3)
  assert(cli('restore', saved.id, '--revision', changed.revision).prior)
  assert.equal(raw(), original)
  const lib = write({ ...doc, library: projectLibrary() }, revision, file)
  assert.match(cli('restore', saved.id, '--revision', lib.revision).error, /허용/)
  assert.equal(listHistory(file).revision, lib.revision)
})

test('F11 자동 기록은 10분 경계와 두 한도를 지키고 수동 버전을 유지한다', (t) => {
  const { file, revision, edit, records, save } = setup()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const manual = save()
  edit('1')
  now += 599999
  edit('2')
  assert.equal(records().length, 2)
  now++
  edit('3')
  assert.equal(records().length, 3)
  for (let i = 4; i <= 25; i++) {
    now += 600000
    edit(String(i))
  }
  const autos = records().filter((v) => v.kind === 'auto')
  assert.equal(autos.length, 20)
  assert.equal(version(file, autos[0].id).name, '24')
  assert.equal(version(file, autos.at(-1)!.id).name, '5')
  assert.equal(records().find((v) => v.id === manual.id)?.revision, revision)
  const mb = 1024 * 1024
  const large = autos.slice(0, 4).map((row) => ({ ...row, bytes: 32 * mb }))
  assert.deepEqual(expiredAutomatic(large, 32 * mb), large.slice(3))
  assert.equal(expiredAutomatic(large.slice(0, 3), 32 * mb).length, 0)
})

test('F11 다른 편집자의 잠금과 손상된 기록을 보존하고 연결된 경로를 거부한다', () => {
  const { file, save, edit, raw, records } = setup()
  const id = save().id
  const next = edit()
  const before = raw()
  const restore = () => historyAction(file, { action: 'restore', id, revision: next.revision })
  const lock = file + '.lock.tmp'
  writeFileSync(lock, 'other')
  assert.throws(restore, Conflict)
  assert.throws(save, Conflict)
  assert.equal(readFileSync(lock, 'utf8'), 'other')
  fs.unlinkSync(lock)
  const stored = join(file + '.history', id.slice(0, -2), '0.json')
  writeFileSync(stored, '{}')
  assert.throws(restore, /버전 기록/)
  assert.equal(raw(), before)
  assert.equal(records().length, 2)
  writeFileSync(join(file + '.history', id.slice(0, -2), 'index.json'), '{}')
  assert.equal(listHistory(file).unreadable, 1)
  assert.equal(records().length, 1)
  assert.equal(version(file, records()[0].id).name, '원본')
  const second = setup()
  symlinkSync(file + '.history', second.file + '.history')
  assert.throws(() => second.edit(), /버전 기록/)
  assert.throws(() => second.save(), /버전 기록/)
  assert(!existsSync(second.file + '.lock.tmp'))
})

test('F11 공간 부족 시 충돌 사본 일부만 노출하거나 원본을 교체하지 않는다', (t) => {
  const { file, doc, save, edit, raw, revision, records } = setup()
  const id = save().id
  const original = fs.writeFileSync
  let failOn = '0.json'
  const mocked = t.mock.method(
    fs,
    'writeFileSync',
    (path: fs.PathOrFileDescriptor, data: string, opts: fs.WriteFileOptions) => {
      if (String(path).endsWith('/' + failOn)) throw Object.assign(Error('ENOSPC'), { code: 'ENOSPC' })
      return original(path, data, opts)
    },
  )
  syncBuiltinESMExports()
  try {
    assert.throws(() => edit(), /ENOSPC/)
    assert.equal(readExisting(file).revision, revision)
    failOn = '1.json'
    const winner = edit()
    const before = raw()
    assert.throws(() => write({ ...doc, name: '두 번째' }, revision, file), /ENOSPC/)
    failOn = 'index.json'
    assert.throws(
      () => historyAction(file, { action: 'restore', revision: winner.revision, id }),
      /ENOSPC/,
    )
    assert.equal(raw(), before)
    assert.equal(records().length, 2)
    assert.equal(readdirSync(file + '.history').length, 2)
    assert.equal(version(file, id).name, '원본')
    assert(!existsSync(file + '.lock.tmp'))
  } finally {
    mocked.mock.restore()
    syncBuiltinESMExports()
  }
})
