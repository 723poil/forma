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
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    }),
  )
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
  const options = page.locator('.dialog.export')
  const scope = options.locator('.export-target strong')
  assert.equal(await scope.innerText(), '선택 항목')
  await options.screenshot({ path: join(dir, 'export-options.png') })
  await page.getByLabel('파일 형식').selectOption('JSON')
  assert.equal(await scope.innerText(), '문서 전체')
  assert.match(await options.locator('.export-target').innerText(), /페이지 1개/)
  await options.screenshot({ path: join(dir, 'export-document.png') })
  await page.getByLabel('파일 형식').selectOption('PNG')
  await page.setViewportSize({ width: 320, height: 390 })
  const figmaButton = button('Figma로 내보내기')
  await figmaButton.scrollIntoViewIfNeeded()
  assert(await options.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollTop > 0))
  await page.screenshot({ path: join(dir, 'export-narrow.png') })
  await figmaButton.click()
  await page.setViewportSize({ width: 1440, height: 900 })
  const help = button('Figma 플러그인 등록')
  const dialog = page.locator('.dialog.figma')
  await dialog.screenshot({ path: join(dir, 'figma-export.png') })
  assert.equal(await help.count(), 0)
  const figPending = page.waitForEvent('download')
  await button('Figma 파일 저장 (.fig)').click()
  const fig = await figPending
  assert.match(fig.suggestedFilename(), /\.fig$/)
  const figPath = join(dir, 'export.fig')
  await fig.saveAs(figPath)
  assert(unzipSync(readFileSync(figPath))['canvas.fig'])
  await button('플러그인용 JSON').click()
  assert.equal(await help.getAttribute('aria-expanded'), 'false')
  assert.match(await dialog.innerText(), /전체 문서/)
  await page.setViewportSize({ width: 360, height: 350 })
  await help.press('Enter')
  await page.getByText(/manifest.json/).waitFor()
  const zip = button('플러그인 ZIP 받기')
  await zip.scrollIntoViewIfNeeded()
  assert(await dialog.evaluate((el) => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth))
  assert(
    await zip.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }),
  )
  await page.screenshot({ path: join(dir, 'figma-small.png') })
  await page.keyboard.press('Escape')
  assert.equal(await help.getAttribute('aria-expanded'), 'false')
  assert(await dialog.isVisible())
  await page.setViewportSize({ width: 1440, height: 900 })
  await help.click()
  const archive = page.waitForEvent('download')
  await button('플러그인 ZIP 받기').click()
  const files = unzipSync(readFileSync(await (await archive).path()))
  for (const name of ['manifest.json', 'main.js', 'ui.html'])
    assert.deepEqual(Buffer.from(files[name]), readFileSync('dist/figma/' + name))
  await dialog.getByRole('radio', { name: '전체 문서' }).check()
  const design = page.waitForEvent('download')
  await button('플러그인용 JSON 저장').press('Enter')
  const output = await design
  for (const value of ['선택 항목', '현재 페이지']) {
    await dialog.getByRole('radio', { name: value }).check()
    const pending = page.waitForEvent('download')
    await button('플러그인용 JSON 저장').click()
    const subset = JSON.parse(readFileSync(await (await pending).path(), 'utf8'))
    assert.equal(subset.pages.length, 1)
    if (value === '선택 항목')
      assert.deepEqual(
        subset.pages[0].children.map((l) => l.name),
        ['Desktop — 1'],
      )
    else assert.deepEqual(subset.pages[0], cli('get').pages[0])
  }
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
  await page.keyboard.press('Escape')
  await page.locator('.board').click({ position: { x: 10, y: 10 } })
  await button('내보내기').click()
  assert.equal(await scope.innerText(), '현재 페이지')
  await page.getByLabel('파일 형식').selectOption('SVG')
  assert.equal(await scope.innerText(), '현재 페이지')
  const pageDownload = page.waitForEvent('download')
  await button('SVG 내보내기').click()
  assert.equal((await pageDownload).suggestedFilename(), cli('get').pages[0].name + '.svg')
  await page.getByText('Desktop — 1', { exact: true }).first().click()
  await button('내보내기').click()
  await page.getByLabel('파일 형식').selectOption('PNG')
  await page.keyboard.press('Escape')
  const original = cli('get')
  const trigger = page.locator('.project .trigger')
  await trigger.click()
  await button('Figma에서 가져오기').hover()
  await page.locator('.document-menu').screenshot({ path: join(dir, 'document-menu.png') })
  await button('Figma에서 가져오기').click()
  await dialog.screenshot({ path: join(dir, 'figma-import.png') })
  const figInput = page.getByLabel('Figma 또는 JSON 파일')
  await figInput.setInputFiles({
    name: 'broken.fig',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await dialog.getByRole('alert').waitFor()
  await figInput.setInputFiles(process.env.FORMA_FIG_TEST || figPath)
  await dialog.getByLabel('검사 통과').waitFor()
  await dialog.getByRole('button', { name: '현재 페이지', exact: true }).click()
  await dialog.getByRole('button', { name: /개 추가$/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await save()
  const importedFig = cli('get')
  assert(importedFig.pages[0].children.length > original.pages[0].children.length)
  if (process.env.FORMA_FIG_TEST) assert.match(JSON.stringify(importedFig), /"text":"Done"/)
  await page.screenshot({ path: join(dir, 'fig-return.png') })
  await page.keyboard.press('Control+z')
  await save()
  assert.deepEqual(cli('get'), original)
  await trigger.click()
  await button('Figma에서 가져오기').click()
  await button('플러그인용 JSON').click()
  await help.click()
  await zip.waitFor()
  await page.keyboard.press('Escape')
  const pick = async (file) => {
    await button('플러그인용 JSON').click()
    const picker = page.waitForEvent('filechooser')
    await button('JSON 파일 선택').click()
    await (await picker).setFiles(file)
  }
  await pick({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await dialog.getByRole('alert').waitFor()
  await page.keyboard.press('Escape')
  assert.deepEqual(cli('get'), original)
  await trigger.click()
  await button('Figma에서 가져오기').click()
  await pick({
    name: 'sample.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...original, name: '가져온 시안' })),
  })
  for (const value of ['current', 'pages']) {
    await dialog.getByLabel('검사 통과').waitFor()
    await dialog
      .getByRole('button', { name: value === 'current' ? '현재 페이지' : '새 페이지', exact: true })
      .click()
    await dialog.screenshot({ path: join(dir, value + '.png') })
    await dialog.getByRole('button', { name: /개 추가$/ }).click()
    await dialog.waitFor({ state: 'hidden' })
    await save()
    const actual = cli('get')
    if (value === 'current')
      assert.equal(actual.pages[0].children.length, original.pages[0].children.length * 2)
    else assert.equal(actual.pages.length, original.pages.length * 2)
    await page.keyboard.press('Control+z')
    await save()
    assert.deepEqual(cli('get'), original)
    await trigger.click()
    await button('Figma에서 가져오기').click()
    await pick({
      name: 'sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...original, name: '가져온 시안' })),
    })
  }
  await dialog.getByLabel('검사 통과').waitFor()
  assert.equal(await button('현재 파일 복구').count(), 0)
  await dialog.getByRole('button', { name: '새 문서', exact: true }).click()
  await page.locator('.figma').getByRole('button', { name: '새 문서 만들기' }).click()
  await page.waitForURL(/copy=/)
  await trigger.filter({ hasText: '가져온 시안' }).waitFor()
  assert.deepEqual(cli('get'), original)
  await page.goto('http://127.0.0.1:4397/')
  await page.locator('.selection').waitFor()
  await getTitle('페이지 추가').click()
  await page.locator('.preset').filter({ hasText: '390' }).first().click()
  await save()
  const data = cli('get')
  assert.equal(data.pages.length, 2)
  await button('내보내기').click()
  assert(
    await options.locator('.export-links button').evaluateAll(
      (buttons) =>
        buttons.length === 2 &&
        buttons.every((button) => {
          const r = button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }),
    ),
  )
  await button('Figma로 내보내기').click()
  assert.match(await dialog.innerText(), /페이지 2개/)
  await dialog.getByRole('radio', { name: '전체 문서' }).check()
  await button('플러그인용 JSON').click()
  const allPages = page.waitForEvent('download')
  await button('플러그인용 JSON 저장').click()
  assert.deepEqual(JSON.parse(readFileSync(await (await allPages).path(), 'utf8')), data)
  await button('다른 형식 선택').click()
  await page.getByLabel('파일 형식').selectOption('JSON')
  assert.match(await options.locator('.export-target').innerText(), /페이지 2개/)
  await options.screenshot({ path: join(dir, 'export-all-pages.png') })
  const backup = page.waitForEvent('download')
  await button('JSON 내보내기').click()
  assert.deepEqual(JSON.parse(readFileSync(await (await backup).path(), 'utf8')), data)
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
