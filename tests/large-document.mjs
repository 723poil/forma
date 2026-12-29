import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-large-'))
console.log(dir)
const file = join(dir, 'large.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4423',
}
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => execFileSync(process.execPath, ['cli.ts', ...args], { env })
const raw = () => readFileSync(file, 'utf8')
const first = () => JSON.parse(raw()).pages[0].children[0].children[0]
const children = Array.from({ length: 999 }, (_, i) =>
  make('rect', {
    id: 'item' + i,
    name: '타일 ' + (i + 1),
    x: (i % 50) * 116,
    y: Math.floor(i / 50) * 90,
    w: 80,
    h: 60,
    radius: 8,
    fill: ['#395b85', '#edb184', '#749e9c', '#bb7681'][i % 4],
  }),
)
children[0] = make('frame', { id: 'wrap', name: '표지', w: 110, h: 80, children: [children[0]] })
write({ version: 1, name: '색상 견본', pages: [{ id: 'canvas', name: '작업', children }] }, null, file)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser, page
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem(
      'forma.view.1:' + JSON.stringify(['workspace', null, 'large.json', 'canvas']),
      JSON.stringify({ w: 800, h: 740, id: 'item0', view: { x: 100, y: 120, z: 1 } }),
    )
    window.changes = 0
    const Native = window.EventSource
    window.EventSource = class extends Native {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', () => window.changes++)
      }
    }
  })
  const key = (k) => page.keyboard.press(k)
  const title = (t) => page.getByTitle(t, { exact: true })
  const layer = (i) => page.getByRole('button', { name: '레이어 선택 타일 ' + i, exact: true })
  const row = (i) => layer(i).locator('..')
  const panel = page.locator('.layer-scroll')
  const field = page.getByPlaceholder('레이어 검색')
  const tile = page.locator('.sheet g[data-layer=item0]')
  const at = (x, y = 0) =>
    page.waitForFunction(
      (t) => document.querySelector('.sheet g[data-layer=item0]')?.getAttribute('transform') === t,
      'translate(' + x + ' ' + y + ')',
    )
  const front = async (el) => {
    await el.hover()
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      }),
      String(el),
    )
  }
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  let puts = 0
  let release
  const block = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/api/document*', async (route) => {
    if (route.request().method() === 'PUT' && ++puts === 1) await block
    await route.continue()
  })
  const saved = () => page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok())
  await page.goto(origin)
  await at(0)
  assert((await page.locator('.layers .row').count()) < 60)
  const original = raw()
  const pan = (dy) =>
    page.locator('.board').evaluate((board, deltaY) => {
      for (let i = 0; i < 4; i++)
        board.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }))
    }, dy)
  const start = await tile.boundingBox()
  await pan(5)
  await page.waitForFunction(
    (y) => document.querySelector('.sheet g[data-layer=item0]').getBoundingClientRect().y === y,
    start.y - 20,
  )
  await pan(-5)
  await page.waitForFunction(
    (y) => document.querySelector('.sheet g[data-layer=item0]').getBoundingClientRect().y === y,
    start.y,
  )
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('.sheet')).willChange === 'auto',
  )
  assert.equal(puts, 0)
  assert.equal(raw(), original)
  const distant = page.locator('.sheet g[data-layer=item80]')
  const mounted = () => page.locator('.sheet [data-layer]').count()
  assert((await mounted()) < 200)
  assert.equal(await distant.count(), 0)
  await page.mouse.move(start.x + 40, start.y + 30)
  await page.mouse.wheel(3480, 0)
  await distant.waitFor()
  assert.equal(await tile.count(), 0)
  await front(distant)
  await distant.click()
  assert.equal(await layer(81).getAttribute('aria-pressed'), 'true')
  await page.mouse.wheel(-3480, 0)
  await at(0)
  assert.equal(await distant.count(), 0)
  assert.equal(puts, 0)
  assert.equal(await layer(81).getAttribute('aria-pressed'), 'true')
  await tile.click()
  const rect = await tile.boundingBox()
  await page.evaluate(() => {
    window.other = document.querySelector('g[data-layer=item52]')
  })
  await page.mouse.move(rect.x + 40, rect.y + 30)
  await page.mouse.down()
  await page.mouse.move(rect.x + 56, rect.y + 30)
  await at(15) // Snap the child to the center of the 110px frame.
  assert(await page.evaluate(() => window.other?.isConnected))
  await key('Escape')
  await page.mouse.up()
  await at(0)
  assert.equal(raw(), original)
  assert.equal(puts, 0)
  assert(await title('실행 취소').first().isDisabled())

  // Hold the first save while the next three keystrokes update the document.
  const request = page.waitForRequest((r) => r.method() === 'PUT')
  await key('ArrowRight')
  await request
  for (let i = 0; i < 3; i++) await key('ArrowRight')
  await at(4)
  assert.equal(raw(), original)
  const final = page.waitForResponse(
    (r) =>
      r.request().method() === 'PUT' &&
      r.request().postDataJSON().doc.pages[0].children[0].children[0].x === 4,
  )
  release()
  assert((await final).ok())
  assert.equal(puts, 2)
  assert.equal(first().x, 4)
  for (const [shortcut, x] of [
    ['Control+z', 3],
    ['Control+Shift+z', 4],
  ]) {
    const save = saved()
    await key(shortcut)
    await save
    assert.equal(first().x, x)
  }
  await page.reload()
  await at(4)
  await layer(1).focus()
  await key('End')
  await key('ArrowUp')
  await key('Enter')
  assert.equal(await layer(998).getAttribute('aria-pressed'), 'true')
  await front(layer(998))
  await key('Home')
  await title('레이어 검색').click()
  await field.fill('타일 958')
  assert.equal(await page.locator('.layers .row').count(), 1)
  await layer(958).click()
  await key('Escape')
  await field.fill('')
  await key('Escape')
  await panel.hover()
  await page.mouse.wheel(0, 12000)
  await page.waitForFunction(() => document.querySelector('.layer-scroll').scrollTop > 10000)
  // The viewport midpoint can land in the gap between two virtual rows.
  const middle = await (
    await page.waitForFunction(() => {
      const panel = document.querySelector('.layer-scroll')
      const box = panel.getBoundingClientRect()
      const center = box.top + box.height / 2
      const row = [...panel.querySelectorAll('.row')].find((el) => {
        const rect = el.getBoundingClientRect()
        return Math.abs(rect.top + rect.height / 2 - center) <= rect.height
      })
      return row && Number(row.querySelector('span').textContent.split(' ')[1])
    })
  ).jsonValue()
  assert(middle > 200 && middle < 800)
  await front(layer(middle))
  await layer(middle).click()
  for (const name of ['잠금', '잠금 해제', '숨기기', '표시']) {
    const control = row(middle).getByTitle(name, { exact: true })
    await front(control)
    const save = saved()
    await control.click()
    await save
  }
  await snap('layers')
  const out = join(dir, 'page.svg')
  cli('export', out, '--page', 'canvas')
  assert.equal(
    await (await page.request.get(origin + '/api/export.svg?page=canvas')).text(),
    readFileSync(out, 'utf8'),
  )

  await page.reload()
  await at(4)
  await title('레이어 검색').click()
  await field.fill('타일')
  const old = await page.evaluate(() => window.changes)
  cli('set', 'item0', '--y', '12')
  await page.waitForFunction((n) => window.changes > n, old)
  assert.equal(await tile.getAttribute('transform'), 'translate(4 0)')
  await key('Escape')
  await at(4, 12)
  await page.route('**/api/changes*', (r) => r.fulfill({ status: 204 }))
  await page.reload()
  await at(4, 12)
  cli('set', 'item0', '--y', '24')
  await at(4, 24)
  assert.equal(await page.evaluate(() => window.changes), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await title('레이어 패널').click()
  await panel.hover()
  await page.mouse.wheel(0, 800)
  await page.waitForFunction(() => document.querySelector('.layer-scroll').scrollTop > 600)
  await front(layer(30))
  await layer(30).click()
  await snap('mobile')
  assert.deepEqual(errors, [])
  console.log(
    'F12 large sidebar, preview cancellation, queued edits, export, change notifications and polling passed',
  )
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server.kill()
}
