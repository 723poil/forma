import { chromium } from 'playwright-core'
import { unzipSync } from 'fflate'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'forma-'))
console.log(dir)
const env = { ...process.env, PORT: '4397', FORMA_FILE: join(dir, 'test.json') }
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) assert.equal(new URL(r.url()).hostname, '127.0.0.1')
  })
  await page.goto('http://127.0.0.1:4397/')
  await page.locator('.selection').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(dir, 'editor.png') })
  const getTitle = (t) => page.getByTitle(t, { exact: true }).first()
  const layer = (id) => page.locator('[data-layer="' + id + '"]').first()
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const save = async () => {
    await page
      .locator('.saved')
      .getByText('로컬 저장됨')
      .or(page.locator('.saved').filter({ hasText: '로컬 저장됨' }))
      .first()
      .waitFor()
  }
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 5 })
    await page.mouse.up()
  }
  await layer('title').dblclick()
  await page.locator('textarea').fill('새로운 제목')
  await button('적용').click()
  await save()
  assert.equal(cli('get', 'title').text, '새로운 제목')
  await page.keyboard.press('Control+z')
  await save()
  assert.equal(cli('get', 'title').text, 'Shape the\nunseen.')
  cli('set', 'title', '--text', 'CLI update')
  await layer('title').getByText('CLI update').waitFor()
  await page.getByText('Desktop — 1', { exact: true }).first().click()
  await button('내보내기').click()
  await button('Figma').click()
  const help = button('Figma 플러그인 도움말')
  assert.equal(await help.getAttribute('aria-expanded'), 'false')
  await page.setViewportSize({ width: 360, height: 350 })
  const dialog = page.locator('.dialog.figma')
  const geometry = () =>
    dialog.evaluate((el) => [
      el.scrollHeight,
      el.scrollTop,
      el.getBoundingClientRect().toJSON(),
      ...Array.from(el.querySelectorAll('button'), (b) => b.getBoundingClientRect().toJSON()),
    ])
  await help.focus()
  const iconOnly = async () => {
    assert(
      await help.evaluate((el) => {
        const style = getComputedStyle(el)
        return (
          style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
          style.outlineStyle === 'none' &&
          getComputedStyle(el.querySelector('circle')).fill === style.color
        )
      }),
    )
  }
  await help.hover()
  await iconOnly()
  await page.mouse.move(1, 1)
  const before = await geometry()
  await help.press('Enter')
  await page.getByText(/manifest.json/).waitFor()
  await iconOnly()
  assert.deepEqual(await geometry(), before)
  const note = dialog.locator('.help-note')
  assert(
    await note.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return (
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= innerWidth &&
        r.bottom <= innerHeight &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      )
    }),
  )
  await page.screenshot({ path: join(dir, 'figma-small.png') })
  await page.keyboard.press('Escape')
  assert.equal(await note.count(), 0)
  assert(await dialog.isVisible())
  await button('전체 문서 도움말').click()
  await dialog.locator('h2').click({ position: { x: 10, y: 10 } })
  assert.equal(await note.count(), 0)
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await button('다른 형식 선택').scrollIntoViewIfNeeded()
  assert(await dialog.evaluate((el) => el.scrollTop > 0))
  await page.setViewportSize({ width: 1440, height: 900 })
  const archive = page.waitForEvent('download')
  await button('플러그인 ZIP 받기').click()
  const files = unzipSync(readFileSync(await (await archive).path()))
  for (const name of ['manifest.json', 'main.js', 'ui.html'])
    assert.deepEqual(Buffer.from(files[name]), readFileSync('dist/figma/' + name))
  const design = page.waitForEvent('download')
  await button('Figma용 JSON 저장').press('Enter')
  const output = await design
  assert.match(output.suggestedFilename(), /\.figma\.json$/)
  assert.deepEqual(JSON.parse(readFileSync(await output.path(), 'utf8')), cli('get'))
  await button('다른 형식 선택').click()
  await page.getByLabel('파일 형식').selectOption('Figma')
  await button('다른 형식 선택').click()
  const download = page.waitForEvent('download')
  await button('PNG 내보내기').click()
  const image = await download
  await image.saveAs(join(dir, 'output.png'))
  assert.equal(image.suggestedFilename(), 'Desktop — 1.png')
  await getTitle('페이지 추가').click()
  await page.locator('.preset').filter({ hasText: '390' }).first().click()
  await save()
  const data = cli('get')
  assert.equal(data.pages.length, 2)
  const frame = data.pages[1].children[0]
  assert.equal(frame.w, 390)
  const box = await layer(frame.id).boundingBox()
  await getTitle('사각형 (R)').click()
  await drag(box.x + 20, box.y + 45, 120, 80)
  await save()
  const rectangle = cli('get', frame.id).children[0]
  assert.equal(rectangle.type, 'rect')
  await drag(box.x + 70, box.y + 70, 10, 12)
  await save()
  const moved = cli('get', rectangle.id)
  assert(moved.x > rectangle.x)
  const handle = await page.locator('.handle.se').boundingBox()
  await drag(handle.x + 4, handle.y + 4, 20, 25)
  await save()
  assert(cli('get', rectangle.id).h > moved.h)
  const width = page.getByLabel('너비', { exact: true })
  await width.fill('233')
  await width.press('Enter')
  await save()
  assert.equal(cli('get', rectangle.id).w, 233)
  await page.reload()
  await page.getByText('페이지 2', { exact: true }).click()
  await layer(rectangle.id).waitFor()
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.getByText('랜딩 페이지', { exact: true }).click()
  await page.screenshot({ path: join(dir, 'small.png') })
  const refused = await page.request.get('http://127.0.0.1:4397/api/document', {
    headers: { Origin: 'https://other.invalid' },
  })
  assert.equal(refused.status(), 403)
  cli('apply', 'examples/login.json')
  await page.getByText('모바일 로그인', { exact: true }).click()
  await layer('welcome').waitFor()
  assert.equal(await width.inputValue(), '390')
  assert.equal(await page.getByLabel('높이', { exact: true }).inputValue(), '844')
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.screenshot({ path: join(dir, 'mobile.png') })
  await layer('welcome').dblclick()
  await page.locator('textarea').fill('편집기에서 작성')
  cli('set', 'welcome', '--text', 'CLI에서 작성')
  const conflict = page.waitForResponse((r) => r.status() === 409)
  await button('적용').click()
  await conflict
  await page.locator('.warning').waitFor()
  assert.equal(cli('get', 'welcome').text, 'CLI에서 작성')
  console.log('UI checks passed, including expected HTTP 409 on concurrent edits')
  assert.equal(errors.length, 0)
} finally {
  await browser?.close()
  server.kill()
}
