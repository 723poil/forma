import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-navigation-'))
const env = {
  ...process.env,
  PORT: '4417',
  FORMA_FILE: join(dir, 'ui.json'),
  FORMA_DESIGN_FILE: join(dir, 'design.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
const palette = ['#7855CD', '#EE8A64', '#42B596', '#F6C44F']
const cards = Array.from({ length: 28 }, (_, i) =>
  make('rect', {
    id: 'card' + i,
    name: '색상 ' + (i + 1),
    x: 45 + (i % 4) * 138,
    y: 48 + Math.floor(i / 4) * 95,
    w: 112,
    h: 70,
    radius: 12,
    fill: palette[(i + Math.floor(i / 4)) % 4],
  }),
)
const fixture = {
  version: 1,
  name: '색상 견본',
  pages: [
    {
      id: 'p',
      name: '색상표',
      children: [
        make('frame', { id: 'board', name: '팔레트', x: 230, y: 110, w: 620, h: 740, children: cards }),
      ],
    },
    {
      id: 'q',
      name: '포스터',
      children: [make('frame', { id: 'poster', name: '표지', w: 380, h: 500, fill: '#D9D3F7' })],
    },
    ...Array.from({ length: 16 }, (_, i) => ({
      id: 'extra' + i,
      name: '시안 ' + (i + 1),
      children: [],
    })),
  ],
}
writeFileSync(env.FORMA_FILE, JSON.stringify(fixture))
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const get = () =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', 'get'], { env, encoding: 'utf8' }))
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser, page
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  page = await browser.newPage({ viewport: { width: 390, height: 700 }, colorScheme: 'light' })
  page.setDefaultTimeout(4500)
  const errors = []
  let puts = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts++
  })
  const url = 'http://127.0.0.1:' + env.PORT
  const revision = async () => (await (await page.request.get(url + '/api/document')).json()).revision
  const key = (k) => page.keyboard.press(k)
  const title = (t) => page.getByTitle(t, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const trigger = page.locator('.project .trigger')
  const focus = async (l) =>
    assert(await l.evaluate((el) => el === document.activeElement), 'expected focus on ' + l)
  const front = async (l) => {
    await l.hover()
    assert(
      await l.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
      'obstructed ' + l,
    )
  }
  const board = page.locator('.board')
  const layer = (i) => button('레이어 선택 색상 ' + i)
  const sheet = (t) => button('페이지 열기 ' + t)
  const currentSheet = (name) =>
    page.locator('[aria-current="page"][aria-label="페이지 열기 ' + name + '"]').waitFor()
  const transform = () => page.locator('.sheet').evaluate((el) => el.style.transform)
  const ime = async (l, key, opts = {}) =>
    l.evaluate(
      (el, args) =>
        el.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, cancelable: true, isComposing: true, ...args }),
        ),
      { key, ...opts },
    )
  const canvas = async () => {
    await key('F6')
    await focus(board)
  }
  const openLayers = async (width) => {
    if (width <= 900) await title('레이어 패널').click()
    else {
      await key('Control+k')
      await page.getByRole('combobox', { name: '명령 검색' }).fill('레이어 패널')
      await key('Enter')
      await page.waitForFunction(() => !!document.activeElement.closest('.left'))
    }
  }
  await page.goto(url)
  await board.waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.setViewportSize({ width: 1440, height: 900 })
  const divider = page.locator('.page-divider')
  const pageList = page.locator('.page-scroll')
  const layerList = page.locator('.layer-scroll')
  const scroll = (list) => list.evaluate((el) => el.scrollTop)
  const splitY = async () => (await divider.boundingBox()).y
  const originalY = await splitY()
  await divider.hover()
  await page.mouse.down()
  await page.mouse.move(120, originalY + 65, { steps: 5 })
  await page.mouse.up()
  assert(Math.abs((await splitY()) - originalY - 60) < 2)
  await divider.press('ArrowUp')
  const changedY = await splitY()
  assert(Math.abs(changedY - originalY - 44) < 2)
  await page.reload()
  await divider.waitFor()
  await page.waitForFunction(
    (y) => Math.abs(document.querySelector('.page-divider').getBoundingClientRect().y - y) < 2,
    changedY,
  )
  const headings = () =>
    page.locator('.left h3').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().y))
  const anchored = await headings()
  await pageList.hover()
  await page.mouse.wheel(0, 180)
  await page.waitForFunction(() => document.querySelector('.page-scroll').scrollTop > 0)
  assert.equal(await scroll(layerList), 0)
  const pageScroll = await scroll(pageList)
  await layerList.hover()
  await page.mouse.wheel(0, 230)
  await page.waitForFunction(() => document.querySelector('.layer-scroll').scrollTop > 0)
  assert.equal(await scroll(pageList), pageScroll)
  assert.deepEqual(await headings(), anchored)
  await snap('independent-scroll')
  await divider.dblclick()
  assert.equal(await splitY(), originalY)
  await page.reload()
  await board.waitFor()
  const before = raw(),
    rev = await revision(),
    cli = get()
  for (const width of [390, 802, 1280, 1440]) {
    await page.setViewportSize({ width, height: 700 })
    await front(trigger)
    await trigger.click()
    await focus(button('문서 이름 변경'))
    await key('ArrowDown')
    await focus(button('새 페이지'))
    await key('ArrowUp')
    await focus(button('문서 이름 변경'))
    await key('Enter')
    const input = page.locator('.dialog input')
    await focus(input)
    await ime(input, 'Escape')
    await focus(input)
    await key('Escape')
    await focus(trigger)
    await key('Space')
    await key('Shift+Tab')
    await focus(page.locator('.menu button').last())
    await key('Tab')
    await focus(page.locator('.menu button').first())
    await key('Delete')
    await key('Escape')
    await focus(trigger)
    await front(title('레이어 패널'))
    await openLayers(width)
    if (width <= 900) {
      assert(await page.locator('main').evaluate((el) => el.inert))
      await front(button('레이어 닫기'))
      await key('Delete')
      await key('Shift+r')
      assert.equal(await page.locator('.rulers').count(), 0)
      await title('레이어 메뉴').click()
      const copy = button('다른 페이지로 복사')
      await copy.click()
      await focus(button('포스터'))
      await key('Escape')
      await focus(copy)
      await key('Escape')
      await focus(title('레이어 메뉴'))
      await key('Enter')
      await button('이름 변경').click()
      await key('Escape')
      await focus(title('레이어 메뉴'))
      await key('Escape')
      await focus(title('레이어 패널'))
      await key('Enter')
      await page.locator('.layer-scroll').hover()
      await page.mouse.wheel(0, 550)
      await page.waitForFunction(() => document.querySelector('.layer-scroll').scrollTop > 0)
      await front(layer(28))
      await layer(28).click()
      if (width === 390) await snap('layers')
      await key('Home')
      await focus(button('레이어 선택 팔레트'))
    } else await button('레이어 선택 팔레트').focus()
    await key('ArrowDown')
    await focus(layer(1))
    await key('Space')
    await key('ArrowDown')
    await focus(layer(2))
    await key('Enter')
    assert.equal(await layer(2).getAttribute('aria-pressed'), 'true')
    await canvas()
    if (width > 650) {
      assert.equal(await title('속성 패널').count(), 0)
      assert(await page.locator('.right').isVisible())
      await key('Control+k')
      await page.getByRole('combobox', { name: '명령 검색' }).fill('속성 패널 열기')
      await key('Enter')
    } else {
      await front(title('속성 패널'))
      await title('속성 패널').click()
    }
    await page.waitForFunction(() => !!document.activeElement.closest('.right'))
    await key('Tab')
    await focus(button('코드'))
    await key('Shift+Tab')
    await focus(button('디자인'))
    if (width === 390) {
      await key('Shift+Tab')
      await focus(button('속성 닫기'))
      await key('Shift+Tab')
      assert(await page.evaluate(() => !!document.activeElement.closest('.drawer')))
      await key('Tab')
      await focus(button('속성 닫기'))
      await front(button('속성 닫기'))
      await page.locator('.right').hover()
      await page.mouse.wheel(0, 400)
      await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
      await snap('properties')
      await key('Escape')
      await focus(title('속성 패널'))
      await key('Space')
    }
    await canvas()
    await ime(board, 'R', { code: 'KeyR', shiftKey: true })
    await ime(board, 'k', { code: 'KeyK', ctrlKey: true })
    assert.equal(await page.locator('.rulers,.dialog').count(), 0)
    await key('Shift+1')
    const fit = await transform()
    await key('Shift+2')
    const zoomed = await transform()
    assert.notEqual(zoomed, fit)
    const a = await board.boundingBox(),
      b = await page.locator('g[data-layer="card1"]').boundingBox()
    assert(Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 1)
    assert(Math.abs(a.y + a.height / 2 - 18 - b.y - b.height / 2) < 1)
    await key('Shift+1')
    await key('Control+k')
    const search = page.getByRole('combobox', { name: '명령 검색' })
    await focus(search)
    await search.fill('없는명령')
    await key('Enter')
    await page.getByText('일치하는 명령이 없습니다.').waitFor()
    if (width === 390) {
      await search.fill('')
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.imeSetComposition', { text: '선택', selectionStart: 2, selectionEnd: 2 })
      await key('Enter')
      await focus(search)
      await cdp.send('Input.insertText', { text: '선택' })
      await cdp.detach()
      assert.equal(await search.inputValue(), '선택')
    } else await search.fill('선택')
    await ime(search, 'Enter')
    await ime(search, 'Escape')
    await focus(search)
    await key('ArrowDown')
    assert.equal(await search.getAttribute('aria-activedescendant'), 'option-1')
    await key('ArrowUp')
    if (width === 390) await snap('search')
    await key('Enter')
    await focus(board)
    assert.equal(await transform(), zoomed)
    console.log(width, zoomed)
  }
  await layer(3).click({ modifiers: ['Shift'] })
  await canvas()
  await key('Shift+2')
  assert.equal(await page.locator('.layers .row.selected').count(), 2)
  await snap('zoom')
  const prior = await transform()
  await board.hover()
  await page.mouse.wheel(48, 32)
  await page.waitForFunction((t) => document.querySelector('.sheet').style.transform !== t, prior)
  const moved = await transform()
  const selected = await page.locator('.layers .row.selected span').first().textContent()
  await sheet('포스터').click()
  await currentSheet('포스터')
  await title('확대').click()
  const second = await transform()
  await sheet('색상표').click()
  await currentSheet('색상표')
  assert.equal(await transform(), moved)
  assert.equal(await page.locator('.layers .row.selected span').textContent(), selected)
  await sheet('포스터').focus()
  await key('Enter')
  await currentSheet('포스터')
  assert.equal(await transform(), second)
  await sheet('색상표').click()
  await currentSheet('색상표')
  await page.reload()
  await board.waitFor()
  assert.equal(await transform(), moved)
  assert.equal(await page.locator('.layers .row.selected span').textContent(), selected)
  await page.setViewportSize({ width: 390, height: 650 })
  await title('레이어 패널').click()
  await page.setViewportSize({ width: 1280, height: 700 })
  await page.locator('.drawer').waitFor({ state: 'detached' })
  await focus(layer(2))
  await canvas()
  await title('레이어 검색').click()
  await page.getByPlaceholder('레이어 검색').fill('색상')
  await canvas()
  await title('명령 검색').click()
  await key('Escape')
  await focus(title('명령 검색'))
  await key('Shift+1')
  const hiddenTarget = await page.locator('g[data-layer="card24"]').boundingBox()
  await trigger.click()
  await page.mouse.click(hiddenTarget.x + 20, hiddenTarget.y + 20)
  await focus(trigger)
  assert.equal(await layer(2).getAttribute('aria-pressed'), 'true')
  await page.setViewportSize({ width: 390, height: 700 })
  await title('속성 패널').click()
  assert.equal(puts, 0)
  assert.equal(raw(), before)
  assert.deepEqual(get(), cli)
  assert.equal(await revision(), rev)
  const field = page.getByLabel('너비', { exact: true })
  await field.fill('124')
  const save = async (action) => {
    const [r] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(r.status(), 200)
  }
  await save(() => field.press('Enter'))
  assert.equal(puts, 1)
  assert.equal(get().pages[0].children[0].children[1].w, 124)
  await canvas()
  await save(() => key('Control+z'))
  assert.deepEqual(get(), cli)
  assert.deepEqual(errors, [])
  console.log(
    'F08 · menus, keyboard, IME, drawer scroll, search, zoom, page restore, 0 navigation PUT, edit and undo passed',
    moved,
    second,
  )
} catch (e) {
  if (page) {
    console.log('focus', await page.evaluate(() => document.activeElement.outerHTML.slice(0, 260)))
    await page.screenshot({ path: join(dir, 'failure.png') })
  }
  throw e
} finally {
  await browser?.close()
  server.kill()
}
