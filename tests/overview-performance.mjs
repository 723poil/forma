import { _electron as electron } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'

const [source, ...apps] = process.argv.slice(2)
assert(source && apps.length, 'JSON 파일과 비교할 Forma.app 경로를 지정하세요.')
for (const [i, path] of apps.entries()) {
  const home = mkdtempSync(join(tmpdir(), 'forma-fit-'))
  const project = randomUUID()
  const file = join(home, 'designs', 'forma-project-' + project + '.json')
  let app
  try {
    mkdirSync(join(home, 'designs'))
    mkdirSync(join(home, 'updates'))
    writeFileSync(join(home, 'updates/manual'), 'off')
    copyFileSync(source, file)
    const env = {
      ...process.env,
      FORMA_HOME: home,
      HTTPS_PROXY: 'http://127.0.0.1:1',
      NO_PROXY: '127.0.0.1,localhost',
    }
    const start = performance.now()
    app = await electron.launch({
      executablePath: resolve(path, 'Contents/MacOS/Forma'),
      env,
      timeout: 30000,
    })
    const page = await app.firstWindow()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const projectButton = page.locator('[data-project="' + project + '"]').first()
    await projectButton.waitFor()
    console.log('build', i + 1, 'catalog', Math.round(performance.now() - start))
    await projectButton.click()
    await page.waitForURL('**/?project=' + project)
    async function opening() {
      await page.waitForFunction(() =>
        document.querySelector('.sheet [data-layer],.sheet canvas:not([data-ready=false])'),
      )
      return page.evaluate(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        return Math.round(performance.now())
      })
    }
    console.log('open', await opening())
    const count = await page.locator('[aria-label^="페이지 열기 "]').count()
    const order =
      count === 6
        ? [3, 5, 1, 2, 4, 6, 3, 5, 3, 5, 1]
        : Array.from({ length: Math.min(10, count) }, (_, n) => n + 1)
    await page.waitForTimeout(250)
    for (const n of order) {
      const result = await page.evaluate(async (index) => {
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        const button = document.querySelectorAll('[aria-label^="페이지 열기 "]')[index]
        await frame()
        const start = performance.now()
        button.click()
        do {
          await frame()
          if (performance.now() - start > 10000) throw Error('page timeout')
        } while (
          button.getAttribute('aria-current') !== 'page' ||
          document.querySelector('.overview canvas[data-ready=false]')
        )
        await frame()
        return {
          ms: Math.round(performance.now() - start),
          current: button.getAttribute('aria-current'),
          nodes: document.querySelectorAll('.sheet *').length,
        }
      }, n - 1)
      assert.equal(result.current, 'page')
      console.log('page', n, result.ms, result.nodes)
      await page.waitForTimeout(350)
    }
    if (process.env.FORMA_PAN === '1') {
      const buttons = page.locator('[aria-label^="페이지 열기 "]')
      for (let index = 0; index < count; index++) {
        const row = buttons.nth(index)
        await row.click()
        await page.waitForFunction(
          (i) =>
            document
              .querySelectorAll('[aria-label^="페이지 열기 "]')
              [i]?.getAttribute('aria-current') === 'page',
          index,
        )
        for (const zoom of [0, 0.09]) {
          const result = await page.evaluate(async (zoom) => {
            const frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())))
            const board = document.querySelector('.board')
            const rect = board.getBoundingClientRect()
            const surface = () => board.querySelector('.overview canvas')
            const scale = () =>
              new DOMMatrix(getComputedStyle(board.querySelector('.sheet')).transform).a
            const wheel = (deltaY, ctrlKey = false) =>
              board.dispatchEvent(
                new WheelEvent('wheel', {
                  deltaY,
                  ctrlKey,
                  clientX: rect.x + 300,
                  clientY: rect.y + 300,
                  bubbles: true,
                  cancelable: true,
                }),
              )
            if (zoom) wheel(Math.log(scale() / zoom) / 0.012, true)
            else document.querySelector('[title^="화면에 맞추기"]').click()
            await new Promise((r) => setTimeout(r, 350))
            const begin = performance.now()
            while (surface()?.dataset.ready === 'false') {
              await frame()
              if (performance.now() - begin > 10000) throw Error('tile timeout')
            }
            const values = []
            let replacements = 0,
              old = surface(),
              last = await frame()
            for (let i = 0; i < 160; i++) {
              wheel(i < 80 ? 16 : -16)
              const now = await frame()
              values.push(Math.round(now - last))
              last = now
              if (old !== surface()) {
                replacements++
                old = surface()
              }
            }
            values.sort((a, b) => a - b)
            return {
              scale: scale(),
              replacements,
              median: values[80],
              p95: values[151],
              max: values[159],
              slow: values.filter((v) => v > 33).length,
            }
          }, zoom)
          console.log('pan', index + 1, JSON.stringify(result))
        }
      }
    }
    await page.reload()
    console.log('reload', await opening())
    assert.deepEqual(errors, [])
    assert(readFileSync(file).equals(readFileSync(source)))
  } finally {
    await app?.close()
    rmSync(home, { recursive: true, force: true })
  }
}
