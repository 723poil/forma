import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'forma-proof-'))
console.log(dir)
const env = { ...process.env, PORT: '4398', FORMA_FILE: join(dir, 'proof.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('http://127.0.0.1:4398/')
  await page.locator('.selection').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const trigger = page.locator('.project .trigger')
  const hit = async (locator) =>
    locator.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect(),
          target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return el.contains(target)
          ? 'OK'
          : target?.closest('[class]')?.getAttribute('class') || 'outside'
      }),
    )
  const expectFront = async (locator) => {
    const result = await hit(locator)
    assert.ok(result.length > 0)
    assert.deepEqual(
      result,
      result.map(() => 'OK'),
    )
  }
  await trigger.click()
  await page.screenshot({ path: join(dir, 'menu.png'), clip: { x: 0, y: 0, width: 560, height: 230 } })
  await expectFront(page.locator('.menu button'))
  await page.getByText('문서 이름 변경', { exact: true }).click()
  await expectFront(page.locator('.dialog button'))
  const documentName = '반응형 웹과 모바일 프로토타입 작업 공간 · Forma Studio'
  await page.locator('.dialog input').fill(documentName)
  await page.locator('.dialog .primary').click()
  assert.equal(await trigger.innerText(), documentName)
  for (const width of [1440, 1181, 1024, 901, 900, 802, 651, 650, 390, 320]) {
    await page.setViewportSize({ width, height: 740 })
    await expectFront(page.locator('header button:visible, .floating button:visible'))
    if (width > 900) {
      const clear = await page.evaluate(() => {
        const board = document.querySelector('.board')
        const rect = board.getBoundingClientRect()
        const top = document.querySelector('.documents').getBoundingClientRect().bottom
        return (
          rect.top === top &&
          board.contains(document.elementFromPoint(rect.x + rect.width / 2, top + 12)) &&
          [...document.querySelectorAll('header button')].every((button) => {
            const box = button.getBoundingClientRect()
            return box.right <= rect.left || box.left >= rect.right
          })
        )
      })
      assert(clear, 'canvas under tabs ' + width)
    }
    if (width > 650) {
      assert.equal(await page.locator('.right .align button').count(), 6)
      assert.equal(
        await page.locator('.right').evaluate((el) => el.scrollWidth - el.clientWidth),
        0,
        'inspector overflow ' + width,
      )
    }
    await trigger.click()
    await expectFront(page.locator('.menu button'))
    await page.keyboard.press('Escape')
    const collisions = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('header button,header .saved,.floating')].filter(
        (e) => e.offsetWidth > 0,
      )
      return boxes
        .filter((el, i) => {
          const a = el.getBoundingClientRect()
          return (
            a.left < 0 ||
            a.right > innerWidth ||
            boxes.slice(i + 1).some((other) => {
              const b = other.getBoundingClientRect()
              return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
            })
          )
        })
        .map((e) => e.title || e.className)
    })
    assert.deepEqual(collisions, [], width + 'px')
  }
  console.log('P1 · document menu, modal and toolbar hit tests, 10 viewport sizes passed')
  await page.setViewportSize({ width: 1440, height: 900 })
  const byTitle = (t) => page.getByTitle(t, { exact: true }).first()
  const input = (t) => page.getByLabel(t, { exact: true }).first()
  const save = () => page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  const set = async (label, n) => {
    await input(label).fill(String(n))
    await input(label).press('Enter')
    await save()
  }
  await trigger.click()
  await page.getByText('문서 이름 변경', { exact: true }).click()
  await page.locator('.dialog input').fill('Forma Studio')
  await page.locator('.dialog .primary').click()
  for (const menu of ['페이지 메뉴', '레이어 메뉴']) {
    await byTitle(menu).click()
    await expectFront(page.locator('.menu button'))
    await page.keyboard.press('Escape')
  }
  await page.locator('.layers .row').last().click({ button: 'right' })
  await expectFront(page.locator('.menu button'))
  await page.keyboard.press('Escape')
  await save()
  cli('apply', 'examples/auto-layout.json')
  await page.getByText('오토 레이아웃 예제', { exact: true }).click()
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const geom = async (id) =>
    layer(id).evaluate((el) => {
      const box = el.querySelector(':scope > rect')
      const { e: x, f: y } = el.transform.baseVal[0].matrix
      return [x, y, box.width.baseVal.value, box.height.baseVal.value]
    })
  const selection = page.locator('.selection span')
  await selection.filter({ hasText: '420 × 389' }).waitFor()
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.screenshot({ path: join(dir, 'auto-layout.png') })
  assert.deepEqual(await geom('plan-action'), [32, 303, 356, 54])
  assert.deepEqual(await geom('plan-tag'), [290, 3, 66, 30])
  await set('항목 간격', 12)
  assert.deepEqual(await geom('plan-action'), [32, 255, 356, 54])
  assert.equal(cli('get', 'plan').h, 341)
  await set('전체 패딩', 20)
  assert.deepEqual(await geom('plan-action'), [20, 243, 380, 54])
  await page.keyboard.press('Control+z')
  await save()
  assert.deepEqual(await geom('plan-action'), [32, 255, 356, 54])
  await page.keyboard.press('Control+Shift+z')
  await save()
  assert.deepEqual(await geom('plan-action'), [20, 243, 380, 54])
  cli('layout', 'plan', '--padding', '28', '--gap', '16')
  await page.waitForFunction(
    () => document.querySelector('input[aria-label="항목 간격"]')?.value === '16',
  )
  assert.deepEqual(await geom('plan-action'), [28, 267, 364, 54])
  const svg = join(dir, 'card.svg')
  cli('export', svg, '--id', 'plan')
  assert.match(readFileSync(svg, 'utf8'), /translate\(28 267\)/)
  await page.reload()
  await page.getByText('오토 레이아웃 예제', { exact: true }).click()
  assert.deepEqual(await geom('plan-action'), [28, 267, 364, 54])
  console.log('P2 · computed canvas coordinates, CLI, SVG, undo/redo and reload passed')
  await byTitle('오토 레이아웃 해제').click()
  await save()
  assert.deepEqual(await geom('plan-action'), [28, 267, 364, 54])
  await page.keyboard.press('Shift+a')
  await save()
  assert.equal(cli('get', 'plan').layout, 'vertical')
  await byTitle('방향별 패딩').click()
  await set('오른쪽 패딩', 48)
  assert.deepEqual(await geom('plan-action'), [28, 267, 344, 54])
  await page.locator('.layers .row').filter({ hasText: 'Action' }).first().click()
  await byTitle('절대 위치').click()
  await set('X', 46)
  assert.equal(cli('get', 'plan-action').x, 46)
  await byTitle('절대 위치').click()
  await save()
  assert.equal(cli('get', 'plan-action').x, 28)
  await input('너비 조절').selectOption('fixed')
  await set('너비', 290)
  assert.equal(cli('get', 'plan-action').w, 290)
  await input('너비 조절').selectOption('fill')
  await save()
  assert.equal(cli('get', 'plan-action').w, 344)
  await page.locator('.layers .row').filter({ hasText: 'Benefits' }).first().click()
  await page.getByRole('button', { name: '가로', exact: true }).click()
  await save()
  const benefits = cli('get', 'plan-benefits')
  assert.equal(benefits.h, 22)
  assert.equal(benefits.children[2].x, 238)
  await page.getByRole('button', { name: '세로', exact: true }).click()
  await save()
  await byTitle('중간 가운데').click()
  await save()
  assert.equal(cli('get', 'plan-benefits').alignItems, 'center')
  const a = await layer('plan-feature-1').boundingBox()
  const c = await layer('plan-feature-3').boundingBox()
  await page.mouse.move(a.x + 14, a.y + 10)
  await page.mouse.down()
  await page.mouse.move(a.x + 14, c.y + 16, { steps: 6 })
  await page.mouse.up()
  await save()
  assert.deepEqual(
    cli('get', 'plan-benefits').children.map((c) => c.id),
    ['plan-feature-2', 'plan-feature-3', 'plan-feature-1'],
  )
  await layer('plan-feature-2').click()
  await layer('plan-feature-3').click({ modifiers: ['Shift'] })
  await page.getByText('레이어 2개 선택').waitFor()
  await page.keyboard.press('Shift+a')
  await save()
  const wrapped = cli('get', 'plan-benefits').children[0]
  assert.equal(wrapped.type, 'frame')
  assert.equal(wrapped.h, 57)
  assert.equal(wrapped.children.length, 2)
  console.log(
    'P3 · Shift+A, direction, individual padding, absolute positioning, Fill, drag order and wrapping passed',
  )
  await page.locator('.layers .row').first().click()
  cli('page', '줄 바꿈', '--id', 'wrap-page')
  cli(
    'add',
    'frame',
    '--page',
    'wrap-page',
    '--id',
    'tags',
    '--name',
    'Tags',
    '--w',
    '300',
    '--layout',
    'horizontal',
    '--padding',
    '16',
    '--gap',
    '10',
    '--height-mode',
    'hug',
  )
  for (const id of ['chip1', 'chip2', 'chip3'])
    cli('add', 'rect', '--id', id, '--parent', 'tags', '--w', '110', '--h', '48', '--radius', '12')
  await page.locator('.pages').getByText('줄 바꿈', { exact: true }).click()
  await layer('chip3').waitFor({ state: 'attached' })
  await byTitle('줄 바꿈').click()
  await set('줄 간격', 18)
  assert.deepEqual(await geom('chip3'), [16, 82, 110, 48])
  assert.equal(cli('get', 'tags').h, 146)
  // Drag the first item to the end of row two, then undo.
  const firstChip = await layer('chip1').boundingBox(),
    lastChip = await layer('chip3').boundingBox()
  await page.mouse.move(firstChip.x + 50, firstChip.y + 20)
  await page.mouse.down()
  await page.mouse.move(lastChip.x + 82, lastChip.y + 20, { steps: 5 })
  await page.mouse.up()
  await save()
  assert.deepEqual(
    cli('get', 'tags').children.map((l) => l.id),
    ['chip2', 'chip3', 'chip1'],
  )
  await page.keyboard.press('Control+z')
  await save()
  await page.locator('.layers .row').first().click()
  await set('너비', 400)
  assert.deepEqual(await geom('chip3'), [256, 16, 110, 48])
  assert.equal(cli('get', 'tags').h, 80)
  await byTitle('여백 균등 분배').click()
  await save()
  assert.deepEqual(await geom('chip3'), [274, 16, 110, 48])
  await page.setViewportSize({ width: 802, height: 720 })
  assert.equal(
    await page.locator('.right').evaluate((el) => el.scrollWidth - el.clientWidth),
    0,
    'narrow inspector overflow',
  )
  await expectFront(page.locator('.directions button,.alignment-pad button,.wrap-setting button'))
  console.log('P4 · wrap, row gap, resize, spacing and narrow inspector passed')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.kill()
}
