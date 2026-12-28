import test from 'node:test'
import assert from 'node:assert/strict'
import { make, prepare } from '../src/model.ts'
import { runBatch, safeName, type BatchOptions } from '../src/batch.ts'
import { renderSVG } from '../application/export.ts'
import { exportBatch } from '../application/batchExport.ts'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const doc = prepare({
  version: 1,
  name: '내보내기',
  pages: [
    {
      id: 'p',
      name: '홈',
      children: [
        make('frame', { id: 'mobile', name: 'Test/1', w: 390, h: 844 }),
        make('frame', { id: 'wide', name: 'test:1', w: 800, h: 600 }),
        make('frame', { id: 'large', name: '한도', w: 5000, h: 5000 }),
        make('frame', { id: 'font', name: '글꼴', children: [make('text', { font: 'local:Sample' })] }),
        make('frame', { id: 'hidden', hidden: true }),
      ],
    },
  ],
})
const options: BatchOptions = {
  ids: ['mobile', 'wide', 'large', 'font', 'hidden', 'missing'],
  scales: [2],
  formats: ['png'],
  suffix: '',
  extent: 'crop',
  fallback: false,
}
const io = {
  source: async () => '<svg/>',
  png: async () => new Uint8Array([0]),
  save: async (n: string) => n,
  hasFont: () => false,
}
test('F28 이름 정리와 개별 오류, 글꼴 대체, 재시도', async () => {
  const before = JSON.stringify(doc)
  const { files, results, retry } = await runBatch(doc, options, io)
  assert.deepEqual(files, ['Test_1@2x.png', 'test_1@2x-2.png'])
  assert.deepEqual(retry, options.ids.slice(2))
  assert.equal(results[0].height, 1688)
  assert.match(results[2].error!, /크기 한도/)
  assert.match(results[3].error!, /글꼴 누락/)
  const second = await runBatch(doc, { ...options, ids: ['font'], fallback: true }, io)
  assert.equal(second.files.length, 1)
  assert(second.results[0].warning)
  assert.equal(JSON.stringify(doc), before)
  assert.equal(safeName('..'), 'frame')
  assert.equal(safeName('CON'), '_CON')
  await assert.rejects(runBatch(doc, { ...options, scales: [0] }, io))
  await assert.rejects(runBatch(doc, { ...options, ids: ['a', 'a'] }, io))
})
test('F28 CLI SVG는 기존 파일을 보존하고 배율만큼 외부 크기를 키운다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-svg-batch-'))
  const name = join(dir, 'Test_1_final.svg')
  writeFileSync(name, 'previous')
  const result = await exportBatch(doc, dir, {
    ids: 'mobile',
    formats: 'svg',
    scales: '1,2',
    suffix: '_final',
  })
  assert.equal(readFileSync(name, 'utf8'), 'previous')
  assert.deepEqual(result.files, ['Test_1_final-2.svg', 'Test_1_final@2x.svg'])
  assert.equal(readFileSync(join(dir, result.files[0]), 'utf8'), renderSVG([doc.pages[0].children[0]]))
  assert.match(
    readFileSync(join(dir, result.files[1]), 'utf8'),
    /width="780" height="1688" viewBox="0 0 390 844"/,
  )
})
