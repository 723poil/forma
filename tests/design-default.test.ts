import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { digest } from '../application/versions.ts'
import { syncDefaultDesign } from '../desktop/design-default.mts'
import { backupPath, serialize } from '../src/format.ts'
import { prepare } from '../src/model.ts'
import { readExisting, revision } from '../store.ts'

function fixture() {
  const home = mkdtempSync(join(tmpdir(), 'forma-default-'))
  const path = join(home, 'forma.json')
  const bundled = join(home, 'default.json')
  const marker = join(home, 'design-default.sha256')
  const { doc } = readExisting('projects/forma.json')
  writeFileSync(bundled, serialize(doc))
  doc.pages = doc.pages.filter((page) => ['editor', 'system', 'access'].includes(page.id))
  const legacy = serialize(prepare(doc))
  return { home, path, bundled, marker, legacy, sync: () => syncDefaultDesign(path, bundled) }
}

test('F33 최초 실행과 같은 시안의 이전 설치에서는 백업을 만들지 않는다', () => {
  for (const existing of [true, false]) {
    const { home, path, bundled, marker, sync } = fixture()
    if (existing) writeFileSync(path, readFileSync(bundled))
    sync()
    assert.equal(revision(path), revision(bundled))
    assert.equal(readFileSync(marker, 'utf8'), revision(bundled))
    assert.equal(readdirSync(home).length, 3)
  }
})

test('F33 배포 시안이 바뀔 때만 이전 디자인을 원문 그대로 백업하고 갱신한다', () => {
  const { path, bundled, marker, legacy, sync } = fixture()
  writeFileSync(path, legacy)
  const old = backupPath(path, revision(path))
  writeFileSync(path + '.cli-access', 'local')
  sync()
  assert.equal(readFileSync(old, 'utf8'), legacy)
  assert.equal(revision(path), revision(bundled))
  const { doc } = readExisting(path)
  doc.name = '내가 편집한 디자인'
  writeFileSync(path, serialize(doc))
  const edited = revision(path)
  sync()
  assert.equal(revision(path), edited)
  doc.name = '다음 배포 시안'
  writeFileSync(bundled, serialize(doc))
  sync()
  assert.equal(revision(backupPath(path, edited)), edited)
  assert.equal(readFileSync(old, 'utf8'), legacy)
  assert.equal(revision(path), revision(bundled))
  assert.equal(readFileSync(marker, 'utf8'), revision(bundled))
  assert.equal(readFileSync(path + '.cli-access', 'utf8'), 'local')
})

test('F33 백업 충돌, 잠금, 손상, 새 버전, 링크는 원문과 갱신 기록을 보존한다', () => {
  const failures = {
    backup: /백업을 만들 수 없습니다/,
    lock: /다른 편집이 진행 중/,
    invalid: /JSON/,
    future: /새 버전/,
    link: /연결된 파일/,
    marker: /갱신 기록/,
  }
  for (const [issue, message] of Object.entries(failures)) {
    const { path, bundled, marker, legacy, sync } = fixture()
    if (issue === 'link') symlinkSync(bundled, path)
    else writeFileSync(path, issue === 'future' ? '{"version":99}' : legacy)
    const before = readFileSync(path)
    const stamp = issue === 'marker' ? 'broken' : '0'.repeat(64)
    writeFileSync(marker, stamp)
    const backup = backupPath(path, digest(before))
    if (issue === 'backup') writeFileSync(backup, 'existing')
    if (issue === 'lock') writeFileSync(path + '.lock.tmp', 'busy')
    if (issue === 'invalid') writeFileSync(bundled, '{')
    assert.throws(sync, message)
    assert.deepEqual(readFileSync(path), before)
    assert.equal(readFileSync(marker, 'utf8'), stamp)
    if (issue === 'backup') assert.equal(readFileSync(backup, 'utf8'), 'existing')
  }
})
