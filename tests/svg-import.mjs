import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-svg-'))
console.log(dir)
const file = join(dir, 'svg.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4427',
}
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => execFileSync(process.execPath, ['cli.ts', ...args], { env, stdio: 'pipe' })
const raw = () => readFileSync(file, 'utf8')
const cards = () => JSON.parse(raw()).pages[0].children
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let page, server
try {
  page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  console.log(browser.version())
  const initial = {
    version: 1,
    name: '벡터 가져오기',
    pages: [
      {
        id: 'p',
        name: '아이콘',
        children: [make('rect', { id: 'ref', name: '기준', w: 20, h: 20, fill: '#445566' })],
      },
    ],
  }
  write(initial, null, file)
  server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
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
  const external = []
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  let puts = 0
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts++
  })
  await page.goto(origin)
  const ref = button('레이어 선택 기준')
  await ref.click()
  const add = page.getByTitle('이미지 추가', { exact: true })
  const upload = async (file) => {
    await front(add)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), add.click()])
    await chooser.setFiles(file)
  }
  const before = raw()
  for (const [tag, bad] of [
    ['image', '<image href="https://example.invalid/badge.png"/>'],
    ['onload', '<rect onload="alert(1)"/>'],
    ['script', '<script/>'],
  ]) {
    await upload({
      name: 'bad.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg width="20" height="20"><circle r="5"/>' + bad + '</svg>'),
    })
    await page.getByText(new RegExp('SVG 가져오기 실패.*' + tag)).waitFor()
    assert.equal(await ref.getAttribute('aria-pressed'), 'true')
    assert.equal(raw(), before)
    if (tag === 'image') await snap('rejected')
  }
  assert.deepEqual(external, [])
  assert.equal(puts, 0)
  await save(() => upload('examples/badge.svg'))
  const frame = cards()[1]
  const grouped = raw()
  assert.equal(frame.type, 'frame')
  const mirror = join(dir, 'mirror.json')
  write(initial, null, mirror)
  execFileSync(
    process.execPath,
    ['cli.ts', 'add', 'svg', '--src', 'examples/badge.svg', '--x', String(frame.x)],
    { env: { ...env, FORMA_FILE: mirror } },
  )
  const noIds = (obj) => JSON.stringify(obj, (key, v) => (key === 'id' ? undefined : v))
  assert.equal(noIds(frame), noIds(JSON.parse(readFileSync(mirror)).pages[0].children[1]))
  await save(() => page.keyboard.press('Control+z'))
  assert.equal(raw(), before)
  await save(() => page.keyboard.press('Control+Shift+z'))
  assert.equal(raw(), grouped)
  await button('레이어 선택 ridge').click()
  await right.hover()
  await page.mouse.wheel(0, 180)
  const fill = field('채우기')
  await front(fill)
  await fill.fill('17B899')
  await save(() => fill.press('Enter'))
  assert.equal(cards()[1].children[1].children[1].fill.toUpperCase(), '#17B899')
  await page.reload()
  await button('레이어 선택 badge.svg').click()
  await page.keyboard.press('Shift+2')
  await snap('imported')
  for (const type of ['PNG', 'SVG']) {
    await button('내보내기').click()
    await field('파일 형식').selectOption(type)
    if (type === 'PNG') await field('출력 배율').selectOption('1')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(type + ' 내보내기').click(),
    ])
    const bytes = readFileSync(await download.path())
    if (type === 'SVG') {
      const path = join(dir, 'out.svg')
      cli('export', path, '--id', frame.id)
      assert(bytes.equals(readFileSync(path)))
      assert.match(bytes.toString(), /#17B899/i)
    } else {
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [240, 160])
      const pixels = await page.evaluate(
        async (src) => {
          const img = new Image()
          img.src = src
          await img.decode()
          const ctx = document.createElement('canvas').getContext('2d')
          ctx.drawImage(img, 0, 0)
          return [
            [0, 0],
            [172, 46],
            [100, 134],
          ].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data))
        },
        'data:image/png;base64,' + bytes.toString('base64'),
      )
      assert.deepEqual(pixels, [
        [0, 0, 0, 0],
        [255, 190, 102, 255],
        [23, 184, 153, 255],
      ])
    }
  }
  const dataTransfer = await page.evaluateHandle(() => {
    const dt = new DataTransfer()
    dt.items.add(
      new File(['<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg>'], 'dot.svg', {
        type: 'image/svg+xml',
      }),
    )
    return dt
  })
  await save(() => page.locator('.board').dispatchEvent('drop', { dataTransfer }))
  assert.equal(cards()[1].children.at(-1).name, 'dot.svg')
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  console.log(
    'F18 SVG file, drop, CLI, editing, exports, rejected inputs and 0 external requests passed',
  )
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server?.kill()
}
