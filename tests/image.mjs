import { imageSource } from '../src/sharedImages.ts'
import { pack, unpack } from '../application/bundle.ts'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { revision, write } from '../store.ts'
import { readFig } from '../src/figFile.ts'
import { unzipSync } from 'fflate'
import upng from '@pdf-lib/upng'
import { pngURL } from '../src/batch.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-image-'))
console.log(dir)
const file = join(dir, 'cards.json')
const env = {
  ...process.env,
  FORMA_FILE: file,
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4426',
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
  const src = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 200
    const ctx = c.getContext('2d')
    for (let x = 0; x < 400; x++) {
      ctx.fillStyle = 'rgb(' + Math.floor(x / 2) + ',120,210)'
      ctx.fillRect(x, 0, 1, 100)
      ctx.fillStyle = 'rgb(' + Math.floor(x / 2) + ',200,140)'
      ctx.fillRect(x, 100, 1, 100)
    }
    return c.toDataURL()
  })
  const avatar = make('image', { id: 'avatar', name: '아바타', w: 100, h: 100, src })
  const banner = make('image', {
    id: 'banner',
    name: '배너',
    x: 130,
    w: 300,
    h: 100,
    src,
    imageFocus: 'bottom',
  })
  write(
    { version: 1, name: '사진', pages: [{ id: 'p', name: '구도', children: [avatar, banner] }] },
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
  await page.locator('[data-layer="avatar"] > rect').click()
  const fit = field('이미지 표시 방식')
  await right.hover()
  await page.mouse.wheel(0, 220)
  await front(fit)
  const pixels = async (png) => {
    const path = join(dir, 'avatar.svg')
    cli('export', path, '--id', 'avatar')
    const svg = readFileSync(path)
    const api = await page.request.get(origin + '/api/export.svg?id=avatar')
    assert(svg.equals(await api.body()))
    return page.evaluate(
      async (data) => {
        const img = new Image()
        img.src = data
        await img.decode()
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(img, 0, 0)
        const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
        return [pixel(0, 0), pixel(99, 99), pixel(50, 24), pixel(50, 25), pixel(50, 74), pixel(50, 75)]
      },
      png
        ? 'data:image/png;base64,' + png.toString('base64')
        : 'data:image/svg+xml;base64,' + svg.toString('base64'),
    )
  }
  const center = await pixels()
  console.log('cover', center)
  assert(Math.abs(center[0][0] - 50) <= 1 && Math.abs(center[1][0] - 149) <= 1)
  await save(() => fit.selectOption('contain'))
  const contain = await pixels()
  assert.deepEqual(
    contain.slice(2).map((p) => p[3]),
    [0, 255, 255, 0],
  )
  await save(() => fit.selectOption('crop'))
  await save(() => field('이미지 초점').selectOption('top-right'))
  const zoom = field('이미지 확대')
  await front(zoom)
  await zoom.fill('200')
  await save(() => zoom.press('Enter'))
  const crop = await pixels()
  console.log('crop', crop)
  assert.deepEqual(crop.slice(0, 2), [
    [150, 120, 210, 255],
    [199, 120, 210, 255],
  ])
  await button('내보내기').click()
  await field('파일 형식').selectOption('PNG')
  await field('출력 배율').selectOption('1')
  const [download] = await Promise.all([page.waitForEvent('download'), button('PNG 내보내기').click()])
  assert.deepEqual(await pixels(readFileSync(await download.path())), crop)
  await page.reload()
  await page.locator('[data-layer="avatar"] > rect').click()
  assert.equal(await zoom.inputValue(), '200')
  await front(button('이미지 교체'))
  await snap('crop')
  const before = raw()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('이미지 교체').click()])
  await chooser.setFiles([])
  assert.equal(raw(), before)
  assert.deepEqual(cards()[1], banner)
  const restored = unpack(pack(JSON.parse(before)))
  assert.equal(restored.info.images.length, 1)
  assert.deepEqual(restored.doc, JSON.parse(before))
  const moved = join(mkdtempSync(join(tmpdir(), 'forma-moved-')), 'photos.json')
  write(restored.doc, null, moved)
  for (const id of ['avatar', 'banner']) {
    const original = join(dir, id + '.svg')
    const copy = join(dir, id + '-moved.svg')
    cli('export', original, '--id', id)
    execFileSync(process.execPath, ['cli.ts', 'export', copy, '--id', id], {
      env: { ...env, FORMA_FILE: moved },
    })
    assert(readFileSync(original).equals(readFileSync(copy)))
  }
  assert.throws(() => cli('set', 'avatar', '--imageZoom', '99'))
  assert.equal(raw(), before)
  cli('set', 'avatar', '--imageFit', 'crop', '--imageZoom', '200', '--imageFocus', 'top-right')
  assert.deepEqual(await pixels(), crop)
  const tint = [0.123, 0.031, 0.075, 0.43]
  cli('set', 'avatar', '--imageTint', JSON.stringify(tint))
  await page.reload()
  await page.locator('[data-layer="avatar"] image[filter]').waitFor()
  const tinted = await pixels()
  const mix = (p) =>
    p.map((v, i) => (i === 3 ? v : Math.round(v * (1 - tint[3]) + 255 * tint[i] * tint[3])))
  assert.deepEqual(tinted, crop.map(mix))
  for (const scale of [1, 2]) {
    const source = readFileSync(join(dir, 'avatar.svg'), 'utf8')
    const url = await page.evaluate(pngURL, { source, width: 100 * scale, height: 100 * scale })
    const png = Buffer.from(url.split(',')[1], 'base64')
    assert.equal(png.readUInt32BE(16), 100 * scale)
    assert.deepEqual((await pixels(png))[0], tinted[0])
  }
  assert.equal(cards()[0].src, src)
  cli('set', 'avatar', '--imageFit', 'contain', '--imageFocus', 'center')
  assert.deepEqual(
    (await pixels()).slice(2).map((p) => p[3]),
    [0, 255, 255, 0],
  )
  cli('set', 'avatar', '--imageTint', 'none', '--imageFit', 'crop', '--imageFocus', 'top-right')
  assert.deepEqual(await pixels(), crop)
  cli(
    'add',
    'ellipse',
    '--id',
    'circle',
    '--name',
    '원형',
    '--x',
    '230',
    '--w',
    '100',
    '--h',
    '100',
    '--fill',
    '#ff0000',
  )
  await page.reload()
  const initial = raw()
  await button('레이어 선택 배너').click()
  await button('레이어 선택 원형').click({ modifiers: ['Shift'] })
  await front(button('마스크 만들기'))
  assert.equal(await field('마스크 도형').inputValue(), 'circle')
  await save(() => button('마스크 만들기').click())
  const grouped = raw()
  const id = cards()[1].id
  assert.equal(cards()[1].maskId, 'circle')
  await save(() => page.keyboard.press('Control+z'))
  assert.equal(raw(), initial)
  await save(() => page.keyboard.press('Control+Shift+z'))
  assert.equal(raw(), grouped)
  await page.reload()
  await button('레이어 선택 마스크 그룹').click()
  await front(button('마스크 해제'))
  await snap('mask')
  await page.getByTitle('미리보기', { exact: true }).click()
  await page.locator('#preview-shape-' + id + ' ellipse').waitFor({ state: 'attached' })
  assert.equal(await page.locator('#shape-' + id).count(), 1)
  await page.keyboard.press('Escape')
  const path = join(dir, 'mask.svg')
  cli('export', path, '--id', id)
  for (const format of ['PNG', 'SVG']) {
    await button('내보내기').click()
    await field('파일 형식').selectOption(format)
    if (format === 'PNG') await field('출력 배율').selectOption('1')
    const [output] = await Promise.all([
      page.waitForEvent('download'),
      button(format + ' 내보내기').click(),
    ])
    const bytes = readFileSync(await output.path())
    if (format === 'SVG') assert(bytes.equals(readFileSync(path)))
    else {
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [100, 100])
      const samples = await pixels(bytes)
      assert.equal(samples[0][3], 0)
      assert.equal(samples[1][3], 0)
      assert.deepEqual(samples[4], [100, 200, 140, 255])
    }
  }
  assert.throws(() => cli('remove', 'circle'))
  assert.equal(raw(), grouped)
  await save(() => page.keyboard.press('ArrowDown'))
  await save(() => button('마스크 해제').click())
  const original = JSON.parse(initial).pages[0].children
  original[1].y++
  original[2].y++
  assert.deepEqual(cards(), original)
  await save(() => page.keyboard.press('Control+z'))
  assert.equal(cards()[1].maskId, 'circle')
  await save(() => page.keyboard.press('Control+Shift+z'))
  assert.deepEqual(cards(), original)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTitle('속성 패널', { exact: true }).click()
  await front(button('마스크 만들기'))
  await front(field('마스크 도형'))
  assert(await right.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await snap('mask-mobile')
  assert.deepEqual(errors, [])
  console.log('F18 passed')

  // Lossless 3x1 WebP with partially transparent, opaque and transparent pixels.
  const webp =
    'data:image/webp;base64,UklGRjgAAABXRUJQVlA4TCsAAAAvAgAAEBcgEEhxIPssEEgS2F9mOIFAktf+ABsRSNos+fY3D3C/E02I6H8AAA=='
  const images = [undefined, [1, 0, 0, 0.5], [1, 0, 0, 0.5]].map((imageTint, i) =>
    make('image', { id: 'webp' + i, x: i * 150, src: webp, imageTint }),
  )
  await page.goto('about:blank')
  write(
    { version: 1, name: '사진', pages: [{ id: 'p', name: '색상', children: images }] },
    revision(file),
    file,
  )
  const source = raw()
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.goto(origin)
  await button('내보내기').click()
  await button('Figma로 내보내기').click()
  await field('전체 문서').check()
  const [fig] = await Promise.all([
    page.waitForEvent('download'),
    button('Figma 파일 저장 (.fig)').click(),
  ])
  const bytes = new Uint8Array(readFileSync(await fig.path()))
  assert.equal(Object.keys(unzipSync(bytes)).filter((k) => /^images\/[^/]+$/.test(k)).length, 2)
  const result = await readFig(bytes.buffer, '사진.fig')
  const [plain, red, copy] = result.pages[0].children
  assert.equal(red.src, copy.src)
  function rgba(layer) {
    const dataUrl = imageSource(layer.src, result.images)
    assert.match(dataUrl, /^data:image\/png;base64,/)
    const png = Uint8Array.from(Buffer.from(dataUrl.split(',')[1], 'base64'))
    const data = new Uint8Array(upng.default.toRGBA8(upng.default.decode(png.buffer))[0])
    assert.equal(data[11], 0)
    return [...data.slice(0, 8)]
  }
  assert.deepEqual(rgba(plain), [13, 71, 209, 129, 201, 99, 12, 255])
  assert.deepEqual(rgba(red), [134, 36, 105, 129, 228, 50, 6, 255])
  assert.equal(raw(), source)
  assert.deepEqual(errors, [])
  console.log('F41 WebP, alpha, tint and duplicate references passed')

  await page.goto('about:blank')
  write(
    {
      version: 1,
      name: '공유',
      images: { 'image-1': src },
      pages: [
        {
          id: 'p',
          name: '목록',
          children: [avatar, banner].map((l) => ({ ...l, src: 'asset:image-1' })),
        },
      ],
    },
    revision(file),
    file,
  )
  await page.goto(origin)
  await page.locator('[data-layer="avatar"] > rect').click()
  await page.locator('.sheet defs image').first().waitFor({ state: 'attached' })
  assert.equal(await page.locator('.sheet use').count(), 2)
  assert.deepEqual(await pixels(), center)
  await save(() => fit.selectOption('contain'))
  assert.deepEqual(await pixels(), contain)
  await save(() => fit.selectOption('crop'))
  await save(() => field('이미지 초점').selectOption('top-right'))
  await zoom.fill('200')
  await save(() => zoom.press('Enter'))
  assert.deepEqual(await pixels(), crop)
  assert.deepEqual(JSON.parse(raw()).images, { 'image-1': src })
  await snap('shared-images')
  assert.deepEqual(errors, [])
  console.log('F41 shared image viewports, CLI, SVG and edits passed')
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server?.kill()
}
