import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { audit, contrast } from '../src/audit.ts'
import { make, prepare, type Layer } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { write } from '../store.ts'
import { access, configure } from '../application/access.ts'
function sample(children: Layer[]) {
  return prepare({
    version: 1,
    name: '검사',
    pages: [
      {
        id: 'p',
        name: '신청',
        children: [make('frame', { id: 'f', w: 320, h: 380, x: 100, y: 80, children })],
      },
    ],
  })
}
test('F15 의도한 배지 겹침과 경계 밖 8px, 예외 기록과 해제', () => {
  const doc = sample([
    make('rect', { id: 'card', x: 20, y: 40, w: 120, h: 80 }),
    make('ellipse', { id: 'badge', x: 120, y: 30, w: 36, h: 36, overlapReason: '상품 배지' }),
    make('frame', {
      id: 'btn',
      x: 148,
      y: 240,
      w: 180,
      h: 40,
      interaction: { trigger: 'click', action: 'back' },
    }),
  ])
  const before = serialize(doc)
  const issues = audit(doc)
  assert.deepEqual(
    issues.map((f) => [f.id, f.rule, f.status]),
    [
      ['badge', 'overlap', 'ignored'],
      ['btn', 'overflow', 'issue'],
    ],
  )
  assert.equal(issues[1].measured, '오른쪽 8px')
  assert.equal(issues[1].box.x, 248)
  assert.equal(serialize(doc), before)
  const fixed = apply(doc, issues[1].fix!).doc
  assert.deepEqual(
    audit(fixed).map((f) => f.reason),
    ['상품 배지'],
  )
  const roundtrip = parseDocument(Buffer.from(serialize(fixed)))
  const visible = apply(roundtrip, [{ op: 'set', id: 'badge', props: { overlapReason: '' } }]).doc
  assert.equal(audit(visible)[0].status, 'review')
  assert.throws(() => apply(doc, [{ op: 'set', id: 'badge', props: { overlapReason: ' '.repeat(5) } }]))
})
test('F15 단색 대비와 이미지, 투명도, 부분 글자색의 확인 필요 판정', () => {
  assert.equal(contrast('#ffffff', '#000000'), 21)
  assert.equal(contrast('#000000', '#ffffff'), 21)
  const text = make('text', {
    id: 'copy',
    x: 12,
    y: 16,
    w: 180,
    h: 52,
    text: '제목',
    fontSize: 16,
    fill: '#939393',
  })
  const doc = sample([text])
  const report = audit(doc)
  assert.equal(report[0].rule, 'contrast')
  assert.equal(audit(apply(doc, report[0].fix!).doc).length, 0)
  for (const layer of [
    make('image', { src: 'knot.png', w: 300, h: 200 }),
    make('rect', { w: 300, h: 200, fill: '#000000', opacity: 0.5 }),
    make('rect', {
      w: 300,
      h: 200,
      fills: [
        {
          type: 'linear',
          angle: 90,
          stops: [
            { offset: 0, color: '#ffffff' },
            { offset: 1, color: '#000000' },
          ],
        },
      ],
    }),
  ]) {
    const result = audit(sample([layer, text])).find((r) => r.rule === 'contrast')
    assert.equal(result?.status, 'review')
    assert.equal(result?.fix, undefined)
  }
  assert.equal(
    audit(sample([{ ...text, textStyles: [{ start: 0, end: 1, color: '#123456' }] }]))[0].status,
    'review',
  )
})
test('F15 잠금과 숨김, 글자 높이, 클릭 크기, 끊긴 연결을 구분한다', () => {
  const doc = sample([
    make('text', {
      id: 'label',
      text: '내용을 확인하고 다시 제출하세요.',
      textWrap: 'word',
      fontSize: 18,
      w: 100,
      h: 15,
    }),
    make('rect', {
      id: 'lock',
      locked: true,
      x: 312,
      y: 240,
      w: 16,
      h: 16,
      interaction: { trigger: 'click', action: 'navigate', target: 'lost' },
    }),
    make('text', { id: 'hide', hidden: true, x: 500 }),
  ])
  const rows = audit(doc)
  assert.deepEqual(
    rows.map((r) => r.rule),
    ['text_clipped', 'overflow', 'target', 'reference'],
  )
  assert(rows.slice(1).every((r) => r.locked && !r.fix))
  assert(!audit(apply(doc, rows[0].fix!).doc).some((r) => r.rule === 'text_clipped'))
  assert.throws(() => audit(doc, 'bad'))
})
test('F15 CLI 검사, 변경 계획과 적용, 오래된 리비전과 조회 권한', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-check-')), 'file.json')
  write(sample([make('rect', { id: 'box', x: 300, w: 28, h: 42 })]), null, file)
  const env = { ...process.env, FORMA_PROJECT: 'workspace', FORMA_FILE: file }
  delete (env as NodeJS.ProcessEnv).FORMA_COPY
  function run(args: string[], input?: unknown) {
    return JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        env,
        encoding: 'utf8',
        stdio: 'pipe',
        input: JSON.stringify(input),
      }),
    )
  }
  const initial = readFileSync(file)
  const { revision, findings } = run(['audit', '--page', 'p'])
  const ops = findings[0].fix
  const plan = run(['plan', '-', '--revision', revision], ops)
  assert.deepEqual(initial, readFileSync(file))
  const args = ['apply', '-', '--revision', revision, '--plan', plan.planId]
  run(args, ops)
  assert.equal(run(['audit']).findings.length, 0)
  const final = readFileSync(file)
  assert.throws(() => run(args, ops))
  configure(file, { ...access(file), allowed: ['edit'] })
  assert.throws(() => run(['audit']), /허용/)
  assert.deepEqual(readFileSync(file), final)
})

test('F15 둥근 단색 배경 안쪽의 대비를 계산하고 모서리는 확인 대상으로 남긴다', () => {
  const panel = make('rect', { id: 'panel', x: 0, y: 0, w: 280, h: 100, radius: 20, fill: '#ffffff' })
  const label = make('text', {
    id: 'label',
    text: '제목',
    fontSize: 14,
    w: 132,
    h: 24,
    x: 24,
    y: 28,
    fill: '#bbbbbb',
  })
  const inside = audit(sample([panel, label]))
  assert.deepEqual(
    inside.map((r) => [r.rule, r.status]),
    [['contrast', 'issue']],
  )
  const corner = audit(sample([panel, { ...label, x: 0, y: 0 }]))
  assert.equal(corner.find((r) => r.rule === 'contrast')?.status, 'review')
})
