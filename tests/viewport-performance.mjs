import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-viewport-'))
const file = join(dir, 'viewport.json')
const env = { ...process.env, FORMA_FILE: file, PORT: process.env.PORT || '4467' }
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const count = process.env.FORMA_TILES === '100000' ? 100000 : 20000
if (process.argv[2]) copyFileSync(process.argv[2], file)
else {
  const columns = count === 100000 ? 500 : 200
  const children = Array.from({ length: count }, (_, i) =>
    make('rect', {
      id: 'tile' + i,
      x: (i % columns) * 100,
      y: Math.floor(i / columns) * 100,
      w: 80,
      h: 80,
    }),
  )
  const frame = make('frame', {
    id: 'container',
    w: columns * 100,
    h: (count / columns) * 100,
    children,
  })
  write(
    { version: 1, name: '타일', pages: [{ id: 'grid', name: '그리드', children: [frame] }] },
    null,
    file,
  )
}
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1442, height: 938 }, deviceScaleFactor: 2 })
  await page.goto('http://127.0.0.1:' + env.PORT)
  const buttons = page.locator('[aria-label^="페이지 열기 "]')
  await buttons.first().waitFor()
  for (let i = 0; i < (await buttons.count()); i++) {
    await buttons.nth(i).click()
    await page.waitForTimeout(500)
    const result = await page.evaluate(async () => {
      const board = document.querySelector('.board')
      const sheet = document.querySelector('.sheet')
      const count = () => sheet.querySelectorAll('[data-layer]').length
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      const fit = count()
      const overview = !!sheet.querySelector('.overview canvas')
      const box = board.getBoundingClientRect()
      const matrix = new DOMMatrix(getComputedStyle(sheet).transform)
      function wheel(deltaY, ctrlKey = false) {
        board.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY,
            ctrlKey,
            clientX: box.x + matrix.e,
            clientY: box.y + matrix.f,
            bubbles: true,
            cancelable: true,
          }),
        )
      }
      wheel(Math.log(matrix.a) / 0.012, true)
      let previewFrames = 0
      if (overview) {
        for (let j = 0; j < 12; j++) {
          wheel(j < 6 ? 12 : -12)
          await frame()
          if (sheet.querySelector('.overview canvas')) previewFrames++
        }
      }
      await new Promise((r) => setTimeout(r, 500))
      const zoom = count()
      const scale = new DOMMatrix(getComputedStyle(sheet).transform).a
      const times = []
      let t = await frame()
      for (let j = 0; j < 62; j++) {
        wheel(j < 31 ? 48 : -48)
        const next = await frame()
        times.push(Math.round(next - t))
        t = next
      }
      const sorted = times.slice(2).sort((a, b) => a - b)
      return {
        fit,
        overview,
        previewFrames,
        zoom,
        scale,
        median: sorted[30],
        p95: sorted[56],
        max: sorted[59],
      }
    })
    assert(Math.abs(result.scale - 1) < 0.001)
    if (!process.argv[2]) {
      assert.equal(result.overview, true)
      assert.equal(result.fit, 0)
      assert.equal(result.previewFrames, 12)
      assert(result.zoom > 1 && result.zoom < 300)
    }
    console.log(i + 1, JSON.stringify(result))
  }
} finally {
  await browser?.close()
  server.kill()
  rmSync(dir, { recursive: true, force: true })
}
