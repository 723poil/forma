import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write, revision } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-transform-'))
console.log(dir)
const file = join(dir, 'transform.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4429',
}
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => execFileSync(process.execPath, ['cli.ts', ...args], { env, stdio: 'pipe' })
const raw = () => readFileSync(file, 'utf8')
const cards = () => JSON.parse(raw()).pages[0].children
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let page, server
try {
  page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  const child = make('rect', { id: 'tile', name: '카드', x: 72, y: 80, w: 100, h: 40, fill: '#693AD4' })
  const frame = make('frame', {
    id: 'frame',
    name: '보드',
    w: 320,
    h: 240,
    fill: '#F7F4EE',
    children: [child],
  })
  write(
    { version: 1, name: '회전 검증', pages: [{ id: 'p', name: '시안', children: [frame] }] },
    null,
    file,
  )
  cli('set', 'frame', '--rotation', '90', '--pivot-x', '50', '--pivot-y', '50')
  const before = raw()
  const rev = revision(file)
  for (const args of [
    ['--pivot-x', '101'],
    ['--flip-y', '1'],
  ]) {
    assert.throws(() => cli('set', 'tile', ...args))
    assert.equal(raw(), before)
    assert.equal(revision(file), rev)
  }
  const output = join(dir, 'tile.svg')
  cli('export', output, '--id', 'tile')
  assert.match(readFileSync(output, 'utf8'), /width="40" height="100"/)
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
  const tile = page.locator('g[data-layer="tile"]')
  await tile.click()
  const coord = (x, y) =>
    tile.evaluate(
      (el, [x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM())
        return { x: p.x, y: p.y }
      },
      [x, y],
    )
  const close = (a, b) => assert(Math.hypot(a.x - b.x, a.y - b.y) < 0.6, JSON.stringify({ a, b }))
  async function handle(name, x, y) {
    const el = page.locator('[data-handle="' + name + '"]')
    await front(el)
    const b = await el.boundingBox()
    close({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, await coord(x, y))
  }
  await handle('nw', 0, 0)
  await handle('e', 100, 20)
  const fixed = await coord(0, 20)
  const end = await coord(120, 20)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 5 })
  await save(() => page.mouse.up())
  close(fixed, await coord(0, 20))
  assert.equal(cards()[0].children[0].w, 120)
  await save(() => page.keyboard.press('ArrowRight'))
  assert.equal(cards()[0].children[0].y, 79)
  await save(() => page.keyboard.press('Control+z'))
  assert.equal(cards()[0].children[0].y, 80)
  await save(() => page.keyboard.press('Control+Shift+z'))
  assert.equal(cards()[0].children[0].y, 79)
  await right.hover()
  await page.mouse.wheel(0, 900)
  for (const [label, value] of [
    ['회전', '30'],
    ['피벗 X', '25'],
  ]) {
    const input = field(label)
    await input.fill(value)
    await save(() => input.press('Enter'))
  }
  for (const name of ['좌우 반전', '상하 반전']) {
    const b = button(name)
    const p = await coord(0, 0)
    await front(b)
    await save(() => b.click())
    await handle('se', 120, 40)
    await save(() => b.click())
    close(p, await coord(0, 0))
  }
  await snap('nested')
  await save(() => button('변환 초기화').click())
  assert.equal(cards()[0].children[0].rotation, 0)
  await tile.click()
  await save(() => page.keyboard.press('Control+z'))
  const center = await coord(60, 20)
  await page.keyboard.down('Alt')
  await page.mouse.move(center.x, center.y)
  await page.mouse.down()
  await page.mouse.move(center.x + 12, center.y + 7, { steps: 5 })
  await save(() => page.mouse.up())
  await page.keyboard.up('Alt')
  close({ x: center.x + 12, y: center.y + 7 }, await coord(60, 20))
  assert.deepEqual([cards()[0].children[0].x, cards()[0].children[0].y], [79, 67])
  await page.reload()
  await tile.click()
  await handle('se', 120, 40)
  assert.equal(cards()[0].children[0].rotation, 30)
  cli('export', output, '--id', 'tile')
  for (const format of ['SVG', 'PNG']) {
    await button('내보내기').click()
    await field('파일 형식').selectOption(format)
    if (format === 'PNG') await field('출력 배율').selectOption('1')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(format + ' 내보내기').click(),
    ])
    const bytes = readFileSync(await download.path())
    if (format === 'SVG') assert(bytes.equals(readFileSync(output)))
    else assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [95, 124])
  }
  assert.deepEqual(errors, [])
  console.log('F19 nested transform passed')
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server?.kill()
}
