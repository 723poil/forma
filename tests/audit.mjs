import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { write } from '../store.ts'
import { make, prepare } from '../src/model.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-audit-'))
const env = {
  ...process.env,
  PORT: '4493',
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_COPY
delete env.FORMA_PROJECT
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
const doc = prepare({
  version: 1,
  name: '신청 화면',
  pages: [
    {
      id: 'home',
      name: '신청',
      children: [
        make('frame', {
          id: 'signup',
          name: '신청 카드',
          w: 360,
          h: 560,
          radius: 16,
          children: [
            make('text', {
              id: 'heading',
              name: '제목',
              text: '스터디 신청',
              fontSize: 28,
              weight: 700,
              w: 280,
              h: 44,
              x: 28,
              y: 32,
            }),
            make('text', {
              id: 'summary',
              name: '설명',
              text: '모집 기간을 확인하고 신청서를 제출하세요.',
              textWrap: 'word',
              fontSize: 16,
              w: 210,
              h: 20,
              x: 28,
              y: 100,
              fill: '#999999',
            }),
            make('frame', {
              id: 'action-cta',
              name: '신청 버튼',
              x: 68,
              y: 388,
              w: 300,
              h: 52,
              radius: 12,
              fill: '#6745ad',
              interaction: { trigger: 'click', action: 'navigate', target: 'complete' },
              children: [
                make('text', {
                  id: 'caption',
                  name: '문구',
                  text: '신청하기',
                  fill: '#ffffff',
                  align: 'center',
                  fontSize: 16,
                  x: 0,
                  y: 14,
                  w: 300,
                  h: 24,
                }),
              ],
            }),
            make('rect', { id: 'base', name: '상품', x: 28, y: 190, w: 190, h: 116, fill: '#ebe6f5' }),
            make('ellipse', {
              id: 'badge',
              name: '배지',
              x: 200,
              y: 180,
              w: 36,
              h: 36,
              fill: '#724dd2',
            }),
            make('rect', {
              id: 'close',
              name: '닫기',
              x: 316,
              y: 32,
              w: 18,
              h: 18,
              interaction: { trigger: 'click', action: 'back' },
            }),
          ],
        }),
      ],
    },
    {
      id: 'next',
      name: '완료',
      children: [
        make('frame', {
          id: 'complete',
          name: '완료 화면',
          children: [
            make('text', {
              id: 'thanks',
              name: '완료 안내',
              text: '접수 완료',
              x: 16,
              y: 24,
              fontSize: 17,
              w: 256,
              h: 40,
              fill: '#ababab',
            }),
          ],
        }),
      ],
    },
  ],
})
write(doc, null, env.FORMA_FILE)
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const before = raw()
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((ok, fail) => {
    server.stdout.once('data', ok)
    server.once('exit', () => fail(Error('server exit')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  console.log(dir, browser.version())
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const title = (name) => page.getByTitle(name, { exact: true })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const key = (k) => page.keyboard.press(k)
  const search = page.getByPlaceholder('레이어 검색')
  const tabs = page.locator('.right .tabs')
  await page.goto('http://127.0.0.1:' + env.PORT)
  await title('레이어 검색').click()
  await search.fill('action-cta')
  assert.equal(await page.locator('.layers .row').count(), 1)
  await search.fill('모집 기간')
  assert.equal(await page.locator('.layers .row').count(), 1)
  await snap('search')
  await key('Enter')
  assert.equal(await btn('레이어 선택 설명').getAttribute('aria-pressed'), 'true')
  await title('레이어 검색').click()
  await search.fill('신청')
  await key('ArrowDown')
  await key('Escape')
  assert.equal(await btn('레이어 선택 설명').getAttribute('aria-pressed'), 'true')
  const front = async (l) =>
    assert(
      await l.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      }),
    )
  const scroll = async () => {
    await page.locator('.right').hover()
    await page.mouse.wheel(0, 1300)
    await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
    await front(btn('검사'))
    console.log('tabs', await tabs.boundingBox())
  }
  await scroll()
  await snap('scroll')
  await key('Control+k')
  const cmd = page.getByRole('combobox', { name: '명령 검색' })
  await cmd.fill('svg')
  assert.equal(await page.locator('#command-list [role=option]').count(), 1)
  await key('Escape')
  await btn('검사').click()
  await btn('디자인 검사').click()
  const report = page.locator('.dialog.audit')
  const cli = (...args) =>
    JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
  const item = (id, rule) => report.locator('[data-layer-id="' + id + '"][data-rule="' + rule + '"]')
  const save = async (fn) => {
    const [r] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'PUT'), fn()])
    assert.equal(r.status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor({ state: 'attached' })
  }
  const review = async () => item('action-cta', 'overflow').getByText('수정안 보기').click()
  assert.equal(await report.locator('.audit-item').count(), cli('audit').findings.length)
  await page.getByLabel('검사 범위').selectOption('home')
  assert.equal(await report.locator('.audit-item').count(), 5)
  await snap('report')
  await review()
  await btn('수정 적용').waitFor()
  assert.match(await report.innerText(), /68.*60/)
  await snap('plan')
  await btn('취소').click()
  assert.equal(raw(), before)
  await review()
  await save(() => btn('수정 적용').click())
  assert.equal(cli('get', 'action-cta').x, 60)
  assert.equal(await item('action-cta', 'overflow').count(), 0)
  await key('Escape')
  await save(() => key('Control+z'))
  assert.equal(raw(), before)
  await btn('디자인 검사').click()
  await btn('예외 사유').click()
  await page.getByLabel('예외 사유').fill('상품 모서리 배지')
  await btn('수정안 보기').click()
  await save(() => btn('수정 적용').click())
  assert.equal(cli('audit').findings.find((r) => r.id === 'badge').status, 'ignored')
  await btn('예외 1개').click()
  await btn('예외 해제').click()
  await save(() => btn('수정 적용').click())
  await btn('예외 0개').click()
  assert.equal(raw(), before)
  await item('thanks', 'contrast').getByTitle('레이어로 이동').click()
  assert.equal(await btn('레이어 선택 완료 안내').getAttribute('aria-pressed'), 'true')
  await btn('디자인').click()
  await page.setViewportSize({ width: 390, height: 760 })
  await title('속성 패널').click()
  await scroll()
  await snap('mobile')
  await btn('검사').click()
  await btn('디자인 검사').click()
  await snap('mobile-report')
  await item('summary', 'text_clipped').getByTitle('레이어로 이동').click()
  await page.locator('.drawer').waitFor({ state: 'hidden' })
  await title('레이어 패널').click()
  assert.equal(await btn('레이어 선택 설명').getAttribute('aria-pressed'), 'true')
  await key('Escape')
  assert.equal(raw(), before)
  await key('Control+k')
  await cmd.fill('디자인검사')
  await key('Enter')
  await review()
  await btn('수정 적용').waitFor()
  cli('set', 'heading', '--text', '외부 변경')
  const changed = raw()
  await btn('수정 적용').click()
  await report.getByRole('alert').waitFor()
  assert.equal(raw(), changed)
  assert.equal(cli('get', 'action-cta').x, 68)
  await snap('conflict')
  assert.deepEqual(errors, [])
  console.log('F15 F08 passed')
} finally {
  await browser?.close()
  server.kill()
}
