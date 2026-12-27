import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-pen-'))
console.log(dir)
const file = join(dir, 'pen.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4430',
}
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => execFileSync(process.execPath, ['cli.ts', ...args], { env, stdio: 'pipe' })
const raw = () => readFileSync(file, 'utf8')
const cards = () => JSON.parse(raw()).pages[0].children
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let page, server
try {
  console.log(browser.version())
  page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  const frame = make('frame', {
    id: 'board',
    name: '경로 연습',
    w: 430,
    h: 330,
    rotation: 20,
    fill: '#F9F5EE',
  })
  write(
    { version: 1, name: '펜과 경로', pages: [{ id: 'p', name: '시안', children: [frame] }] },
    null,
    file,
  )
  cli('add', 'svg', '--src', 'examples/badge.svg', '--id', 'badge', '--x', '520', '--y', '100')
  cli('set', 'badge', '--rotation', '-15')
  server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const field = (t) => page.getByLabel(t, { exact: true })
  const button = (t) => page.getByRole('button', { name: t, exact: true })
  const right = page.locator('.right')
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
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
  const save = async (action) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor({ state: 'attached' })
  }
  await page.goto(origin)
  const frameEl = page.locator('g[data-layer="board"]')
  const pos = (x, y) =>
    frameEl.evaluate(
      (el, [x, y]) => {
        const a = new DOMPoint(x, y).matrixTransform(el.getScreenCTM())
        return [a.x, a.y]
      },
      [x, y],
    )
  const key = (k) => page.keyboard.press(k)
  const before = raw()
  const click = async (x, y) => page.mouse.click(...(await pos(x, y)))
  const anchor = (i) => page.locator('[data-grip=anchor][data-index="' + i + '"]')
  const center = async (el) => {
    const r = await el.boundingBox()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }
  const close = (a, b) => assert(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1, JSON.stringify({ a, b }))
  async function drag(a, b) {
    await page.mouse.move(...a)
    await page.mouse.down()
    await page.mouse.move(...b, { steps: 6 })
  }
  const pen = page.getByTitle('펜 (P)')
  await front(pen)
  await pen.click()
  await click(50, 140)
  await click(180, 40)
  await key('Escape')
  assert.equal(raw(), before)
  await key('p')
  await click(65, 215)
  await click(128, 113)
  await drag(await pos(243, 96), await pos(284, 151))
  await page.mouse.up()
  await click(352, 216)
  await front(anchor(0))
  assert.equal(raw(), before)
  await snap('draft')
  await save(() => anchor(0).click())
  const path = () => cards()[0].children[0]
  const d = path().vector.d
  assert.match(d, /L.*C.*z$/)
  const layer = page.locator('g[data-layer="' + path().id + '"]')
  await layer.dblclick()
  await front(anchor(1))
  close(await center(anchor(1)), await pos(128, 113))
  const start = await center(anchor(1)),
    end = await pos(105, 73)
  const unchanged = raw()
  await drag(start, end)
  assert.equal(raw(), unchanged)
  await key('Escape')
  await page.mouse.up()
  close(await center(anchor(1)), start)
  assert.equal(raw(), unchanged)
  await drag(start, end)
  await save(() => page.mouse.up())
  close(await center(anchor(1)), end)
  close(await center(anchor(0)), await pos(65, 215))
  await save(() => key('Control+z'))
  assert.equal(path().vector.d, d)
  await save(() => key('Control+Shift+z'))
  const cp = page.locator('[data-grip=out][data-index="2"]')
  await front(cp)
  await drag(await center(cp), await pos(313, 71))
  await save(() => page.mouse.up())
  close(await center(cp), await pos(313, 71))
  await snap('edit')
  await save(() => button('점 추가').click())
  assert.equal(await page.locator('[data-grip=anchor]').count(), 5)
  await save(() => button('점 삭제').click())
  await save(() => button('경로 열기').click())
  assert(!path().vector.d.endsWith('z'))
  await save(() => button('경로 닫기').click())
  await anchor(0).click()
  await save(() => button('곡선 점').click())
  await save(() => button('꺾인 점').click())
  const output = join(dir, 'curve.svg')
  cli('export', output, '--id', path().id, '--extent', 'effects')
  const svg = readFileSync(output)
  assert.doesNotMatch(svg.toString(), /data-grip|data-layer|path-editor/)
  for (const format of ['SVG', 'PNG']) {
    await button('내보내기').click()
    await field('파일 형식').selectOption(format)
    await field('출력 범위').selectOption('effects')
    if (format === 'PNG') await field('출력 배율').selectOption('1')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(format + ' 내보내기').click(),
    ])
    const bytes = readFileSync(await download.path())
    if (format === 'SVG') assert(bytes.equals(svg))
    else {
      const size = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
      assert(svg.toString().includes('width="' + size[0] + '" height="' + size[1] + '"'))
      console.log('PNG', size)
    }
  }
  await button('완료').click()
  await right.hover()
  await page.mouse.wheel(0, 500)
  await page.mouse.wheel(0, -500)
  await button('점 편집').click()
  await front(anchor(1))
  await key('Escape')
  await key('p')
  await click(90, 262)
  await click(295, 262)
  await save(() => key('Enter'))
  assert.match(cards()[0].children[1].vector.d, /^M[^z]+L[^z]+$/)
  await page.reload()
  const ridge = cards()[1].children[1].children[1]
  assert.equal(ridge.type, 'path')
  await page.locator('g[data-layer="' + ridge.id + '"]').dblclick({ position: { x: 32, y: 45 } })
  await front(anchor(1))
  const orig = await center(anchor(1))
  await drag(orig, [orig[0] + 20, orig[1] - 12])
  await save(() => page.mouse.up())
  close(await center(anchor(1)), [orig[0] + 20, orig[1] - 12])
  await snap('imported')
  await key('Enter')
  await page.setViewportSize({ width: 390, height: 844 })
  await pen.click()
  await front(button('취소'))
  await snap('mobile')
  await button('취소').click()
  assert.deepEqual(errors, [])
  console.log('F19 pen passed')
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server?.kill()
}
