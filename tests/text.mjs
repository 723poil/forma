import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-text-'))
console.log(dir)
const env = { ...process.env, PORT: '4399', FORMA_FILE: join(dir, 'terms.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const original = '이용약관을 확인하고 동의합니다'
const label = make('text', {
  id: 'terms',
  name: '약관 설명',
  text: '약관',
  fontSize: 16,
  leading: 1.5,
  widthMode: 'fill',
  heightMode: 'hug',
})
const button = make('rect', {
  id: 'button',
  name: '가입 버튼',
  fill: '#345BFA',
  radius: 8,
  widthMode: 'fill',
  h: 48,
})
const card = make('frame', {
  id: 'card',
  name: '가입 화면',
  layout: 'vertical',
  padding: 24,
  gap: 12,
  heightMode: 'hug',
  children: [label, button],
})
writeFileSync(
  env.FORMA_FILE,
  JSON.stringify({
    version: 1,
    name: '회원 가입',
    pages: [{ id: 'signup', name: '모바일', children: [card] }],
  }),
)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) assert.equal(new URL(r.url()).hostname, '127.0.0.1')
  })
  const field = (name) => page.getByLabel(name, { exact: true })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const select = (name) => page.locator('.row').getByText(name, { exact: true }).click()
  const terms = page.locator('[data-layer="terms"]')
  const wrap = field('텍스트 줄 바꿈')
  const save = async (action) => {
    const saved = page.waitForResponse((r) => r.request().method() === 'PUT')
    await action()
    assert.equal((await saved).status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  }
  const input = async (name, value) =>
    save(async () => {
      await field(name).fill(String(value))
      await field(name).press('Enter')
    })
  const check = (narrow) => {
    const {
      children: [t, b],
      h,
    } = cli('get', 'card')
    assert.equal(t.text, original)
    assert.deepEqual([t.w, t.h, b.y, h], narrow ? [88, 72, 108, 180] : [342, 24, 60, 132])
    console.log(t.w, t.h, b.y, h)
  }
  const lines = (locator) =>
    locator
      .locator('tspan')
      .evaluateAll((nodes) => nodes.map((n) => [n.textContent, Number(n.getAttribute('y'))]))
  const expected = original.split(' ').map((s, i) => [s, [13.12, 37.12, 61.12][i]])
  await page.goto('http://127.0.0.1:4399/')
  await terms.locator(':scope > rect').dblclick()
  const cdp = await page.context().newCDPSession(page)
  const compose = async (text) => {
    await cdp.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    })
    await page.keyboard.press('Enter')
    assert(await page.locator('textarea').isVisible())
    await cdp.send('Input.insertText', { text })
  }
  const before = cli('list').revision
  await compose('취소')
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('textarea').inputValue(), '취소\n')
  await page.keyboard.press('Escape')
  await page.locator('textarea').waitFor({ state: 'hidden' })
  assert.equal(cli('list').revision, before)
  assert.equal(cli('get', 'terms').text, '약관')
  await terms.locator(':scope > rect').dblclick()
  await page.locator('textarea').fill('이용약관을 확인하고 ')
  await compose('동의합니다')
  assert.equal(await page.locator('textarea').inputValue(), original)
  await save(() => click('적용'))
  assert.equal(await wrap.inputValue(), 'manual')
  await page.locator('aside.right').hover()
  await page.mouse.wheel(0, 160)
  await page.waitForFunction(() => document.querySelector('aside.right').scrollTop > 0)
  await wrap.hover()
  assert(
    await wrap.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
    }),
  )
  await wrap.click()
  await page.keyboard.press('Escape')
  await wrap.focus()
  await save(() => wrap.selectOption('word'))
  await page.evaluate(() => document.fonts.ready)
  assert.equal(cli('get', 'terms').textWrap, 'word')
  check(false)
  await select('가입 화면')
  for (const w of [136, 390, 136]) {
    await input('너비', w)
    check(w === 136)
    assert.deepEqual(await lines(terms), w === 136 ? expected : [[original, 13.12]])
  }
  await page.reload()
  await terms.waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(await lines(terms), expected)
  const measurements = await page.evaluate((text) => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.font = '500 16px Inter, Pretendard'
    ctx.fontKerning = 'none'
    const words = text.split(' ')
    return [text, ...words, words.slice(0, 2).join(' '), words.slice(1).join(' ')].map(
      (t) => ctx.measureText(t).width,
    )
  }, original)
  console.log('Canvas', measurements)
  assert(
    measurements[0] < 342 &&
      measurements.slice(1, 4).every((w) => w < 88) &&
      measurements.slice(4).every((w) => w > 88),
  )
  await terms.click()
  await page.screenshot({ path: join(dir, 'wrapped.png') })
  await page.getByTitle('미리보기', { exact: true }).click()
  assert.deepEqual(await lines(page.locator('.dialog.preview')), expected)
  await page.keyboard.press('Escape')
  await input('높이', 24)
  await page.locator('.text-clip').waitFor()
  await terms.locator(':scope > rect').dblclick()
  await page.locator('textarea').fill(original + '!')
  await save(() => click('적용'))
  assert.equal(cli('get', 'terms').h, 24)
  await page.screenshot({ path: join(dir, 'clipped.png') })
  await save(() => page.keyboard.press('Control+z'))
  await terms.getByText('동의합니다', { exact: true }).waitFor()
  await save(() => field('높이 조절').selectOption('hug'))
  assert.equal(await page.locator('.text-clip').count(), 0)
  check(true)
  await select('가입 화면')
  const download = async (format) => {
    await click('내보내기')
    await page.locator('.dialog select').first().selectOption(format)
    const pending = page.waitForEvent('download')
    await click(format + ' 내보내기')
    const path = join(dir, 'browser.' + format.toLowerCase())
    await (await pending).saveAs(path)
    return path
  }
  const png = await download('PNG')
  const pixels = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + base64
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const rows = []
    for (let y = 0; y < image.height; y++) {
      const row = ctx.getImageData(0, y, image.width, 1).data
      if (row.some((v) => v < 230)) rows.push(y)
    }
    return { w: image.width, h: image.height, rows }
  }, readFileSync(png).toString('base64'))
  console.log('PNG', pixels)
  assert.deepEqual([pixels.w, pixels.h], [136, 180])
  for (const y of [24, 48, 72, 108]) assert(pixels.rows.some((n) => n >= y && n < y + 24))
  assert(!pixels.rows.some((n) => n >= 96 && n < 108))
  const svg = await download('SVG')
  const vector = join(dir, 'cli.svg')
  const compareSVG = async (file, expectedLines) => {
    const source = readFileSync(file, 'utf8')
    assert.match(source, /Pretendard;font-weight:100 900;src:url\(data:font\/woff2;base64,/)
    const result = await page.evaluate((s) => {
      const doc = new DOMParser().parseFromString(s, 'image/svg+xml')
      return [...doc.querySelectorAll('tspan')].map((n) => [n.textContent, Number(n.getAttribute('y'))])
    }, source)
    assert.deepEqual(result, expectedLines)
  }
  cli('export', vector, '--id', 'card')
  await compareSVG(svg, expected)
  await compareSVG(vector, expected)
  const mix = '한글 Forma 2026 🧑‍💻 https://example.com/verylongpath'
  const ops = join(dir, 'ops.json')
  writeFileSync(
    ops,
    JSON.stringify([
      { op: 'set', id: 'terms', props: { text: mix, textWrap: 'word', font: 'Malgun Gothic' } },
    ]),
  )
  cli('apply', ops)
  await terms.locator('text[font-family="Pretendard, sans-serif"]').waitFor()
  const mixedLines = await lines(terms)
  console.log('Mixed', mixedLines)
  assert.equal(
    mixedLines
      .map(([s]) => s)
      .join('')
      .replaceAll(' ', ''),
    mix.replaceAll(' ', ''),
  )
  cli('export', vector, '--id', 'card')
  await compareSVG(vector, mixedLines)
  await terms.click()
  assert.equal(cli('list').pages[0].layers.find((l) => l.id === 'terms').displayFont, 'Pretendard')
  await page.getByText('자동 줄 바꿈에서는 Pretendard로 표시합니다.').waitFor()
  await select('가입 화면')
  cli('set', 'terms', '--text-wrap', 'manual')
  await terms.getByText(mix, { exact: true }).first().waitFor()
  assert.deepEqual(await lines(terms), [[mix, 13.12]])
  cli('set', 'terms', '--text-wrap', 'word')
  await terms.locator('text[font-family="Pretendard, sans-serif"]').waitFor()
  assert.deepEqual(await lines(terms), mixedLines)
  assert.deepEqual(errors, [])
  console.log('F01 passed')
} finally {
  await browser?.close()
  server.kill()
}
