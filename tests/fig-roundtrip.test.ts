import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { writeFig } from '../src/figFile.ts'
import { parseDocument } from '../src/format.ts'

test('F43 원본의 재저장 차이를 분리하고 대응이 깨지면 비교를 중단한다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-roundtrip-'))
  const doc = parseDocument(readFileSync('examples/figma.json'))
  const original = join(dir, 'original.fig')
  const output = join(dir, 'output.fig')
  const layer = doc.pages[1].children[0]
  const bytes = await writeFig(doc)
  writeFileSync(original, bytes)
  const run = () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/fig-roundtrip.mjs', original, original, output, output],
      { encoding: 'utf8' },
    )
    assert.ok(result.stdout, result.stderr)
    return { status: result.status, ...JSON.parse(result.stdout).comparisons }
  }
  layer.x += 16
  writeFileSync(output, await writeFig(doc))
  const moved = run()
  assert.equal(moved.status, 0)
  assert.deepEqual(moved.figmaOnly.fields, {})
  assert.deepEqual(moved.reopen.fields, {})
  assert.equal(moved.result.geometry, 1)
  assert.deepEqual(moved.result.fields.x.examples, ['2.1'])
  layer.name = '다른 레이어'
  writeFileSync(output, await writeFig(doc))
  const renamed = run()
  assert.equal(renamed.status, 2)
  assert.equal(renamed.result.status, 'unmatched')
  assert.equal(renamed.result.fields, undefined)
  assert.deepEqual(readFileSync(original), Buffer.from(bytes))
})

test('F43 가상 문서의 5페이지, 32개 섹션과 재생 후보 129개의 순서를 두 차례 보존한다', async () => {
  const { SceneGraph } = await import('@open-pencil/scene-graph')
  const { fromFigGraph, readFig } = await import('../src/figFile.ts')
  const { materializeFigArchive } = await import('@open-pencil/fig')
  const graph = new SceneGraph()
  const counts = [5, 19, 27, 54, 24]
  for (const [p, count] of counts.entries()) {
    const page = p ? graph.addPage('Page ' + p) : graph.getPages()[0]
    const parents = Array.from({ length: [5, 3, 6, 10, 7][p] }, (_, i) =>
      graph.createNode('SECTION', page.id, { name: 'Group ' + i }),
    )
    if (p === 4) parents.splice(6, 0, graph.createNode('SECTION', parents[6].id, { name: 'Nested' }))
    for (let i = 0; i < count; i++) {
      const parent = parents[Math.floor((i * parents.length) / count)]
      const frame = graph.createNode('FRAME', parent.id, { name: 'Screen ' + i })
      graph.createNode('FRAME', frame.id, { name: 'Child' })
    }
  }
  let doc = fromFigGraph(graph, 'Test.fig')
  for (let pass = 0; pass < 2; pass++) {
    const data = Uint8Array.from(await writeFig(doc)).buffer
    const out = materializeFigArchive(data).graph
    let sections = 0
    const frames = (id: string): string[] =>
      out.getChildren(id).flatMap((child) => {
        if (child.type === 'SECTION') {
          sections++
          return frames(child.id)
        }
        assert.equal(child.type, 'FRAME')
        return [child.name]
      })
    assert.deepEqual(
      out.getPages().map((page) => frames(page.id)),
      counts.map((count) => Array.from({ length: count }, (_, i) => 'Screen ' + i)),
    )
    assert.equal(sections, 32)
    doc = await readFig(data, 'Again.fig')
  }
})

test('F43 점 편집과 저장한 반경의 변수 계산 차이를 구분한다', async () => {
  const { SceneGraph } = await import('@open-pencil/scene-graph')
  const { fromFigGraph } = await import('../src/figFile.ts')
  const { make } = await import('../src/model.ts')
  const g = new SceneGraph(),
    set = g.createCollection('Corners')
  const r = g.createVariable('Radius', 'FLOAT', set.id, 3)
  g.createNode('POLYGON', g.getPages()[0].id, {
    cornerRadius: 3,
    pointCount: 5,
    boundVariables: { cornerRadius: r.id },
  })
  const doc = fromFigGraph(g, 'Shapes.fig')
  const v = make('path', {
    w: 10,
    h: 10,
    vector: { d: 'M0 0L5 0L10 10Z', w: 10, h: 10, cap: 'butt', join: 'miter', rule: 'nonzero' },
  })
  doc.pages[0].children.push(v)
  const dir = mkdtempSync(join(tmpdir(), 'forma-roundtrip-')),
    a = join(dir, 'a.fig'),
    b = join(dir, 'b.fig')
  writeFileSync(a, await writeFig(doc))
  doc.pages[0].children[0].radius = 4
  v.vector!.d = 'M0 0L6 0L10 10Z'
  writeFileSync(b, await writeFig(doc))
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['scripts/fig-roundtrip.mjs', a, a, b, b],
    { encoding: 'utf8' },
  )
  assert.equal(status, 0, stderr)
  const { stages, comparisons } = JSON.parse(stdout)
  assert.deepEqual(stages.saved.polygonRadii.examples, [{ path: '1.1', saved: 4, resolved: 3 }])
  assert.deepEqual(comparisons.result.vectors, { VECTOR: { changedPath: 1 } })
})
