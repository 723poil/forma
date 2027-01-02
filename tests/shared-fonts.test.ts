import type { FontRef } from '../application/sharedFontFiles.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  chmodSync,
  linkSync,
  truncateSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename } from 'node:path'
import { changeLibrary } from '../src/library.ts'
import { make, prepare } from '../src/model.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { pack } from '../application/bundle.ts'
import { handle, saveLocal } from '../application/fileLinks.ts'
import { listFonts, register, unregister } from '../application/fonts.ts'
import { sharedFonts } from '../application/sharedFonts.ts'
import { digest } from '../application/versions.ts'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'forma-fonts-')))
process.env.FORMA_FILE = join(root, 'workspace.json')
delete process.env.FORMA_PROJECT
delete process.env.FORMA_COPY
const { readExisting } = await import('../store.ts')
const { design } = await import('../application/design.ts')
const inter = readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')
const space = readFileSync(
  'node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2',
)
const first: FontRef = { name: 'local:첫째', id: digest(inter) }
const second: FontRef = { name: 'local:둘째', id: digest(space) }
const third: FontRef = { name: 'local:정의', id: digest(space) }
const fixture = changeLibrary(
  prepare({
    version: 1,
    name: '시안',
    library: projectLibrary(),
    pages: [
      {
        id: 'p',
        name: '본문',
        children: [
          make('text', {
            id: 'title',
            text: 'Hello World',
            font: 'local:제외',
            textStyles: [{ start: 0, end: 5, font: first.name }],
          }),
          make('frame', {
            id: 'frame',
            children: [make('text', { id: 'label', text: 'Design', font: third.name })],
          }),
        ],
      },
      {
        id: 'b',
        name: '다음',
        children: [make('text', { id: 'other', text: 'Second', font: second.name })],
      },
    ],
  }),
  [{ op: 'register', layer: 'frame', id: 'font-card', name: '카드' }],
)
fixture.pages[0].children.pop()
const bundle = pack(prepare(fixture))
const check = async (data: Buffer) => {
  assert(data.equals(inter) || data.equals(space))
}
function setup() {
  const dir = mkdtempSync(join(root, 'case-'))
  const cloud = join(dir, '공유')
  mkdirSync(cloud)
  const file = join(cloud, '시안.forma.json')
  writeFileSync(file, bundle)
  function mac(name: string, source = file) {
    const home = join(dir, name)
    process.env.FORMA_HOME = home
    process.env.FORMA_SHARED_DIR = join(home, 'links')
    const id = 'shared-' + randomUUID()
    const path = handle(id)
    saveLocal(path, { id, path: source, name: '시안', pages: 2, library: true })
    return path
  }
  const sender = mac('A')
  const folderId = digest(cloud)
  const share = (path: string, ...fonts: FontRef[]) =>
    sharedFonts(path, { action: 'share', revision: readExisting(path).revision, folderId, fonts }, check)
  const allow = (path: string, enabled = true) =>
    sharedFonts(path, { action: 'allow', folderId, enabled }, check)
  const index = file + '.fonts.json'
  const listed = () => JSON.parse(readFileSync(index, 'utf8'))
  const fonts = join(cloud, 'fonts')
  const font = join(fonts, first.id)
  return { sender, mac, share, allow, index, listed, cloud, file, fonts, font, folderId }
}

test('F42 문자 범위, 컴포넌트 정의, 다른 페이지의 선택과 Mac별 공유 해제', async () => {
  const { sender, mac, share, allow, listed, cloud, file, fonts } = setup()
  register(inter, first.name)
  register(space, third.name)
  assert.equal((await share(sender, second)).issues.length, 1)
  assert(!existsSync(fonts))
  assert.deepEqual((await share(sender, first, third)).issues, [])
  assert.deepEqual(listed().fonts, [first, third])
  assert.deepEqual(readFileSync(file), bundle)
  const sibling = join(cloud, '다른.forma.json')
  writeFileSync(sibling, bundle)
  assert.deepEqual((await share(mac('A', sibling), first)).issues, [])
  assert.equal(readdirSync(fonts).length, 2)
  await share(sender, first)
  const receiver = mac('B')
  assert.equal((await sharedFonts(receiver, { action: 'open' }, check)).allowed, false)
  assert.equal(listFonts().length, 0)
  assert.deepEqual((await allow(receiver)).registered, [first.name])
  assert.deepEqual((await sharedFonts(receiver, { action: 'open' }, check)).registered, [])
  assert.equal(listFonts().length, 1)
  register(space, second.name)
  assert.deepEqual((await share(receiver, second)).available, [first, second])
  mac('A')
  assert.deepEqual((await share(sender)).available, [second])
  assert.equal(readdirSync(fonts).length, 2)
  const sub = join(cloud, '하위')
  mkdirSync(sub)
  const child = join(sub, '문서.forma.json')
  writeFileSync(child, bundle)
  const nested = mac('B', child)
  assert.match((await allow(nested)).issues.join(), /폴더가 변경/)
  assert.equal((await sharedFonts(nested)).allowed, false)
  assert.equal((await sharedFonts(mac('B', sibling))).allowed, true)
  assert.deepEqual(readFileSync(file), bundle)
})

test('F42 CLI 저장은 기존 목록 리비전을 이어 가고 등록을 실행하지 않는다', async () => {
  const { sender, mac, share, allow, listed, font, fonts, file } = setup()
  register(inter, first.name)
  await share(sender, first)
  const receiver = mac('B')
  await allow(receiver)
  unregister(first.name)
  register(space, second.name)
  const revision = readExisting(receiver).revision
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      ['cli.ts', 'set', 'other', '--text', 'After', '--revision', revision],
      { env: { ...process.env, FORMA_PROJECT: basename(receiver, '.link') }, encoding: 'utf8' },
    ),
  )
  assert.equal(result.fontWarning, undefined)
  assert.equal(listed().revision, digest(readFileSync(file)))
  assert.notEqual(listed().revision, revision)
  assert.deepEqual(listed().fonts, [first])
  assert.deepEqual(readdirSync(fonts), [first.id])
  assert.deepEqual(
    listFonts().map((f) => f.name),
    [second.name],
  )
  assert.deepEqual((await sharedFonts(receiver, { action: 'open' }, check)).registered, [first.name])
  assert.deepEqual(readFileSync(font), inter)
})

test('F42 목록 누락, 순서 역전, 해시와 등록 충돌, 로딩 도중 동의 철회', async () => {
  const { sender, mac, share, allow, listed, index, font, folderId, file } = setup()
  register(inter, first.name)
  await share(sender, first)
  const receiver = mac('B')
  const original = listed()
  const open = () => sharedFonts(receiver, { action: 'open' }, check)
  const put = (values: object) => writeFileSync(index, JSON.stringify({ ...original, ...values }))
  unlinkSync(index)
  assert.match((await allow(receiver)).issues.join(), /목록이 없습니다/)
  put({ revision: '0'.repeat(64) })
  assert.match((await open()).issues.join(), /리비전/)
  put({ fonts: [{ ...first, path: '../outside' }] })
  assert.match((await open()).issues.join(), /목록/)
  put({ fonts: [{ ...first, name: 'local:쓰지않음' }] })
  assert.deepEqual((await open()).available, [])
  put({})
  writeFileSync(font, 'invalid')
  assert.match((await open()).issues.join(), /해시/)
  writeFileSync(font, inter)
  const denied = await sharedFonts(receiver, { action: 'open' }, async () => {
    throw Error(root)
  })
  assert.match(denied.issues.join(), /Chrome/)
  assert.match((await sharedFonts(receiver)).issues.join(), /Chrome/)
  assert(!JSON.stringify(denied).includes(root))
  await sharedFonts(receiver, { action: 'open' }, async () => {
    await allow(receiver, false)
  })
  assert.equal(listFonts().length, 0)
  register(space, first.name)
  assert.match((await allow(receiver)).issues.join(), /같은 이름/)
  unregister(first.name)
  register(inter, second.name)
  assert.match((await open()).issues.join(), /같은 파일/)
  unregister(second.name)
  const changed = await sharedFonts(receiver, { action: 'allow', enabled: true, folderId }, async () =>
    put({ fonts: [] }),
  )
  assert.match(changed.issues.join(), /바뀌었습니다/)
  assert.equal(listFonts().length, 0)
  put({})
  assert.deepEqual((await sharedFonts(receiver, { action: 'retry' }, check)).registered, [first.name])
  assert.deepEqual(readFileSync(file), bundle)
})

test('F42 기존 목록과 링크를 보존하고 복사 실패 후 재저장 없이 복구', async () => {
  const { sender, share, listed, fonts, font, file, index } = setup()
  register(inter, first.name)
  writeFileSync(index, '{}')
  assert.match((await share(sender, first)).issues.join(), /지원하지/)
  assert.equal(readFileSync(index, 'utf8'), '{}')
  unlinkSync(index)
  const outside = mkdtempSync(join(root, 'outside-'))
  symlinkSync(outside, fonts)
  assert.match((await share(sender, first)).issues.join(), /링크/)
  assert.deepEqual(readdirSync(outside), [])
  unlinkSync(fonts)
  assert.deepEqual((await share(sender, first)).issues, [])
  const before = listed()
  const dest = join(outside, first.id)
  renameSync(font, dest)
  symlinkSync(dest, font)
  const { doc, revision } = readExisting(sender)
  doc.name = '저장 성공'
  const saved = design(sender).changes.save(doc, revision)
  assert.match(saved.fontWarning!, /링크/)
  assert.equal(readExisting(sender).doc.name, doc.name)
  assert.deepEqual(listed(), before)
  unlinkSync(font)
  unregister(first.name)
  register(space, first.name)
  const retry = () => sharedFonts(sender, { action: 'retry' }, check)
  assert.match((await retry()).issues.join(), /등록이 바뀌/)
  assert(!existsSync(font))
  unregister(first.name)
  register(inter, first.name)
  assert.deepEqual((await retry()).issues, [])
  assert.equal(listed().revision, saved.revision)
  assert.equal(digest(readFileSync(file)), saved.revision)
  assert.deepEqual(readFileSync(dest), inter)
})

test('F42 권한 거부, 하드 링크, 다운로드 대기, 크기 초과와 잘못된 글꼴 형식', async () => {
  const { sender, mac, share, allow, index, listed, fonts, font, cloud, file } = setup()
  register(inter, first.name)
  await share(sender, first)
  const receiver = mac('B')
  const original = listed()
  const open = () => sharedFonts(receiver, { action: 'open' }, check)
  const extra = join(cloud, '같은 파일')
  linkSync(font, extra)
  assert.match((await allow(receiver)).issues.join(), /링크/)
  unlinkSync(extra)
  if (process.getuid?.() !== 0) {
    chmodSync(fonts, 0)
    try {
      const blocked = await open()
      assert.match(blocked.issues.join(), /권한/)
      assert(!JSON.stringify(blocked).includes(root))
    } finally {
      chmodSync(fonts, 0o700)
    }
  }
  const waiting = join(fonts, '.' + first.id + '.icloud')
  renameSync(font, waiting)
  assert.match((await open()).issues.join(), /다운로드/)
  renameSync(waiting, font)
  truncateSync(font, 64 * 1024 * 1024 + 1)
  assert.match((await open()).issues.join(), /크기/)
  writeFileSync(font, inter)
  const invalid = Buffer.from('invalid font')
  const id = digest(invalid)
  writeFileSync(join(fonts, id), invalid)
  writeFileSync(index, JSON.stringify({ ...original, fonts: [{ name: first.name, id }] }))
  assert.match((await open()).issues.join(), /형식/)
  assert.equal(listFonts().length, 0)
  writeFileSync(index, JSON.stringify(original))
  assert.deepEqual((await open()).registered, [first.name])
  assert.deepEqual(readFileSync(file), bundle)
})

test('F42 두 폴더에서 문서와 목록의 도착 순서, 오프라인과 충돌 해소 후 재시도', async () => {
  const { sender, share, mac, file, index, font } = setup()
  register(inter, first.name)
  await share(sender, first)
  const previous = readFileSync(index)
  const { doc, revision } = readExisting(sender)
  doc.name = '수정본'
  const saved = design(sender).changes.save(doc, revision)
  assert.equal(saved.fontWarning, undefined)
  const current = readFileSync(index)
  const updated = readFileSync(file)
  assert.notEqual(saved.revision, revision)

  for (const manifestFirst of [true, false]) {
    const dir = mkdtempSync(join(root, 'receiver-'))
    const local = join(dir, '문서.forma.json')
    const manifest = local + '.fonts.json'
    const fonts = join(dir, 'fonts')
    const path = join(fonts, first.id)
    mkdirSync(fonts)
    writeFileSync(path, inter)
    writeFileSync(local, manifestFirst ? bundle : updated)
    writeFileSync(manifest, manifestFirst ? current : previous)
    const receiver = mac(manifestFirst ? '목록 먼저' : '문서 먼저', local)
    const allow = { action: 'allow', folderId: digest(dir), enabled: true }
    assert.match((await sharedFonts(receiver, allow, check)).issues.join(), /리비전/)
    assert.deepEqual(listFonts(), [])
    assert.deepEqual(readFileSync(manifest), manifestFirst ? current : previous)
    assert.deepEqual(readFileSync(local), manifestFirst ? bundle : updated)
    if (manifestFirst) writeFileSync(local, updated)
    else writeFileSync(manifest, current)

    async function retry(issue?: RegExp) {
      const before = listFonts()
      const result = await sharedFonts(receiver, { action: 'retry' }, check)
      if (issue) {
        assert.match(result.issues.join(), issue)
        assert.deepEqual(result.registered, [])
        assert.deepEqual(listFonts(), before)
      } else assert.deepEqual(result.issues, [])
      assert.deepEqual(readFileSync(local), updated)
      assert.deepEqual(readFileSync(manifest), current)
      return result.registered
    }
    const pending = join(fonts, '.' + first.id + '.icloud')
    renameSync(path, pending)
    await retry(/다운로드/)
    renameSync(pending, path)
    if (process.getuid?.() !== 0) {
      chmodSync(fonts, 0)
      try {
        await retry(/권한/)
      } finally {
        chmodSync(fonts, 0o700)
      }
    }
    writeFileSync(path, space)
    await retry(/해시/)
    assert.deepEqual(readFileSync(path), space)
    writeFileSync(path, inter)
    register(space, first.name)
    await retry(/같은 이름/)
    unregister(first.name)
    assert.deepEqual(await retry(), [first.name])
    assert.deepEqual(await retry(), [])
    assert.deepEqual(
      listFonts().map((f) => f.id),
      [first.id],
    )
    assert.deepEqual(readFileSync(path), inter)
    assert.deepEqual(readFileSync(font), inter)
  }
})
