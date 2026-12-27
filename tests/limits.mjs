import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'forma-limits-'))
console.log(dir)
const env = { ...process.env, PORT: '4400', FORMA_FILE: join(dir, 'limits.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
cli('apply', 'examples/size-limits.json')
cli('set', 'back-btn', '--max-w', 'none')
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const geom = (id) =>
    layer(id).evaluate((g) => {
      const { e: x, f: y } = g.transform.baseVal[0].matrix
      const r = g.querySelector(':scope > rect')
      return [x, y, r.width.baseVal.value, r.height.baseVal.value]
    })
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const pageLink = page.getByText('크기 제한 예제', { exact: true })
  const select = (name) => page.locator('.row').getByText(name, { exact: true }).click()
  const limits = button('크기 제한')
  const openLimits = async () => {
    if ((await limits.getAttribute('aria-expanded')) === 'false') await limits.click()
  }
  const front = async (el) => {
    await el.hover()
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      }),
    )
  }
  const save = async (action) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  }
  const fill = async (name, value, key = 'Enter') => {
    await field(name).click()
    await field(name).fill(String(value))
    await field(name).press(key)
  }
  const edit = (name, value) => save(() => fill(name, value))
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png') })
  const checkPair = async (a, b) => {
    assert.deepEqual(await geom('back-btn'), [20, 20, a, 44])
    assert.deepEqual(await geom('next-btn'), [32 + a, 20, b, 44])
    assert.deepEqual(
      cli('get', 'actions').children.map((c) => c.w),
      [a, b],
    )
  }
  await page.goto('http://127.0.0.1:4400/')
  await pageLink.click()
  await checkPair(154, 154)
  await select('이전 버튼')
  await front(limits)
  await openLimits()
  for (const name of ['최소 너비', '최대 너비', '최소 높이', '최대 높이']) await front(field(name))
  await edit('최대 너비', 100)
  await checkPair(100, 208)
  await snap('capped')
  await edit('최대 너비', '')
  await checkPair(154, 154)
  await save(() => page.keyboard.press('Control+z'))
  await checkPair(100, 208)
  await save(() => page.keyboard.press('Control+Shift+z'))
  await checkPair(154, 154)
  await edit('최대 너비', 100)
  await page.reload()
  await pageLink.click()
  await checkPair(100, 208)
  await select('이전 버튼')
  assert.equal(await field('최대 너비').inputValue(), '100')
  const before = cli('list').revision
  await fill('최대 너비', 75, 'Escape')
  assert.equal(await field('최대 너비').inputValue(), '100')
  await fill('최소 너비', 120)
  await page.locator('.toast').filter({ hasText: '최소 너비' }).waitFor()
  assert.equal(await field('최소 너비').inputValue(), '')
  await checkPair(100, 208)
  assert.equal(cli('list').revision, before)
  await edit('최대 너비', '')
  await edit('최소 너비', 180)
  await select('계속 버튼')
  await openLimits()
  await edit('최소 너비', 160)
  await checkPair(180, 160)
  await page.getByText('부모 영역 넘침, 가로 32px').waitFor()
  assert.deepEqual(cli('list').pages[1].layers[0].overflow, { x: 32, y: 0 })
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await snap('overflow')
  await select('버튼 두 개')
  await page.getByText('내용 넘침, 가로 32px', { exact: true }).waitFor()
  await save(() => page.getByTitle('줄 바꿈', { exact: true }).click())
  assert.deepEqual(await geom('next-btn'), [20, 76, 320, 44])
  assert.equal(await page.locator('.layout-overflow').count(), 0)
  await save(() => page.keyboard.press('Control+z'))
  cli('set', 'next-btn', '--min-w', 'none')
  cli('set', 'back-btn', '--min-w', 'none', '--max-w', '100')
  await page.waitForFunction(
    () => document.querySelector('[data-layer="next-btn"] > rect')?.getAttribute('width') === '208',
  )
  await checkPair(100, 208)
  console.log('limits, clear, undo, redo, invalid edit, overflow, wrap and external updates passed')

  const original = '이용약관을 확인하고 동의합니다'
  const checkText = async (w, lines, h = lines.length * 24) => {
    assert.deepEqual(await geom('terms'), [340 - w, 20, w, h])
    assert.deepEqual(await layer('terms').locator('tspan').allTextContents(), lines)
    assert.equal((await geom('agreement'))[3], h + 40)
    assert.equal((await geom('accept-btn'))[1], h + 52)
    assert.equal((await geom('consent'))[3], h + 100)
    const card = cli('get', 'consent')
    const text = card.children[0].children[1]
    assert.deepEqual(
      [text.text, text.w, text.h, card.children[1].y, card.h],
      [original, w, h, h + 52, h + 100],
    )
    console.log('F01', w, lines, h, card.children[1].y, card.h)
  }
  await checkText(208, [original])
  await layer('category').click()
  await edit('최대 너비', '')
  await checkText(154, ['이용약관을 확인하고', '동의합니다'])
  await edit('최소 너비', 220)
  const words = original.split(' ')
  await checkText(88, words)
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.evaluate(() => document.fonts.ready)
  await snap('reflow')
  await layer('terms').click()
  await openLimits()
  await edit('최대 높이', 24)
  await checkText(88, words, 24)
  await page.locator('.text-clip').filter({ hasText: '최대 높이' }).waitFor()
  assert.equal(cli('list').pages[1].layers.find((l) => l.id === 'terms').textClipped, true)
  await edit('최대 높이', '')
  await edit('최소 높이', 96)
  await checkText(88, words, 96)
  await edit('최소 높이', '')
  await checkText(88, words)
  assert.equal(await page.locator('.text-clip').count(), 0)
  await page.setViewportSize({ width: 802, height: 720 })
  const right = page.locator('aside.right')
  await right.hover()
  await page.mouse.wheel(0, 180)
  await page.waitForFunction(() => document.querySelector('aside.right').scrollTop > 0)
  await front(field('최대 높이'))
  assert.equal(await right.evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await page.setViewportSize({ width: 1280, height: 800 })
  await select('약관 동의')
  await page.getByTitle('미리보기', { exact: true }).click()
  assert.deepEqual(await page.locator('.dialog.preview tspan').allTextContents(), [
    '필수 약관',
    ...words,
    '동의하고 가입하기',
  ])
  await page.keyboard.press('Escape')
  const download = async (format) => {
    await button('내보내기').click()
    await page.locator('.dialog select').first().selectOption(format)
    const pending = page.waitForEvent('download')
    await button(format + ' 내보내기').click()
    const file = join(dir, 'browser.' + format.toLowerCase())
    await (await pending).saveAs(file)
    return file
  }
  const png = await download('PNG')
  const stats = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const ink = (y, h) => ctx.getImageData(252, y, 88, h).data.some((v, i) => i % 4 === 0 && v < 220)
    return [img.width, img.height, ink(20, 24), ink(44, 24), ink(68, 24), ink(92, 32), ink(124, 48)]
  }, readFileSync(png).toString('base64'))
  assert.deepEqual(stats, [360, 172, true, true, true, false, true])
  const svg = await download('SVG')
  const file = join(dir, 'cli.svg')
  cli('export', file, '--id', 'consent')
  for (const path of [svg, file]) {
    const source = readFileSync(path, 'utf8')
    assert.match(source, /width="360" height="172"/)
    assert.match(source, /translate\(252 20\)/)
    assert.match(source, /translate\(0 124\)/)
    const lines = [...source.matchAll(/<tspan x="0" y="([^"]+)"[^>]*>([^<]+)<\/tspan>/g)]
    assert.deepEqual(
      lines.slice(1).map((m) => [m[2], Number(m[1])]),
      words.map((w, i) => [w, 13.12 + i * 24]),
    )
  }
  await openLimits()
  await edit('최소 너비', 310)
  const west = page.locator('.handle.w')
  const r = await west.boundingBox()
  await page.mouse.move(r.x + 4, r.y + 4)
  await page.mouse.down()
  await page.mouse.move(r.x + 100, r.y + 4, { steps: 5 })
  assert.deepEqual((await geom('consent')).slice(0, 3), [50, 200, 310])
  assert.equal(cli('get', 'consent').w, 360)
  await save(() => page.mouse.up())
  assert.equal(cli('get', 'consent').x, 50)
  assert.deepEqual(errors, [])
  console.log('F02 + F01 preview, SVG, PNG, narrow inspector and constrained drag passed')
} finally {
  await browser?.close()
  server.kill()
}
