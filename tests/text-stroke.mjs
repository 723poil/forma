import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { register } from '../application/fonts.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-text-stroke-'))
const file = join(dir, 'outline.json')
process.env.FORMA_HOME = dir
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4797',
}
const korean = register(readFileSync('assets/pretendard.woff2'), 'local:시험 한글')
const latin = register(readFileSync('dist/space-grotesk.woff2'), 'local:시험 영문')
const cases = [
  ['승리', 38, 3, 1],
  ['000점', 28, 1, 0.5],
  ['레이블', 20, 1, 0.8],
  ['가상', 22.25, 1, 0.8, 'miter', 'geometricPrecision'],
  ['H', 38, 3, 0.7],
  ['H', 38, 3, 0.7, 'round'],
  ['H', 38, 3, 0.7, 'miter'],
  ['H', 38, 3, 0.7, 'bevel'],
]
const width = 144,
  height = 72
// Compare a fill, an unfilled outline and a combined label at identical pixel offsets.
const children = cases.flatMap(
  ([text, fontSize, strokeWidth, strokeOpacity, strokeJoin, textRendering], i) =>
    ['fill', 'edge', 'both'].map((mode, j) =>
      make('text', {
        id: mode + i,
        text,
        fontSize,
        weight: 700,
        font: text === 'H' ? latin.name : korean.name,
        x: j * width + 12,
        y: i * height + 14,
        w: width - 24,
        h: height - 18,
        fill: mode === 'edge' ? 'none' : i ? '#FFFFFF' : '#000000',
        stroke: mode === 'fill' ? 'none' : i ? '#000000' : '#FFFFFF',
        strokeWidth,
        strokeOpacity,
        strokeJoin,
        ...(textRendering ? { textRendering } : {}),
        strokeAlign: 'outside',
      }),
    ),
)
const frame = make('frame', {
  id: 'board',
  name: 'outline',
  w: 3 * width,
  h: cases.length * height,
  fill: 'none',
  children,
})
write({ name: '외곽선', version: 1, pages: [{ name: '예제', id: 'p', children: [frame] }] }, null, file)
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
// Finish CLI rasterization before starting the editor browser.
const result = cli('export-batch', dir, '--ids', 'board', '--formats', 'png,svg')
assert.deepEqual(result.retry, [])
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1380, height: 820 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(15000)
  await page.goto('http://127.0.0.1:' + env.PORT)
  const target = page.locator('[data-layer="both0"] > rect')
  await target.waitFor()
  assert.equal(
    await page.locator('[data-layer="both3"] text[text-rendering="geometricPrecision"]').count(),
    3,
  )
  await page.evaluate(() => document.fonts.ready)
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const save = async (action) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor({ state: 'attached' })
  }
  for (const format of ['PNG', 'SVG']) {
    await button('내보내기').click()
    await field('파일 형식').selectOption(format)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(format + ' 내보내기').click(),
    ])
    const bytes = readFileSync(await download.path())
    const cliBytes = readFileSync(join(dir, 'outline.' + format.toLowerCase()))
    assert(bytes.equals(cliBytes), format + ' 앱과 CLI 출력 차이')
    if (await page.locator('.dialog').isVisible()) await page.keyboard.press('Escape')
    const stats = await page.evaluate(
      async ({ url, width, height, count }) => {
        const image = new Image()
        image.src = url
        await image.decode()
        const c = document.createElement('canvas')
        c.width = image.width
        c.height = image.height
        const ctx = c.getContext('2d')
        ctx.drawImage(image, 0, 0)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        ctx.clearRect(0, 0, c.width, c.height)
        ctx.drawImage(image, 0, 0)
        return Array.from({ length: count }, (_, row) => {
          const [fill, edge, both] = [0, 1, 2].map(
            (i) => ctx.getImageData(width * i, height * row, width, height).data,
          )
          let ink = 0,
            peak = 0,
            inside = 0,
            leaks = 0,
            changed = 0
          const bounds = Array.from({ length: 2 }, () => [width, height, 0, 0])
          for (let i = 3; i < fill.length; i += 4) {
            ink += edge[i]
            peak = Math.max(peak, edge[i])
            if (fill[i] === 255) {
              inside++
              if (edge[i]) leaks++
              if (both[i] !== 255 || fill[i - 3] !== both[i - 3]) changed++
            }
            const x = (i >>> 2) % width,
              y = Math.floor((i >>> 2) / width)
            for (const [k, alpha] of [fill[i], edge[i]].entries()) {
              if (alpha < 16) continue
              const b = bounds[k]
              b[0] = Math.min(b[0], x)
              b[1] = Math.min(b[1], y)
              b[2] = Math.max(b[2], x)
              b[3] = Math.max(b[3], y)
            }
          }
          return {
            ink,
            peak,
            inside,
            leaks,
            changed,
            growth: bounds[0].map((n, k) => (n - bounds[1][k]) * (k < 2 ? 1 : -1)),
          }
        })
      },
      {
        url:
          'data:image/' + (format === 'PNG' ? 'png' : 'svg+xml') + ';base64,' + bytes.toString('base64'),
        width,
        height,
        count: cases.length,
      },
    )
    console.log(format, JSON.stringify(stats))
    // The straight stems of H have identical bounds. Only the corner coverage changes.
    const [legacy, round, miter, bevel] = stats.slice(-4)
    assert.equal(legacy.ink, round.ink)
    assert(miter.ink > round.ink && round.ink > bevel.ink)
    for (const [i, { peak, inside, leaks, changed, growth }] of stats.entries()) {
      assert(inside > 20)
      assert.equal(leaks, 0)
      assert.equal(changed, 0)
      assert(Math.abs(peak - 255 * cases[i][3]) <= 1)
      assert(growth.every((d) => Math.abs(d - cases[i][2]) <= 1))
      assert(Math.abs(growth.reduce((a, b) => a + b, 0) / 4 - cases[i][2]) <= 0.5)
    }
  }
  await target.click()
  const panel = page.locator('.right')
  await panel.hover()
  await page.mouse.wheel(0, 900)
  const alpha = field('선 불투명도')
  await alpha.hover()
  assert(
    await alpha.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el
    }),
  )
  await save(() => field('선 위치').selectOption('inside'))
  await save(() => field('선 위치').selectOption('outside'))
  const joinField = field('선 연결')
  assert.equal(await joinField.inputValue(), 'round')
  await joinField.hover()
  assert(
    await joinField.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el
    }),
  )
  for (const value of ['bevel', 'round', 'miter']) {
    await save(() => joinField.selectOption(value))
    assert.equal(
      await page.locator('[data-layer="both0"] text').last().getAttribute('stroke-linejoin'),
      value,
    )
  }
  await alpha.click()
  await alpha.fill('80')
  await save(() => alpha.press('Enter'))
  assert.equal(cli('get', 'both0').strokeOpacity, 0.8)
  await page.screenshot({ path: join(dir, 'panel.png'), animations: 'disabled' })
  await target.dblclick()
  await field('텍스트 편집').fill('완료')
  await save(() => button('적용').click())
  await page.reload()
  await target.waitFor()
  const texts = page.locator('[data-layer="both0"] text')
  assert.deepEqual(await texts.allTextContents(), ['완료', '완료', '완료'])
  assert.equal(await texts.last().getAttribute('stroke-opacity'), '0.8')
  assert.equal(await texts.last().getAttribute('stroke-linejoin'), 'miter')
  assert.deepEqual(errors, [])
} finally {
  server.kill()
  await browser?.close()
}
