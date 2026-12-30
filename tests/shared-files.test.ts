import test from 'node:test'
import assert from 'node:assert/strict'
import {
  realpathSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  symlinkSync,
  readdirSync,
  existsSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import type { NativeFiles } from '../application/sharedFiles.ts'
import { make, type Doc } from '../src/model.ts'

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-shared-')))
const profile = join(dir, 'profile')
const cloud = join(dir, 'iCloud Drive')
mkdirSync(cloud)
process.env.FORMA_FILE = join(profile, 'designs', 'workspace.json')
process.env.FORMA_SHARED_DIR = join(profile, 'links')
process.env.FORMA_DESIGN_FILE = join(profile, 'forma.json')
delete process.env.FORMA_COPY
delete process.env.FORMA_PROJECT
const { sharedActions, interruptedMove, acknowledgeMove } = await import('../application/sharedFiles.ts')
const { base, designFile, projectPath, write, readExisting, revision, Conflict, checkpoint } =
  await import('../store.ts')
const { catalog, organize } = await import('../application/catalog.ts')
const { version } = await import('../application/versions.ts')
const { readBundle } = await import('../application/bundle.ts')
const { createProject } = await import('../application/projects.ts')
const { locationOf } = await import('../application/fileLinks.ts')
const file = (name: string) => join(cloud, name + '.forma.json')
const fixture = (): Doc => ({
  version: 1,
  name: '매출',
  pages: [
    {
      id: 'page',
      name: '영업',
      children: [
        make('text', { id: 'caption', font: 'Inter', text: '첫 번째' }),
        make('image', { id: 'logo', src: 'knot.png' }),
      ],
    },
  ],
})
const native: NativeFiles = {
  open: async () => undefined,
  save: async () => undefined,
  confirm: async () => true,
  reveal: () => {},
  trash: async () => {
    throw Error('unplanned trash')
  },
}
const source = write(fixture(), null, base)

test('F42 파일로 저장, 다른 Mac에서 열기, CLI 쓰기, 리비전 충돌과 기록 분리', async () => {
  const dest = file('매출')
  const action = sharedActions({ ...native, save: async () => dest, open: async () => dest })
  const saved = await action(base, { action: 'save', revision: source.revision })
  assert.equal(saved.location!.filename, '매출.forma.json')
  assert.equal((await action(base, { action: 'open' })).id, saved.id)
  assert.equal(revision(base), source.revision)
  assert.equal(catalog().files.find((f) => f.id === 'workspace')!.trash, false)
  const path = projectPath(saved.id!, null)
  const first = readExisting(path)
  assert.match(first.doc.pages[0].children[1].src!, /^data:image\/png/)
  assert.equal(first.revision, revision(dest))
  const checkpointId = checkpoint(path, first.revision, '저장 전')
  const other = join(dir, 'other')
  mkdirSync(other)
  const env = {
    ...process.env,
    FORMA_FILE: join(other, 'workspace.json'),
    FORMA_SHARED_DIR: join(other, 'links'),
  }
  const command = `import {sharedActions} from './application/sharedFiles.ts';const r=await sharedActions({open:async()=>process.argv[1]})('',{action:'open'});console.log(r.id)`
  const id = execFileSync(process.execPath, ['--input-type=module', '-e', command, dest], {
    env,
    encoding: 'utf8',
  }).trim()
  assert.notEqual(id, saved.id)
  execFileSync(
    process.execPath,
    ['cli.ts', 'set', 'caption', '--text', '두 번째', '--revision', first.revision],
    { env: { ...env, FORMA_PROJECT: id } },
  )
  assert.equal(readBundle(dest).doc!.pages[0].children[0].text, '두 번째')
  assert.equal(version(path, checkpointId.id).pages[0].children[0].text, '첫 번째')
  first.doc.name = '초안'
  assert.throws(
    () => write(first.doc, first.revision, path),
    (error) => error instanceof Conflict && !!error.pair,
  )
  assert.equal(readExisting(path).doc.name, '매출')
  const copy = await sharedActions({ ...native, save: async () => file('초안') })(path, {
    action: 'draft',
    doc: first.doc,
  })
  assert.equal(readExisting(projectPath(copy.id!, null)).doc.name, '초안')
  assert.deepEqual(readdirSync(cloud).sort(), ['매출.forma.json', '초안.forma.json'].sort())
})

test('F42 이동 취소, 같은 이름, 선택 중 외부 수정과 로컬 복구', async () => {
  const dest = file('기존')
  writeFileSync(dest, '기존 내용')
  const names: string[] = []
  const action = sharedActions({
    ...native,
    save: async (name) => {
      names.push(name)
      return names.length === 1 ? dest : name
    },
    confirm: async () => false,
  })
  assert.deepEqual(await action(base, { action: 'move', revision: source.revision }), {})
  assert.equal(names[1], file('기존 2'))
  assert(!existsSync(names[1]))
  const row = createProject(fixture())
  const path = projectPath(row.id, null)
  const update = sharedActions({
    ...native,
    save: async () => file('수정'),
    confirm: async () => {
      write({ ...fixture(), name: '외부' }, row.revision, path)
      return true
    },
  })
  await assert.rejects(update(path, { action: 'move', revision: row.revision }), Conflict)
  assert(!existsSync(file('수정')))
  const next = sharedActions({ ...native, save: async () => file('이동') })
  const saved = await next(base, { action: 'move', revision: source.revision })
  assert.equal(readFileSync(dest, 'utf8'), '기존 내용')
  assert.equal(readExisting(projectPath(saved.id!, null)).doc.name, '매출')
  assert.equal(catalog().files.find((f) => f.id === 'workspace')!.trash, true)
  assert(!interruptedMove())
  organize({ action: 'trash', value: false, id: 'workspace' })
  assert.equal(revision(base), source.revision)
})

test('F42 외부 파일 이동 중 잠금, 휴지통 실패와 경로 복구', async () => {
  const local = file('로컬')
  const dest = file('다른 위치')
  const result = await sharedActions({ ...native, save: async () => local })(base, {
    action: 'save',
    revision: source.revision,
  })
  const path = projectPath(result.id!, null)
  const state = readExisting(path)
  let locked = false
  const action = sharedActions({
    ...native,
    save: async () => dest,
    trash: async () => {
      await Promise.resolve()
      assert.throws(() => write(state.doc, state.revision, path), Conflict)
      locked = true
      throw Error('휴지통 불가')
    },
  })
  const saved = await action(path, { action: 'move', revision: state.revision })
  assert(locked)
  assert.match(saved.notice!, /원본 정리/)
  assert.equal(interruptedMove()?.phase, 'connected')
  acknowledgeMove()
  assert.deepEqual(readFileSync(local), readFileSync(dest))
  const moved = file('이름 변경')
  renameSync(dest, moved)
  assert(catalog().files.find((f) => f.id === saved.id)!.error)
  await assert.rejects(action(base, { action: 'resume', id: saved.id }), /찾을 수 없/)
  const result2 = await sharedActions({ ...native, open: async () => moved })(base, {
    action: 'reconnect',
    id: saved.id,
  })
  assert.equal(result2.location!.filename, locationOf(moved).filename)
  assert(!catalog().files.some((f) => f.id === saved.id))
})
test('F42 임의 경로, 디자인 원본, 잘못된 묶음, 심볼릭 링크와 쓰기 실패는 원본 보존', async () => {
  const target = file('손상')
  writeFileSync(target, '{}')
  const action = sharedActions({ ...native, open: async () => target })
  await assert.rejects(action(base, { action: 'open', path: target } as never), /작업/)
  await assert.rejects(action(designFile, { action: 'move' }), /일반 문서/)
  await assert.rejects(action(base, { action: 'open' }), /형식/)
  symlinkSync(target, file('바로 가기'))
  await assert.rejects(
    sharedActions({ ...native, open: async () => file('바로 가기') })(base, { action: 'open' }),
    /일반 파일/,
  )
  writeFileSync(file('쓰기 실패') + '.lock.tmp', 'busy')
  await assert.rejects(
    sharedActions({ ...native, save: async () => file('쓰기 실패') })(base, {
      action: 'move',
      revision: source.revision,
    }),
    Conflict,
  )
  assert.equal(revision(base), source.revision)
  assert.equal(catalog().files.find((f) => f.id === 'workspace')!.trash, false)
  assert(!interruptedMove())
})

test('F42 저장 대화상자 이후 생긴 파일과 이전 버전을 보존한다', async () => {
  const doc = createProject(fixture())
  const path = projectPath(doc.id, null)
  const target = file('마지막 순간에 생성')
  const race = sharedActions({
    ...native,
    save: async () => target,
    confirm: async () => {
      writeFileSync(target, '다른 사용자의 파일', { flag: 'wx' })
      return true
    },
  })
  await assert.rejects(race(path, { action: 'move', revision: doc.revision }), /이미 있는 파일/)
  assert.equal(readFileSync(target, 'utf8'), '다른 사용자의 파일')
  assert.equal(revision(path), doc.revision)
  assert(!catalog().files.find((f) => f.id === doc.id)!.trash)
  assert(!interruptedMove())
  const result = await sharedActions({ ...native, save: async () => file('프로젝트') })(base, {
    action: 'move',
    id: doc.id,
    revision: doc.revision,
  })
  assert(catalog().files.find((f) => f.id === doc.id)!.trash)
  assert.equal(readExisting(projectPath(result.id!, null)).doc.name, '매출')
  organize({ action: 'trash', id: doc.id, value: false })
  assert.equal(revision(path), doc.revision)
})

test('F42 다운로드 대기와 누락 자산은 연결과 원본을 바꾸지 않는다', async () => {
  const target = file('다운로드')
  const action = sharedActions({
    ...native,
    save: async () => target,
    open: async () => file('자산 누락'),
  })
  const result = await action(base, { action: 'save', revision: source.revision })
  const raw = readFileSync(target)
  const broken = JSON.parse(raw.toString())
  broken.images = {}
  writeFileSync(file('자산 누락'), JSON.stringify(broken))
  await assert.rejects(action(base, { action: 'reconnect', id: result.id }), /빠진 이미지/)
  assert.equal(readExisting(projectPath(result.id!, null)).doc.name, '매출')
  writeFileSync(target, '')
  assert(catalog().files.find((f) => f.id === result.id)!.download)
  await assert.rejects(action(base, { action: 'resume', id: result.id }), /다운로드/)
  writeFileSync(target, raw)
  assert.equal((await action(base, { action: 'resume', id: result.id })).id, result.id)
  await action(base, { action: 'forget', id: result.id })
  assert(!catalog().files.some((f) => f.id === result.id))
  assert.deepEqual(readFileSync(target), raw)
})

test('F42 컴포넌트와 내장 이미지, 기록 복원은 공유 파일 하나에서 왕복한다', async () => {
  const { changeLibrary } = await import('../src/library.ts')
  const { historyAction } = await import('../application/history.ts')
  const doc = changeLibrary(fixture(), [
    { op: 'init' },
    { op: 'insert', id: 'button', component: 'primary', page: 'page', text: '확인' },
  ])
  const project = createProject(doc)
  const target = file('라이브러리')
  const action = sharedActions({ ...native, save: async () => target })
  const result = await action(projectPath(project.id, null), {
    action: 'save',
    revision: project.revision,
  })
  const path = projectPath(result.id!, null)
  const state = readExisting(path)
  const point = checkpoint(path, state.revision, '전환 전')
  const changed = write({ ...state.doc, name: '변경 후' }, state.revision, path)
  assert.equal(catalog().files.find((f) => f.id === result.id)?.name, '변경 후')
  historyAction(path, { action: 'restore', id: point.id, revision: changed.revision })
  const restored = readBundle(target).doc!
  assert.equal(restored.name, doc.name)
  assert.deepEqual(restored.library, doc.library)
  assert.equal(restored.pages[0].children.at(-1)?.children?.[0].text, '확인')
  assert.equal(readdirSync(cloud).filter((n) => n.startsWith('라이브러리')).length, 1)
})
