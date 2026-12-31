import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-overview-'))
const file = join(dir, 'overview.json')
console.log(dir)
const env = { ...process.env, FORMA_FILE: file, PORT: '4468' }
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const pages = ['#1863BD', '#B84617', '#723352'].map((fill, n) => {
  const tiles = Array.from({ length: 1000 }, (_, i) =>
    make('rect', {
      id: 'p' + n + 'tile' + i,
      x: (i % 50) * 120,
      y: Math.floor(i / 50) * 100 + 600,
      w: 100,
      h: 80,
      fill,
      radius: 12,
    }),
  )
  return {
    id: 'p' + n,
    name: '견본 ' + n,
    children: [
      make('rect', {
        id: 'sample' + n,
        x: 100,
        y: 200,
        w: 400,
        h: 240,
        fill,
        name: '색상 ' + n,
        rotation: n === 2 ? 10 : 0,
      }),
      make('rect', { id: 'locked' + n, x: 100, y: 200, w: 100, h: 240, fill, locked: true }),
      make('text', {
        id: 'label' + n,
        x: 600,
        y: 200,
        w: 1500,
        h: 180,
        text: '색상 견본 ' + n,
        fontSize: 120,
      }),
      make('image', { id: 'img' + n, src: 'knot.png', x: 3000, y: 200, w: 320, h: 320 }),
      make('rect', { id: 'stripe' + n, x: 0, y: 20, w: 6000, h: 100, fill, radius: 0 }),
      ...tiles,
    ],
  }
})
write({ version: 1, name: '전체 보기', pages }, null, file)
const original = readFileSync(file, 'utf8')
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 930 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    window.tiles = []
    window.requests = []
    window.Worker = class extends Worker {
      postMessage(message, ...args) {
        if (message.tile) window.requests.push({ id: message.id, first: !!message.layers })
        if (window.delayPage === message.id && message.tile) {
          window.delayPage = null
          window.releaseTile = () => super.postMessage(message, ...args)
          return
        }
        super.postMessage(message, ...args)
      }
      constructor(...args) {
        super(...args)
        this.addEventListener('message', (e) => {
          if (e.data instanceof ImageBitmap) window.tiles.push([e.data.width, e.data.height])
        })
      }
    }
  })
  // The document is deliberately held back until worker font requests begin.
  const gate = Promise.withResolvers()
  await page.route(
    '**/api/document',
    async (route) => {
      await gate.promise
      await route.continue()
    },
    { times: 1 },
  )
  const fonts = ['pretendard', 'inter', 'space-grotesk'].map((name) =>
    page.waitForRequest(
      (req) => req.url().endsWith('/' + name + '.woff2') && req.resourceType() === 'font',
    ),
  )
  await page.goto('http://127.0.0.1:' + env.PORT)
  try {
    await Promise.all(fonts)
  } finally {
    gate.resolve()
  }
  const canvas = page.locator('.overview canvas[data-ready=true]')
  const go = async (n) => {
    await page.getByRole('button', { name: '페이지 열기 견본 ' + n }).click()
    await page.locator('[aria-current="page"][aria-label="페이지 열기 견본 ' + n + '"]').waitFor()
  }
  const point = (x, y) =>
    page.locator('.sheet').evaluate(
      (el, { x, y }) => {
        const rect = el.getBoundingClientRect()
        const z = new DOMMatrix(getComputedStyle(el).transform).a
        return [rect.x + x * z, rect.y + y * z]
      },
      { x, y },
    )
  const pixel = (x, y) =>
    canvas.evaluate(
      (el, { x, y }) => {
        const ctx = el.getContext('2d')
        const p = new DOMPoint(x, y).matrixTransform(ctx.getTransform())
        return [...ctx.getImageData(p.x, p.y, 1, 1).data]
      },
      { x, y },
    )
  await canvas.waitFor()
  assert.deepEqual(await pixel(150, 300), [24, 99, 189, 255])
  const source = () => canvas.getAttribute('data-source')
  assert.equal(await source(), 'worker')
  await page.waitForFunction(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('forma-previews')
      req.onsuccess = () => resolve(req.result)
    })
    const keys = await new Promise((resolve) => {
      const req = db.transaction('pages').objectStore('pages').getAllKeys()
      req.onsuccess = () => resolve(req.result)
    })
    db.close()
    return keys.some((key) => key[1] === 0)
  })
  const initial = await page.evaluate(() => window.tiles.length)
  assert(initial > 0, 'expected OffscreenCanvas tiles from a worker')
  const stripe = () =>
    canvas.evaluate((el) => {
      const c = el.getContext('2d')
      const p = new DOMPoint(0, 70).matrixTransform(c.getTransform())
      const pixels = c.getImageData(p.x + 2, p.y, Math.floor(6000 * c.getTransform().a) - 4, 1).data
      return pixels.every((value, i) => value === [24, 99, 189, 255][i % 4])
    })
  assert(await stripe(), 'tile boundary')
  const count = () =>
    page.evaluate(() => window.requests.filter((r) => r.id === window.requests[0].id).length)
  const total = await count()
  const pan = async (deltaY) => {
    await page
      .locator('.board')
      .evaluate(
        (el, deltaY) =>
          el.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })),
        deltaY,
      )
    await canvas.waitFor()
  }
  await canvas.evaluate((el) => (window.beforePan = el))
  await pan(560)
  assert(await canvas.evaluate((el) => el === window.beforePan))
  const added = (await count()) - total
  assert(added > 0 && added < total, 'only the exposed rows should be painted')
  await pan(-560)
  assert(await stripe(), 'tile boundary after pan')
  assert.equal(
    await page.evaluate(
      () => window.requests.filter((r) => r.id === window.requests[0].id && r.first).length,
    ),
    1,
  )
  assert.deepEqual(await pixel(150, 300), [24, 99, 189, 255])
  await page.mouse.click(...(await point(150, 300)))
  const selected = page.getByRole('button', { name: '레이어 선택 색상 0', exact: true })
  assert.equal(await selected.getAttribute('aria-pressed'), 'true')
  await canvas.evaluate((el) => (window.firstSurface = el))
  await go(1)
  assert.deepEqual(await pixel(150, 300), [184, 70, 23, 255])
  await go(0)
  assert(await canvas.evaluate((el) => el === window.firstSurface))
  assert.equal(await selected.getAttribute('aria-pressed'), 'true')
  await page.waitForFunction(() => {
    const c = document.querySelector('.overview canvas')?.getContext('2d')
    if (!c) return false
    const p = new DOMPoint(3000, 200).matrixTransform(c.getTransform())
    return c.getImageData(p.x, p.y, 32, 32).data.some((v, i) => i % 4 === 3 && v > 0)
  })
  await page.screenshot({ path: join(dir, 'overview.png') })
  await page.mouse.dblclick(...(await point(900, 270)))
  const input = page.locator('.inline-text textarea')
  await input.waitFor()
  assert.equal(await input.inputValue(), '색상 견본 0')
  await page.keyboard.press('Escape')
  await canvas.waitFor()
  await go(2)
  await page.locator('.sheet [data-layer=sample2]').waitFor()
  assert.equal(await canvas.count(), 0)
  await go(0)
  assert.deepEqual(await pixel(150, 300), [24, 99, 189, 255])
  // Hold the first page's next tile until after the second page is selected.
  await page.evaluate(() => {
    window.delayPage = window.requests[0].id
    document
      .querySelector('.board')
      .dispatchEvent(new WheelEvent('wheel', { deltaY: 560, bubbles: true, cancelable: true }))
  })
  await page.waitForFunction(() => !!window.releaseTile)
  await go(1)
  await page.evaluate(() => window.releaseTile())
  assert.deepEqual(await pixel(150, 300), [184, 70, 23, 255])
  await go(0)
  await pan(-560)
  assert(await stripe())
  await page.reload()
  await canvas.waitFor()
  assert.equal(await source(), 'disk')
  assert(await stripe())
  await pan(560)
  assert.equal(await source(), 'worker')
  await pan(-560)
  assert(await stripe())
  // Keep page IDs and the viewport unchanged while replacing the document.
  await page.route(
    '**/api/document',
    async (route) => {
      const response = await route.fetch()
      const state = await response.json()
      state.revision = 'a'.repeat(64)
      state.doc.pages[0].children[0].fill = '#00FF00'
      await route.fulfill({
        response,
        json: state,
        headers: { ...response.headers(), 'x-forma-revision': state.revision },
      })
    },
    { times: 1 },
  )
  await page.reload()
  await canvas.waitFor()
  assert.equal(await source(), 'worker')
  assert.deepEqual(await pixel(250, 300), [0, 255, 0, 255])
  await page.reload()
  await canvas.waitFor()
  assert.equal(await source(), 'disk')
  assert.deepEqual(await pixel(250, 300), [24, 99, 189, 255])
  // Corrupt the stored PNG. Reopening must recover from the document.
  await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('forma-previews')
      req.onsuccess = () => resolve(req.result)
    })
    await new Promise((resolve) => {
      const tx = db.transaction('pages', 'readwrite')
      const req = tx.objectStore('pages').openCursor()
      req.onsuccess = () => {
        const cur = req.result
        if (!cur) return
        cur.update({ ...cur.value, png: new Blob(['invalid'], { type: 'image/png' }) })
        cur.continue()
      }
      tx.oncomplete = resolve
    })
    db.close()
  })
  await page.reload()
  await canvas.waitFor()
  assert.equal(await source(), 'worker')
  assert(await stripe())
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  await canvas.waitFor()
  assert.equal(await source(), 'worker')
  await page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB)
    indexedDB.open = (name, ...args) => {
      if (name === 'forma-previews') throw Error('blocked')
      return open(name, ...args)
    }
  })
  await page.route('**/tileWorker.js', (route) => route.abort())
  await page.reload()
  await canvas.waitFor()
  assert.deepEqual(await pixel(150, 300), [24, 99, 189, 255])
  assert.equal(await source(), 'fallback')
  assert.equal(await page.evaluate(() => window.tiles.length), 0)
  const moving = await page.locator('.board').evaluate(async (board) => {
    const sheet = board.querySelector('.sheet')
    const wheel = (deltaY, ctrlKey) =>
      board.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY,
          ctrlKey,
          bubbles: true,
          cancelable: true,
          clientX: 500,
          clientY: 300,
        }),
      )
    wheel(-140, true)
    await new Promise(requestAnimationFrame)
    const first = sheet.style.transform
    wheel(34, false)
    await new Promise(requestAnimationFrame)
    return [first !== sheet.style.transform, !!sheet.querySelector('.overview'), first]
  })
  assert.deepEqual(moving.slice(0, 2), [true, true])
  await page.locator('.sheet [data-layer]').first().waitFor({ state: 'attached' })
  assert.equal(await page.locator('.overview').count(), 0)
  console.log('preview during pan, SVG after gesture', moving)
  // These SVG features must not be approximated by either tile painter.
  for (const [id, patch, selector] of [
    ['label0', { textRendering: 'geometricPrecision' }, 'text[text-rendering]'],
    ['img0', { imageTint: [0.1, 0.2, 0.3, 0.4] }, 'image[filter]'],
  ]) {
    await page.route(
      '**/api/document',
      async (route) => {
        const response = await route.fetch()
        const state = await response.json()
        Object.assign(
          state.doc.pages[0].children.find((l) => l.id === id),
          patch,
        )
        await route.fulfill({ response, json: state })
      },
      { times: 1 },
    )
    await page.reload()
    await page.locator(`.sheet [data-layer="${id}"] ${selector}`).waitFor({ state: 'attached' })
    assert.equal(await canvas.count(), 0)
  }
  assert.equal(readFileSync(file, 'utf8'), original)
  assert.deepEqual(errors, [])
  console.log('F12 overview, hit, image, cache, inline cancel, SVG fallback passed')
} finally {
  await browser?.close()
  server.kill()
}
