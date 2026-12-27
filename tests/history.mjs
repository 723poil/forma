import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-versions-'))
console.log(dir)
const env = {
  ...process.env,
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4420',
}
const origin = 'http://127.0.0.1:' + env.PORT
const layers = [
  make('text', { id: 'title', name: '표지 제목', text: '여름 여행', w: 380 }),
  ...Array.from({ length: 8 }, (_, i) =>
    make('rect', {
      id: 'box' + i,
      name: '사진 ' + (i + 1),
      x: (i % 4) * 106,
      y: 105 + Math.floor(i / 4) * 100,
      w: 95,
      h: 86,
      fill: i % 2 ? '#56739a' : '#e69b76',
    }),
  ),
]
writeFileSync(
  env.FORMA_FILE,
  JSON.stringify({
    version: 1,
    name: '여행 앨범',
    pages: [{ id: 'p', name: '표지', children: layers }],
  }),
)
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
let server, browser
async function start() {
  server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
}
async function stop() {
  if (server?.exitCode === null && server.signalCode === null)
    await new Promise((resolve) => {
      server.once('exit', resolve)
      server.kill()
    })
}
try {
  await start()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const field = (name) => page.getByLabel(name, { exact: true })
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
  const open = async () => {
    await page.locator('.project .trigger').click()
    await button('버전 기록').click()
    await field('버전 이름').waitFor()
  }
  const row = (id) => page.locator('[data-version="' + id + '"]')
  const title = page.locator('g[data-layer="title"]')
  const screen = (text) => title.filter({ hasText: text }).waitFor()
  const diff = page.locator('.version-diff')
  const restore = async () => {
    await front(button('이 버전 복원'))
    await button('이 버전 복원').click()
    await front(button('복원 확정'))
    await Promise.all([page.waitForEvent('load'), button('복원 확정').click()])
  }
  const list = () => cli('history', 'list')
  await page.goto(origin)
  await screen('여름 여행')
  assert.equal((await page.request.get(origin + '/api/history?path=../work')).status(), 400)
  assert.equal(
    (
      await page.request.post(origin + '/api/history', {
        headers: { origin: 'https://other.invalid' },
        data: { action: 'save' },
      })
    ).status(),
    403,
  )
  await button('CLI').click()
  await page.getByRole('switch', { name: '버전 기록' }).click()
  await button('설정 저장').click()
  await page
    .getByText(/node cli.ts history list/)
    .first()
    .waitFor()
  await page.keyboard.press('Escape')
  const original = raw()
  await open()
  await field('버전 이름').fill('AI 편집 전')
  await field('버전 이름').press('Enter')
  await page.locator('.version-row').waitFor()
  const saved = list().versions[0]
  assert.equal(saved.label, 'AI 편집 전')
  assert.equal(raw(), original)
  await page.keyboard.press('Escape')
  const ops = [
    { op: 'set', id: 'title', props: { text: '바닷가의 오후', w: 322 } },
    ...layers.slice(1).map((l, i) => ({ op: 'set', id: l.id, props: { w: 80 + i } })),
  ]
  const batch = join(dir, 'edit.json')
  writeFileSync(batch, JSON.stringify(ops))
  cli('apply', batch)
  await screen('바닷가의 오후')
  await open()
  await front(row(saved.id))
  await snap('history')
  await row(saved.id).click()
  await diff.waitFor()
  assert.equal(await page.locator('.version-change').count(), 9)
  const { revision } = list()
  const delta = cli('history', 'compare', 'current', saved.id, '--revision', revision)
  assert.deepEqual(
    delta.changes.map((c) => c.id),
    await page
      .locator('.version-change small:first-of-type')
      .evaluateAll((els) =>
        els
          .filter((e) => e.parentElement.classList.contains('version-change'))
          .map((el) => el.textContent),
      ),
  )
  assert.match(await diff.innerText(), /바닷가의 오후/)
  await snap('compare')
  const automated = list().versions.find((v) => v.kind === 'auto')
  await field('기준').selectOption(automated.id)
  await diff.getByText('두 버전의 내용이 같습니다.').waitFor()
  await field('기준').selectOption('current')
  await diff.getByText('바닷가의 오후').waitFor()
  const prior = raw()
  await button('이 버전 복원').click()
  await page.keyboard.press('Escape')
  await button('이 버전 복원').waitFor()
  assert.equal(raw(), prior)
  await page.setViewportSize({ width: 390, height: 360 })
  await diff.hover()
  await page.mouse.wheel(0, 900)
  await page.waitForFunction(() => document.querySelector('.version-diff').scrollTop > 0)
  await front(button('이 버전 복원'))
  assert(await page.locator('.versions').evaluate((e) => e.scrollWidth === e.clientWidth))
  await snap('small')
  await button('이 버전 복원').click()
  cli('set', 'title', '--text', '다른 창')
  const [changed] = await Promise.all([
    page.waitForResponse((r) => r.status() === 409),
    button('복원 확정').click(),
  ])
  assert.equal(changed.status(), 409)
  assert.equal(cli('get', 'title').text, '다른 창')
  assert.equal(list().versions.length, 2)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  await screen('다른 창')
  await open()
  await row(saved.id).click()
  await restore()
  await screen('여름 여행')
  assert(await page.getByTitle('실행 취소', { exact: true }).isDisabled())
  const before = list().versions.find((v) => v.kind === 'restore')
  assert(before)
  await title.dblclick()
  await page.locator('textarea').fill('숲속의 아침')
  const other = await page.context().newPage()
  other.setDefaultTimeout(6500)
  await other.goto(origin)
  await other.locator('g[data-layer="title"]').dblclick()
  await other.locator('textarea').fill('호수의 저녁')
  await Promise.all([
    other.waitForResponse((r) => r.request().method() === 'PUT'),
    other.getByRole('button', { name: '적용', exact: true }).click(),
  ])
  await other.close()
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.status() === 409),
    button('적용').click(),
  ])
  const { pair } = await response.json()
  assert(pair)
  assert.equal(cli('get', 'title').text, '호수의 저녁')
  await front(button('충돌 비교'))
  await button('충돌 비교').click()
  await diff.getByText('숲속의 아침').waitFor()
  await diff.getByText('호수의 저녁').waitFor()
  await snap('conflict')
  await restore()
  await screen('숲속의 아침')
  await stop()
  await start()
  await page.reload()
  await screen('숲속의 아침')
  const restarted = list()
  for (const id of [before.id, pair.draft, pair.disk, saved.id])
    assert(restarted.versions.some((v) => v.id === id))
  await open()
  await row(pair.disk).click()
  await restore()
  await screen('호수의 저녁')
  const reverted = cli('history', 'restore', before.id, '--revision', list().revision)
  assert(reverted.prior)
  await screen('다른 창')
  assert.deepEqual(errors, [])
  console.log(
    'F11 passed',
    delta.changes.length,
    'changes',
    restarted.versions.length,
    'versions after restart',
  )
} catch (e) {
  await browser
    ?.contexts()[0]
    ?.pages()[0]
    ?.screenshot({ path: join(dir, 'failure.png') })
  throw e
} finally {
  await browser?.close()
  await stop()
}
