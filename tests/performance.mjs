import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir, cpus, totalmem, release } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make, prepare, entries } from '../src/model.ts'
import { serialize } from '../src/format.ts'
import { draw, svg } from '../src/render.ts'
import { write, readExisting, checkpoint } from '../store.ts'
import { historyAction } from '../application/history.ts'
import { version } from '../application/versions.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-perf-'))
console.log(dir)
const rounds = Number(process.env.FORMA_ROUNDS || 30),
  warmup = 2
assert(Number.isInteger(rounds) && rounds > 0)
const sha = (data) => createHash('sha256').update(data).digest('hex')
const viewport = { width: 1280, height: 800 }
const port = process.env.PORT || '4421'
const origin = 'http://127.0.0.1:' + port
const now = () => performance.now()
const report = {
  environment: {
    cpu: cpus()[0].model,
    cores: cpus().length,
    ram: totalmem(),
    platform: process.platform,
    release: release(),
    node: process.version,
    viewport,
    rounds,
    warmup,
  },
  cases: {},
}

function fixture(count, image) {
  const art = image
    ? 'data:image/png;base64,' + readFileSync('examples/knot.png').toString('base64')
    : ''
  const children = Array.from({ length: count }, (_, i) =>
    make(image && i === 1 ? 'image' : 'rect', {
      id: 'item' + i,
      name: '타일 ' + (i + 1),
      x: (i % 50) * 116,
      y: Math.floor(i / 50) * 90,
      w: 80,
      h: 60,
      radius: 8,
      fill: ['#395b85', '#edb184', '#749e9c', '#bb7681'][i % 4],
      ...(image && i === 1 ? { src: art } : {}),
    }),
  )
  return prepare({ version: 1, name: '타일', pages: [{ id: 'canvas', name: '작업', children }] })
}
function signature(doc) {
  const page = doc.pages[0]
  return {
    doc: sha(serialize(doc)),
    coordinates: sha(
      JSON.stringify(entries(page).map((e) => [e.layer.id, e.x, e.y, e.layer.w, e.layer.h])),
    ),
    svg: sha(svg(page.children, 'knot.png')),
  }
}
function summary(samples) {
  return Object.fromEntries(
    Object.keys(samples[0]).map((key) => {
      const sorted = samples.map((row) => row[key]).sort((a, b) => a - b)
      const n = sorted.length
      return [
        key,
        {
          median: +((sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2).toFixed(3),
          p95: +sorted[Math.ceil(n * 0.95) - 1].toFixed(3),
        },
      ]
    }),
  )
}
function stages(doc, file) {
  const row = {}
  const measure = (key, fn) => {
    const t = now(),
      result = fn()
    row[key] = now() - t
    return result
  }
  const copy = measure('clone', () => structuredClone(doc))
  measure('prepare', () => prepare(copy))
  measure('svg', () => copy.pages[0].children.map((l) => draw(l, true)).join(''))
  const bytes = measure('read', () => readFileSync(file))
  measure('revision', () => sha(bytes))
  return row
}

// Wait for the expected DOM change and a rendering opportunity. This measures
// browser frame delivery, not physical display latency.
function observe() {
  localStorage.setItem(
    'forma.view.1:' + JSON.stringify(['workspace', null, 'bench.json', 'canvas']),
    JSON.stringify({ w: 800, h: 740, id: 'item0', view: { x: 100, y: 120, z: 1 } }),
  )
  const layer = () => document.querySelector('.sheet g[data-layer="item0"]')
  const enter = () => performance.now()
  const afterFrame = (fn) => requestAnimationFrame(() => setTimeout(fn, 0))
  const wait = (start, ready, done) => {
    const listener = new MutationObserver(check)
    function check() {
      if (!ready()) return
      listener.disconnect()
      afterFrame(() => done(enter() - start))
    }
    listener.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'transform'],
    })
    check()
  }
  const xy = () => layer().getAttribute('transform')
  window.timing = {}
  wait(
    0,
    () => layer() && document.querySelector('.sheet').style.transform.includes('scale(1)'),
    (t) => (window.timing.open = t),
  )
  window.addEventListener(
    'wheel',
    (e) => {
      const sheet = document.querySelector('.sheet'),
        before = sheet.style.transform
      wait(
        e.timeStamp,
        () => sheet.style.transform !== before,
        (t) => (window.timing.pan = t),
      )
    },
    { capture: true, once: true },
  )
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.buttons !== 1 || window.moving) return
      window.moving = true
      const before = xy()
      wait(
        e.timeStamp,
        () => layer() && xy() !== before,
        (t) => (window.timing.drag = t),
      )
    },
    true,
  )
  window.addEventListener('pointerup', (e) => (window.released = e.timeStamp), true)
  const send = window.fetch
  window.fetch = async (...args) => {
    const res = await send(...args)
    if (args[1]?.method === 'PUT' && String(args[0]).startsWith('/api/document')) {
      window.puts = (window.puts ?? 0) + 1
      if (res.ok)
        res
          .clone()
          .json()
          .then(() => (window.timing.save = enter() - window.released))
    }
    return res
  }
  window.watchCLI = () => {
    const before = xy()
    wait(
      enter(),
      () => layer() && xy() !== before,
      (t) => (window.timing.cli = t),
    )
  }
}
async function bench(browser, key) {
  const path = join(dir, key)
  mkdirSync(path)
  const file = join(path, 'bench.json')
  const env = {
    ...process.env,
    PORT: port,
    FORMA_FILE: file,
    FORMA_PROJECT: undefined,
    FORMA_COPY: undefined,
  }
  const doc = fixture(parseInt(key), key.includes('image'))
  const { revision } = write(doc, null, file)
  const initial = signature(doc)
  const mark = checkpoint(file, revision, '편집 전')
  const parts = []
  for (let i = -warmup; i < rounds; i++) {
    const sample = stages(doc, file)
    if (i >= 0) parts.push(sample)
  }
  const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(15000)
  try {
    await new Promise((resolve, reject) => {
      server.stdout.once('data', resolve)
      server.once('exit', () => reject(Error('server stopped')))
    })
    await page.addInitScript(observe)
    const samples = []
    let x = 0,
      y = 0
    const wait = (field) => page.waitForFunction((k) => window.timing?.[k] !== undefined, field)
    for (let i = -warmup; i < rounds; i++) {
      if (i === -warmup) await page.goto(origin)
      else await page.reload()
      await wait('open')
      const first = page.locator('.sheet g[data-layer="item0"]')
      assert.equal(await first.getAttribute('transform'), 'translate(' + x + ' ' + y + ')')
      const old = sha(readFileSync(file))
      await page.mouse.move(552, 400)
      await page.mouse.wheel(0, 8)
      await wait('pan')
      const box = await first.boundingBox()
      const dx = x === 0 ? 16 : -16
      await page.mouse.move(box.x + 40, box.y + 30)
      await page.mouse.down()
      await page.mouse.move(box.x + 40 + dx, box.y + 30)
      await wait('drag')
      assert.equal(sha(readFileSync(file)), old)
      x += dx
      assert.equal(await first.getAttribute('transform'), 'translate(' + x + ' ' + y + ')')
      await page.mouse.up()
      await wait('save')
      assert.equal(await page.evaluate(() => window.puts), 1)
      assert.equal(JSON.parse(readFileSync(file)).pages[0].children[0].x, x)
      y = y === 0 ? 12 : 0
      await page.evaluate(() => window.watchCLI())
      execFileSync(process.execPath, ['cli.ts', 'set', 'item0', '--y', String(y)], { env })
      await wait('cli')
      assert.equal(await first.getAttribute('transform'), 'translate(' + x + ' ' + y + ')')
      const times = await page.evaluate(() => window.timing)
      if (i >= 0) samples.push(times)
      if (i === -1 || i % 10 === 9) console.log(key, i + 1, times)
    }
    // Use a distinct final edit so a no-op restore cannot pass the check.
    execFileSync(process.execPath, ['cli.ts', 'set', 'item0', '--x', '27'], { env })
    const last = readExisting(file)
    assert.equal(last.doc.pages[0].children[0].x, 27)
    const final = signature(last.doc)
    const restored = historyAction(file, { action: 'restore', id: mark.id, revision: last.revision })
    assert.deepEqual(signature(readExisting(file).doc), initial)
    assert.deepEqual(signature(version(file, restored.prior)), final)
    assert.deepEqual(errors, [])
    report.cases[key] = {
      bytes: readFileSync(file).length,
      initial,
      final,
      metrics: { ...summary(samples), ...summary(parts) },
      samples,
      parts,
    }
    writeFileSync(join(dir, 'results.json'), JSON.stringify(report, null, 2))
    console.log(key, report.cases[key].metrics)
  } catch (e) {
    console.error(key, errors, await page.evaluate(() => window.timing).catch(() => null))
    await page.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
    throw e
  } finally {
    await page.close()
    if (server.exitCode === null && !server.signalCode)
      await new Promise((resolve) => {
        server.once('exit', resolve)
        server.kill()
      })
  }
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
report.environment.chrome = browser.version()
try {
  for (const key of ['1000', '5000', '1000-image', '100']) await bench(browser, key)
} finally {
  await browser.close()
}
