import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { apply } from '../src/ops.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-paints-'))
console.log(dir)
const file = join(dir, 'cards.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4424',
}
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => execFileSync(process.execPath, ['cli.ts', ...args], { env })
const raw = () => readFileSync(file, 'utf8')
const cards = () => JSON.parse(raw()).pages[0].children
const ops = JSON.parse(readFileSync('examples/paints.json', 'utf8'))
const { doc } = apply(
  { version: 1, name: '빛과 시간', pages: [{ id: 'p', name: '원본', children: [] }] },
  ops,
)
doc.pages.shift()
const [first] = doc.pages[0].children
delete first.fills
first.fill = '#132D52'
delete first.corners
first.radius = 12
write(doc, null, file)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser, page
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  page.setDefaultTimeout(5500)
  const errors = []
  let puts = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts++
  })
  const key = (k) => page.keyboard.press(k)
  const title = (t) => page.getByTitle(t, { exact: true })
  const field = (t) => page.getByLabel(t, { exact: true })
  const button = (t) => page.getByRole('button', { name: t, exact: true })
  const right = page.locator('.right')
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const front = async (el) => {
    await el.hover()
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      }),
      String(el),
    )
  }
  const save = async (action) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor({ state: 'attached' })
  }
  const click = async (el) => {
    await front(el)
    await save(() => el.click())
  }
  const input = async (label, v, valid = true) => {
    const el = field(label)
    await front(el)
    const before = raw(),
      n = puts
    await el.fill(String(v))
    if (valid) await save(() => el.press('Enter'))
    else {
      await el.press('Enter')
      assert.equal(puts, n)
      assert.equal(raw(), before)
    }
  }
  const select = (label, v) => save(() => field(label).selectOption(v))
  const assertWidth = () => right.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
  await page.goto(origin)
  await field('채우기').waitFor()
  await right.hover()
  await page.mouse.wheel(0, 380)
  await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
  const other = cards()[1]
  await click(button('모서리별 반경'))
  await input('왼쪽 위 반경', 32)
  await input('오른쪽 아래 반경', 32)
  await input('오른쪽 아래 반경', -2, false)
  await select('채우기 1 종류', 'linear')
  await input('채우기 1 각도', 60)
  await input('채우기 1 정지점 2 색상', 'FFBA8A')
  await click(button('정지점 추가'))
  await input('채우기 1 정지점 2 위치', 55)
  await input('채우기 1 정지점 2 색상', '5B66A1')
  await input('채우기 1 정지점 1 위치', 75, false)
  await input('채우기 1 정지점 2 불투명도', 90)
  await front(field('채우기 1 각도'))
  assert(await assertWidth())
  await snap('gradient')
  await click(title('채우기 추가'))
  await input('채우기 2 색상', '15112E')
  await input('채우기 2 불투명도', 12)
  await click(title('채우기 2 위로'))
  assert.equal(cards()[0].fills[0].type, 'solid')
  await click(title('채우기 1 아래로'))
  await click(title('채우기 2 숨기기'))
  assert.equal(cards()[0].fills[1].visible, false)
  await click(title('채우기 2 표시'))
  await select('선 위치', 'outside')
  await input('선 두께', 3)
  await select('선 종류', 'solid')
  await select('선 종류', 'dash')
  await input('점선 길이', 10)
  await click(title('효과 추가'))
  await input('효과 1 흐림', 6)
  await input('효과 1 Y', 8)
  await click(title('효과 추가'))
  await select('효과 2 종류', 'blur')
  await input('효과 2 흐림', 2)
  await click(title('효과 2 숨기기'))
  assert.equal(await page.locator('#fx-dawn feGaussianBlur').count(), 0)
  await save(() => key('Control+z'))
  assert.equal(await page.locator('#fx-dawn feGaussianBlur').count(), 1)
  await save(() => key('Control+Shift+z'))
  assert.deepEqual(cards()[1], other)
  assert.deepEqual(cards()[0].corners, [32, 12, 32, 12])
  const saved = cards()[0]
  await page.reload()
  await field('채우기 1 각도').waitFor()
  assert.deepEqual(cards()[0], saved)
  await page.locator('.right').evaluate((e) => (e.scrollTop = e.scrollHeight))
  await snap('panel')
  await title('미리보기').click()
  await page.locator('#preview-paint-0-dawn').waitFor({ state: 'attached' })
  const ids = await page.locator('svg defs [id]').evaluateAll((nodes) => nodes.map((n) => n.id))
  assert.equal(new Set(ids).size, ids.length)
  await key('Escape')
  const download = async (format, extent, scale = 1) => {
    await button('내보내기').click()
    await field('파일 형식').selectOption(format)
    await field('출력 범위').selectOption(extent)
    if (format === 'PNG') await field('출력 배율').selectOption(String(scale))
    if (scale === 2) assert.match(await page.locator('.dialog p').innerText(), /612 × 420/)
    const action = button(format + ' 내보내기')
    await front(action)
    if (format === 'PNG' && extent === 'effects') await snap('export')
    const [result] = await Promise.all([page.waitForEvent('download'), action.click()])
    const path = join(dir, extent + (scale === 1 ? '' : '-2x') + '.' + format.toLowerCase())
    await result.saveAs(path)
    return readFileSync(path)
  }
  for (const extent of ['crop', 'effects']) {
    const png = await download('PNG', extent)
    const svg = await download('SVG', extent)
    const path = join(dir, 'cli.svg')
    cli('export', path, '--id', 'dawn', '--extent', extent)
    assert(readFileSync(path).equals(svg), 'CLI SVG differs')
    const api = await page.request.get(origin + '/api/export.svg?id=dawn&extent=' + extent)
    assert((await api.body()).equals(svg))
    const size = extent === 'crop' ? [264, 168] : [306, 210]
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], size)
    const pixels = await page.evaluate(
      async (data) => {
        const samples = []
        for (const src of data) {
          const img = new Image()
          img.src = src
          await img.decode()
          const canvas = document.createElement('canvas')
          canvas.width = img.width
          canvas.height = img.height
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0)
          const sample = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
          const dx = img.width === 264 ? 0 : 21,
            dy = img.width === 264 ? 0 : 13
          samples.push([
            img.width,
            img.height,
            sample(dx + 35, dy + 68),
            sample(dx + 218, dy + 95),
            sample(dx + 130, dy + 178),
            sample(dx, dy + 167),
          ])
        }
        return samples
      },
      [
        'data:image/png;base64,' + png.toString('base64'),
        'data:image/svg+xml;base64,' + svg.toString('base64'),
      ],
    )
    console.log(extent, pixels)
    assert.deepEqual(pixels[0], pixels[1])
    assert.notDeepEqual(pixels[0][2], pixels[0][3])
    assert(pixels[0][2][3] > 230 && pixels[0][2][3] < 255)
    if (extent === 'effects') assert(pixels[0][4][3] > 0)
    else assert(pixels[0][5][3] < 100)
  }
  const doubled = await download('PNG', 'effects', 2)
  assert.deepEqual([doubled.readUInt32BE(16), doubled.readUInt32BE(20)], [612, 420])
  await page.setViewportSize({ width: 390, height: 844 })
  await title('속성 패널').click()
  await front(field('채우기 1 정지점 2 위치'))
  assert(await assertWidth())
  await snap('mobile')
  await input('채우기 1 정지점 2 위치', 47)
  await key('Escape')
  await page.locator('.drawer').waitFor({ state: 'detached' })
  cli('set', 'dawn', '--corners', '[26,4,26,4]')
  await page.waitForFunction(() =>
    document.querySelector('#clip-dawn path')?.getAttribute('d')?.startsWith('M26 '),
  )
  assert.equal(cards()[0].fills[0].stops[1].offset, 0.47)
  assert.deepEqual(errors, [])
  console.log('F17 fills, stops, clipping, effects, keyboard, mobile, PNG, SVG, CLI and HTTP passed')
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server.kill()
}
