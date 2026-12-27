import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  truncateSync,
  mkdirSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, type Layer } from '../src/model.ts'
import { maxBytes, parseDocument, upgrade } from '../src/format.ts'
import { studio } from '../examples/studio.ts'

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'forma-check-')),
    file = join(dir, 'work.json'),
    source = join(dir, 'source.json')
  function run(args: string[], code?: string) {
    const result = spawnSync(process.execPath, ['cli.ts', ...args], {
      env: { ...process.env, FORMA_FILE: file },
      encoding: 'utf8',
    })
    if (code) {
      assert.equal(result.status, 1, result.stdout)
      const err = JSON.parse(result.stderr)
      assert.equal(err.code, code, result.stderr)
      return err
    }
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  return { dir, file, source, run }
}

test('F09 · 검사는 없는 경로를 만들지 않고 형식, 버전, 중첩, 참조, 크기를 구분한다', () => {
  const { dir, file, source, run } = setup()
  run(['validate'], 'missing')
  run(['validate', join(dir, 'sub', 'no.json')], 'missing')
  assert.deepEqual(readdirSync(dir), [])
  const doc = studio()
  const bad = (data: string | Buffer, code: string) => {
    writeFileSync(source, data)
    run(['validate', source], code)
    assert.deepEqual(readFileSync(source), Buffer.from(data))
  }
  bad('{"version":1,', 'json')
  bad(Buffer.from([0xff]), 'encoding')
  bad('{"version":2}', 'future_version')
  bad('{}', 'version')
  bad('{"version":1,"pages":[null],"name":"a"}', 'invalid')
  bad(JSON.stringify({ ...doc, pages: [...doc.pages, doc.pages[0]] }), 'duplicate_id')
  const wrap = (l: Layer) => JSON.stringify({ ...doc, pages: [{ ...doc.pages[0], children: [l] }] })
  bad(wrap(make('image', { src: 'https://example.org/a.png' })), 'reference')
  bad(
    wrap(
      make('frame', {
        children: [make('rect', { pinX: 'end', pinBaseX: { parent: 0, start: 0, size: 10 } })],
      }),
    ),
    'invalid',
  )
  let deep = make('text')
  for (let i = 0; i < 32; i++) deep = make('frame', { children: [deep] })
  parseDocument(Buffer.from(wrap(deep)))
  bad(wrap(make('frame', { children: [deep] })), 'depth')
  truncateSync(source, maxBytes + 1)
  run(['validate', source], 'too_large')
  assert.deepEqual(readdirSync(dir), ['source.json'])
  assert(!existsSync(file))
})

test('F09 · v1 예제 검사, 새 파일로 가져오기와 재열기, 경로 충돌과 손상 보존', () => {
  const { dir, file, source, run } = setup()
  for (const name of ['auto-layout', 'login', 'size-limits', 'responsive'])
    run(['apply', 'examples/' + name + '.json'])
  const initial = readFileSync(file)
  const files = readdirSync(dir, { recursive: true })
  assert.deepEqual(readdirSync(dir).sort(), ['work.json', 'work.json.history'])
  const report = run(['validate'])
  assert.equal(report.version, 1)
  assert.equal(report.pages, 5)
  assert.equal(report.valid, true)
  assert.deepEqual(readFileSync(file), initial)
  assert.deepEqual(readdirSync(dir, { recursive: true }), files)
  const result = run(['import', file, '--out', source, '--source-revision', report.revision])
  assert.equal(result.revision, report.revision)
  assert.deepEqual(readFileSync(source), initial)
  assert.equal(run(['validate', source]).layers, report.layers)
  run(['import', source], 'conflict')
  run(['import', source, '--out', source], 'error')
  const alias = join(dir, 'alias.json')
  symlinkSync(file, alias)
  run(['import', source, '--out', alias], 'conflict')
  run(['validate', alias], 'file_type')
  writeFileSync(source, '{')
  run(['import', source, '--out', join(dir, 'nested', 'new.json')], 'json')
  assert(!existsSync(join(dir, 'nested')))
  assert.deepEqual(readFileSync(file), initial)
})

test('F09 · 복구는 검사한 원본과 대상 리비전, 잠금과 백업 성공을 요구한다', () => {
  const { file, source, run, dir } = setup()
  const original = Buffer.from('{"version":1,')
  writeFileSync(file, original)
  const doc = studio()
  writeFileSync(source, JSON.stringify(doc))
  const plan = run(['restore', source])
  assert.equal(plan.applied, false)
  assert.deepEqual(readFileSync(file), original)
  assert(!existsSync(plan.backup))
  const args = ['restore', source, '--revision', plan.revision, '--source-revision', plan.sourceRevision]
  run(args.slice(0, 4), 'error')
  writeFileSync(source, JSON.stringify({ ...doc, name: 'changed' }))
  run(args, 'conflict')
  writeFileSync(source, JSON.stringify(doc))
  writeFileSync(file, '{"version":1,"name"')
  run(args, 'conflict')
  assert(!existsSync(plan.backup))
  writeFileSync(file, original)
  mkdirSync(plan.backup)
  run(args, 'backup')
  assert.deepEqual(readFileSync(file), original)
  assert(!existsSync(file + '.lock.tmp'))
  writeFileSync(file + '.lock.tmp', 'occupied')
  run(args, 'conflict')
  assert.equal(readFileSync(file + '.lock.tmp', 'utf8'), 'occupied')
  assert.deepEqual(readFileSync(file), original)
  assert.equal(readdirSync(dir).length, 4)
})

test('F09 · 복구 전 바이트 보관, 백업에서 되돌리기와 미래 버전 보호', () => {
  const { file, source, run } = setup()
  const initial = JSON.stringify(studio())
  writeFileSync(file, initial)
  writeFileSync(source, JSON.stringify({ ...studio(), name: '복구 문서' }))
  const restore = (path: string) => {
    const plan = run(['restore', path])
    return run(['restore', path, '--revision', plan.revision, '--source-revision', plan.sourceRevision])
  }
  const first = restore(source)
  assert.equal(first.applied, true)
  assert.equal(readFileSync(first.backup, 'utf8'), initial)
  assert.equal(run(['get']).name, '복구 문서')
  const restored = readFileSync(file)
  const second = restore(first.backup)
  assert.deepEqual(readFileSync(second.backup), restored)
  assert.deepEqual(run(['get']), JSON.parse(initial))
  writeFileSync(file, '{"version":9}')
  run(['restore', source], 'future_version')
  run(['validate'], 'future_version')
  assert.equal(readFileSync(file, 'utf8'), '{"version":9}')
})

test('F09 · 가상 변환만 순차 적용하며 실패와 재실행에도 원본을 보존한다', () => {
  const input = { version: 1 }
  const steps = new Map([
    [
      1,
      (d: typeof input) => {
        d.version++
        return d
      },
    ],
    [2, (d: typeof input) => ({ ...d, version: 3 })],
  ])
  const result = upgrade(input, 3, steps)
  assert.equal(result.version, 3)
  assert.deepEqual(upgrade(result, 3, steps), result)
  assert.deepEqual(upgrade(input, 3, steps), result)
  steps.set(2, () => {
    throw Error('중간 실패')
  })
  assert.throws(() => upgrade(input, 3, steps), /중간 실패/)
  steps.set(2, () => ({ version: 4 }))
  assert.throws(() => upgrade(input, 3, steps), /변환/)
  assert.equal(input.version, 1)
})
