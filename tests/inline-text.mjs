import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { write } from '../store.ts'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-inline-'))
console.log(dir)
const env = { ...process.env, PORT: '4432', FORMA_FILE: join(dir, 'terms.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const original = '한2👩‍💻e\u0301끝'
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
  rotation: 4,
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
  await page.goto('http://127.0.0.1:4432/')
  await target.waitFor()
  const before = raw()
  const bounds = await target.boundingBox()
  await target.dblclick()
  await input.waitFor()
  assert(await hit(input))
  assert(await hit(apply))
  const pos = await input.boundingBox()
  console.log(bounds, pos)
  for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(pos[key] - bounds[key]) < 1)
  assert.deepEqual(await range(), [0, original.length])
  await input.click({ position: { x: 4, y: 12 } })
  assert.deepEqual(await range(), [0, 0])
  await page.mouse.down()
  await page.mouse.move(pos.x + 90, pos.y + 20, { steps: 10 })
  await page.mouse.up()
  assert((await range())[1] > 0)
  await keys('ControlOrMeta+a')
  await keys('ArrowLeft')
  await keys('ArrowRight')
  await keys('ArrowRight')
  await keys('Shift+ArrowRight')
  assert.deepEqual(await range(), [2, 7])
  await snap('edit')
  await keys('ArrowRight')
  await page.keyboard.insertText('봄3')
  assert.equal(await input.inputValue(), '한2👩‍💻봄3e\u0301끝')
  await keys('Shift+ArrowLeft')
  await keys('Shift+ArrowLeft')
  assert.deepEqual(await range(), [7, 9])
  await keys('Backspace')
  assert.equal(await input.inputValue(), original)
  await keys('Delete')
  assert.equal(await input.inputValue(), '한2👩‍💻끝')
  await keys('Backspace')
  assert.equal(await input.inputValue(), '한2끝')
  await keys('Escape')
  assert.equal(raw(), before)
  await keys('Enter')
  await input.waitFor()
  assert.equal(await input.inputValue(), original)
  assert.deepEqual(await range(), [0, original.length])
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 })
  await keys('Enter')
  assert(await input.isVisible())
  await cdp.send('Input.insertText', { text: '한글' })
  assert.equal(await input.inputValue(), '한글')
  await keys('Enter')
  await page.keyboard.insertText('2026')
  await keys('ControlOrMeta+a')
  await keys('ControlOrMeta+c')
  await keys('Escape')
  await target.dblclick()
  await keys('ControlOrMeta+a')
  await keys('ArrowLeft')
  await keys('ArrowRight')
  await keys('ArrowRight')
  await keys('Shift+ArrowRight')
  await keys('ControlOrMeta+v')
  const final = '한2한글\n2026e\u0301끝'
  assert.equal(await input.inputValue(), final)
  assert.equal(raw(), before)
  await save(() => keys('Control+Enter'))
  assert.equal(cli('get', 'terms').text, final)
  assert.equal(cli('get', 'terms').h, 80)
  const after = raw()
  await save(() => keys('Control+z'))
  assert.equal(raw(), before)
  await save(() => keys('Control+Shift+z'))
  assert.equal(raw(), after)
  await page.reload()
  await target.waitFor()
  const vector = join(dir, 'result.svg')
  cli('export', vector, '--id', 'card')
  const lines = await terms.locator('tspan').allTextContents()
  assert.deepEqual(lines, final.split('\n'))
  assert.deepEqual(
    [...readFileSync(vector, 'utf8').matchAll(/<tspan [^>]*>(.*?)<\/tspan>/g)]
      .map((m) => m[1])
      .slice(0, 2),
    lines,
  )
  await target.click()
  await page.getByRole('button', { name: '내용 편집', exact: true }).click()
  await input.fill('여러 줄\n'.repeat(35))
  await input.evaluate((e) => (e.scrollTop = 0))
  await input.hover()
  await page.mouse.wheel(0, 170)
  await page.waitForFunction(() => document.querySelector('textarea').scrollTop > 0)
  await keys('Escape')
  assert.equal(raw(), after)
  const oversized = '줄\n'.repeat(1251)
  await target.dblclick()
  await input.fill(oversized)
  await apply.click()
  await page.locator('.toast').waitFor()
  assert.equal(await input.inputValue(), oversized)
  assert.equal(raw(), after)
  await keys('Escape')
  const locked = await page.locator('[data-layer="fixed"] > rect').boundingBox()
  await page.mouse.dblclick(locked.x + locked.width / 2, locked.y + locked.height / 2)
  assert.equal(await input.count(), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await target.dblclick()
  await input.waitFor()
  assert(await hit(input))
  assert(await hit(apply))
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await snap('mobile')
  await keys('Shift+Tab')
  assert(await apply.evaluate((el) => el === document.activeElement))
  await keys('Tab')
  assert(await input.evaluate((el) => el === document.activeElement))
  await apply.click()
  await input.waitFor({ state: 'hidden' })
  assert.equal(raw(), after)
  await target.dblclick()
  await input.fill('바깥 클릭')
  await save(() => page.mouse.click(110, 230))
  assert.equal(cli('get', 'terms').text, '바깥 클릭')
  const plain = raw()
  const bold = page.getByRole('button', { name: '굵게', exact: true })
  const weights = terms.locator('tspan[font-weight]')
  await target.dblclick()
  await keys('ArrowRight')
  assert(await bold.isDisabled())
  await keys('Shift+ArrowLeft')
  await keys('Shift+ArrowLeft')
  assert.deepEqual(await range(), [3, 5])
  assert(await hit(bold))
  await bold.click()
  assert.deepEqual(await range(), [3, 5])
  assert.equal(await bold.getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.style-preview').textContent(), '클릭')
  await page.mouse.move(40, 40)
  await snap('bold-mobile')
  await save(() => apply.click())
  assert.deepEqual(await weights.allTextContents(), ['클릭'])
  const styled = raw()
  await save(() => keys('Control+z'))
  assert.equal(raw(), plain)
  await save(() => keys('Control+Shift+z'))
  assert.equal(raw(), styled)
  await page.setViewportSize({ width: 1280, height: 760 })
  await target.dblclick()
  await keys('ArrowLeft')
  await page.keyboard.insertText('새 ')
  await keys('Shift+ArrowRight')
  await keys('Shift+ArrowRight')
  await keys('Control+b')
  assert.equal(await bold.getAttribute('aria-pressed'), 'true')
  assert.equal(raw(), styled)
  await keys('Escape')
  assert.equal(raw(), styled)
  await target.dblclick()
  await keys('ArrowLeft')
  await page.keyboard.insertText('새 ')
  await keys('Shift+ArrowRight')
  await keys('Shift+ArrowRight')
  await keys('Control+b')
  await save(() => keys('Control+Enter'))
  const combined = raw()
  assert.deepEqual(cli('get', 'terms').textStyles, [
    { start: 2, end: 4, weight: 700 },
    { start: 5, end: 7, weight: 700 },
  ])
  await save(() => keys('Control+z'))
  assert.equal(raw(), styled)
  assert.deepEqual(await weights.allTextContents(), ['클릭'])
  await save(() => keys('Control+Shift+z'))
  assert.equal(raw(), combined)
  await page.reload()
  await target.waitFor()
  assert.deepEqual(await weights.allTextContents(), ['바깥', '클릭'])
  await snap('bold')
  cli('export', vector, '--id', 'card')
  const exported = readFileSync(vector, 'utf8')
  assert(exported.includes(await terms.locator('text').innerHTML()))
  await target.dblclick()
  await keys('ArrowRight')
  await keys('Shift+ArrowLeft')
  await keys('Shift+ArrowLeft')
  await keys('ArrowRight')
  await keys('ArrowLeft')
  assert(await bold.isDisabled())
  await keys('ArrowRight')
  await keys('Shift+ArrowLeft')
  await keys('Shift+ArrowLeft')
  await keys('ControlOrMeta+b')
  await save(() => apply.click())
  assert.deepEqual(await weights.allTextContents(), ['바깥'])
  cli(
    'set',
    'terms',
    '--text',
    '가나  다라\n마바',
    '--w',
    '60',
    '--text-styles',
    JSON.stringify([{ start: 1, end: 8, weight: 700 }]),
  )
  await terms.getByText('다라', { exact: true }).first().waitFor()
  assert.deepEqual(await terms.locator('text > tspan').allTextContents(), ['가나', '다라', '마바'])
  assert.deepEqual(await weights.allTextContents(), ['나', '다라', '마'])
  cli('export', vector, '--id', 'card')
  assert(readFileSync(vector, 'utf8').includes(await terms.locator('text').innerHTML()))
  assert.deepEqual(errors, [])
  console.log('F20 passed', lines)
} finally {
  await browser?.close()
  server.kill()
}
