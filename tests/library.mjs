import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
const dir = mkdtempSync(join(tmpdir(), 'forma-library-'))
const env = {
  ...process.env,
  PORT: '4407',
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
      env: { ...env, FORMA_PROJECT: 'forma' },
      encoding: 'utf8',
      stdio: 'pipe',
      input: JSON.stringify(ops),
    }),
  )
const origin = 'http://127.0.0.1:' + env.PORT
const api = origin + '/api/library?project=forma'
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
  page.on('pageerror', (e) => errors.push(e.message))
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
    await (typeof name === 'string' ? button(name) : name).click()
    assert.equal((await response).status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor()
  }
  await page.goto(origin + '/?project=forma')
  await button('라이브러리').waitFor()
  await front(button('라이브러리'))
  await button('라이브러리').click()
  // The selected editor frame now opens its component definition.
  await button('토큰').click()
  await field('라이트 색상').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await snap('tokens')
  await button('badge.foreground').click()
  assert.equal(await field('정의 이름').inputValue(), '배지')
  await button('토큰').click()
  await field('라이브러리 검색').press('Tab')
  assert(await field('토큰 종류').evaluate((el) => document.activeElement === el))
  const before = await get()
  assert.deepEqual(before.tokens, run(['tokens']).tokens)
  assert.deepEqual(before.instances.primary, run(['components', 'primary']).instances)
  assert.equal(before.instances.primary.length, 3)
  const op = { op: 'token', id: 'radius-input', token: { type: 'radius', value: 13 } }
  assert.throws(() => run(['library-apply', '-', '--revision', before.revision], [op]), /허용/)
  const source = join(dir, 'backup.json')
  copyFileSync(env.FORMA_DESIGN_FILE, source)
  assert.throws(
    () => run(['restore', source, '--source-revision', before.revision, '--revision', before.revision]),
    /library-apply/,
  )
  await field('라이브러리 검색').fill('radius-input')
  await page.locator('.library-results button').first().click()
  await field('토큰 값').fill('1000')
  await button('변경 적용').click()
  await page.getByRole('alert').filter({ hasText: '999' }).waitFor()
  assert.equal((await get()).revision, before.revision)
  await field('토큰 값').fill('16')
  await apply()
  assert.equal(run(['tokens', 'radius-input']).value, 16)
  await button('컴포넌트').click()
  await field('반경 토큰').selectOption('radius-input')
  await field('배경 토큰').selectOption('accent')
  await apply()
  await snap('components')
  const attrs = async () =>
    page
      .locator('header .primary')
      .evaluate((el) => [getComputedStyle(el).borderRadius, getComputedStyle(el).backgroundColor])
  assert.deepEqual(await attrs(), ['16px', 'rgb(113, 71, 87)'])
  assert.equal(run(['get', 'primary']).radius, 16)
  await button('복제해서 만들기').click()
  await field('새 ID').fill('demo-button')
  await field('정의 이름').fill('테스트 버튼')
  await apply('만들기')
  await apply('페이지에 삽입')
  const [inserted] = run(['components', 'demo-button']).instances
  assert(inserted)
  await page.locator('g[data-layer="' + inserted + '"]').waitFor()
  await button('라이브러리').click()
  await apply('선택 분리')
  assert.deepEqual(run(['components', 'demo-button']).instances, [])
  await apply('정의 삭제')
  await page.keyboard.press('Escape')
  await page.reload()
  await button('라이브러리').waitFor()
  assert.deepEqual(await attrs(), ['16px', 'rgb(113, 71, 87)'])
  await button('CLI').click()
  await page.getByRole('switch', { name: '라이브러리 변경' }).click()
  await button('설정 저장').click()
  await page.getByRole('status').filter({ hasText: '저장했습니다' }).waitFor()
  await page.keyboard.press('Escape')
  const latest = await get()
  const result = run(['library-apply', '-', '--revision', latest.revision], [op])
  assert.equal((await get()).revision, result.revision)
  const post = (ops, revision) =>
    page.request.post(api, { headers: { Origin: origin }, data: { revision, ops } })
  assert.equal((await post([op], latest.revision)).status(), 409)
  assert.equal((await post([op, { op: 'deleteToken', id: 'ink' }], result.revision)).status(), 400)
  assert.equal((await get()).revision, result.revision)
  assert.equal(
    (
      await post(
        [
          { ...op, token: { ...op.token, value: 11 } },
          { op: 'token', id: 'header-height', token: { type: 'measure', value: 64 } },
        ],
        result.revision,
      )
    ).status(),
    200,
  )
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('header .primary')).borderRadius === '11px',
  )
  assert.equal(await page.locator('header').evaluate((el) => el.offsetHeight), 64)
  const output = join(dir, 'buttons.svg')
  run(['export', output, '--id', 'primary'])
  assert.match(readFileSync(output, 'utf8'), /rx="11"/)
  const svg = await page.request.get(origin + '/api/export.svg?project=forma&id=primary')
  assert.deepEqual(await svg.body(), readFileSync(output))
  await page.locator('.pages .row').getByText('디자인 시스템').click()
  await page.locator('[aria-current="page"][aria-label="페이지 열기 디자인 시스템"]').waitFor()
  await button('내보내기').click()
  const download = page.waitForEvent('download')
  await button('PNG 내보내기').click()
  assert.equal(await (await download).failure(), null)
  await page.setViewportSize({ width: 390, height: 680 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await button('라이브러리').click()
  await button('컴포넌트').click()
  const detail = page.locator('.library-detail')
  await detail.hover()
  await page.mouse.wheel(0, 500)
  await page.waitForFunction(() => document.querySelector('.library-detail').scrollTop > 0)
  assert.equal(await detail.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await front(button('페이지에 삽입'))
  await snap('mobile')
  await button('save').click()
  await page.locator('g[data-layer="save"]').waitFor()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(origin + '/?project=forma')
  await page.locator('.pages .row').getByText('편집기', { exact: true }).click()
  const editor = page.locator('.caption[data-layer="editor-screen"]')
  await editor.waitFor()
  assert.equal(await page.getByLabel('페이지 열기 다크 모드', { exact: true }).count(), 0)
  for (const [mode, stroke] of [
    ['라이트', '#2b252a'],
    ['다크', '#f3edf0'],
  ]) {
    await button('시안 모드').click()
    const option = page.locator('.mode-menu').getByRole('button', { name: mode })
    if ((await option.getAttribute('aria-pressed')) === 'true') await page.keyboard.press('Escape')
    else await apply(option)
    assert.equal(run(['get', 'base-158']).stroke, stroke)
    await editor.waitFor()
  }
  await page.reload()
  await editor.waitFor()
  assert.equal(run(['get', 'base-158']).stroke, '#f3edf0')
  await editor.click()
  await applyFrame('라이트')
  assert.equal(run(['get', 'base-158']).stroke, '#2b252a')
  async function applyFrame(name) {
    const control = page.locator('.theme-fields').getByRole('button', { name, exact: true })
    await control.scrollIntoViewIfNeeded()
    await front(control)
    await apply(control)
  }
  await applyFrame('상속')
  await button('라이브러리').click()
  await button('토큰').click()
  await button('layer:theme-demo-light-icon.stroke').click()
  await button('라이브러리').click()
  await field('선택 속성').selectOption('stroke')
  await field('라이브러리 검색').fill('muted')
  await page.locator('.library-results button').getByText('muted', { exact: true }).click()
  await apply('선택에 연결')
  assert.equal(run(['get', 'theme-demo-light-icon']).stroke, '#655b62')
  await field('라이브러리 검색').fill('tool-stroke')
  await page.locator('.library-results button').first().click()
  assert.equal(await field('선택 속성').inputValue(), 'strokeWidth')
  await apply('선택에 연결')
  await snap('icon-stroke')
  await page.reload()
  await button('라이브러리').waitFor()
  assert.equal(run(['get', 'theme-demo-light-icon']).strokeWidth, 1.8)
  assert.equal(run(['get', 'theme-demo-dark-icon']).strokeWidth, 1.75)
  await page.goto(origin + '/?project=forma&theme=default')
  await button('라이브러리').waitFor()
  assert.equal(await page.locator('header').evaluate((el) => el.offsetHeight), 60)
  await page.goto(origin)
  await button('CLI').waitFor()
  assert.equal((await attrs())[0], '11px')
  assert.deepEqual(errors, [])
  console.log(
    'F34 · definitions, CLI access, revisions, linked styles, insertion, detachment, SVG and PNG passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
