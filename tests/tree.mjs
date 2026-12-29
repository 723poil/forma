import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { palette } from './tree-fixture.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-tree-ui-'))
const env = {
  ...process.env,
  PORT: '4415',
  FORMA_FILE: join(dir, 'ui.json'),
  FORMA_DESIGN_FILE: join(dir, 'design.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
const mirror = join(dir, 'cli.json')
const start = palette()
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
  const row = (name, scope = '.layers') =>
    page.locator(scope + ' .row').filter({ has: page.getByText(name, { exact: true }) })
  const home = row('색상 가이드', '.pages'),
    mobile = row('모바일', '.pages')
  const card = row('라벤더'),
    free = row('기본 색상'),
    coral = row('코랄'),
    flow = row('자동 배치')
  const pages = () => JSON.parse(raw()).pages
  const selected = () => page.locator('.layers .row.selected span').allTextContents()
  const drag = async (from, to, hint) => {
    const a = await from.boundingBox(),
      b = await to.boundingBox()
    assert(a && b)
    const y = b.y + (hint === 'before' ? 4 : hint === 'after' ? b.height - 4 : b.height / 2)
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2, { steps: 3 })
    await page.mouse.move(b.x + b.width / 2, y, { steps: 6 })
    await page.mouse.move(b.x + b.width / 2 + 1, y)
    await page.locator('[data-drop="' + hint + '"]').waitFor()
  }
  const drop = async (...args) => {
    const n = puts
    await drag(...args)
    assert.equal(puts, n)
    await save(() => page.mouse.up())
  }
  await card.click()
  const before = await layer('card').boundingBox()
  await drag(card, free, 'inside')
  await snap('inside')
  await key('Escape')
  await page.mouse.up()
  await page.locator('[data-drop]').waitFor({ state: 'detached' })
  assert.equal(puts, 0)
  assert.deepEqual(await selected(), ['라벤더'])
  await drop(card, free, 'inside')
  compare({ op: 'reparent', id: 'card', parent: 'free', index: 1 })
  const nested = layers()[0].children[1]
  assert.deepEqual([nested.x, nested.y], [50, 50])
  assert.deepEqual(await layer('card').boundingBox(), before)
  await snap('nested')
  await drop(card, home, 'inside')
  assert.equal(pages()[0].children[1].id, 'card')
  await undo()
  assert.equal(layers()[0].children[1].id, 'card')
  const prior = raw(),
    n = puts
  for (const [a, b] of [
    [card, row('잠긴 프레임')],
    [free, card],
    [free, free],
  ]) {
    await drag(a, b, 'blocked')
    await page.mouse.up()
    await page.locator('[data-drop]').waitFor({ state: 'detached' })
  }
  assert.equal(raw(), prior)
  assert.equal(puts, n)
  await undo()
  assert.deepEqual(await selected(), ['라벤더'])
  assert.deepEqual(pages(), start.pages)
  cli(
    ['apply', '-'],
    [
      { op: 'reparent', id: 'card', parent: 'board', index: 1 },
      { op: 'set', id: 'card', props: { pinX: 'end' } },
    ],
  )
  await flow.getByTitle('하위 레이어').click()
  await coral.click({ modifiers: ['Shift'] })
  assert.deepEqual(await selected(), ['라벤더', '코랄'])
  const last = row('인디고')
  await drag(coral, last, 'before')
  await snap('before')
  await save(() => page.mouse.up())
  const block = { op: 'reparent', ids: ['coral', 'card'], parent: 'row', index: 1 }
  compare(block)
  assert.deepEqual(
    layers()[1].children.map((l) => l.x),
    [19, 103, 187, 271],
  )
  await drop(card, last, 'after')
  compare({ ...block, index: 2 })
  assert.deepEqual(
    layers()[1].children.map((l) => l.id),
    ['first', 'last', 'card', 'coral'],
  )
  await drag(card, mobile, 'copy')
  await snap('copy')
  await save(() => page.mouse.up())
  const copied = pages()[1].children
  assert.equal(copied.length, 2)
  assert.notEqual(copied[0].children[0].id, 'dot')
  assert.deepEqual(await selected(), ['라벤더', '코랄'])
  assert.equal(await mobile.evaluate((el) => el.classList.contains('current')), true)
  cli(['apply', '-'], [{ op: 'copyToPage', ids: ['card', 'coral'], targetPage: 'other' }])
  const mirrored = JSON.parse(readFileSync(mirror, 'utf8'))
  const [firstCopy, secondCopy] = mirrored.pages[1].children
  firstCopy.id = copied[0].id
  firstCopy.children[0].id = copied[0].children[0].id
  secondCopy.id = copied[1].id
  assert.deepEqual(pages(), mirrored.pages)
  const svg = join(dir, 'card.svg')
  cli(['export', svg, '--id', JSON.parse(readFileSync(mirror, 'utf8')).pages[1].children[0].id])
  assert.match(readFileSync(svg, 'utf8'), /#7855CD/i)
  assert.match(readFileSync(svg, 'utf8'), /#F8F6FF/i)
  const final = raw()
  await undo()
  assert.equal(await page.locator('.toast').count(), 0)
  assert.deepEqual(await selected(), ['라벤더', '코랄'])
  assert.equal(await home.evaluate((el) => el.classList.contains('current')), true)
  assert.equal(pages()[1].children.length, 0)
  await redo()
  assert.equal(raw(), final)
  assert.deepEqual(await selected(), ['라벤더', '코랄'])
  await undo()
  await page.setViewportSize({ width: 1090, height: 380 })
  await page.locator('.layer-scroll').hover()
  await page.mouse.wheel(0, 600)
  await page.waitForFunction(() => document.querySelector('.layer-scroll').scrollTop > 0)
  await front(card)
  await card.click({ button: 'right' })
  const action = btn('다른 페이지로 복사')
  await front(action)
  await snap('menu')
  await action.click()
  await front(btn('모바일'))
  await save(() => btn('모바일').click())
  assert.equal(pages()[1].children.length, 2)
  const reloaded = raw()
  await page.reload()
  await mobile.click()
  await layer(pages()[1].children[0].id).waitFor()
  assert.equal(raw(), reloaded)
  assert.deepEqual(errors, [])
  console.log(
    'F06 · 드롭 앞, 내부, 뒤, 취소, 잠금, 좌표, 최상위, 자동 배치, 다중 복사, 실행 취소, CLI, SVG, 낮은 창과 재열기 통과',
  )
} finally {
  await browser?.close()
  server.kill()
}
