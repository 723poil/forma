// Exercise the packaged editor and its worker with a local synthetic FIG.
import { _electron } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { parseFigBuffer, writeFigArchive } from '@open-pencil/fig'
import { makeCanvasNodeChange, makeDocumentNodeChange } from '@open-pencil/fig/node-change'
import { initCodec, encodeMessage, getSchemaBytes } from '@open-pencil/kiwi/fig/codec'
import { deflateSync } from 'fflate'
import { readFig } from '../src/figFile.ts'
import { make, prepare } from '../src/model.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-fig-app-'))
console.log(dir)
const home = join(dir, 'profile')
mkdirSync(join(home, 'designs'), { recursive: true })
const work = join(home, 'designs/workspace.json')
writeFileSync(
  work,
  JSON.stringify(
    prepare({
      name: 'Test',
      version: 1,
      pages: [{ id: 'p', name: 'Page', children: [make('frame', { name: 'Original' })] }],
    }),
  ),
)
const original = readFileSync(work)
await initCodec()
const id = (localID) => ({ sessionID: 21, localID })
const device = {
  type: 'PRESET',
  presetIdentifier: 'APPLE_IPHONE_X_SPACE_GREY',
  size: { x: 375, y: 812 },
}
const node = (k, parent, type, name, x, y, w, h, color) => ({
  guid: id(k),
  parentIndex: { guid: id(parent), position: String.fromCharCode(65 + k) },
  phase: 'CREATED',
  type,
  name,
  size: { x: w, y: h },
  transform: { m00: 1, m01: 0, m02: x, m10: 0, m11: 1, m12: y },
  visible: true,
  fillPaints: [
    { type: 'SOLID', visible: true, opacity: 1, color: { r: color, g: 0.32, b: 0.64, a: 1 } },
  ],
})
const link = (k, action) => [{ id: id(k), event: { interactionType: 'ON_CLICK' }, actions: [action] }]
const nodeChanges = [
  makeDocumentNodeChange(id(0)),
  makeCanvasNodeChange(id(1), id(0), 'A', 'Demo', {
    prototypeDevice: device,
    prototypeStartNodeID: id(4),
  }),
  node(2, 1, 'SECTION', 'Outer', 0, 0, 740, 480, 0.82),
  node(3, 2, 'SECTION', 'Inner', 20, 20, 700, 440, 0.65),
  {
    ...node(4, 3, 'FRAME', 'One', 20, 20, 300, 400, 0.3),
    exportSettings: [
      {
        imageType: 'PNG',
        suffix: '@2x',
        contentsOnly: false,
        useAbsoluteBounds: true,
        constraint: { type: 'CONTENT_SCALE', value: 2 },
      },
    ],
  },
  {
    ...node(5, 4, 'ROUNDED_RECTANGLE', 'Next', 64, 120, 172, 64, 0.88),
    cornerRadius: 16,
    prototypeInteractions: link(10, {
      connectionType: 'INTERNAL_NODE',
      navigationType: 'NAVIGATE',
      transitionNodeID: id(6),
      transitionType: 'DISSOLVE',
      transitionDuration: 0.2,
    }),
  },
  node(6, 3, 'FRAME', 'Two', 370, 20, 300, 400, 0.85),
  {
    ...node(7, 6, 'RECTANGLE', 'Return', 64, 120, 172, 64, 0.1),
    prototypeInteractions: link(11, { connectionType: 'BACK' }),
  },
]
const input = writeFigArchive({
  schemaDeflated: deflateSync(getSchemaBytes()),
  kiwiData: encodeMessage({ type: 'NODE_CHANGES', sessionID: 0, ackID: 0, nodeChanges }),
  thumbnailPNG: new Uint8Array(),
  metaJSON: '{}',
})
const source = join(dir, 'Demo.fig'),
  output = join(dir, 'Saved.fig')
writeFileSync(source, input)
const env = {
  ...process.env,
  HOME: dir,
  FORMA_HOME: home,
  HTTPS_PROXY: 'http://127.0.0.1:1',
  NO_PROXY: 'localhost,127.0.0.1',
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const app = await _electron.launch({
  executablePath: resolve(process.argv[2] || 'desktop/dist/mac-arm64/Forma.app', 'Contents/MacOS/Forma'),
  env,
})
const p = await app.firstWindow()
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(15000)
const btn = (name) => p.getByRole('button', { name, exact: true })
const scene = (name) => p.locator('.flow-active[aria-label="' + name + '"]')
try {
  await p.locator('[data-project="workspace"]').click()
  await p.locator('.project .trigger').click()
  await btn('Figma에서 가져오기').click()
  await p.getByLabel('Figma 또는 JSON 파일').setInputFiles(source)
  const dialog = p.locator('.dialog.figma')
  await dialog.getByLabel('검사 통과').waitFor()
  await dialog.getByRole('button', { name: '새 문서', exact: true }).click()
  await dialog.getByRole('button', { name: '새 문서 만들기' }).click()
  await p.waitForURL(/copy=/)
  await p.locator('.project .trigger').filter({ hasText: 'Demo' }).waitFor()
  await p.reload()
  await p.getByTitle('미리보기', { exact: true }).click()
  await scene('One').locator('[data-link]').click()
  await scene('Two').locator('[data-link]').press('Enter')
  await scene('One').waitFor()
  await p.screenshot({ path: join(dir, 'preview.png'), animations: 'disabled', scale: 'css' })
  await p.keyboard.press('Escape')
  await btn('내보내기').click()
  await btn('Figma로 내보내기').click()
  await dialog.getByRole('radio', { name: '전체 문서' }).check()
  await app.evaluate(({ session }, path) => {
    session.defaultSession.once('will-download', (_, item) => {
      item.setSavePath(path)
      item.once('done', (_, state) => {
        globalThis.exportState = state
      })
    })
  }, output)
  await btn('Figma 파일 저장 (.fig)').click()
  for (let i = 0; i < 120 && !(await app.evaluate(() => globalThis.exportState)); i++)
    await new Promise((r) => setTimeout(r, 100))
  assert.equal(await app.evaluate(() => globalThis.exportState), 'completed')
  const data = Uint8Array.from(readFileSync(output)).buffer
  const records = parseFigBuffer(data).nodeChanges
  const [canvas, outer, inner, one, next, two, back] = records.slice(1)
  assert.deepEqual(
    records.slice(2).map((n) => [n.type, n.name]),
    nodeChanges.slice(2).map((n) => [n.type, n.name]),
  )
  assert.deepEqual(inner.parentIndex.guid, outer.guid)
  assert.deepEqual(one.parentIndex.guid, inner.guid)
  assert.deepEqual(two.parentIndex.guid, inner.guid)
  assert.deepEqual(canvas.prototypeStartNodeID, one.guid)
  assert.deepEqual(canvas.prototypeDevice, device)
  assert.deepEqual(next.prototypeInteractions[0].actions[0].transitionNodeID, two.guid)
  assert.equal(back.prototypeInteractions[0].actions[0].connectionType, 'BACK')
  assert.partialDeepStrictEqual(one.exportSettings[0], nodeChanges[4].exportSettings[0])
  assert.equal((await readFig(data, 'Test.fig')).pages.length, 1)
  assert.deepEqual(readFileSync(work), original)
  assert.deepEqual(readFileSync(source), Buffer.from(input))
  assert.deepEqual(errors, [])
  console.log(
    'F43 packaged FIG import, reopen, click and keyboard back, sections, start, device, PNG and links passed',
  )
} catch (e) {
  console.error((await p.locator('body').innerText()).slice(-600))
  await p.screenshot({ path: join(dir, 'error.png') })
  throw e
} finally {
  await app.close()
}
