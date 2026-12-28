import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-projects-ui-'))
console.log(dir)
const env = {
  ...process.env,
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4419',
}
const origin = 'http://127.0.0.1:' + env.PORT
const image = (color) =>
  'data:image/gif;base64,' +
  Buffer.from(
    '47494638396101000100800000' + color + 'ffffff2c00000000010001000002024401003b',
    'hex',
  ).toString('base64')
const images = [image('2455cf'), image('fa7655')]
const layers = images.map((src, i) =>
  make('image', { id: 'photo' + i, name: '표지.gif', src, x: i * 180 }),
)
layers.push(make('text', { text: '어느 여름', y: 120, font: 'Inter' }))
writeFileSync(
  env.FORMA_FILE,
  JSON.stringify({
    version: 1,
    name: '여행 기록',
    pages: [{ id: 'p', name: '여름', children: layers }],
  }),
)
const cli = (id, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_PROJECT: id },
      encoding: 'utf8',
    }),
  )
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (r) => {
    if (/^https?:/.test(r.request().url()) && new URL(r.request().url()).origin !== origin) {
      errors.push(r.request().url())
      return r.abort()
    }
    return r.continue()
  })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const field = (name) => page.getByLabel(name, { exact: true })
  const title = (name) => page.getByTitle(name, { exact: true }).first()
  const row = (id) => page.locator('[data-project="' + id + '"]')
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const front = async (el) => {
    await el.hover()
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    )
  }
  const save = async (fn) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('api/document')),
      fn(),
    ])
    assert.equal(res.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor({ state: 'attached' })
  }
  const menu = async () => {
    await page.locator('.project .trigger').click()
    await button('프로젝트 열기').click()
    await row('workspace').waitFor()
  }
  const change = async (fn) => {
    const prev = page.url()
    await Promise.all([page.waitForURL((url) => url.href !== prev), fn()])
    await page.locator('.project .trigger').waitFor()
    return new URL(page.url()).searchParams.get('project')
  }
  const list = () =>
    readdirSync(dir)
      .filter((x) => x.startsWith('forma-project-') && x.endsWith('.json'))
      .sort()
  const transform = () => page.locator('.sheet').evaluate((e) => e.style.transform)
  const recent = () =>
    page
      .locator('section[aria-label="최근 작업"] [data-project]')
      .evaluateAll((els) => els.map((el) => el.dataset.project))
  for (const query of ['project=../file', 'project=workspace&project=forma', 'copy=abc', 'path=x']) {
    assert.equal((await page.request.get(origin + '/api/projects?' + query)).status(), 400)
  }
  assert.equal(
    (
      await page.request.post(origin + '/api/projects', {
        headers: { origin: 'https://other.invalid' },
        data: { action: 'new', name: 'x' },
      })
    ).status(),
    403,
  )
  await page.goto(origin + '/?start')
  await front(button('새 문서'))
  await button('새 문서').click()
  await field('문서 이름').fill('여름 시안')
  const a = await change(() => field('문서 이름').press('Enter'))
  assert(a)
  const trigger = page.locator('.project .trigger')
  assert.equal(await trigger.locator('small').innerText(), '프로젝트 ID ' + a.slice(0, 8))
  await trigger.click()
  await front(button('Figma에서 가져오기'))
  await snap('document-menu')
  await page.keyboard.press('Escape')
  const get = (id) =>
    JSON.parse(readFileSync(join(dir, 'forma-project-' + id + '.json'))).pages[0].children
  assert.deepEqual(get(a), [])
  await title('사각형 (R)').click()
  await page.mouse.move(480, 300)
  await page.mouse.down()
  await page.mouse.move(620, 400, { steps: 8 })
  await save(() => page.mouse.up())
  const rect = get(a)[0]
  assert.equal(rect.type, 'rect')
  await title('확대').click()
  const zoomA = await transform()
  await menu()
  await button('다른 이름으로 저장').click()
  await page.keyboard.press('Escape')
  await row(a).waitFor()
  assert.equal(list().length, 1)
  await button('다른 이름으로 저장').click()
  const b = await change(() => button('저장').click())
  assert.notEqual(a, b)
  assert(await title('실행 취소').isDisabled())
  assert.notEqual(await transform(), zoomA)
  const width = field('너비')
  let resume
  const pause = new Promise((resolve) => {
    resume = resolve
  })
  await page.route('**/api/document?project=' + b, async (route) => {
    if (route.request().method() === 'PUT') await pause
    return route.continue()
  })
  await width.fill('233')
  await save(async () => {
    await width.press('Enter')
    await page.locator('.project .trigger').click()
    assert(await button('프로젝트 열기').isDisabled())
    assert(await button('Figma에서 가져오기').isDisabled())
    await page.keyboard.press('Escape')
    resume()
  })
  assert.equal(cli(b, 'get', rect.id).w, 233)
  assert.equal(cli(a, 'get', rect.id).w, rect.w)
  await save(() => title('실행 취소').click())
  assert.deepEqual(get(b), get(a))
  await save(() => title('다시 실행').click())
  await menu()
  assert.deepEqual(await recent(), [b, a])
  await front(row(a))
  await snap('projects')
  const recentGroup = page.locator('section[aria-label="최근 작업"]')
  await page.locator('section[aria-label="다른 문서"]').waitFor()
  const borders = await recentGroup.evaluate((group) => [
    getComputedStyle(group.lastElementChild).borderBottomWidth,
    getComputedStyle(group).borderBottomWidth,
  ])
  assert.deepEqual(borders, ['1px', '0px'])
  assert.equal(await change(() => row(a).click()), a)
  assert(await title('실행 취소').isDisabled())
  assert.equal(await transform(), zoomA)
  await page.reload()
  await menu()
  assert.deepEqual(await recent(), [a, b])
  await button('다른 이름으로 저장').click()
  cli(a, 'set', rect.id, '--w', '211')
  await button('저장').click()
  await page.getByRole('alert').filter({ hasText: '원본이 변경' }).waitFor()
  assert.equal(list().length, 2)
  assert.equal(get(a)[0].w, 211)
  await page.keyboard.press('Escape')
  await change(() => row('workspace').click())
  await title('CLI 공개 설정').click()
  await page.getByRole('switch', { name: '프로젝트 관리' }).click()
  await button('설정 저장').click()
  await page
    .getByText(/node cli.ts project list/)
    .first()
    .waitFor()
  assert.equal(cli('workspace', 'project', 'list').length, 3)
  await page.keyboard.press('Escape')
  await menu()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button('이동용 파일 저장').click(),
  ])
  const portable = JSON.parse(readFileSync(await download.path()))
  assert.deepEqual(Object.values(portable.images), images)
  portable.images = {}
  const upload = async () =>
    field('이동용 파일').setInputFiles({
      name: '여행.forma.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(portable)),
    })
  await upload()
  const open = button('새 프로젝트로 열기')
  await open.waitFor()
  assert(await open.isDisabled())
  await snap('relink')
  const connect = async (i) =>
    field('image-' + (i + 1) + ' 연결').setInputFiles({
      name: '표지.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from(images[i].split(',')[1], 'base64'),
    })
  await connect(1)
  await page.getByText(/이미지 1개를 연결/).waitFor()
  assert(await open.isDisabled())
  assert.equal(list().length, 2)
  await page.setViewportSize({ width: 390, height: 360 })
  const panel = page.locator('.dialog.projects')
  await panel.hover()
  await page.mouse.wheel(0, 420)
  await page.waitForFunction(() => document.querySelector('.dialog.projects').scrollTop > 0)
  await front(button('이미지 연결'))
  assert(await panel.evaluate((el) => el.scrollWidth === el.clientWidth))
  await snap('mobile')
  await connect(0)
  await front(open)
  const c = await change(() => open.click())
  assert.deepEqual(get(c), layers)
  assert.deepEqual(JSON.parse(readFileSync(env.FORMA_FILE)).pages[0].children, layers)
  assert.equal(list().length, 3)
  const svg = await (await page.request.get(origin + '/api/export.svg?project=' + c + '&page=p')).text()
  for (const src of images) assert(svg.includes(src))
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  await page.locator('g[data-layer="photo0"] image').waitFor()
  const colors = await page.locator('.sheet image').evaluateAll(async (nodes) =>
    Promise.all(
      nodes.map(async (node) => {
        const image = new Image()
        image.src = node.getAttribute('href')
        await image.decode()
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(image, 0, 0)
        return [...ctx.getImageData(0, 0, 1, 1).data]
      }),
    ),
  )
  assert.deepEqual(colors, [
    [36, 85, 207, 255],
    [250, 118, 85, 255],
  ])
  await page.mouse.click(360, 220)
  await snap('opened')
  await menu()
  assert.deepEqual(await recent(), [c, 'workspace', a, b])
  writeFileSync(env.FORMA_FILE, '{"version":1')
  await page.goto(origin)
  await button('프로젝트 열기').click()
  assert(await row('workspace').isDisabled())
  assert.equal(await change(() => row(b).click()), b)
  assert.equal(get(b)[0].w, 233)
  assert.equal(readFileSync(env.FORMA_FILE, 'utf8'), '{"version":1')
  assert.deepEqual(errors, [])
  console.log('F10 passed', rect.w, zoomA, list().length)
} catch (e) {
  await browser
    ?.contexts()[0]
    ?.pages()[0]
    ?.screenshot({ path: join(dir, 'failure.png') })
  throw e
} finally {
  await browser?.close()
  server.kill()
}
