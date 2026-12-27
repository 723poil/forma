import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, statSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { access, configure } from '../application/access.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { changeLibrary } from '../src/library.ts'
import { design } from '../application/design.ts'
import { make, prepare, entries, type Doc } from '../src/model.ts'
import { type Operation } from '../src/ops.ts'
import { readExisting } from '../store.ts'

const button = (id: string) => make('rect', { id, name: '로그인', w: 60, h: 40 })
const ids = ['a', 'b', 'c']
const paint = { op: 'set', ids, props: { fill: '#7755DD' } }
const filter = ['list', '--page', 'mobile', '--parent', 'actions', '--type', 'rect', '--name', '로그인']
function sample(): Doc {
  return prepare({
    version: 1,
    name: '폼',
    pages: [
      {
        id: 'mobile',
        name: '모바일',
        children: [
          make('frame', {
            id: 'actions',
            layout: 'horizontal',
            w: 280,
            h: 40,
            gap: 10,
            x: 20,
            y: 10,
            children: [
              ...ids.map(button),
              make('frame', {
                id: 'more',
                name: '로그인',
                w: 60,
                h: 40,
                children: [make('ellipse', { id: 'dot', w: 10, h: 10 })],
              }),
            ],
          }),
          button('outside'),
          make('image', { id: 'image', src: 'data:image/png;base64,QUJDRA==' }),
          make('text', { id: 'label', text: '확인', w: 60, h: 40, fontSize: 16, textWrap: 'word' }),
        ],
      },
      { id: 'web', name: '웹', children: [button('other')] },
    ],
  })
}
function setup(create = true) {
  const dir = mkdtempSync(join(tmpdir(), 'forma-plan-')),
    file = join(dir, 'document.json')
  if (create) writeFileSync(file, JSON.stringify(sample()))
  const state = () => ({
    bytes: readFileSync(file),
    time: statSync(file, { bigint: true }).mtimeNs,
    files: readdirSync(dir),
    revision: readExisting(file).revision,
  })
  const run = (args: string[], ops?: unknown, fail = false) => {
    const result = spawnSync(process.execPath, ['cli.ts', ...args], {
      env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: 'workspace', FORMA_COPY: undefined },
      input: JSON.stringify(ops),
      encoding: 'utf8',
    })
    assert.equal(result.status, fail ? 1 : 0, args.join(' ') + result.stderr)
    if (fail) return result.stderr
    return JSON.parse(result.stdout)
  }
  const error = (args: string[], ops?: unknown) => JSON.parse(run(args, ops, true))
  return { dir, file, run, state, error }
}
test('F14 · 페이지, 부모, 유형, 이름을 동시에 조회하고 이미지 원본을 제외한다', () => {
  const { run, state } = setup()
  const before = state()
  const result = run(filter)
  assert.equal(result.revision, before.revision)
  assert.equal(result.pages.length, 1)
  assert.deepEqual(
    result.pages[0].layers.map((l: { id: string }) => l.id),
    ids,
  )
  assert.equal(run(['list', '--name', '로그인']).pages[1].layers[0].id, 'other')
  assert.deepEqual(run(['list', '--page', 'missing']).pages, [])
  assert.doesNotMatch(JSON.stringify(run(['list'])), /QUJDRA==|data:image/)
  const ops = [paint, { op: 'set', id: 'image', props: { src: 'data:image/png;base64,QUJDQQ==' } }]
  const plan = run(['plan', '-'], ops)
  assert.doesNotMatch(JSON.stringify(plan), /QUJDRA==|QUJDQQ==|data:image/)
  assert.notEqual(plan.changes[3].before.imageHash, plan.changes[3].after.imageHash)
  assert.deepEqual(state(), before)
})
test('F14 · 직접 변경, 재배치된 형제와 자손, 전후 값, 새 경고와 무변경을 구분한다', () => {
  const { run, state } = setup()
  const before = state()
  const ops = [
    { op: 'set', id: 'a', props: { w: 90 } },
    { op: 'set', id: 'label', props: { h: 10 } },
  ]
  const p = run(['plan', '-', '--revision', before.revision], ops)
  assert.equal(p.applied, false)
  assert.equal(p.baseRevision, before.revision)
  assert.deepEqual(p.direct, ['a', 'label'])
  assert.deepEqual(p.reflowed, ['b', 'c', 'more', 'dot'])
  assert.deepEqual(p.warnings, [
    { id: 'actions', code: 'overflow', x: 20, y: 0 },
    { id: 'label', code: 'text_clipped', y: 10 },
  ])
  assert.deepEqual([p.changes[4].before.documentX, p.changes[4].after.documentX], [230, 260])
  assert.deepEqual(run(['plan', '-'], [{ op: 'set', id: 'a', props: { w: 60 } }]).changes, [])
  assert.deepEqual(state(), before)
})
test('F14 · 서로 다른 CLI 프로세스에서 자동 발급 ID, 좌표, 삭제와 생성 결과가 일치한다', () => {
  const { dir, file, run, state } = setup()
  const ops: Operation[] = [
    paint,
    { op: 'duplicate', id: 'more' },
    { op: 'copyToPage', id: 'more', targetPage: 'web' },
    { op: 'group', ids: ['a', 'b'] },
    { op: 'add', type: 'rect', page: 'web' },
    { op: 'remove', id: 'outside' },
    { op: 'page' },
  ]
  const path = join(dir, 'ops.json')
  writeFileSync(path, JSON.stringify(ops, null, 2))
  const before = state(),
    p = run(['plan', path])
  assert.deepEqual(p, run(['plan', '-'], ops))
  assert.deepEqual(state(), before)
  const result = run(['apply', '-', '--revision', p.baseRevision, '--plan', p.planId], ops)
  const { doc, revision } = readExisting(file)
  assert.deepEqual(result, { ...p, applied: true, revision })
  assert.notEqual(revision, before.revision)
  const all = doc.pages.flatMap(entries)
  for (const { id, before, after } of p.changes) {
    if (!after) {
      assert.equal(id, 'outside')
      assert(!all.some((e) => e.layer.id === id))
      continue
    }
    if (after.type === 'page') {
      assert(doc.pages.some((page) => page.id === id))
      continue
    }
    const e = all.find((e) => e.layer.id === id)!
    assert.deepEqual(
      [e.layer.x, e.layer.y, e.x, e.y, e.parent.id, e.parent.children!.indexOf(e.layer)],
      [after.x, after.y, after.documentX, after.documentY, after.parent, after.index],
    )
    if (!before)
      assert(
        !sample()
          .pages.flatMap(entries)
          .some((q) => q.layer.id === id),
      )
  }
  assert.equal(p.changes.filter((c: { before: unknown }) => !c.before).length, 7)
  const trial = run(['plan', '-'], [{ op: 'duplicate', id: 'more' }])
  const applied = run(['apply', '-', '--revision', trial.revision], [{ op: 'duplicate', id: 'more' }])
  assert.deepEqual(applied.changed, trial.changed)
})
test('F14 · 작업이 달라지거나 기준 파일이 바뀌면 계획을 저장하지 않는다', () => {
  const { run, error, state } = setup()
  const before = state(),
    p = run(['plan', '-'], [paint])
  const args = ['apply', '-', '--revision', p.baseRevision, '--plan', p.planId]
  assert.equal(error(args, [paint, paint]).code, 'conflict')
  assert.deepEqual(state(), before)
  run(['set', 'a', '--w', '47'])
  const changed = state()
  assert.equal(error(args, [paint]).code, 'conflict')
  assert.equal(error(['plan', '-', '--revision', p.baseRevision], [paint]).code, 'conflict')
  assert.deepEqual(state(), changed)
})
test('F14 · 권한 변경과 배열 중간 실패 시 작업 순번, 대상과 파일 보존', () => {
  const { file, run, error, state } = setup()
  const before = state(),
    plan = run(['plan', '-'], [paint])
  for (const command of ['plan', 'apply']) {
    const e = error([command, '-'], [paint, { op: 'remove', id: 'gone' }])
    assert.deepEqual([e.operation, e.action, e.target], [2, 'remove', 'gone'])
  }
  assert.deepEqual(state(), before)
  configure(file, { ...access(file), allowed: ['read', 'create'] })
  const locked = state()
  assert.equal(error(['plan', '-'], [paint]).operation, 1)
  assert.equal(
    error(['apply', '-', '--revision', plan.revision, '--plan', plan.planId], [paint]).operation,
    1,
  )
  assert.deepEqual(state(), locked)
  configure(file, { ...access(file), allowed: ['edit'] })
  assert.match(error(['plan', '-'], [paint]).error, /허용/)
  assert.match(
    error(['apply', '-', '--revision', plan.revision, '--plan', plan.planId], [paint]).error,
    /허용/,
  )
  assert.deepEqual(Object.keys(run(['apply', '-'], [paint])).sort(), ['changed', 'revision'])
})
test('F14 · 잘못된 옵션과 중복 옵션을 쓰기 전에 차단하고 없는 파일도 만들지 않는다', () => {
  const { state, run, dir } = setup()
  const before = state()
  for (const args of [
    ['remove', 'a', '--dry-run', 'true'],
    ['page', '홈', '--preview', 'true'],
    ['set', 'a', '--parent', 'mobile', '--w', '33'],
    ['apply', '-', '--dry-run', 'true'],
    ['apply', '-', '--plan', 'typo'],
    ['apply', '-', '--plan-id', 'abc'],
    ['apply', '-', '--revision', before.revision, '--revision', before.revision],
    ['plan', '-', '--apply', 'true'],
    ['list', '--type', 'invalid'],
    ['get', 'a', '--page', 'mobile'],
    ['preview', 'actions', '--w', '300', '--parent', 'mobile'],
    ['export', join(dir, 'test.svg'), '--preview', 'true'],
    ['add', 'text', '--text', '--dry-run'],
    ['layout', 'actions', '--dry-run', 'true'],
  ])
    run(args, [paint], true)
  run(['apply', '-'], [{ op: 'remove', id: 'a', dryRun: true }], true)
  assert.deepEqual(state(), before)
  const missing = setup(false)
  for (const args of [
    ['plan', '-'],
    ['list', '--page', 'mobile'],
    ['apply', '-', '--revision', before.revision],
    ['remove', 'title', '--dry-run', 'true'],
  ])
    missing.run(args, [paint], true)
  assert(!existsSync(missing.file))
})
test('F14 · 실패한 계획 뒤 다음 문서의 ID 발급과 변경 이력을 격리한다', () => {
  const { file, state } = setup()
  const api = design(file)
  const before = state()
  const ops = [{ op: 'duplicate', id: 'more' }]
  const first = api.plan(ops)
  assert.throws(() => api.plan([...ops, { op: 'remove', id: 'gone' }]), /작업 2/)
  assert.notEqual(make('frame').id, first.changed[0])
  assert.deepEqual(api.plan(ops), first)
  assert.deepEqual(state(), before)
})
test('F14 · 자동 반영된 인스턴스의 자손 ID와 라이브러리 권한도 계획과 일치한다', () => {
  const { file, run, error, state } = setup()
  const d = sample()
  d.library = projectLibrary()
  const bound = changeLibrary(d, [
    { op: 'register', id: 'buttons', layer: 'actions', name: '버튼' },
    { op: 'insert', component: 'buttons', page: 'web', id: 'instance' },
  ])
  writeFileSync(file, JSON.stringify(bound))
  const ops = [{ op: 'add', type: 'rect', parent: 'actions', props: { w: 28, h: 15 } }]
  const before = state()
  assert.equal(error(['plan', '-'], ops).operation, 1)
  assert.deepEqual(state(), before)
  configure(file, { ...access(file), allowed: ['read', 'create', 'library'] })
  const plan = run(['plan', '-'], ops)
  const added = plan.changes.filter((r: { before: unknown }) => r.before === null)
  assert.equal(added.length, 2)
  const instance = added.find((r: { after: { parent: string } }) => r.after.parent === 'instance')
  assert.equal(instance.after.sourceNode, plan.changed[0])
  run(['apply', '-', '--revision', plan.revision, '--plan', plan.planId], ops)
  assert.equal(run(['get', 'instance']).children.at(-1).id, instance.id)
})

test('CLI 도움말과 오류는 입력한 옵션 이름을 유지하고 문서를 바꾸지 않는다', () => {
  const { run, error, state, file } = setup()
  const before = state()
  const help = spawnSync(process.execPath, ['cli.ts', '--help'], {
    env: { ...process.env, FORMA_FILE: file, FORMA_PROJECT: 'workspace', FORMA_COPY: undefined },
    encoding: 'utf8',
  })
  assert.equal(help.status, 0)
  assert.doesNotMatch(help.stdout, /[·ㆍ・]/)
  assert.match(
    help.stdout,
    /node cli.ts add frame .*--id phone[\s\S]*node cli.ts add svg .*--parent phone/,
  )
  assert.match(run(['set', 'a', '--font-size'], undefined, true), /--font-size 뒤에 값을/)
  assert.match(run(['remove', 'a', '--dry-run', 'true'], undefined, true), /remove .*--dry-run/)
  assert.match(
    run(['set', 'a', '--fontSize', '12', '--font-size', '13'], undefined, true),
    /--font-size 옵션은 한 번만/,
  )
  const invalid = error(['apply'])
  assert.equal(invalid.valid, false)
  assert.equal(invalid.code, 'error')
  assert.match(invalid.error, /node cli.ts apply ops.json/)
  assert.doesNotMatch(invalid.error, /node cli.ts history/)
  assert.match(error(['history', 'list']).error, /history.*허용/)
  assert.deepEqual(state(), before)
})
