import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
const dir = mkdtempSync(join(tmpdir(), 'forma-project-'))
const env = {
  ...process.env,
  PORT: '4408',
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
const run = (args, ops) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_PROJECT: 'workspace' },
      encoding: 'utf8',
      stdio: 'pipe',
      input: JSON.stringify(ops),
    }),
  )
const origin = 'http://127.0.0.1:' + env.PORT
const api = origin + '/api/library?project=workspace'
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const front = async (e) =>
    assert(
      await e.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      }),
    )
  const snap = async (file) =>
    page.screenshot({ path: join(dir, file + '.png'), animations: 'disabled' })
  const get = async () => (await page.request.get(api)).json()
  const apply = async (name = '변경 적용') => {
    const response = page.waitForResponse(
      (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
    )
    await button(name).click()
    assert.equal((await response).status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor()
  }
  await page.goto(origin)
  await button('라이브러리').waitFor()
  const old = await get()
  assert.equal(old.initialized, false)
  const editor = readFileSync(env.FORMA_DESIGN_FILE)
  const chrome = async () =>
    page.locator('header .primary').evaluate((el) => getComputedStyle(el).backgroundColor)
  const color = await chrome()
  await button('라이브러리').click()
  await front(button('라이브러리 만들기'))
  await snap('intro')
  await page.keyboard.press('Escape')
  assert.equal((await get()).revision, old.revision)
  await button('라이브러리').click()
  await apply('라이브러리 만들기')
  assert.equal(run(['tokens']).scope, 'project')
  await page.keyboard.press('Escape')
  for (const [title, initialized] of [
    ['실행 취소', false],
    ['다시 실행', true],
  ]) {
    const saved = page.waitForResponse(
      (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
    )
    await page.locator('.toolbar button[title="' + title + '"]').click()
    assert.equal((await saved).status(), 200)
    assert.equal((await get()).initialized, initialized)
  }
  await button('라이브러리').click()
  await button('토큰 추가').click()
  await field('새 ID').fill('brand-link')
  await field('정의 이름').fill('브랜드 링크')
  await field('별칭 대상').selectOption('action')
  await apply('만들기')
  assert.equal(run(['tokens', 'brand-link']).alias, 'action')
  await snap('alias')
  await button('컴포넌트').click()
  await button('변형 추가').click()
  await field('변형 ID').fill('large-pressed')
  await button('추가').click()
  await field('변형 이름').fill('크게 · 눌림')
  await field('배경 토큰').selectOption('brand-link')
  await field('반경 토큰').selectOption('pill')
  await field('하위 컴포넌트').selectOption('badge')
  await button('중첩 추가').click()
  await field('part-1 중첩 문구').fill('신규')
  await apply()
  await page.locator('.library-detail').evaluate((el) => (el.scrollTop = 0))
  await snap('variant')
  await page.locator('.library-results').getByText('카드', { exact: true }).click()
  await field('action 중첩 변형').selectOption('large-pressed')
  await field('action 중첩 문구').fill('신청하기')
  await apply()
  await snap('nested')
  await page.locator('.library-detail').evaluate((el) => (el.scrollTop = 0))
  await snap('card')
  await apply('페이지에 삽입')
  const data = await get()
  const [id] = data.instances.card
  const [nested] = data.instances.primary
  assert.deepEqual(data.parents.badge, ['primary.part-1'])
  assert.deepEqual(data.parents.primary, ['card.action'])
  assert.equal(run(['get', nested]).radius, 999)
  assert.equal(run(['get', nested]).children[0].text, '신청하기')
  await button('내보내기').click()
  await page.locator('.dialog.export select').nth(1).selectOption('3x')
  const pending = page.waitForEvent('download')
  await button('PNG 내보내기').click()
  const image = join(dir, 'centered.png')
  await (await pending).saveAs(image)
  const centers = await page.evaluate(async (png) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + png
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    function region(left, right, predicate) {
      const { data } = ctx.getImageData(left * 3, 48 * 3, (right - left) * 3, 28 * 3)
      const xs = [],
        ys = []
      for (let i = 0; i < data.length; i += 4)
        if (predicate(data[i + 1])) {
          xs.push(left + (((i / 4) % ((right - left) * 3)) + 0.5) / 3)
          ys.push(48 + (Math.floor(i / 4 / ((right - left) * 3)) + 0.5) / 3)
        }
      return [Math.min(...xs), Math.max(...xs), (Math.min(...ys) + Math.max(...ys)) / 2]
    }
    const label = region(78, 134, (g) => g > 155)
    const badge = region(135, 206, (g) => g > 155)
    const text = region(153, 181, (g) => g < 155)
    return { group: (label[0] + badge[1]) / 2, labelY: label[2], badgeY: badge[2], textY: text[2] }
  }, readFileSync(image).toString('base64'))
  console.log('중앙 정렬', centers)
  assert(Math.abs(centers.group - 140) < 1)
  for (const y of [centers.labelY, centers.textY, centers.badgeY]) assert(Math.abs(y - 62) < 1)
  await page.reload()
  await button('라이브러리').waitFor()
  await page.locator('g[data-layer="' + id + '"]').waitFor()
  const post = (ops, revision) =>
    page.request.post(api, { headers: { Origin: origin }, data: { revision, ops } })
  const op = { op: 'token', id: 'accent', token: { type: 'color', value: '#004477', dark: '#88ddff' } }
  assert.equal((await post([op], old.revision)).status(), 409)
  assert.equal(
    (await post([op, { op: 'variant', id: nested, variant: 'unknown' }], data.revision)).status(),
    400,
  )
  assert.equal((await get()).revision, data.revision)
  assert.throws(() => run(['library-apply', '-', '--revision', data.revision], [op]), /허용/)
  await button('CLI').click()
  await page.getByRole('switch', { name: '라이브러리 변경' }).click()
  await button('설정 저장').click()
  await page.getByRole('status').filter({ hasText: '저장했습니다' }).waitFor()
  await page.keyboard.press('Escape')
  const result = run(['library-apply', '-', '--revision', data.revision], [op])
  assert.equal((await get()).tokens['brand-link'].value, '#004477')
  assert.equal((await post([{ op: 'mode', id: 'dark' }], result.revision)).status(), 200)
  assert.equal(run(['get', nested]).fill, '#88ddff')
  await page.waitForFunction(
    (key) => document.querySelector('g[data-layer="' + key + '"] rect[fill="#88ddff"]'),
    nested,
  )
  assert.equal(await chrome(), color)
  assert.deepEqual(readFileSync(env.FORMA_DESIGN_FILE), editor)
  const svg = await page.request.get(origin + '/api/export.svg?id=' + id)
  const out = join(dir, 'card.svg')
  run(['export', out, '--id', id])
  assert.deepEqual(await svg.body(), readFileSync(out))
  assert.match(readFileSync(out, 'utf8'), /#88ddff/)
  await button('라이브러리').click()
  await button('컴포넌트').click()
  await button(nested).click()
  await button('라이브러리').click()
  await field('변형 선택').selectOption('disabled')
  await apply('선택에 변형 적용')
  assert.equal(run(['get', nested]).variant, 'disabled')
  await button('토큰').click()
  await field('선택 속성').selectOption('background')
  await apply('선택에 연결')
  assert.equal(run(['get', nested]).bindings.background, 'accent')
  await button('컴포넌트').click()
  await apply('초기화')
  assert.equal(run(['get', nested]).bindings, undefined)
  assert.equal(run(['get', nested]).fill, data.tokens.soft.dark)
  await page.keyboard.press('Escape')
  for (const format of ['JSON', 'PNG']) {
    await button('내보내기').click()
    await page.locator('.dialog.export select').first().selectOption(format)
    const down = page.waitForEvent('download')
    await button(format + ' 내보내기').click()
    const download = await down
    assert.equal(await download.failure(), null)
    if (format === 'JSON')
      assert.equal(
        JSON.parse(readFileSync(await download.path(), 'utf8')).library.tokens.action.alias,
        'accent',
      )
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({ width: 390, height: 680 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await button('라이브러리').click()
  const detail = page.locator('.library-detail')
  await detail.hover()
  await page.mouse.wheel(0, 1500)
  await page.waitForFunction(() => document.querySelector('.library-detail').scrollTop > 0)
  await front(button('페이지에 삽입'))
  assert.equal(await detail.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await snap('mobile')
  await page.setViewportSize({ width: 320, height: 570 })
  await front(button('페이지에 삽입'))
  assert.equal(await detail.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  assert.deepEqual(errors, [])
  console.log(
    'F35 · project library, nested variants, aliases, permissions, reload, mobile, downloads passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
