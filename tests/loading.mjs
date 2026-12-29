import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-loading-'))
const file = join(dir, 'work.json')
const pages = ['표지', '본문', '부록'].map((name, i) => ({
  id: 'p' + i,
  name,
  children: [make('rect', { id: 'box' + i, name })],
}))
write({ version: 1, name: '견본', pages }, null, file)
const original = readFileSync(file)
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4473',
}
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(8000)
  const origin = 'http://127.0.0.1:' + env.PORT
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png') })
  const hold = async (path) => {
    const { promise, resolve } = Promise.withResolvers()
    await page.route(
      '**/api/' + path + '*',
      async (route) => {
        await promise
        await route.continue()
      },
      { times: 1 },
    )
    return resolve
  }
  const start = await hold('document')
  const catalog = await hold('projects/catalog')
  await page.goto(origin + '/?start')
  await page.getByText('Forma 시작 중…').waitFor()
  await snap('launch')
  start()
  await page.locator('.pending-files').waitFor()
  const empty = page.getByText('이곳에 파일이 없습니다.')
  assert.equal(await empty.count(), 0)
  await snap('catalog')
  catalog()
  await page.locator('.pending-files').waitFor({ state: 'detached' })
  await page.locator('[data-project=workspace]').first().waitFor()
  await page.keyboard.press('Escape')
  const tabs = JSON.stringify([
    { id: 'forma', name: '디자인' },
    { id: 'workspace', name: '견본' },
  ])
  await page.evaluate((value) => sessionStorage.setItem('forma.openDocuments', value), tabs)
  const open = await hold('document')
  const font = Promise.withResolvers()
  await page.route('**/pretendard.woff2', async (route) => {
    await font.promise
    await route.continue()
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.locator('.editor-opening .opening-fields').waitFor()
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  assert.deepEqual(await page.locator('.document-tab span').allTextContents(), ['디자인', '견본'])
  assert.equal(await page.locator('.documents [aria-current]').innerText(), '견본')
  assert.equal(await page.evaluate(() => sessionStorage.getItem('forma.openDocuments')), tabs)
  // Playwright screenshots normally wait for fonts, hiding blank text during navigation.
  const cdp = await page.context().newCDPSession(page)
  const labels = page.locator('.document-tab em')
  const boxes = () =>
    labels.evaluateAll((els) =>
      els.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x, y, width, height }
      }),
    )
  const before = await boxes()
  const { data } = await cdp.send('Page.captureScreenshot', {
    clip: { x: 0, y: 0, width: 420, height: 34, scale: 1 },
  })
  font.resolve()
  writeFileSync(join(dir, 'tabs-pending.png'), Buffer.from(data, 'base64'))
  const ink = await page.evaluate(
    async ({ data, before }) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return before.map(
        ({ x, y, width, height }) =>
          ctx.getImageData(x, y, width, height).data.filter((v, i) => i % 4 === 0 && v < 160).length,
      )
    },
    { data, before },
  )
  console.log(ink, before)
  assert(
    ink.every((count) => count > 10),
    'tab ink pixels: ' + ink,
  )
  await snap('editor')
  assert.deepEqual(await boxes(), before)
  open()
  const row = (name) => page.getByRole('button', { name: '페이지 열기 ' + name })
  const current = (name) =>
    page.locator('[aria-current="page"][aria-label="페이지 열기 ' + name + '"]').waitFor()
  await current('표지')
  await row('본문').press('Enter')
  await current('본문')
  const status = page.locator('.page-pending')
  assert(await status.isHidden())
  // Hold the next paint to exercise a slow switch without relying on machine speed.
  await page.evaluate(() => {
    const next = window.requestAnimationFrame
    const queue = []
    window.requestAnimationFrame = (fn) => queue.push(fn)
    window.resumeFrames = () => {
      window.requestAnimationFrame = next
      queue.forEach((fn) => next(fn))
    }
  })
  await row('부록').evaluate((el) => el.click())
  assert.equal(await status.evaluate((el) => el.getAnimations()[0].effect.getTiming().delay), 150)
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('.page-pending')).opacity === '1',
    null,
    { polling: 25 },
  )
  await snap('switch')
  await page.evaluate(() => window.resumeFrames())
  await current('부록')
  assert(await status.isHidden())
  await row('표지').click()
  await current('표지')
  await page.evaluate(() => {
    const rows = document.querySelectorAll('[aria-label^="페이지 열기 "]')
    rows[1].click()
    rows[2].click()
  })
  await current('부록')
  await row('본문').dblclick()
  await page.locator('.dialog input').first().waitFor()
  await current('본문')
  await page.keyboard.press('Escape')
  for (const failed of [false, true]) {
    await page.route(
      '**/api/projects/catalog*',
      (route) =>
        route.fulfill(
          failed
            ? { status: 500, json: { error: '목록 확인 실패' } }
            : { json: { files: [], folders: [] } },
        ),
      { times: 1 },
    )
    await page.goto(origin + '/?start')
    if (failed) {
      await page.locator('.projects [role=alert]').waitFor()
      assert.equal(await empty.count(), 0)
    } else await empty.waitFor()
    assert.equal(await page.locator('.pending-files').count(), 0)
  }
  assert.deepEqual(readFileSync(file), original)
  console.log('Launch, catalog, editor, reduced motion, keyboard and delayed switch passed')
} finally {
  await browser?.close()
  server.kill()
}
