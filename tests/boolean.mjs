import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { write } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-boolean-'))
console.log(dir)
const file = join(dir, 'boolean.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4431',
}
const origin = 'http://127.0.0.1:' + env.PORT
const cli = (...args) => execFileSync(process.execPath, ['cli.ts', ...args], { env, stdio: 'pipe' })
const raw = () => readFileSync(file, 'utf8')
const cards = () => JSON.parse(raw()).pages[0].children
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let page, server
try {
  console.log(browser.version())
  page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  const labels = ['합집합', '차집합', '교집합']
  const frames = labels.map((name, i) =>
    make('frame', {
      id: 'board' + i,
      name,
      x: 230 * i,
      y: 0,
      w: 210,
      h: 170,
      fill: '#FFFCF7',
      children: [
        make('rect', {
          name: '바탕',
          id: 'a' + i,
          x: 30,
          y: 35,
          w: 100,
          h: 80,
          fill: ['#5A47BD', '#D35330', '#117766'][i],
        }),
        make('rect', {
          name: '덮개',
          id: 'b' + i,
          x: 80,
          y: 55,
          w: 100,
          h: 80,
          fill: '#EBAA49',
          opacity: 0.8,
        }),
      ],
    }),
  )
  frames.push(
    make('frame', {
      id: 'ring',
      name: '구멍과 분리된 영역',
      x: 0,
      y: 230,
      w: 670,
      h: 180,
      fill: '#FFFCF7',
      children: [
        make('rect', {
          id: 'outer',
          name: '티켓',
          x: 45,
          y: 30,
          w: 240,
          h: 120,
          radius: 24,
          fill: '#294569',
        }),
        make('ellipse', { id: 'inner', name: '원', x: 190, y: 52, w: 76, h: 76, fill: '#FFD477' }),
        make('rect', {
          id: 'separate',
          name: '다른 조각',
          x: 410,
          y: 30,
          w: 120,
          h: 120,
          radius: 28,
          rotation: 12,
          fill: '#E89885',
        }),
      ],
    }),
  )
  write(
    { version: 1, name: '도형 연산', pages: [{ id: 'p', name: '윤곽', children: frames }] },
    null,
    file,
  )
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
  await page.goto(origin)
  const bundle = await (await page.request.get(origin + '/app.js')).text()
  for (const name of ['clipper', 'jsbn']) {
    const notice = readFileSync('assets/' + name + '-LICENSE.txt', 'utf8')
    assert.ok(bundle.replace(/^\/\/ /gm, '').includes(notice), name + ' 라이선스 누락')
  }
  assert.ok(bundle.includes('Copyright (c) 2005-2009  Tom Wu'))

  const shape = (id) => page.locator('g[data-layer="' + id + '"]')
  const pick = async (a, b) => {
    await shape(b).click({ position: { x: 34, y: 35 } })
    await shape(a).click({ position: { x: 14, y: 24 }, modifiers: ['Shift'] })
  }
  const undo = () => save(() => page.keyboard.press('Control+z'))
  const redo = () => save(() => page.keyboard.press('Control+Shift+z'))
  const outlines = page.locator('.multi-outline')
  for (const [i, name] of labels.entries()) {
    await pick('a' + i, 'b' + i)
    assert.equal(await outlines.count(), 2)
    const before = raw()
    if (i === 0) {
      await right.hover()
      await page.mouse.wheel(0, 90)
      for (const title of labels) await front(button(title))
      await snap('controls')
    }
    await save(() => button(name).click())
    const after = raw(),
      result = cards()[i].children[0]
    assert.equal(result.type, 'path')
    assert.equal(result.name, name)
    assert.deepEqual(
      [result.w, result.h],
      [
        [150, 100],
        [100, 80],
        [50, 60],
      ][i],
    )
    assert.equal(cards()[i].children.length, 1)
    await undo()
    assert.equal(raw(), before)
    assert.equal(await outlines.count(), 2)
    await redo()
    assert.equal(raw(), after)
    assert.equal(await outlines.count(), 0)
    await front(button('점 편집'))
  }
  await pick('outer', 'separate')
  const original = raw()
  await button('교집합').click()
  await page.getByText('연산 결과가 비어 있습니다.', { exact: false }).waitFor()
  assert.equal(raw(), original)
  assert.equal(await outlines.count(), 2)
  await pick('outer', 'inner')
  await save(() => button('차집합').click())
  const ring = cards()[3].children[0]
  assert.equal(ring.vector.d.match(/M/g).length, 2)
  const path = join(dir, 'ring.svg')
  cli('export', path, '--id', ring.id)
  for (const format of ['SVG', 'PNG']) {
    await button('내보내기').click()
    await field('파일 형식').selectOption(format)
    if (format === 'PNG') await field('출력 배율').selectOption('1')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(format + ' 내보내기').click(),
    ])
    const bytes = readFileSync(await download.path())
    if (format === 'SVG') assert(bytes.equals(readFileSync(path)))
    else {
      const pixels = await page.evaluate(async (data) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + data
        await img.decode()
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height
        const ctx = c.getContext('2d')
        ctx.drawImage(img, 0, 0)
        return [img.width, img.height, ...[50, 183].map((x) => ctx.getImageData(x, 60, 1, 1).data[3])]
      }, bytes.toString('base64'))
      assert.deepEqual(pixels, [240, 120, 255, 0])
      console.log(pixels)
    }
  }
  await page.reload()
  await shape(ring.id).waitFor()
  await snap('results')
  await pick(ring.id, 'separate')
  await save(() => button('합집합').click())
  assert.equal(cards()[3].children[0].vector.d.match(/M/g).length, 3)
  await button('점 편집').click()
  assert.equal(await page.locator('[data-grip=anchor][data-index="0"]').count(), 3)
  await page.keyboard.press('Escape')
  await undo()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTitle('속성 패널', { exact: true }).click()
  await front(button('합집합'))
  await snap('mobile')
  assert.deepEqual(errors, [])
  console.log('F19 boolean passed')
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server?.kill()
}
