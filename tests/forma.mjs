import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'

const dir = mkdtempSync(join(tmpdir(), 'forma-design-'))
const env = {
  ...process.env,
  PORT: '4406',
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
const run = (project, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_PROJECT: project },
      encoding: 'utf8',
      stdio: 'pipe',
      maxBuffer: 8 * 1024 * 1024,
    }),
  )
const cli = (...args) => run('forma', ...args)
const origin = 'http://127.0.0.1:' + env.PORT
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const original = readFileSync(env.FORMA_FILE)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const front = async (locator) =>
    assert(
      await locator.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      }),
    )
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  }
  const open = async (name) => {
    await page.locator('.project .trigger').click()
    await front(button(name))
    await button(name).click()
    await page.locator('.selection').waitFor()
  }
  await page.goto(origin)
  await open('Forma 디자인 열기')
  await page.locator('g[data-layer="editor-screen"]').waitFor()
  await snap('editor')
  const url = (action) => origin + '/api/' + action + '?project=forma'
  const get = async (action) => (await page.request.get(url(action))).json()
  const post = async (data) =>
    page.request.post(url('operations'), { data, headers: { Origin: origin } })
  const { file, ...outline } = cli('list')
  assert.deepEqual(await get('layers'), outline)
  assert.equal(file, env.FORMA_DESIGN_FILE)
  const id = 'editor-screen'
  assert.deepEqual(
    await (await page.request.get(url('preview') + '&id=' + id + '&w=1100')).json(),
    cli('preview', id, '--w', '1100'),
  )
  const ops = [{ op: 'set', id: 'poster-title', props: { text: 'New bloom' } }]
  assert.equal(
    (
      await post({ revision: outline.revision, ops: [...ops, { op: 'remove', id: 'missing' }] })
    ).status(),
    400,
  )
  assert.equal(
    (await page.request.post(url('operations'), { data: { revision: outline.revision, ops } })).status(),
    404,
  )
  assert.equal((await page.request.get(url('document') + '&copy=unknown')).status(), 400)
  assert.equal((await page.request.get(origin + '/api/document?project=../file')).status(), 400)
  assert.equal((await post({ revision: outline.revision, ops, dryRun: true })).status(), 400)
  const applied = await post({ revision: outline.revision, ops })
  assert.equal(applied.status(), 200)
  assert.equal((await post({ revision: outline.revision, ops })).status(), 409)
  assert.equal(cli('get', 'poster-title').text, 'New bloom')
  await page.locator('g[data-layer="poster-title"]').getByText('New bloom').waitFor()
  await page.locator('.pages .row').getByText('디자인 시스템').click()
  await page.locator('g[data-layer="system-board"]').waitFor()
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await snap('system')
  await page.locator('g[data-layer="type-title"]').dblclick()
  await page.locator('.inline-text textarea').fill('수정한 제목')
  await button('적용').click()
  await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  await page.reload()
  assert.equal(cli('get', 'type-title').text, '수정한 제목')
  const output = join(dir, 'system.svg')
  cli('export', output, '--page', 'system')
  assert.match(readFileSync(output, 'utf8'), /수정한 제목/)
  const svg = await page.request.get(url('export.svg') + '&page=system')
  assert.deepEqual(await svg.body(), readFileSync(output))
  const detail = await (await page.request.get(url('layer') + '&id=type-title')).json()
  assert.deepEqual(detail.layer, cli('get', 'type-title'))
  await page.locator('.pages .row').getByText('디자인 시스템').click()
  await page.locator('g[data-layer="type-title"]').getByText('수정한 제목').waitFor()
  const opsFile = join(dir, 'plan.json')
  writeFileSync(
    opsFile,
    JSON.stringify([{ op: 'set', id: 'type-title', props: { text: '변경 계획 적용' } }]),
  )
  const oldTime = statSync(env.FORMA_DESIGN_FILE, { bigint: true }).mtimeNs
  const plan = cli('plan', opsFile, '--revision', detail.revision)
  assert.equal(statSync(env.FORMA_DESIGN_FILE, { bigint: true }).mtimeNs, oldTime)
  assert.deepEqual(plan.direct, ['type-title'])
  assert.equal((await get('document')).revision, plan.baseRevision)
  const committed = cli('apply', opsFile, '--revision', plan.baseRevision, '--plan', plan.planId)
  assert.deepEqual(committed.changes, plan.changes)
  await page.locator('g[data-layer="type-title"]').getByText('변경 계획 적용').waitFor()
  cli('export', output, '--page', 'system')
  assert.match(readFileSync(output, 'utf8'), /변경 계획 적용/)
  assert.equal((await get('document')).revision, committed.revision)
  await page.locator('.pages .row').getByText('CLI 공개 설정').click()
  await page.locator('g[data-layer="cli-screen"]').waitFor()
  await page.emulateMedia({ colorScheme: 'dark' })
  await snap('dark')
  await button('CLI').click()
  const planExample = page.locator('.command').filter({ hasText: 'node cli.ts plan 작업.json' })
  await planExample.scrollIntoViewIfNeeded()
  await front(planExample.getByRole('button'))
  await snap('plan')
  await button('조회만').click()
  const save = async () => {
    await button('설정 저장').click()
    await page.getByRole('status').filter({ hasText: '저장했습니다' }).waitFor()
  }
  await save()
  assert.deepEqual(cli('tools').commands, [
    'list',
    'get',
    'preview',
    'validate',
    'tokens',
    'components',
    'links',
    'inspect',
    'audit',
    'font-check',
  ])
  assert.throws(() => cli('remove', 'poster-title'), /허용/)
  assert.throws(() => cli('plan', opsFile), /허용/)
  assert.equal(await planExample.count(), 0)
  assert.equal(run('workspace', 'tools').commands.includes('remove'), true)
  await snap('permissions')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 610 })
  await page.emulateMedia({ colorScheme: 'light' })
  await button('CLI').click()
  await button('모두 끄기').click()
  const toggle = page.getByRole('switch', { name: '문서 조회' })
  await toggle.focus()
  await page.keyboard.press('Space')
  assert(await toggle.isChecked())
  await front(toggle)
  await snap('mobile')
  await page.keyboard.press('Space')
  const dialog = page.getByRole('dialog')
  await dialog.hover()
  await page.mouse.wheel(0, 700)
  await page.waitForFunction(() => document.querySelector('.dialog').scrollTop > 0)
  assert.equal(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await save()
  assert.deepEqual(cli('tools').commands, [])
  assert.throws(() => cli('list'), /허용/)
  await button('전체 허용').click()
  await save()
  await planExample.scrollIntoViewIfNeeded()
  await front(planExample.getByRole('button'))
  assert.equal(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  const flags = page.locator('.command').filter({ hasText: '--plan 계획ID' }).locator('code span')
  assert.deepEqual(await flags.allTextContents(), ['--revision', '--plan'])
  assert(await flags.evaluateAll((items) => items.every((el) => el.getClientRects().length === 1)))
  const warning = dialog.getByText(/외부 AI가 읽은 내용/)
  assert.equal(await warning.count(), 0)
  await button('권한 도움말').scrollIntoViewIfNeeded()
  const toggleBox = await toggle.boundingBox()
  const scroll = await dialog.evaluate((el) => [el.scrollTop, el.scrollHeight])
  await button('권한 도움말').click()
  assert.deepEqual(await toggle.boundingBox(), toggleBox)
  assert.deepEqual(await dialog.evaluate((el) => [el.scrollTop, el.scrollHeight]), scroll)
  assert(await warning.isVisible())
  await snap('cli-notice')
  await button('권한 도움말').press('Enter')
  assert.equal(await warning.count(), 0)
  assert(await toggle.isChecked())
  await planExample.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => (window.copiedCommand = text) },
    })
  })
  await planExample.getByRole('button').click()
  assert.equal(
    await page.evaluate(() => window.copiedCommand),
    await planExample.locator('code').textContent(),
  )
  await snap('plan-small')
  console.log('F14 · CLI plan, apply, editor refresh, SVG, permissions and command scroll passed')
  assert.equal(cli('get', 'type-title').text, '변경 계획 적용')
  await page.keyboard.press('Escape')
  // A stale edit leaves a draft. Switching away via the project menu must be blocked.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('.project .trigger').click()
  await button('문서 이름 변경').click()
  await page.locator('.dialog input').fill('저장하지 않은 제목')
  cli('set', 'type-title', '--text', '외부 변경')
  await button('적용').click()
  await page.locator('.warning').waitFor()
  await page.locator('.project .trigger').click()
  assert(await button('기본 작업 열기').isDisabled())
  await page.keyboard.press('Escape')
  page.once('dialog', (dialog) => dialog.accept())
  await button('파일 다시 열기').click()
  await page.waitForSelector('.warning', { state: 'hidden' })
  await page.locator('g[data-layer="editor-screen"]').waitFor()
  await page.setViewportSize({ width: 390, height: 610 })
  await open('기본 작업 열기')
  await page.locator('g[data-layer="desktop"]').waitFor()
  assert(await page.getByTitle('실행 취소', { exact: true }).isDisabled())
  assert.deepEqual(readFileSync(env.FORMA_FILE), original)
  assert.deepEqual(errors, [])
  console.log('F33 · project switch, API, CLI policy, SVG, scroll and keyboard passed')
} finally {
  await browser?.close()
  server.kill()
}
