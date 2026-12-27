import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { projectLibrary } from '../src/projectLibrary.ts'
import { make } from '../src/model.ts'
import { access, configure } from '../application/access.ts'
import { write } from '../store.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-sync-'))
const copy = randomUUID()
const source = join(dir, 'forma-copy-' + copy + '.json')
const env = {
  ...process.env,
  PORT: '4410',
  FORMA_FILE: join(dir, 'target.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
for (const path of [source, env.FORMA_FILE]) {
  const remote = path === source
  const doc = {
    version: 1,
    name: remote ? '공통 스타일' : '모바일 신청',
    library: projectLibrary(),
    pages: [
      {
        id: 'home',
        name: '홈',
        children: [
          make('frame', {
            id: 'main',
            name: remote ? '신청 안내' : '화면',
            w: 300,
            h: 100,
            radius: 12,
            children: [
              make('text', {
                id: 'caption',
                name: '제목',
                x: 18,
                y: 24,
                text: remote ? '신청하기' : '내 화면',
                fontSize: 20,
                bindings: { foreground: 'action' },
              }),
            ],
          }),
        ],
      },
    ],
  }
  write(doc, null, path)
  const config = access(path)
  configure(path, { ...config, allowed: [...config.allowed, 'library'] })
}
const run = (path, args, ops) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_FILE: path },
      input: JSON.stringify(ops),
      encoding: 'utf8',
      stdio: 'pipe',
    }),
  )
const target = env.FORMA_FILE
const change = (path, ops) =>
  run(path, ['library-apply', '-', '--revision', run(path, ['list']).revision], ops)
change(source, [{ op: 'register', id: 'notice', layer: 'main', name: '신청 안내' }])
const origin = 'http://127.0.0.1:' + env.PORT
const start = async () => {
  const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await once(server.stdout, 'data')
  return server
}
const stop = async (s) => {
  s.kill()
  await once(s, 'exit')
}
let server = await start()
let browser, page, watch
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(dir, browser.version())
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const front = async (el) =>
    assert(
      await el.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      }),
    )
  const footer = async (action) => {
    const result = await page.locator('.dialog.library').evaluate((el) => {
      const bar = el.querySelector('.library-tool-footer')
      const body = el.querySelector('.library-tools')
      const toggle = body.querySelector('.ds-toggle')
      return {
        gap: Math.abs(el.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom),
        overlap: body.getBoundingClientRect().bottom - bar.getBoundingClientRect().top,
        lines:
          Number(parseFloat(getComputedStyle(bar).borderTopWidth) > 0) +
          Number(toggle && parseFloat(getComputedStyle(toggle).borderBottomWidth) > 0),
        overflow: bar.scrollWidth - bar.clientWidth,
      }
    })
    console.log(action, result)
    assert(result.gap < 1 && result.overlap < 1 && result.lines === 1 && !result.overflow)
    await front(button(action))
  }
  const update = async (fn) => {
    const request = page.waitForResponse(
      (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
    )
    await fn()
    assert.equal((await request).status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor()
  }
  const save = (name) => update(() => button(name).click())
  const sync = async () => {
    await button('라이브러리').click()
    await button('동기화').click()
  }
  const api = origin + '/api/library/sync'
  const post = (data) => page.request.post(api, { headers: { Origin: origin }, data })
  await page.goto(origin)
  await button('라이브러리').click()
  await button('트리 등록').click()
  await field('트리 ID').fill('local')
  assert(await page.getByRole('switch', { name: '원본 자동 반영' }).isChecked())
  await footer('컴포넌트 등록')
  await snap('auto')
  await save('컴포넌트 등록')
  await save('페이지에 삽입')
  const [linked] = run(target, ['components', 'local']).instances
  await button('라이브러리').click()
  await button('원본으로 이동').click()
  await field('너비').fill('342')
  await update(() => field('너비').press('Enter'))
  assert.equal(run(target, ['get', linked]).w, 342)
  await field('너비').blur()
  await snap('instances')
  await sync()
  assert.equal((await post({ action: 'plan', source })).status(), 400)
  await field('원본 프로젝트').selectOption('copy:' + copy)
  await field('연결 범위').selectOption('notice')
  await page.getByText('컴포넌트 1개', { exact: true }).waitFor()
  await footer('원본 연결')
  await snap('plan')
  const plan = run(target, ['library-sync', 'plan', source, '--component', 'notice'])
  assert.equal(
    (
      await post({
        action: 'link',
        source: 'copy:' + copy,
        components: ['notice'],
        revision: plan.revision,
        sourceRevision: 'old',
      })
    ).status(),
    409,
  )
  await button('원본 연결').click()
  await page.getByText('연결됨', { exact: true }).waitFor()
  const status = run(target, ['library-sync', 'status'])
  assert.deepEqual(status.rows, plan.rows)
  assert.equal((await (await page.request.get(api)).json()).connection, status.connection)
  await button('지금 동기화').click()
  await page.getByText('최신 변경을 확인했습니다.').waitFor()
  await footer('지금 동기화')
  await snap('connected')
  await button('돌아가기').click()
  await button('컴포넌트').click()
  await page.locator('.library-results').getByText('신청 안내', { exact: true }).click()
  await save('페이지에 삽입')
  const [instance] = run(target, ['components', 'notice']).instances
  const remote = page.locator('g[data-layer="' + instance + '"]')
  await remote.waitFor()
  const before = Date.now()
  run(source, ['set', 'caption', '--text', '신청 완료'])
  await remote.getByText('신청 완료', { exact: true }).waitFor()
  console.log('반영 시간', Date.now() - before)
  await snap('updated')
  await button('내보내기').click()
  await page.locator('.dialog.export select').nth(1).selectOption('3x')
  const download = page.waitForEvent('download')
  await button('PNG 내보내기').click()
  await (await download).saveAs(join(dir, 'notice.png'))
  await page.keyboard.press('Escape')
  await stop(server)
  run(source, ['set', 'caption', '--text', '다음 신청'])
  server = await start()
  await page.reload()
  await remote.getByText('다음 신청', { exact: true }).waitFor()
  await sync()
  await page.getByText('연결됨', { exact: true }).waitFor()
  const oldAccent = JSON.parse(readFileSync(target)).library.tokens.accent
  change(target, [{ op: 'token', id: 'accent', token: { ...oldAccent, value: '#128abc' } }])
  await page.getByText('중단됨', { exact: true }).waitFor()
  await page.getByRole('alert').filter({ hasText: 'accent' }).waitFor()
  await button('지금 동기화').click()
  await button('다시 확인').waitFor()
  await footer('지금 동기화')
  await snap('conflict')
  await button('다시 확인').click()
  change(target, [{ op: 'token', id: 'accent', token: oldAccent }])
  await page.getByText('연결됨', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 460 })
  await footer('지금 동기화')
  const fixed = await button('지금 동기화').boundingBox()
  await page.locator('.library-tools').hover()
  await page.mouse.wheel(0, 800)
  await page.waitForFunction(() => document.querySelector('.library-tools').scrollTop > 0)
  await footer('연결 해제')
  assert.deepEqual(await button('지금 동기화').boundingBox(), fixed)
  await snap('mobile')
  await button('연결 해제').click()
  await page.getByText('연결을 해제했습니다.', { exact: false }).waitFor()
  await page.keyboard.press('Escape')
  assert(!run(target, ['library-sync', 'status']).connection)
  await stop(server)
  server = undefined
  const full = run(target, ['library-sync', 'plan', source])
  const conn = run(target, [
    'library-sync',
    'link',
    source,
    '--revision',
    full.revision,
    '--source-revision',
    full.sourceRevision,
  ])
  run(source, ['set', 'caption', '--text', 'CLI 반영'])
  const res = run(target, [
    'library-sync',
    'pull',
    '--revision',
    conn.revision,
    '--connection',
    conn.connection,
  ])
  assert.notEqual(res.revision, conn.revision)
  assert.equal(run(target, ['get', instance]).children[0].text, 'CLI 반영')
  watch = spawn(process.execPath, ['cli.ts', 'library-sync', 'watch'], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await once(watch.stdout, 'data')
  run(source, ['set', 'caption', '--text', '감시 중'])
  for (let i = 0; i < 30 && !readFileSync(target, 'utf8').includes('감시 중'); i++) await wait(120)
  assert.equal(run(target, ['get', instance]).children[0].text, '감시 중')
  const final = run(target, ['library-sync', 'status'])
  run(target, ['library-sync', 'unlink', '--connection', conn.connection, '--revision', final.revision])
  run(source, ['set', 'caption', '--text', '연결 종료'])
  await wait(1000)
  assert.equal(run(target, ['list']).revision, final.revision)
  assert.deepEqual(errors, [])
  console.log('F37 · live sources, API and CLI sync, restart, disconnect, mobile and watch passed')
} catch (e) {
  await page?.screenshot({ path: join(dir, 'failure.png') }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server?.kill()
  watch?.kill()
}
