// Run the same local project in a fresh profile, then restart with that profile.
// The last application is the build with the persistent overview cache.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const [source, ...apps] = process.argv.slice(2)
assert(source && apps.length, '문서와 비교할 Forma.app 경로를 지정하세요.')
const bytes = readFileSync(source)
const repeats = Number(process.env.FORMA_RUNS || 3)
async function launch(build, round, home, project, reopened) {
  const env = {
    ...process.env,
    FORMA_HOME: home,
    HTTPS_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: '127.0.0.1,localhost',
  }
  const start = performance.now()
  const app = await electron.launch({
    executablePath: resolve(apps[build], 'Contents/MacOS/Forma'),
    env,
    timeout: 30000,
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const card = page.locator('[data-project="' + project + '"]').first()
    await card.waitFor()
    const catalog = Math.round(performance.now() - start)
    await page.addInitScript(() => {
      window.workerTimes = []
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args)
          window.workerTimes.push(Math.round(performance.now()))
        }
      }
    })
    const click = performance.now()
    await card.click()
    await page.waitForURL('**/?project=' + project)
    await page.waitForFunction(() => document.querySelector('.overview canvas[data-ready=true]'))
    const first = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const doc = performance.getEntriesByType('resource').find((e) => e.name.includes('/api/document'))
      return {
        nav: Math.round(performance.now()),
        first: document.querySelector('.overview canvas').dataset.source || 'tiles',
        worker: window.workerTimes,
        document: [doc.startTime, doc.responseEnd].map(Math.round),
        viewport: [innerWidth, innerHeight, devicePixelRatio],
      }
    })
    const open = Math.round(performance.now() - click)
    const result = { round, build, reopened, catalog, open, ...first }
    console.log(JSON.stringify(result))
    const count = await page.locator('[aria-label^="페이지 열기 "]').count()
    const cacheBuild = build === apps.length - 1
    if (cacheBuild) {
      assert.equal(first.first, reopened ? 'disk' : 'worker')
      assert(first.worker[0] < first.document[1])
    }
    // The six-page fixture fits in the memory cache. Allow background writes
    // to finish before closing and verify the actual disk index, not a timer.
    if (cacheBuild && !reopened) {
      const deadline = performance.now() + 20000
      for (;;) {
        const stored = await page.evaluate(async () => {
          const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open('forma-previews')
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => reject(req.error)
          })
          const rows = await new Promise((resolve, reject) => {
            const req = db.transaction('pages').objectStore('pages').getAll()
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => reject(req.error)
          })
          db.close()
          return rows.filter((row) => row.png.size > 0).length
        })
        if (stored >= Math.min(count, 6)) {
          console.log(JSON.stringify({ build, round, stored, count }))
          break
        }
        assert(performance.now() < deadline, '미리보기 저장 시간 초과')
        await page.waitForTimeout(100)
      }
    } else if (reopened) {
      const pages = await page.evaluate(async (count) => {
        const frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())))
        const rows = document.querySelectorAll('[aria-label^="페이지 열기 "]')
        const results = []
        for (let i = 1; i < count; i++) {
          await new Promise((r) => setTimeout(r, 220))
          const t = await frame()
          rows[i].click()
          while (
            rows[i].getAttribute('aria-current') !== 'page' ||
            !document.querySelector('.overview canvas[data-ready=true]')
          ) {
            await frame()
            if (performance.now() - t > 10000) throw Error('page timeout')
          }
          const ms = Math.round((await frame()) - t)
          results.push([i + 1, ms, document.querySelector('.overview canvas').dataset.source || 'tiles'])
        }
        return results
      }, count)
      console.log(JSON.stringify({ build, round, pages }))
    } else await page.waitForTimeout(600)
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
}
for (let round = 1; round <= repeats; round++) {
  const order = apps.map((_, index) => index)
  if (round % 2 === 0) order.reverse()
  for (const build of order) {
    const home = mkdtempSync(join(tmpdir(), 'forma-reopen-'))
    const project = randomUUID()
    const file = join(home, 'designs', 'forma-project-' + project + '.json')
    try {
      mkdirSync(join(home, 'designs'))
      mkdirSync(join(home, 'updates'))
      writeFileSync(join(home, 'updates/manual'), 'off')
      copyFileSync(source, file)
      for (const reopened of [false, true]) await launch(build, round, home, project, reopened)
      assert(readFileSync(file).equals(bytes))
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }
}
assert(readFileSync(source).equals(bytes))
