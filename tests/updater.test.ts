import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, symlinkSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compare, history, managed, parseFeed } from '../desktop/updater/feed.mjs'

const fixture = () => mkdtempSync(join(tmpdir(), 'forma-updates-'))
test('F32 버전 비교와 오프라인 이력, 비정상 버전 거부', () => {
  const base = { version: '0.9.1', date: '2026-12-28', notes: '기존' }
  const latest = { ...base, version: '0.10.0', history: [base] }
  assert(compare(latest.version, base.version) > 0)
  assert.equal(compare(base.version, base.version), 0)
  assert.deepEqual(
    history(parseFeed(base), parseFeed(latest)).map((x) => x.version),
    ['0.10.0', '0.9.1'],
  )
  for (const version of ['0.1.2;foo', '1', '2.3.4/../', 'v1.0.0', null])
    assert.throws(() => parseFeed({ ...base, version }))
  assert.throws(() => parseFeed({ ...base, notes: 'a'.repeat(5001) }))
})
test('F32 설치 영수증의 탭과 버전, 실제 앱 경로를 모두 대조한다', () => {
  const room = fixture()
  mkdirSync(join(room, '.metadata'))
  mkdirSync(join(room, '0.3.0'))
  mkdirSync(join(room, 'real.app'))
  symlinkSync(join(room, 'real.app'), join(room, '0.3.0/Forma.app'))
  const receipt = (tap: string) =>
    writeFileSync(
      join(room, '.metadata/INSTALL_RECEIPT.json'),
      JSON.stringify({ source: { tap, version: '0.3.0' } }),
    )
  receipt('723poil/tap')
  assert(managed(join(room, 'real.app'), '0.3.0', room))
  assert(!managed(room, '0.3.0', room))
  assert(!managed(join(room, 'real.app'), '0.1.0', room))
  receipt('other/tap')
  assert(!managed(join(room, 'real.app'), '0.3.0', room))
})
test(
  'F32 임시 설치와 백업, 중복 실행, 버전 불일치, 실패 시 원본 보존',
  { skip: process.platform !== 'darwin' },
  () => {
    const home = fixture(),
      dir = join(home, 'updates'),
      bundle = join(home, 'Forma.app')
    for (const path of ['updates', 'Forma.app/Contents', 'designs'])
      mkdirSync(join(home, path), { recursive: true })
    writeFileSync(join(home, 'designs/sample.json'), 'sample')
    writeFileSync(join(home, 'forma.json'), 'theme')
    writeFileSync(join(bundle, 'Contents/Info.plist'), '{ CFBundleShortVersionString = "0.4.0"; }')
    const stub = (name: string, body: string) =>
      writeFileSync(join(home, name), '#!/bin/sh\n' + body, { mode: 0o700 })
    stub(
      'brew',
      `echo "$@" >> "$HOME/calls"
 case "$1" in
 info) printf '{"casks":[{"version":"%s"}]}' "$AVAILABLE";;
 upgrade) test "$FAIL" != "upgrade";;
 update) test "$FAIL" != "refresh";;
 *) exit 1;;
 esac`,
    )
    stub('open', 'echo "0.4.0 success" > "$HOME/updates/result"')
    stub('codesign', 'test "$FAIL" != "signature"')
    stub('osascript', 'exit 0')
    const script = readFileSync('desktop/updater/install.sh', 'utf8')
    const args = ['-c', script, 'forma-update', '99999999', bundle, '0.4.0', dir]
    const run = (available = '0.4.0', fail = '') => {
      const res = spawnSync('/bin/sh', args, {
        env: { HOME: home, PATH: home + ':/usr/bin:/bin', AVAILABLE: available, FAIL: fail },
        timeout: 8000,
        encoding: 'utf8',
      })
      assert(!res.error, res.error?.message)
      return res
    }
    const result = () => readFileSync(join(dir, 'result'), 'utf8').trim()
    assert.equal(run('0.5.0').status, 1)
    assert.equal(result(), '0.4.0 mismatch')
    assert(!readFileSync(join(home, 'calls'), 'utf8').includes('upgrade'))
    for (const failure of ['refresh', 'upgrade', 'signature']) {
      assert.equal(run('0.4.0', failure).status, 1)
      assert.equal(
        result(),
        '0.4.0 ' +
          { refresh: 'refresh-failed', upgrade: 'install-failed', signature: 'signature' }[failure],
      )
    }
    const ok = run()
    assert.equal(ok.status, 0, ok.stderr)
    assert.equal(result(), '0.4.0 success')
    assert.match(readFileSync(join(home, 'calls'), 'utf8'), /upgrade --cask 723poil\/tap\/forma/)
    for (const folder of readdirSync(dir).filter((x) => x.startsWith('backup-'))) {
      assert.equal(readFileSync(join(dir, folder, 'designs/sample.json'), 'utf8'), 'sample')
      assert.equal(readFileSync(join(dir, folder, 'forma.json'), 'utf8'), 'theme')
    }
    assert.equal(readFileSync(join(home, 'designs/sample.json'), 'utf8'), 'sample')
    const locked = spawnSync(
      '/usr/bin/lockf',
      ['-ks', '-t', '0', join(dir, 'install.lock'), '/bin/sh', ...args],
      { env: { PATH: home + ':/usr/bin:/bin', HOME: home }, timeout: 4000 },
    )
    assert.equal(locked.status, 1)
    assert.equal(result(), '0.4.0 success')
  },
)
