import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { current, recordWindow, skillLink } from '../desktop/ai.mjs'

test('F31 기존 스킬과 다른 경로의 링크를 보존한다', () => {
  const root = mkdtempSync(join(tmpdir(), 'forma-skills-'))
  const folder = join(root, '.agents/skills/forma-local')
  mkdirSync(folder, { recursive: true })
  const original = join(folder, 'SKILL.md')
  writeFileSync(original, 'personal')
  assert.throws(() => skillLink(root, '.agents').toggle(), { code: 'EEXIST' })
  assert.equal(readFileSync(original, 'utf8'), 'personal')
  const other = join(root, '.claude/skills')
  mkdirSync(other, { recursive: true })
  symlinkSync(folder, join(other, 'forma-local'))
  assert.throws(() => skillLink(root, '.claude').toggle(), { code: 'EEXIST' })
  assert.equal(readlinkSync(join(other, 'forma-local')), folder)
})

test('F31 사본과 디자인 원본을 구분하고 잘못된 선택을 기본 작업으로 바꾸지 않는다', () => {
  const root = mkdtempSync(join(tmpdir(), 'forma-current-'))
  const id = '394e13b1-69c7-4afb-bb36-5ddf19a54805'
  for (const [query, expected] of [
    ['copy=' + id, { FORMA_COPY: id }],
    ['project=forma', { FORMA_PROJECT: 'forma' }],
    ['project=workspace&copy=' + id, {}],
    ['project=unknown', {}],
    ['start', {}],
  ] as const) {
    recordWindow(root, 'http://localhost/?' + query)
    assert.deepEqual(current(root), expected)
  }
})

test('F31 샌드박스의 신호 권한 제한과 종료된 앱을 구분한다', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-sandbox-'))
  recordWindow(root, 'http://localhost/?project=workspace')
  let code = 'EPERM'
  t.mock.method(process, 'kill', () => {
    throw Object.assign(new Error(), { code })
  })
  assert.deepEqual(current(root), { FORMA_PROJECT: 'workspace' })
  code = 'ESRCH'
  assert.deepEqual(current(root), {})
})
