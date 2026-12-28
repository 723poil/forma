import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { entries, make } from '../src/model.ts'
import { describeLibrary } from '../src/library.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { readExisting, write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-library-perf-'))
const file = join(dir, 'bench.json')
const env = {
  ...process.env,
  PORT: '4436',
  FORMA_FILE: file,
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const origin = 'http://127.0.0.1:' + env.PORT
function fixture() {
  const library = projectLibrary()
  library.components = {}
  const children = []
  for (let n = 0; n < 307; n++) {
    const id = 'tile-' + n
    const tree = make('frame', {
      id,
      name: id,
      w: 180,
      h: 144,
      x: (n % 12) * 200,
      y: Math.floor(n / 12) * 164,
      children: Array.from({ length: 12 }, (_, i) =>
        make('rect', {
          id: id + '-' + i,
          x: (i % 4) * 42,
          y: Math.floor(i / 4) * 44,
          w: 36,
          h: 36,
          bindings: { background: 'action' },
        }),
      ),
    })
    library.components[id] = { name: id, props: {}, tree: structuredClone(tree) }
    children.push(tree)
  }
  return { version: 1, name: '컴포넌트 측정', library, pages: [{ id: 'home', name: '홈', children }] }
}
let server, browser
try {
  copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
  if (process.argv[2]) copyFileSync(process.argv[2], file)
  else write(fixture(), null, file)
  const raw = readFileSync(file)
  const result = { bytes: raw.length }
  function measure(fn) {
    const start = performance.now()
    const value = fn()
    return [value, Math.round(performance.now() - start)]
  }
  const [{ doc }, readMs] = measure(() => readExisting(file))
  const [{ components }, describeMs] = measure(() => describeLibrary(doc))
  Object.assign(result, {
    readMs,
    describeMs,
    layers: doc.pages.flatMap(entries).length,
    components: Object.keys(components).length,
  })
  console.error({ readMs, describeMs })
  server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', () => errors.push('page error'))
  const docs = []
  page.on('response', (r) => {
    if (r.url().startsWith(origin + '/api/document')) docs.push(r.status())
  })
  await page.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(origin + '/')
      ? route.continue()
      : route.abort(),
  )
  await page.goto(origin)
  await page.locator('.library-trigger').waitFor()
  result.chrome = browser.version()
  docs.length = 0
  const times = await page.evaluate(async () => {
    const frames = () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()))),
      )
    const samples = {}
    async function time(key, fn) {
      await frames()
      const start = performance.now()
      fn()
      const ms = Math.round((await frames()) - start)
      ;(samples[key] ??= []).push(ms)
    }
    await time('open', () => document.querySelector('.library-trigger').click())
    const tabs = [...document.querySelectorAll('.dialog button')]
    await time('tab', () => tabs.find((e) => e.textContent === '컴포넌트').click())
    const list = () => [...document.querySelectorAll('.library-results button')]
    if (list().length < 5) throw Error('컴포넌트 목록 확인')
    for (const i of [1, 2, 3, 4, 0]) {
      await time('select', () => list()[i].click())
      if (!document.querySelector('.library-preview svg')) throw Error('미리보기 누락')
    }
    const field = document.querySelector('[aria-label="라이브러리 검색"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    for (const q of ['a', 'ab', '']) {
      await time('search', () => {
        setter.call(field, q)
        field.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    return samples
  })
  await page.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  assert(docs.every((status) => status === 304))
  assert(raw.equals(readFileSync(file)))
  console.log(JSON.stringify({ ...result, ...times, documentResponses: docs }, null, 2))
} finally {
  await browser?.close()
  server?.kill()
  rmSync(dir, { recursive: true, force: true })
}
