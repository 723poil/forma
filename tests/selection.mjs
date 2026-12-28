import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { make } from '../src/model.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-selection-'))
const env = {
  ...process.env,
  PORT: '4414',
  FORMA_FILE: join(dir, 'ui.json'),
  FORMA_DESIGN_FILE: join(dir, 'design.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
const mirror = join(dir, 'cli.json')
const start = {
  version: 1,
  name: '색상 조합',
  pages: [
    {
      id: 'p',
      name: '스타일',
      children: [
        make('frame', {
          id: 'board',
          name: '팔레트',
          w: 360,
          h: 240,
          fill: '#FBFAFF',
          children: [
            make('rect', {
              id: 'a',
              name: '라벤더',
              x: 40,
              y: 54,
              w: 76,
              h: 80,
              fill: '#8461D4',
              radius: 16,
            }),
            make('frame', {
              id: 'b',
              name: '코랄',
              x: 146,
              y: 54,
              w: 94,
              h: 80,
              fill: '#FF906B',
              radius: 16,
              children: [
                make('ellipse', {
                  id: 'child',
                  name: '장식',
                  x: 28,
                  y: 20,
                  w: 40,
                  h: 40,
                  fill: '#FFE3CC',
                }),
              ],
            }),
            make('rect', {
              id: 'lock',
              name: '잠금',
              x: 40,
              y: 30,
              w: 200,
              h: 8,
              radius: 4,
              locked: true,
              fill: '#E6E1F3',
            }),
            make('rect', { id: 'hide', name: '숨김', x: 65, y: 80, w: 35, h: 30, hidden: true }),
            make('rect', {
              id: 'c',
              name: '민트',
              x: 260,
              y: 54,
              w: 60,
              h: 80,
              radius: 16,
              fill: '#35C4A1',
            }),
            make('group', {
              id: 'old',
              name: '기존 그룹',
              x: 40,
              y: 175,
              w: 215,
              h: 28,
              children: [
                make('rect', {
                  id: 'tag',
                  name: '견본',
                  x: 0,
                  y: 4,
                  w: 20,
                  h: 20,
                  radius: 10,
                  fill: '#3A3154',
                }),
                make('text', {
                  id: 'label',
                  name: '안내',
                  text: 'Color studies',
                  x: 32,
                  y: 2,
                  w: 170,
                  h: 24,
                  fontSize: 18,
                  fill: '#3A3154',
                }),
              ],
            }),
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
  const field = (name) => page.getByLabel(name, { exact: true })
  const key = (k) => page.keyboard.press(k)
  const row = (name) => page.locator('.layers .row').getByText(name, { exact: true })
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
  const pair = async () => {
    await page.getByText('레이어 2개 선택', { exact: true }).waitFor()
    assert.deepEqual(await page.locator('.layers .row.selected span').allTextContents(), [
      '라벤더',
      '코랄',
    ])
  }
  const drag = async (x, y, endX, endY) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(endX, endY, { steps: 10 })
  }
  await layer('board').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const initial = raw()
  const frame = await layer('board').boundingBox()
  await drag(frame.x - 26, frame.y - 28, frame.x + frame.width + 18, frame.y + frame.height + 12)
  await page.mouse.up()
  assert.equal(await page.locator('.layers .row.selected').count(), 1)
  for (const z of [0.5, 2]) {
    await page.getByTitle('100%로 보기').click()
    for (let i = 0; i < 3; i++) await page.getByTitle(z === 2 ? '확대' : '축소', { exact: true }).click()
    const f = await layer('board').boundingBox()
    assert.equal(f.width, 360 * z)
    const from = [f.x + 20 * z, f.y + 16 * z],
      to = [f.x + 274 * z, f.y + 150 * z]
    if (z === 2) await drag(...to, ...from)
    else await drag(...from, ...to)
    await page.locator('.marquee').waitFor()
    if (z === 2) await snap('region')
    await page.mouse.up()
    await pair()
    console.log(z, await page.locator('.layers .row.selected span').allTextContents())
  }
  assert.equal(puts, 0)
  assert.equal(raw(), initial)
  await layer('a').click({ modifiers: ['Shift'] })
  assert.equal(await page.locator('.layers .row.selected').count(), 1)
  await layer('a').click({ modifiers: ['Shift'] })
  await pair()
  const area = await layer('board').boundingBox()
  await drag(area.x + 20, area.y + 28, area.x + 130, area.y + 145)
  await key('Escape')
  await page.mouse.up()
  await pair()
  assert.equal(puts, 0)
  await snap('mixed')
  await row('팔레트').click({ modifiers: ['Shift'] })
  await page.getByText(/같은 부모 안에서 숨기거나 잠그지 않은 레이어/).waitFor()
  await pair()
  assert.equal(await field('너비').getAttribute('placeholder'), '혼합')
  assert.equal(await field('채우기').getAttribute('placeholder'), '혼합')
  assert.equal(await field('높이').inputValue(), '80')
  const ids = ['a', 'b']
  await field('채우기').fill('5544DD')
  await save(() => field('채우기').press('Enter'))
  compare({ op: 'set', ids, props: { fill: '#5544DD' } })
  await undo()
  assert.deepEqual(JSON.parse(raw()), start)
  await pair()
  writeFileSync(mirror, JSON.stringify(start))
  await field('너비').fill('82')
  await save(() => field('너비').press('Enter'))
  compare({ op: 'set', ids, props: { w: 82 } })
  assert.deepEqual(
    layers()
      .slice(0, 2)
      .map((l) => l.w),
    [82, 82],
  )
  await undo()
  assert.deepEqual(JSON.parse(raw()), start)
  writeFileSync(mirror, JSON.stringify(start))
  const a = await layer('a').boundingBox()
  const n = puts
  await drag(a.x + 25, a.y + 25, a.x + 57, a.y + 25)
  assert.equal(puts, n)
  assert.deepEqual(JSON.parse(raw()), start)
  // At 200%, the pair's right edge snaps from 256 to the existing group's edge at 255.
  assert.equal((await layer('a').boundingBox()).x, a.x + 30)
  await page.keyboard.down('Alt')
  assert.equal((await layer('a').boundingBox()).x, a.x + 32)
  await save(() => page.mouse.up())
  await page.keyboard.up('Alt')
  compare({ op: 'move', ids, dx: 16, dy: 0 })
  assert.deepEqual(
    layers().map((l) => l.x),
    [56, 162, 40, 65, 260, 40],
  )
  const moved = raw()
  await drag(a.x + 65, a.y + 35, a.x + 137, a.y + 57)
  await key('Escape')
  await page.mouse.up()
  await pair()
  assert.equal(raw(), moved)
  assert.equal((await layer('a').boundingBox()).x, a.x + 32)
  await undo()
  assert.deepEqual(JSON.parse(raw()), start)
  await redo()
  assert.equal(raw(), moved)
  await save(() => key('ArrowRight'))
  assert.deepEqual(
    layers()
      .slice(0, 2)
      .map((l) => l.x),
    [57, 163],
  )
  await undo()
  assert.equal(raw(), moved)
  await save(() => key('Control+d'))
  const copies = layers().slice(-2)
  assert.equal(copies[0].x, 76)
  assert.notEqual(copies[1].children[0].id, 'child')
  const newIds = copies.map((l) => l.id)
  cli(['apply', '-'], [{ op: 'duplicate', ids, newIds }])
  const copiedDoc = JSON.parse(readFileSync(mirror, 'utf8'))
  const child = copiedDoc.pages[0].children[0].children.at(-1).children[0]
  assert.notEqual(child.id, 'child')
  child.id = copies[1].children[0].id
  assert.deepEqual(JSON.parse(raw()), copiedDoc)
  await save(() => key('Delete'))
  compare({ op: 'remove', ids: newIds })
  assert.equal(raw(), moved)
  await undo()
  assert.deepEqual(layers().slice(-2), copies)
  await undo()
  assert.equal(raw(), moved)
  await pair()
  for (const format of ['PNG', 'SVG']) {
    await btn('선택 내보내기').click()
    assert.match(await page.locator('.export-target').innerText(), /선택 항목[\s\S]*레이어 2개/)
    await page.locator('.dialog select').first().selectOption(format)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      btn(format + ' 내보내기').click(),
    ])
    const file = join(dir, 'selection.' + format.toLowerCase())
    await download.saveAs(file)
    const data = readFileSync(file)
    if (format === 'PNG') assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [200, 80])
    else {
      const svg = data.toString()
      assert.match(svg, /width="200" height="80"/)
      assert.match(svg, /#FF906B/)
      assert.match(svg, /#8461D4/)
      assert.doesNotMatch(svg, /marquee|multi-outline|#35C4A1/)
    }
  }
  await front(btn('그룹으로 묶기'))
  await save(() => btn('그룹으로 묶기').click())
  const grouped = raw(),
    id = layers()[0].id
  compare({ op: 'group', ids, newId: id })
  assert.deepEqual(
    layers()[0].children.map((l) => [l.id, l.x, l.y]),
    [
      ['a', 0, 0],
      ['b', 106, 0],
    ],
  )
  await undo()
  assert.equal(raw(), moved)
  await pair()
  await redo()
  assert.equal(raw(), grouped)
  await save(() => key('ArrowDown'))
  compare({ op: 'move', id, dx: 0, dy: 1 })
  const shifted = raw()
  await save(() => key('Control+Shift+g'))
  compare({ op: 'ungroup', id })
  assert.deepEqual(
    layers()
      .slice(0, 2)
      .map((l) => l.y),
    [55, 55],
  )
  const flat = raw()
  await undo()
  assert.equal(raw(), shifted)
  await redo()
  assert.equal(raw(), flat)
  await pair()
  await row('코랄').click({ button: 'right' })
  const menu = page.locator('.menu')
  await front(menu.getByText('그룹으로 묶기'))
  await save(() => menu.getByText('그룹으로 묶기').click())
  await undo()
  assert.equal(raw(), flat)
  await save(() => key('Control+g'))
  await front(btn('그룹 해제'))
  await undo()
  assert.equal(raw(), flat)
  await row('기존 그룹').click()
  const before = await layer('label').boundingBox()
  await save(() => btn('그룹 해제').click())
  assert.deepEqual(await layer('label').boundingBox(), before)
  compare({ op: 'ungroup', id: 'old' })
  const svgPath = join(dir, 'board.svg')
  cli(['export', svgPath, '--id', 'board'])
  assert.match(readFileSync(svgPath, 'utf8'), /translate\(72 177\)/)
  const final = raw()
  await page.reload()
  await layer('label').waitFor()
  assert.equal(raw(), final)
  assert.equal(await page.locator('.multi-outline,.marquee').count(), 0)
  await row('라벤더').click()
  await row('코랄').click({ modifiers: ['Shift'] })
  await page.setViewportSize({ width: 1090, height: 460 })
  await page.locator('.right').hover()
  await page.mouse.wheel(0, 460)
  await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
  await front(btn('선택 내보내기'))
  await snap('scroll')
  assert.equal(raw(), final)
  await page.setViewportSize({ width: 1440, height: 900 })
  await row('코랄').click()
  await page.locator('.layers .row.selected').getByTitle('하위 레이어').click()
  await row('장식').hover()
  await save(() =>
    page
      .locator('.layers .row')
      .filter({ has: page.getByText('장식', { exact: true }) })
      .getByTitle('잠금', { exact: true })
      .click(),
  )
  const guarded = raw(),
    count = puts
  await row('라벤더').click()
  await row('코랄').click({ modifiers: ['Shift'] })
  await key('Delete')
  await page.getByText(/잠긴 자식 레이어가 있습니다/).waitFor()
  await pair()
  assert.equal(puts, count)
  assert.equal(raw(), guarded)
  await undo()
  assert.equal(raw(), final)
  assert.deepEqual(errors, [])
  console.log(
    'F05 · marquee, mixed, 16px, copies, history, groups, CLI, PNG/SVG, reload and scroll passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
