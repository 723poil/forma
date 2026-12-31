import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { write } from '../store.ts'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-font-'))
console.log(dir)
const env = { ...process.env, FORMA_HOME: dir, PORT: '4433', FORMA_FILE: join(dir, 'terms.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const original = 'Design with Forma and local fonts'
const label = make('text', {
  id: 'terms',
  name: '행사 제목',
  x: 50,
  y: 64,
  w: 320,
  h: 40,
  text: original,
  heightMode: 'hug',
  textWrap: 'word',
})
const card = make('frame', {
  id: 'card',
  name: '안내 카드',
  w: 420,
  h: 270,
  rotation: 0,
  fill: '#FFF8E6',
  children: [
    label,
    make('text', {
      id: 'fixed',
      name: '잠긴 글',
      locked: true,
      x: 50,
      y: 180,
      text: '예약 안내',
      fontSize: 18,
    }),
  ],
})
write(
  {
    version: 1,
    name: '예약',
    pages: [{ id: 'signup', name: '안내', children: [card] }],
  },
  null,
  env.FORMA_FILE,
)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) assert.equal(new URL(r.url()).hostname, '127.0.0.1')
  })
  const terms = page.locator('[data-layer="terms"]')
  const save = async (action) => {
    const saved = page.waitForResponse((r) => r.request().method() === 'PUT')
    await action()
    assert.equal((await saved).status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor({ state: 'attached' })
  }
  const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
  const input = page.locator('.inline-text textarea')
  const keys = (k) => page.keyboard.press(k)
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const range = () => input.evaluate((e) => [e.selectionStart, e.selectionEnd])
  const hit = (el) =>
    el.evaluate((e) => {
      const r = e.getBoundingClientRect()
      return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
  const apply = page.getByRole('button', { name: '적용', exact: true })
  const target = terms.locator(':scope > rect')
  await page.goto('http://127.0.0.1:4433/')
  await target.waitFor()
  const file = {
    name: 'Studio Sans.woff2',
    mimeType: 'font/woff2',
    buffer: readFileSync('dist/space-grotesk.woff2'),
  }
  const local = 'local:Space Grotesk Light'
  const toolbar = page.locator('.inline-text')
  const menu = toolbar.getByRole('combobox', { name: '서체' })
  const registered = () =>
    page.evaluate(
      () =>
        Array.from(document.fonts).filter(
          (f) => f.family.startsWith('FormaLocal_') && f.status === 'loaded',
        ).length,
    )
  async function upload(select, data) {
    const picked = page.waitForEvent('filechooser', { timeout: 5000 })
    await select.selectOption('register')
    await (await picked).setFiles(data)
  }
  const before = raw()
  await target.dblclick()
  await keys('ArrowLeft')
  for (let i = 0; i < 6; i++) await keys('Shift+ArrowRight')
  assert(await hit(menu))
  await upload(menu, { ...file, buffer: Buffer.from('bad') })
  await toolbar.getByText(/읽을 수 없습니다/).waitFor()
  assert.equal(raw(), before)
  await upload(menu, file)
  await toolbar.getByText(/등록 완료/).waitFor()
  assert.equal(await registered(), 1)
  await upload(menu, file)
  await toolbar.getByText(/이미 등록/).waitFor()
  assert.equal(raw(), before)
  await menu.selectOption(local)
  assert.deepEqual(await range(), [0, 6])
  await save(() => apply.click())
  assert.deepEqual(cli('get', 'terms').textStyles, [{ start: 0, end: 6, font: local }])
  await page.reload()
  await target.waitFor()
  assert.equal(await registered(), 1)
  await target.click()
  const inspector = page.getByRole('combobox', { name: '서체', exact: true })
  await save(() => inspector.selectOption(local))
  assert.equal(cli('get', 'terms').font, local)
  const row = cli('list').pages[0].layers.find((l) => l.id === 'terms')
  assert.equal(row.displayFont, local.slice(6))
  assert.equal(row.fontFallbacks, undefined)
  assert.deepEqual(cli('font-check').missing, [])
  const text = terms.locator('text')
  const lines = await text.locator(':scope > tspan').allTextContents()
  assert.equal(lines.length, row.lineCount)
  const path = join(dir, 'title.svg')
  cli('export', path, '--id', 'terms')
  assert(readFileSync(path, 'utf8').includes(await text.innerHTML()))
  assert(!raw().includes(file.buffer.toString('base64')))
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  async function download(format) {
    await click('내보내기')
    await page.locator('.dialog select').first().selectOption(format)
    const pending = page.waitForEvent('download')
    await click(format + ' 내보내기')
    const result = readFileSync(await (await pending).path())
    if (await page.locator('.dialog').isVisible()) await keys('Escape')
    return result
  }
  await snap('registered')
  const vector = await download('SVG')
  assert(vector.equals(readFileSync(path)))
  const png = await download('PNG')
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  const source = raw()
  page.once('dialog', (d) => d.accept())
  await inspector.selectOption('remove:' + local)
  await page.getByText(/Space Grotesk Light 대신 Pretendard/).waitFor()
  assert.equal(await registered(), 0)
  page.once('dialog', (d) => d.accept())
  const fallback = await download('PNG')
  assert(!png.equals(fallback))
  assert((await download('SVG')).equals(vector))
  assert.equal(raw(), source)
  await page.reload()
  await target.dblclick()
  await toolbar.getByText(/Space Grotesk Light 대신 Pretendard/).waitFor()
  assert.deepEqual(await text.locator(':scope > tspan').allTextContents(), lines)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.mouse.move(20, 60)
  await snap('fallback')
  await upload(menu, file)
  await toolbar.getByText(/등록 완료/).waitFor()
  await keys('Escape')
  assert.equal(raw(), source)
  assert.equal(await registered(), 1)
  assert.deepEqual(errors, [])
  console.log('local fonts passed', lines)
} finally {
  await browser?.close()
  server.kill()
}
