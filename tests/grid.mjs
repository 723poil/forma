import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'forma-grid-'))
console.log(dir)
const env = { ...process.env, PORT: '4418', FORMA_FILE: join(dir, 'grid.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
cli('apply', 'examples/grid.json')
cli('layout', 'cards', '--direction', 'horizontal', '--wrap', 'true')
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const geom = (id) =>
    layer(id).evaluate((g) => {
      const { e: x, f: y } = g.transform.baseVal[0].matrix
      const r = g.querySelector(':scope > rect')
      return [x, y, r.width.baseVal.value, r.height.baseVal.value]
    })
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const pageLink = page.getByText('그리드 예제', { exact: true })
  const select = (name) => page.locator('.row').getByText(name, { exact: true }).click()
  const front = async (el) => {
    await el.hover()
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      }),
    )
  }
  const save = async (action) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor({ state: 'attached' })
  }
  const fill = async (name, value, key = 'Enter') => {
    await field(name).click()
    await field(name).fill(String(value))
    await field(name).press(key)
  }
  const edit = (name, value) => save(() => fill(name, value))
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png') })
  const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
  const order = (id) => cli('get', id).children.map((c) => c.id)
  const drag = async (from, to, dx, dy) => {
    const before = raw()
    const a = await layer(from).boundingBox(),
      b = await layer(to).boundingBox()
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 8 })
    assert.equal(raw(), before)
    await save(() => page.mouse.up())
  }
  const checkSvg = async (id) => {
    const path = join(dir, id + '.svg')
    cli('export', path, '--id', id)
    const svg = readFileSync(path, 'utf8')
    for (const c of cli('get', id).children) {
      assert.deepEqual(await geom(c.id), [c.x, c.y, c.w, c.h])
      assert(svg.includes('translate(' + c.x + ' ' + c.y + ')'))
    }
  }
  await page.goto('http://127.0.0.1:' + env.PORT + '/')
  await pageLink.click()
  await select('카드 목록')
  await front(button('그리드'))
  await save(() => button('그리드').click())
  await edit('열 수', 2)
  assert.deepEqual(await geom('mint'), [12, 80, 162, 48])
  await edit('열 수', 3)
  await edit('열 간격', 16)
  await edit('열 간격', 12)
  await edit('행 간격', 10)
  assert.deepEqual(await geom('lemon'), [12, 82, 104, 32])
  await edit('행 간격', 8)
  for (const name of ['열 수', '행 간격', '열 간격']) await front(field(name))
  assert.deepEqual(await geom('lemon'), [12, 80, 104, 32])
  assert.deepEqual(await geom('violet'), [128, 12, 104, 60])
  assert.equal(cli('get', 'cards').h, 124)
  await snap('grid')
  const original = raw()
  await fill('열 수', 0)
  await page.locator('.toast').filter({ hasText: '열 수' }).waitFor()
  assert.equal(await field('열 수').inputValue(), '3')
  assert.equal(raw(), original)
  await drag('apricot', 'lemon', 25, 0)
  assert.deepEqual(order('cards'), ['violet', 'mint', 'lemon', 'apricot'])
  await save(() => page.keyboard.press('ArrowLeft'))
  assert.deepEqual(order('cards'), ['violet', 'mint', 'apricot', 'lemon'])
  await save(() => page.keyboard.press('Control+z'))
  assert.deepEqual(order('cards'), ['violet', 'mint', 'lemon', 'apricot'])
  await select('세로 목록')
  const wrap = page.getByTitle('세로 줄 바꿈', { exact: true })
  await front(wrap)
  await save(() => wrap.click())
  assert.equal(cli('get', 'third-tile').y, 92)
  await save(() => wrap.click())
  assert.deepEqual(await geom('third-tile'), [72, 0, 60, 46])
  await edit('행 간격', 9)
  assert.deepEqual(await geom('third-tile'), [144, 0, 60, 46])
  await edit('행 간격', 8)
  await page.setViewportSize({ width: 802, height: 560 })
  const right = page.locator('.right')
  await right.hover()
  await page.mouse.wheel(0, 300)
  await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
  await front(wrap)
  await front(field('열 간격'))
  await front(field('행 간격'))
  assert.equal(await right.evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await snap('columns')
  await drag('first-tile', 'third-tile', 0, 14)
  assert.deepEqual(order('stack'), ['second-tile', 'third-tile', 'first-tile'])
  const narrow = await layer('first-tile').boundingBox()
  await page.setViewportSize({ width: 1280, height: 800 })
  // ResizeObserver recenters the page after a viewport change.
  await page.waitForFunction(
    (x) => document.querySelector('[data-layer="first-tile"]').getBoundingClientRect().x > x,
    narrow.x,
  )
  await front(layer('first-tile'))
  await drag('first-tile', 'second-tile', 0, -14)
  assert.deepEqual(order('stack'), ['first-tile', 'second-tile', 'third-tile'])
  await save(() => page.keyboard.press('Control+z'))
  assert.deepEqual(order('stack'), ['second-tile', 'third-tile', 'first-tile'])
  await page.reload()
  await pageLink.click()
  await layer('first-tile').waitFor({ state: 'attached' })
  assert.deepEqual(await geom('first-tile'), [72, 0, 60, 46])
  assert.deepEqual(await geom('apricot'), [12, 80, 104, 40])
  await checkSvg('cards')
  await checkSvg('stack')
  assert.deepEqual(errors, [])
  console.log('F04 grid, vertical wrap, input, scroll, drag, undo, reload and CLI SVG passed')
} finally {
  await browser?.close()
  server.kill()
}
