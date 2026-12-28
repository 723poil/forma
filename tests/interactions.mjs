import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
const dir = mkdtempSync(join(tmpdir(), 'forma-states-'))
const env = {
  ...process.env,
  PORT: '4409',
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
    await page.locator('.saved').getByText('로컬 저장됨').waitFor({ state: 'attached' })
  }
  await page.goto(origin)
  await button('라이브러리').waitFor()
  await button('라이브러리').click()
  await apply('라이브러리 만들기')
  const source = join(dir, 'source.json')
  copyFileSync(env.FORMA_FILE, source)
  const original = JSON.parse(readFileSync(source))
  await button('트리 등록').click()
  await field('트리 ID').fill('screen')
  await field('트리 이름').fill('랜딩 화면')
  await snap('register')
  await apply('컴포넌트 등록')
  await apply('페이지에 삽입')
  const [copy] = run(['components', 'screen']).instances
  assert(copy)
  assert.equal(run(['get', copy]).children.length, original.pages[0].children[0].children.length)
  await button('라이브러리').click()
  await page.locator('.library-results').getByText('주 버튼', { exact: true }).click()
  await field('시작 아이콘').selectOption('star')
  await field('끝 아이콘').selectOption('arrow')
  await field('대기 시간 5').fill('1600')
  await button('전환 추가').click()
  await field('출발 상태 6').selectOption('compact')
  await field('전환 조건 6').selectOption('click')
  await field('도착 상태 6').selectOption('pressed')
  await field('시작 아이콘').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await snap('transitions')
  await apply()
  await apply('페이지에 삽입')
  const [id] = run(['components', 'primary']).instances
  await button('라이브러리').click()
  const response = page.waitForResponse(
    (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
  )
  await field('선택 시작 아이콘').selectOption('heart')
  await response
  await page.locator('.saved').getByText('로컬 저장됨').waitFor()
  assert.equal(run(['get', id]).children[0].glyph, 'heart')
  await page.keyboard.press('Escape')
  const before = await get()
  await button('미리보기').click()
  const hit = page.locator('[data-instance="' + id + '"]')
  const state = async (expected) =>
    page.waitForFunction(
      ([id, value]) => document.querySelector('[data-instance="' + id + '"]')?.dataset.state === value,
      [id, expected],
    )
  await front(hit)
  await hit.hover()
  await page.mouse.down()
  await state('pressed')
  await page.mouse.up()
  await state('loading')
  await snap('play')
  await state('default')
  await hit.focus()
  await page.keyboard.press('Enter')
  await state('loading')
  await button('상태 초기화').click()
  await state('default')
  await page.keyboard.press('Escape')
  const events = JSON.stringify([{ id, on: 'click' }])
  const trial = run(['preview', id, '--events', events])
  assert.equal(trial.frame.variant, 'loading')
  const trialHTTP = await (
    await page.request.get(origin + '/api/preview?id=' + id + '&events=' + encodeURIComponent(events))
  ).json()
  assert.deepEqual(trialHTTP.frame, trial.frame)
  assert.equal((await get()).revision, before.revision)
  const image = join(dir, 'button.svg')
  run(['export', image, '--id', id])
  assert.equal((readFileSync(image, 'utf8').match(/<path /g) ?? []).length, 2)
  await button('내보내기').click()
  await page.locator('.dialog.export select').nth(1).selectOption('3x')
  const download = page.waitForEvent('download')
  await button('PNG 내보내기').click()
  const png = join(dir, 'icons.png')
  await (await download).saveAs(png)
  const frame = run(['get', id])
  const visibleIcons = await page.evaluate(
    async ({ frame, data }) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d')
      ctx.drawImage(img, 0, 0)
      return frame.children
        .filter((c) => c.iconSlot)
        .map(({ x, y, w, h, glyph }) => {
          const pixels = ctx.getImageData(x * 3, y * 3, w * 3, h * 3).data
          return pixels.some((v, i) => i % 4 === 1 && v > 200) ? glyph : null
        })
    },
    { frame, data: readFileSync(png).toString('base64') },
  )
  assert.deepEqual(visibleIcons, ['heart', 'arrow'])
  await page.keyboard.press('Escape')
  assert.throws(() => run(['library-merge', source]), /허용/)
  await button('CLI').click()
  await page.getByRole('switch', { name: '라이브러리 변경' }).click()
  await button('설정 저장').click()
  await page.getByRole('status').filter({ hasText: '저장했습니다' }).waitFor()
  await page.keyboard.press('Escape')
  const args = ['library-merge', source, '--component', 'card']
  const plan = run(args)
  assert.equal(plan.applied, false)
  assert(plan.rows.some((r) => r.id === 'primary' && r.target === 'primary-2'))
  const post = (revision, apply) =>
    page.request.post(origin + '/api/library/merge', {
      headers: { Origin: origin },
      data: { source: original, revision, components: ['card'], apply },
    })
  assert.deepEqual((await (await post(before.revision, false)).json()).rows, plan.rows)
  assert.equal((await post('old', true)).status(), 409)
  assert.throws(() => run([...args, '--revision', plan.revision, '--source-revision', 'old']), /변경/)
  await button('라이브러리').click()
  await button('병합').click()
  await field('병합 파일').setInputFiles(source)
  await field('병합 범위').selectOption('card')
  await page.getByText('primary → primary-2').waitFor()
  await snap('merge')
  await button('취소').click()
  assert.equal((await get()).revision, before.revision)
  await button('병합').click()
  await field('병합 파일').setInputFiles(source)
  await field('병합 범위').selectOption('card')
  await apply('병합 적용')
  const merged = await get()
  assert.equal(merged.components['card-2'].parts[0].component, 'primary-2')
  assert.equal(merged.components.primary.icons.start, 'star')
  assert.deepEqual(JSON.parse(readFileSync(source)), original)
  await page.keyboard.press('Escape')
  const final = run([...args, '--revision', merged.revision, '--source-revision', plan.sourceRevision])
  assert.equal(final.revision, merged.revision)
  assert(final.rows.every((r) => r.reuse))
  await page.reload()
  await button('라이브러리').click()
  await button('병합').click()
  await field('병합 파일').setInputFiles(source)
  await page.setViewportSize({ width: 390, height: 680 })
  const pane = page.locator('.library-tools')
  await pane.hover()
  await page.mouse.wheel(0, 800)
  await page.waitForFunction(() => document.querySelector('.library-tools').scrollTop > 0)
  await front(button('취소'))
  await snap('mobile')
  await page.keyboard.press('Escape')
  await button('라이브러리').click()
  await button('병합').click()
  await button('화면 키트 불러오기').click()
  assert.equal(await field('병합 범위').inputValue(), 'login')
  await field('병합 범위').selectOption('settings')
  await front(button('병합 적용'))
  await snap('kit-mobile')
  await apply('병합 적용')
  await apply('페이지에 삽입')
  const settings = run(['components', 'settings'])
  assert.equal(settings.instances.length, 1)
  assert(!run(['components']).components.dashboard)
  assert.deepEqual(errors, [])
  console.log(
    'F36 · trees, icons, runtime, preview API/CLI, merge planning, collision handling, cancellation and reuse passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
