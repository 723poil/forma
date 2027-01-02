import { chromium } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { apply } from '../src/ops.ts'
import { readExisting, write } from '../store.ts'
import { readFig, writeFig } from '../src/figFile.ts'
import { connections } from '../src/prototype.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-delivery-'))
const env = {
  ...process.env,
  PORT: '4491',
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
const ops = (name) => JSON.parse(readFileSync('examples/' + name + '.json'))
const doc = apply({ name: '화면 이동', version: 1, pages: [] }, [
  ...ops('prototype'),
  ...ops('auto-layout'),
]).doc
write(doc, null, env.FORMA_FILE)
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((ok, fail) => {
    server.stdout.once('data', ok)
    server.once('exit', () => fail(Error('server exit')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const key = (k) => page.keyboard.press(k)
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const save = async (fn) => {
    const [r] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'PUT'), fn()])
    assert.equal(r.status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor({ state: 'attached' })
  }
  const hit = (id) => page.locator('[data-link="' + id + '"]')
  const scene = (id) => page.locator('.flow-active[data-frame="' + id + '"]')
  const row = (name) => page.locator('.layers').getByText(name, { exact: true }).first()
  await page.goto('http://127.0.0.1:' + env.PORT)
  await button('연결').click()
  assert.equal(await field('시작 화면').inputValue(), 'welcome')
  await page.locator('.caption[data-layer="welcome"]').click()
  await save(() => field('시작 화면').selectOption('feed'))
  await save(() => field('시작 화면').selectOption('welcome'))
  await page.locator('.layers').getByText('로그인', { exact: true }).nth(1).click()
  assert.equal(await field('클릭 동작').inputValue(), 'navigate')
  await save(() => field('클릭 동작').selectOption('back'))
  await save(() => field('클릭 동작').selectOption('navigate'))
  if ((await field('목적지').inputValue()) !== 'feed')
    await save(() => field('목적지').selectOption('feed'))
  await save(() => field('화면 전환').selectOption('fade'))
  const duration = field('전환 시간(ms)')
  await duration.fill('180')
  await save(() => duration.press('Enter'))
  assert.equal(cli('links').links.find((l) => l.source === 'enter').duration, 180)
  await snap('connections')
  const before = raw()
  const view = () => page.getByTitle('100%로 보기').innerText()
  const scale = await view()
  await page.getByTitle('미리보기', { exact: true }).click()
  await snap('login')
  await hit('enter').click()
  await scene('feed').waitFor()
  await hit('return').click()
  await scene('welcome').waitFor()
  await hit('enter').focus()
  await key('Enter')
  await hit('return').focus()
  await key('Space')
  await scene('welcome').waitFor()
  await hit('enter').click()
  const list = scene('feed').locator('.flow-scroll')
  await list.hover()
  await page.mouse.wheel(0, 300)
  await page.waitForFunction(() => document.querySelector('.flow-active .flow-scroll').scrollTop === 300)
  await hit('details').click()
  await scene('detail').waitFor()
  await hit('more').click()
  await scene('comments').waitFor()
  await key('Tab')
  assert(await scene('comments').evaluate((el) => el.contains(document.activeElement)))
  assert(
    await scene('comments').evaluate((el) =>
      Array.from(el.parentElement.children).every((node) => node === el || node.inert),
    ),
  )
  await snap('overlays')
  await key('Escape')
  assert(await hit('more').evaluate((el) => document.activeElement === el))
  await key('Escape')
  assert(await hit('details').evaluate((el) => document.activeElement === el))
  assert.equal(await list.evaluate((el) => el.scrollTop), 300)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await hit('details').click()
  assert.equal(
    await scene('detail')
      .locator('.flow-window')
      .evaluate((el) => getComputedStyle(el).animationName),
    'none',
  )
  await scene('detail').click({ position: { x: 5, y: 5 } })
  await scene('feed').waitFor()
  await key('Escape')
  assert.equal(await view(), scale)
  assert.equal(raw(), before)
  assert.deepEqual(errors, [])
  assert.equal(await field('클릭 동작').inputValue(), 'navigate')
  await page.setViewportSize({ width: 390, height: 760 })
  await page.getByTitle('미리보기', { exact: true }).click()
  await hit('enter').click()
  await hit('details').click()
  await hit('more').click()
  const close = hit('done')
  assert(
    await close.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el
    }),
  )
  await snap('mobile')
  await close.click()
  await scene('detail').waitFor()
  await key('Escape')
  await key('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })
  assert.equal(raw(), before)
  console.log('F25 F26 passed')
  await page.locator('.pages').getByText('오토 레이아웃 예제').click()
  await page.locator('[aria-current="page"][aria-label="페이지 열기 오토 레이아웃 예제"]').waitFor()
  const action = row('Action')
  if (!(await action.count()))
    await page
      .locator('.layers .row')
      .filter({ hasText: 'Pricing card' })
      .getByTitle('하위 레이어')
      .click()
  await action.click()
  await button('검사').click()
  const spec = page.locator('.dev-spec')
  await spec.getByText('356 × 54 px').waitFor()
  const check = async () => {
    const { revision, ...expected } = cli('inspect', 'plan-action')
    assert.deepEqual(JSON.parse(await spec.locator('pre').textContent()), expected)
    return expected
  }
  const original = await check()
  assert.deepEqual(original.layers[0].local, { x: 32, y: 303, w: 356, h: 54 })
  await snap('inspect')
  await page.getByTitle('확대', { exact: true }).click()
  assert.deepEqual(await check(), original)
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    }),
  )
  await button('명세 복사').click()
  assert.deepEqual(JSON.parse(await page.evaluate(() => window.copied)), original)
  await button('코드').click()
  assert.equal(JSON.parse(await page.locator('.right pre').innerText()).id, 'plan-action')
  assert.equal(raw(), before)
  await button('디자인').click()
  await row('Pricing card').click()
  await field('너비').fill('480')
  await save(() => field('너비').press('Enter'))
  await action.click()
  await button('검사').click()
  const resized = await check()
  assert.equal(resized.layers[0].local.w, 416)
  assert.equal(resized.layers[0].layout.widthMode, 'fill')
  assert.deepEqual(errors, [])
  console.log('F27 passed')
  await page.locator('.pages').getByText('화면 연결 예제').click()
  await page.locator('[aria-current="page"][aria-label="페이지 열기 화면 연결 예제"]').waitFor()
  await button('연결').click()
  await row('홈').click()
  await save(() => key('Backspace'))
  await page.locator('.connections').getByText('연결 끊김 enter → feed').waitFor()
  assert(cli('links').links.find((l) => l.source === 'enter').broken)
  await save(() => key('Control+z'))
  assert(!cli('links').links.find((l) => l.source === 'enter').broken)
  assert.deepEqual(errors, [])
  console.log('broken links and undo passed')

  const source = apply({ name: '재생', version: 1, pages: [] }, ops('prototype')).doc
  const reopened = await readFig((await writeFig(source)).slice().buffer, 'Flow.fig')
  const { links, start } = connections(reopened)
  assert.deepEqual(
    links.map((l) => l.action),
    ['navigate', 'back', 'overlay', 'overlay', 'close'],
  )
  const [login, back, details, more, done] = links
  await page.goto('about:blank')
  write(reopened, readExisting(env.FORMA_FILE).revision, env.FORMA_FILE)
  const saved = raw()
  await page.goto('http://127.0.0.1:' + env.PORT)
  await page.getByTitle('미리보기', { exact: true }).click()
  await scene(start).waitFor()
  await hit(login.source).click()
  await scene(login.target).waitFor()
  await hit(back.source).click()
  await scene(start).waitFor()
  await hit(login.source).click()
  await hit(details.source).click()
  await hit(more.source).click()
  await scene(more.target).waitFor()
  await hit(done.source).click()
  await scene(more.target).waitFor({ state: 'hidden' })
  await scene(details.target).waitFor()
  await key('Escape')
  await scene(login.target).waitFor()
  assert.equal(raw(), saved)
  assert.deepEqual(errors, [])
  console.log('F43 FIG playback passed')
} finally {
  await browser?.close()
  server.kill()
}
