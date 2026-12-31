// Manual integration fixture: supply two weights of one family and two other local faces.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { unzipSync } from 'fflate'
import { parseFigBuffer } from '@open-pencil/fig'
import { PDFDocument, PDFRawStream, PDFName } from 'pdf-lib'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { make, prepare } from '../src/model.ts'
import { write } from '../store.ts'
import { access, configure } from '../application/access.ts'
import { metadata } from '../application/fontMetadata.ts'
import { inspect } from '../figma/bridge.js'
import { frames } from '../figma/document.js'
import { pack } from '../application/bundle.ts'
import { readFig } from '../src/figFile.ts'

const paths = process.argv.slice(2)
assert.equal(paths.length, 4, 'Medium.ttf Light.ttf Inje.ttf Galmuri9.ttf')
const dir = mkdtempSync(join(tmpdir(), 'forma-shared-fonts-'))
console.log(dir)
const file = join(dir, 'work.json')
const env = { ...process.env, FORMA_HOME: dir, FORMA_FILE: file, PORT: '4793' }
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => {
  const result = spawnSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' })
  if (result.status !== 0 && !result.stdout) throw Error(result.stderr)
  return JSON.parse(result.stdout)
}
const fonts = paths.map((path, i) =>
  metadata(readFileSync(path), i === 0 ? 'local:기존 이름' : undefined),
)
const [medium, light, inje, galmuri] = fonts
assert.equal(medium.family, light.family)
assert.deepEqual([medium.weight, light.weight], [500, 300])
const title = '바람이 머무는 곳'
const children = fonts.map(({ name }, i) =>
  make('text', {
    id: 't' + i,
    name: '문구 ' + i,
    x: 20,
    y: 26 + 78 * i,
    w: 350,
    h: 66,
    font: name,
    weight: 400,
    fontSize: 32,
    fill: '#213943',
    align: 'center',
    text: title,
  }),
)
children.push(
  make('text', {
    id: 'mixed',
    x: 35,
    y: 358,
    w: 320,
    h: 192,
    align: 'center',
    fontSize: 30,
    fill: '#433b32',
    textWrap: 'word',
    text: '푸른 하늘 아래 길을 따라 천천히 걸어갑니다',
    font: medium.name,
    textStyles: [
      { start: 0, end: 2, font: light.name },
      { start: 3, end: 5, font: inje.name },
      { start: 6, end: 8, font: galmuri.name },
    ],
  }),
)
const card = make('frame', { id: 'card', name: '서체', fill: '#fffaf0', w: 390, h: 540, children })
const doc = prepare({
  version: 1,
  name: '검사',
  pages: [
    {
      id: 'p',
      name: '문서',
      children: [card, make('frame', { id: 'ok', x: 440, name: '기본', w: 100, h: 100 })],
    },
  ],
})
write(doc, null, file)
const before = readFileSync(file)
assert.throws(() => cli('font-add', paths[0]), /허용/)
assert.throws(() => cli('font-remove', light.name), /허용/)
assert.throws(() => cli('font-list'), /허용/)
assert.equal(cli('font-check').missing.length, 4)
configure(file, { ...access(file), allowed: ['read', 'fonts', 'export', 'edit'] })
for (const [i, path] of paths.entries())
  if (i > 0) assert.equal(cli('font-add', path).name, fonts[i].name)
assert.throws(() => cli('font-add', paths[1], '--name', 'local:중복'), /이미 등록/)
const run = (dest, ...flags) =>
  cli('export-batch', join(dir, dest), '--ids', 'card,ok', '--formats', 'png,pdf,svg', ...flags)
const partial = run('missing')
assert.deepEqual(partial.retry, ['card'])
assert.equal(partial.results.filter((row) => row.error).length, 3)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
console.log(browser.version(), fonts)
let server
async function start() {
  server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await once(server.stdout, 'data')
  const page = await browser.newPage({ viewport: { width: 1400, height: 920 } })
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto(origin)
  await page.locator('g[data-layer="card"]').waitFor()
  return page
}
async function image(bytes) {
  const pdf = await PDFDocument.load(bytes)
  return Buffer.from(
    pdf.context
      .enumerateIndirectObjects()
      .map(([, v]) => v)
      .find(
        (v) => v instanceof PDFRawStream && v.dict.get(PDFName.of('Subtype'))?.toString() === '/Image',
      )
      .getContents(),
  )
}
try {
  let page = await start()
  await page.evaluate(
    ({ name, b64 }) =>
      new Promise((ok, fail) => {
        const r = indexedDB.open('forma-local-fonts', 1)
        r.onerror = fail
        r.onsuccess = () => {
          const tx = r.result.transaction('fonts', 'readwrite')
          tx.objectStore('fonts').put({
            name,
            bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer,
          })
          tx.oncomplete = () => {
            r.result.close()
            ok()
          }
        }
      }),
    { name: medium.name, b64: readFileSync(paths[0], 'base64') },
  )
  await page.reload()
  await page.locator('g[data-layer="card"]').waitFor()
  assert.deepEqual(cli('font-check').missing, [])
  await page.close()
  server.kill()
  await once(server, 'exit')
  page = await start()
  assert.equal(
    await page.evaluate(
      () =>
        [...document.fonts].filter((f) => f.family.startsWith('FormaLocal_') && f.status === 'loaded')
          .length,
    ),
    4,
  )
  const faces = new Map(cli('font-list').fonts.map((f) => [f.name, f]))
  assert.equal(faces.size, 4)
  const button = (name) => page.getByRole('button', { name, exact: true })
  async function download(label) {
    const event = page.waitForEvent('download', { timeout: 90000 })
    await button(label).click()
    const item = await event
    const file = join(dir, item.suggestedFilename())
    await item.saveAs(file)
    return readFileSync(file)
  }
  await page.screenshot({ path: join(dir, 'editor.png') })
  await button('내보내기').click()
  await button('Figma로 내보내기').click()
  const fig = await download('Figma 파일 저장 (.fig)')
  const rows = parseFigBuffer(Uint8Array.from(fig).buffer).nodeChanges.filter((n) => n.type === 'TEXT')
  const actual = rows.slice(0, 4).map((n) => [n.fontName.family, n.fontName.style])
  const expected = fonts.map((f) => [f.family, f.style])
  console.log('fig', actual)
  assert.deepEqual(actual, expected)
  assert.deepEqual(
    rows[4].textData.styleOverrideTable.map((r) => [r.fontName.family, r.fontName.style]),
    expected.slice(1),
  )
  const restored = await readFig(Uint8Array.from(fig).buffer, '검사.fig', faces)
  assert.deepEqual(
    restored.pages[0].children[0].children.map((l) => l.font),
    [...fonts.map((f) => f.name), medium.name],
  )
  await button('플러그인용 JSON').click()
  const json = await download('플러그인용 JSON 저장')
  const roots = frames(prepare(JSON.parse(json)), ['card'])
  const loaded = []
  assert.deepEqual(
    await inspect({ loadFontAsync: async (f) => loaded.push([f.family, f.style]) }, roots),
    [],
  )
  assert.deepEqual(loaded, expected)
  await page.keyboard.press('Escape')
  await button('내보내기').click()
  await button('일괄 내보내기').click()
  await page.getByLabel('PDF', { exact: true }).check()
  const app = unzipSync(await download('내보내기 시작'))
  const png = Buffer.from(app['서체.png'])
  writeFileSync(join(dir, 'app.png'), png)
  writeFileSync(join(dir, 'app.pdf'), app['검사.pdf'])
  const result = run('cli')
  console.log(result.results.slice(0, 3))
  assert.deepEqual(result.retry, [])
  assert(!result.results[0].warning)
  assert.equal(result.results[2].substituted.length, 4)
  assert(png.equals(readFileSync(join(dir, 'cli/서체.png'))))
  assert.deepEqual(await image(app['검사.pdf']), await image(readFileSync(join(dir, 'cli/검사.pdf'))))
  const outputs = [
    before,
    fig,
    json,
    Buffer.from(pack(doc)),
    readFileSync(join(dir, 'cli/서체.svg')),
    png,
    Buffer.from(app['검사.pdf']),
  ]
  for (const path of paths) {
    const sample = readFileSync(path).subarray(0, 192)
    for (const file of outputs)
      assert(!file.includes(sample) && !file.includes(sample.toString('base64')))
  }
  for (const { name } of fonts) cli('font-remove', name)
  assert.equal(cli('font-list').fonts.length, 0)
  const fallback = run('fallback', '--fallback', 'true')
  assert.deepEqual(fallback.retry, [])
  assert.equal(fallback.results[0].substituted.length, 4)
  assert(!png.equals(readFileSync(join(dir, 'fallback/서체.png'))))
  await page.reload()
  await page.locator('g[data-layer="card"]').waitFor()
  assert.equal(cli('font-check').missing.length, 4)
  assert.deepEqual(before, readFileSync(file))
  console.log('F28, F38, F41 passed', dir)
} finally {
  server?.kill()
  await browser.close()
}
