import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-operations-'))
const env = {
  ...process.env,
  PORT: '4413',
  FORMA_FILE: join(dir, 'ui.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
const mirror = join(dir, 'cli.json')
const start = {
  version: 1,
  name: '편집 작업 비교',
  pages: [
    {
      id: 'p',
      name: '화면',
      children: [make('frame', { id: 'board', name: '카드', w: 460, h: 360, fill: '#F4F2FA' })],
    },
  ],
}
for (const file of [env.FORMA_FILE, mirror]) writeFileSync(file, JSON.stringify(start))
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const children = () => JSON.parse(raw()).pages[0].children[0].children
const cli = (...ops) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', 'apply', '-'], {
      env: { ...env, FORMA_FILE: mirror },
      encoding: 'utf8',
      stdio: 'pipe',
      input: JSON.stringify(ops),
    }),
  )
const compare = (...ops) => {
  cli(...ops)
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5500)
  const errors = []
  let puts = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts++
  })
  const origin = 'http://127.0.0.1:' + env.PORT
  await page.goto(origin)
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const row = (name) => page.locator('.row').filter({ has: page.getByText(name, { exact: true }) })
  const lock = (name, locked) => row(name).getByTitle(locked ? '잠금' : '잠금 해제', { exact: true })
  const key = (k) => page.keyboard.press(k)
  const save = async (action) => {
    const count = puts
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
    assert.equal(puts, count + 1)
  }
  await page.locator('.selection').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const frame = await layer('board').boundingBox()
  assert.equal(frame.width, 460)
  const x = frame.x + 60,
    y = frame.y + 75
  await key('r')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 140, y + 80, { steps: 6 })
  await save(() => page.mouse.up())
  const id = children()[0].id
  const name = '사각형 1'
  compare({ op: 'add', type: 'rect', id, parent: 'board', props: { name, x: 60, y: 75, w: 140, h: 80 } })
  const width = page.getByLabel('너비', { exact: true })
  await width.fill('175')
  await save(() => width.press('Enter'))
  compare({ op: 'set', id, props: { w: 175 } })
  const before = raw(),
    count = puts
  const drag = async () => {
    await page.mouse.move(x + 30, y + 30)
    await page.mouse.down()
    await page.mouse.move(x + 90, y + 55, { steps: 24 })
    assert.equal(puts, count)
    assert.equal(raw(), before)
    assert.equal((await layer(id).boundingBox()).x, x + 60)
  }
  await drag()
  await page.locator('.board').dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  assert.equal((await layer(id).boundingBox()).x, x)
  await drag()
  await save(() => page.mouse.up())
  const moved = raw()
  compare({ op: 'move', id, dx: 60, dy: 25 })
  await save(() => key('Control+z'))
  assert.equal(raw(), before)
  await save(() => key('Control+Shift+z'))
  assert.equal(raw(), moved)
  await save(() => key('Control+d'))
  const copy = children()[1].id
  assert.notEqual(id, copy)
  compare({ op: 'duplicate', id, newId: copy })
  await row(name + ' 복사').click({ button: 'right' })
  const back = page.getByRole('button', { name: '뒤로', exact: true })
  assert(
    await back.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }),
  )
  await save(() => back.click())
  assert.deepEqual(
    children().map((l) => l.id),
    [copy, id],
  )
  compare({ op: 'reorder', id: copy, delta: -1 })
  await save(() => key('Delete'))
  compare({ op: 'remove', id: copy })
  const setLock = (id, locked) => ({ op: 'set', id, props: { locked } })
  await row(name).hover()
  await save(() => lock(name, true).click())
  compare(setLock(id, true))
  await row('카드').hover()
  await save(() => lock('카드', true).click())
  compare(setLock('board', true))
  const locked = raw(),
    requests = puts
  await lock(name, false).click()
  await page.getByText('작업 1 (' + id + ') 잠긴 레이어입니다.', { exact: true }).waitFor()
  await page.screenshot({ path: join(dir, 'locked.png') })
  const ops = [
    { op: 'add', id: 'temp', type: 'rect' },
    setLock('temp', true),
    { op: 'set', id, props: { locked: false, name: 'changed' } },
    setLock('temp', false),
    { op: 'remove', id: 'temp' },
  ]
  const revision = async () => (await (await page.request.get(origin + '/api/document')).json()).revision
  const rev = await revision()
  const fail = await page.request.post(origin + '/api/operations', {
    data: { revision: rev, ops },
    headers: { Origin: origin },
  })
  assert.equal(fail.status(), 400)
  assert.equal((await fail.json()).error, '작업 3 (' + id + ') 잠긴 레이어입니다.')
  assert.throws(() => cli(...ops), new RegExp('작업 3 \\(' + id + '\\) 잠긴'))
  assert.equal(raw(), locked)
  assert.deepEqual(JSON.parse(locked), JSON.parse(readFileSync(mirror, 'utf8')))
  assert.equal(await revision(), rev)
  assert.equal(puts, requests)
  await save(() => key('Control+z'))
  compare(setLock('board', false))
  await save(() => lock(name, false).click())
  compare(setLock(id, false))
  await page.reload()
  await layer(id).waitFor()
  assert.equal((await layer(id).boundingBox()).width, 175)
  // Let both clients generate IDs for a frame and its descendant, then compare by mapping.
  await row('카드').click()
  await save(() => key('Control+d'))
  const result = cli({ op: 'duplicate', id: 'board' })
  const ui = JSON.parse(raw())
  const other = JSON.parse(readFileSync(mirror, 'utf8'))
  const a = ui.pages[0].children[1],
    b = other.pages[0].children[1]
  assert.deepEqual(result.changed, [b.id])
  assert.notEqual(a.id, 'board')
  assert.notEqual(a.children[0].id, id)
  const map = new Map([
    [b.id, a.id],
    [b.children[0].id, a.children[0].id],
  ])
  b.id = map.get(b.id)
  b.children[0].id = map.get(b.children[0].id)
  assert.deepEqual(ui, other)
  assert.deepEqual(errors, [])
  console.log(
    'F13 · UI and CLI trees matched, drag 0/1 PUT, cancel, undo/redo, locked operation 3, reload passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
