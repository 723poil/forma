import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'
import { changeLibrary } from '../src/library.ts'
import { write } from '../store.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-themes-'))
const env = {
  ...process.env,
  PORT: '4435',
  FORMA_FILE: join(dir, 'theme.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
function card(id, x) {
  return make('frame', {
    id,
    x,
    w: 320,
    h: 178,
    radius: 18,
    name: id === 'day' ? '라이트 카드' : '다크 카드',
    fill: '#ffffff',
    children: [
      make('ellipse', { id: id + '-pin', name: '표시', x: 26, y: 28, w: 16, h: 16, fill: '#df8667' }),
      make('text', {
        id: id + '-label',
        name: '분류',
        text: 'DESIGN STUDIO',
        x: 52,
        y: 28,
        w: 230,
        h: 20,
        fontSize: 12,
        weight: 600,
        tracking: 1.4,
      }),
      make('text', {
        id: id + '-title',
        name: '제목',
        text: '이번 주 프로젝트',
        x: 24,
        y: 73,
        w: 276,
        h: 42,
        fontSize: 28,
        weight: 700,
      }),
      make('text', {
        id: id + '-date',
        name: '기간',
        text: '12월 21일 — 12월 27일',
        x: 26,
        y: 124,
        w: 260,
        h: 24,
        fontSize: 15,
      }),
    ],
  })
}
const doc = changeLibrary(
  {
    version: 1,
    name: '테마 비교',
    pages: [{ name: '카드', id: 'home', children: [card('day', 0), card('night', 360)] }],
  },
  [
    { op: 'init' },
    { op: 'token', id: 'edge', token: { type: 'color', name: '윤곽', value: '#cfbbc3' } },
  ],
)
write(doc, null, env.FORMA_FILE)
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const panel = page.locator('.theme-fields')
  const mode = (name) => panel.getByRole('button', { name, exact: true })
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const save = async (action) => {
    const pending = page.waitForResponse(
      (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
    )
    const [response] = await Promise.all([pending, action()])
    assert.equal(response.status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor({ state: 'attached' })
  }
  const snap = async (name) => {
    await page.mouse.move(80, 60)
    await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  }
  await page.goto('http://127.0.0.1:' + env.PORT)
  await button('공유 스타일 추가').click()
  await field('스타일 이름').fill('프로젝트 카드')
  await field('공유 채우기').selectOption('panel')
  await field('공유 글자색').selectOption('ink')
  await field('공유 테두리').selectOption('edge')
  await panel.getByTitle('효과 추가').click()
  await field('공유 그림자 색').selectOption('accent')
  await snap('editing')
  await save(() => button('만들고 연결').click())
  const key = cli('get', 'day').sharedStyle
  assert(key)
  await page.locator('.caption[data-layer="night"]').click()
  await panel.getByText('스타일 없음').waitFor({ state: 'attached' })
  await page.waitForFunction(() => document.querySelectorAll('.theme-fields').length === 1)
  await save(() => field('공유 스타일').selectOption(key))
  await save(() => mode('다크').click())
  assert.deepEqual(cli('tokens').styleUses[key], ['day', 'night'])
  assert.equal(await layer('day-title').locator('text').getAttribute('fill'), '#2b252a')
  assert.equal(await layer('night-title').locator('text').getAttribute('fill'), '#fffefe')
  assert.equal(cli('get', 'night-pin').fill, '#df8667')
  assert.equal(cli('get', 'night').effects[0].color, '#e2b5c6')
  await panel.getByText(/다크 값이 없어/).waitFor()
  await panel.scrollIntoViewIfNeeded()
  await snap('cards')
  const before = raw()
  await button('라이브러리').click()
  const library = page.locator('.dialog.library')
  const inLibrary = (name) => library.getByRole('button', { name, exact: true })
  await inLibrary('스타일').click()
  await field('스타일 검색').fill('카드')
  await field('스타일 종류').selectOption('효과')
  await library.getByText('프로젝트 카드', { exact: true }).first().click()
  assert.equal(await library.locator('.library-refs button').filter({ hasText: '카드' }).count(), 2)
  await snap('styles')
  await inLibrary('공유 스타일 편집').click()
  assert(await inLibrary('공유 스타일 삭제').isDisabled())
  await library.getByLabel('스타일 이름', { exact: true }).fill('취소할 이름')
  await inLibrary('스타일 취소').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await inLibrary('스타일').focus()
  await page.keyboard.press('Enter')
  const usage = library.locator('.library-refs button').filter({ hasText: '다크 카드' }).first()
  await usage.scrollIntoViewIfNeeded()
  assert(
    await usage.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }),
  )
  await snap('styles-mobile')
  await usage.click()
  await library.waitFor({ state: 'detached' })
  await page.setViewportSize({ width: 1440, height: 900 })
  assert.equal(raw(), before)
  await page.getByTitle('미리보기', { exact: true }).click()
  await field('미리보기 모드').selectOption('light')
  await page.locator('.dialog.preview text[fill="#2b252a"]').first().waitFor()
  await snap('preview')
  await page.keyboard.press('Escape')
  assert.equal(raw(), before)
  assert.equal(cli('preview', 'night', '--mode', 'light').frame.fill, '#ffffff')
  assert.equal(cli('tokens', '--layer', 'night').mode, 'dark')
  const dest = join(dir, 'dark.svg')
  cli('export', dest, '--id', 'night', '--mode', 'dark')
  assert(readFileSync(dest, 'utf8').includes('#342c31'))
  assert.equal(raw(), before)
  async function download(format, theme) {
    await button('내보내기').first().click()
    await field('파일 형식').selectOption(format)
    await field('출력 모드').selectOption(theme)
    if (format === 'PNG' && theme === 'dark') {
      const scale = await field('출력 배율').boundingBox()
      const range = await field('출력 범위').boundingBox()
      const mode = await field('출력 모드').boundingBox()
      assert.equal(mode.y, range.y)
      assert.equal(mode.x, scale.x)
      await snap('export')
    }
    const result = page.waitForEvent('download')
    await button(format + ' 내보내기').click()
    return readFileSync(await (await result).path())
  }
  for (const theme of ['light', 'dark']) {
    const svg = await download('SVG', theme)
    cli('export', dest, '--id', 'night', '--mode', theme)
    assert(svg.equals(readFileSync(dest)))
    const png = await download('PNG', theme)
    const pixel = await page.evaluate(async (raw) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + raw
      await img.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(img, 0, 0)
      return [...ctx.getImageData(18, 18, 1, 1).data]
    }, png.toString('base64'))
    assert.deepEqual(pixel, theme === 'dark' ? [52, 44, 49, 255] : [255, 255, 255, 255])
  }
  assert.equal(raw(), before)
  await button('공유 스타일 편집').click()
  assert(await button('공유 스타일 삭제').isDisabled())
  const blur = panel.getByLabel('효과 1 흐림', { exact: true })
  await blur.fill('18')
  await blur.press('Tab')
  await save(() => button('모두 적용').click())
  for (const id of ['day', 'night']) assert.equal(cli('get', id).effects[0].blur, 18)
  await save(() => page.keyboard.press('Control+z'))
  assert.equal(cli('get', 'day').effects[0].blur, 8)
  await save(() => page.keyboard.press('Control+Shift+z'))
  await page.reload()
  await layer('night').waitFor()
  assert.equal(cli('get', 'night').effects[0].blur, 18)
  assert.equal(await layer('night-title').locator('text').getAttribute('fill'), '#fffefe')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTitle('속성 패널', { exact: true }).click()
  await panel.waitFor()
  await panel.hover()
  await page.mouse.wheel(0, 95)
  await mode('다크').scrollIntoViewIfNeeded()
  assert(
    await mode('다크').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    }),
  )
  await save(() => mode('라이트').click())
  await save(() => mode('다크').click())
  await snap('mobile')
  await page.keyboard.press('Escape')
  const designMode = field('시안 모드')
  for (const width of [360, 390, 651, 901, 1101, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const mode = await designMode.boundingBox()
    const zoom = await page.locator('.zoom').boundingBox()
    assert.equal(mode.y, zoom.y)
    assert.equal(mode.height, zoom.height)
    assert(zoom.x - mode.x - mode.width >= 8)
    assert(mode.x >= 0)
    for (const control of [designMode, page.locator('.project .trigger')]) {
      assert(
        await control.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.width > 20 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
        }),
        String(width),
      )
    }
  }
  const original = raw()
  await designMode.click()
  assert.equal(await page.locator('.mode-menu [aria-pressed=true]').innerText(), '라이트')
  const icons = await page
    .locator('.mode-menu button svg:first-child')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x))
  assert.equal(icons[0], icons[1])
  await snap('floating-mode')
  await page.keyboard.press('Escape')
  await designMode.click()
  await page.mouse.click(5, 5)
  await page.locator('.mode-menu').waitFor({ state: 'detached' })
  assert.equal(raw(), original)
  await page.locator('.project .trigger').click()
  await button('환경 설정').click()
  await field('앱 테마').selectOption('dark')
  await snap('preferences')
  await page.reload()
  assert.equal(await designMode.textContent(), '라이트')
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
  assert.equal(await scheme(), 'dark')
  assert.equal(raw(), original)
  await snap('dark-editor')
  await button('라이브러리').click()
  await page.locator('.library-create').waitFor()
  assert.equal(await page.locator('.dialog.library select[aria-label="시안 모드"]').count(), 0)
  await page.keyboard.press('Escape')
  await designMode.click()
  await page.keyboard.press('ArrowDown')
  await save(() => page.keyboard.press('Enter'))
  assert.equal(JSON.parse(raw()).library.mode, 'dark')
  assert.equal(await layer('day-title').locator('text').getAttribute('fill'), '#fffefe')
  await designMode.click()
  await save(() => page.locator('.mode-menu button').first().click())
  assert.equal(await scheme(), 'dark')
  assert.equal(await layer('night-title').locator('text').getAttribute('fill'), '#fffefe')
  await page.locator('.project .trigger').click()
  await button('환경 설정').click()
  await field('앱 테마').selectOption('light')
  assert.equal(await scheme(), 'light')
  await field('앱 테마').selectOption('system')
  assert.equal(await scheme(), 'light dark')
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('storage unavailable')
    }
  })
  await field('앱 테마').selectOption('dark')
  await page.getByText('앱 테마를 저장할 수 없습니다.').waitFor()
  assert.equal(await field('앱 테마').inputValue(), 'system')
  assert.equal(await scheme(), 'light dark')
  assert.deepEqual(errors, [])
  console.log('F22 passed')
} finally {
  await browser?.close()
  server.kill()
}
