import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { make } from '../src/model.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-guides-'))
const env = {
  ...process.env,
  PORT: '4416',
  FORMA_FILE: join(dir, 'ui.json'),
  FORMA_DESIGN_FILE: join(dir, 'design.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
const mirror = join(dir, 'cli.json')
const chip = (id, name, x, y, fill, extra = {}) =>
  make('rect', { id, name, x, y, fill, w: 40, h: 40, radius: 10, ...extra })
const start = {
  version: 1,
  name: '간격과 기준선',
  pages: [
    {
      id: 'snap',
      name: '가이드',
      children: [
        make('frame', {
          id: 'board',
          name: '카드 배치',
          w: 440,
          h: 300,
          children: [
            chip('card', '라벤더', 40, 38, '#7855CD', { w: 80, h: 46 }),
            chip('ref', '코랄', 300, 134, '#FC855B', { w: 80, h: 46, locked: true }),
            chip('hidden', '숨김', 216, 38, '#BBDDEE', { hidden: true }),
          ],
        }),
      ],
    },
    {
      id: 'align',
      name: '간격',
      children: [
        make('frame', {
          id: 'panel',
          name: '팔레트',
          w: 340,
          h: 250,
          children: [
            chip('a', '민트', 0, 80, '#35B698'),
            chip('b', '보라', 70, 90, '#7855CD'),
            chip('c', '주황', 200, 100, '#FC855B'),
            chip('d', '잠금', 260, 70, '#F5CA4D', { locked: true }),
          ],
        }),
      ],
    },
  ],
}
for (const file of [env.FORMA_FILE, mirror]) writeFileSync(file, JSON.stringify(start))
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const layers = () => JSON.parse(raw()).pages[0].children[0].children
const cli = (args, ops) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_FILE: mirror },
      encoding: 'utf8',
      input: ops && JSON.stringify(ops),
    }),
  )
const compare = (...ops) => {
  cli(['apply', '-'], ops)
  assert.deepEqual(JSON.parse(raw()), JSON.parse(readFileSync(mirror, 'utf8')))
}
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(5000)
  const errors = []
  let puts = 0
  page.on('pageerror', (e) => {
    console.log(e)
    errors.push(e.message)
  })
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts++
  })
  await page.goto('http://127.0.0.1:' + env.PORT)
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const key = (k) => page.keyboard.press(k)
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const front = async (button) => {
    await button.hover()
    assert(
      await button.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    )
  }
  const save = async (action) => {
    const n = puts
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
    assert.equal(puts, n + 1)
  }
  const undo = () => save(() => key('Control+z'))
  const redo = () => save(() => key('Control+Shift+z'))
  const title = (t) => page.getByTitle(t, { exact: true })
  const sheet = async (name) => {
    await page.locator('.pages .row').getByText(name, { exact: true }).click()
    await page.locator('[aria-current="page"][aria-label="페이지 열기 ' + name + '"]').waitFor()
  }
  const startDrag = async (x, y, toX, toY) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(toX, toY, { steps: 8 })
  }
  const cancel = async () => {
    await key('Escape')
    await page.mouse.up()
  }
  const drag = async (id, dx, dy = 0) => {
    const b = await layer(id).boundingBox()
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2
    await startDrag(x, y, x + dx, y + dy)
  }
  const zoom = async (z) => {
    await title('100%로 보기').click()
    if (z !== 1) for (let i = 0; i < 3; i++) await title(z === 2 ? '확대' : '축소').click()
    assert.equal((await layer('board').boundingBox()).width, 440 * z)
  }
  const at = async (id) => (await layer(id).boundingBox()).x
  await layer('board').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const initial = raw()
  for (const z of [0.5, 2]) {
    await zoom(z)
    const origin = await at('board')
    await drag('card', 180 * z - 6)
    assert.equal(await at('card'), origin + 220 * z)
    assert.equal(await page.locator('[data-snap="edge"]').count(), 1)
    if (z === 2) await snap('edge')
    await cancel()
    assert.equal(await at('card'), origin + 40 * z)
    await drag('card', 180 * z - 7)
    assert.equal(await page.locator('[data-snap]').count(), 0)
    assert.equal(await at('card'), origin + (40 + Math.round(180 - 7 / z)) * z)
    await cancel()
    console.log('threshold', z, 6 / z, 7 / z)
  }
  await zoom(1)
  await layer('card').click()
  await page.keyboard.down('Alt')
  const ref = await layer('ref').boundingBox()
  await page.mouse.move(ref.x + 10, ref.y + 10)
  assert.deepEqual(await page.locator('.distance span').allTextContents(), ['180', '50'])
  assert.equal(await page.locator('.selection span').count(), 0)
  await snap('distance')
  await page.keyboard.up('Alt')
  await key('Shift+r')
  const board = await layer('board').boundingBox()
  const ruler = page.locator('.ruler.vertical')
  const bar = await ruler.boundingBox()
  const place = async (from, x) => {
    const r = await from.boundingBox()
    await startDrag(r.x + r.width / 2, r.y + r.height / 2, board.x + x, board.y + 120)
    await page.mouse.up()
  }
  await place(ruler, 190)
  const guide = page.locator('.user-guide.x')
  const handle = guide.locator('b')
  const center = await handle.boundingBox()
  assert.equal(center.x + center.width / 2, board.x + 190)
  await handle.click()
  assert.equal(await guide.getAttribute('data-position'), '190')
  await startDrag(center.x + 4, center.y + 10, board.x + 142, board.y + 100)
  await cancel()
  assert.equal(await guide.getAttribute('data-position'), '190')
  await place(handle, 214)
  assert.equal(await guide.getAttribute('data-position'), '214')
  const top = page.locator('.ruler.horizontal')
  const hr = await top.boundingBox()
  await startDrag(hr.x + 120, hr.y + 10, board.x + 60, board.y + 180)
  await page.mouse.up()
  const horizontal = page.locator('.user-guide.y')
  assert.equal(await horizontal.getAttribute('data-position'), '180')
  await drag('card', 177)
  assert.equal(await at('card'), board.x + 214)
  assert.equal(await page.locator('[data-snap="guide"]').count(), 1)
  await snap('guide')
  await page.keyboard.down('Alt')
  assert.equal(await at('card'), board.x + 217)
  await page.keyboard.up('Alt')
  assert.equal(await at('card'), board.x + 214)
  await cancel()
  await zoom(2)
  assert.equal((await guide.boundingBox()).x, (await at('board')) + 428)
  await page.mouse.move(board.x + 165, board.y + 120)
  await page.mouse.wheel(30, 25)
  await page.waitForFunction(
    (x) => document.querySelector('.user-guide.x').getBoundingClientRect().x === x,
    board.x + 220 - 12 - 30,
  )
  await zoom(1)
  await title('화면에 맞추기 (Shift + 1)').click()
  await title('스냅과 가이드').click()
  await btn('스냅').click()
  await key('Escape')
  await drag('card', 177)
  assert.equal(await at('card'), board.x + 217)
  await cancel()
  await title('스냅과 가이드').click()
  await btn('스냅').click()
  await btn('격자 16px').click()
  await key('Escape')
  await drag('card', 105)
  assert.equal(await at('card'), board.x + 144)
  assert.equal(await page.locator('[data-snap="grid"]').count(), 1)
  await cancel()
  assert.equal(puts, 0)
  assert.equal(raw(), initial)
  await title('스냅과 가이드').click()
  await btn('격자 16px').click()
  await key('Escape')
  await drag('card', 177)
  await save(() => page.mouse.up())
  assert.equal(layers()[0].x, 214)
  compare({ op: 'move', id: 'card', dx: 174, dy: 0 })
  await undo()
  assert.deepEqual(JSON.parse(raw()), start)
  writeFileSync(mirror, JSON.stringify(start))
  await sheet('간격')
  assert.equal(await guide.count(), 0)
  const chips = () => JSON.parse(raw()).pages[1].children[0].children
  await drag('b', 28)
  assert.deepEqual(await page.locator('.distance[data-equal="true"] span').allTextContents(), [
    '60',
    '60',
  ])
  await snap('equal')
  await cancel()
  await layer('a').click()
  await layer('b').click({ modifiers: ['Shift'] })
  await layer('c').click({ modifiers: ['Shift'] })
  const distribute = btn('가로 균등 배분')
  await front(distribute)
  await save(() => distribute.click())
  assert.deepEqual(
    chips().map((l) => l.x),
    [0, 100, 200, 260],
  )
  compare({ op: 'set', id: 'b', props: { x: 100 } })
  await undo()
  assert.equal(chips()[1].x, 70)
  await redo()
  await save(() => title('세로 가운데 정렬').click())
  compare({ op: 'set', id: 'a', props: { y: 90 } }, { op: 'set', id: 'c', props: { y: 90 } })
  assert.deepEqual(
    chips().map((l) => l.y),
    [90, 90, 90, 70],
  )
  await snap('align')
  const current = raw()
  await undo()
  assert.deepEqual(
    chips().map((l) => l.y),
    [80, 90, 100, 70],
  )
  await redo()
  assert.equal(raw(), current)
  await sheet('가이드')
  assert.equal(await guide.count(), 1)
  // F08 restores the card that was selected when we left the page.
  assert.equal(await page.locator('.layers .selected span').textContent(), '라벤더')
  await page.locator('.layers .row').getByText('카드 배치', { exact: true }).click()
  const exportFrame = async (format) => {
    await btn('내보내기').click()
    await page.locator('.dialog select').first().selectOption(format)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      btn(format + ' 내보내기').click(),
    ])
    const file = join(dir, format + '.' + format.toLowerCase())
    await download.saveAs(file)
    return readFileSync(file)
  }
  const svg = await exportFrame('SVG')
  assert.doesNotMatch(svg.toString(), /user-guide|snap-mark|rulers|guide-overlay|distance/)
  assert.deepEqual(JSON.parse(await exportFrame('JSON')), JSON.parse(current))
  const png = await exportFrame('PNG')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [440, 300])
  await key('Shift+r')
  assert.deepEqual(await exportFrame('PNG'), png)
  assert.deepEqual(await exportFrame('SVG'), svg)
  await key('Shift+r')
  const knob = await guide.locator('b').boundingBox()
  await startDrag(knob.x + 4, knob.y + 10, bar.x + 10, bar.y + 200)
  await page.mouse.up()
  assert.equal(await guide.count(), 0)
  await title('스냅과 가이드').click()
  await btn('가이드 모두 지우기').click()
  await key('Escape')
  assert.equal(await horizontal.count(), 0)
  assert.equal(raw(), current)
  assert.deepEqual(cli(['get']), JSON.parse(current))
  await page.setViewportSize({ width: 1090, height: 380 })
  await sheet('간격')
  for (const [i, name] of ['민트', '보라', '주황'].entries())
    await page
      .locator('.layers .row')
      .getByText(name, { exact: true })
      .click({ modifiers: i ? ['Shift'] : [] })
  await page.locator('.right').hover()
  await page.mouse.wheel(0, 160)
  await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
  await front(distribute)
  await title('스냅과 가이드').click()
  for (const name of ['스냅', '격자 16px', '눈금자와 가이드']) await front(btn(name))
  await snap('small')
  await key('Escape')
  assert.equal(await page.locator('.right').evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await page.reload()
  await layer('board').waitFor()
  assert.equal(raw(), current)
  assert.deepEqual(errors, [])
  console.log(
    'F07 · 6px, Alt, guides, rulers, grid, equal gaps, multi-align, history, CLI, SVG, PNG and scroll passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
