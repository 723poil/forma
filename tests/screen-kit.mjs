import { parseDocument } from '../src/format.ts'
import { make, prepare } from '../src/model.ts'
import { changeLibrary } from '../src/library.ts'
import { write } from '../store.ts'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
const dir = mkdtempSync(join(tmpdir(), 'forma-kit-'))
const env = {
  ...process.env,
  PORT: '4481',
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
const kit = parseDocument(readFileSync('examples/screen-kit.json'))
kit.pages.push({
  id: 'demo',
  name: '원본 확인',
  children: [
    make('frame', {
      id: 'origin',
      name: '원본 카드',
      w: 260,
      h: 120,
      children: [
        make('text', {
          id: 'caption',
          name: '원본 제목',
          text: '원래 문구',
          x: 20,
          y: 25,
          w: 210,
          h: 32,
        }),
      ],
    }),
  ],
})
const sample = changeLibrary(kit, [
  { op: 'register', id: 'sample', layer: 'origin', name: '안내 카드' },
  ...['first', 'second'].map((id) => ({ op: 'insert', id, component: 'sample', page: 'demo' })),
])
sample.pages[1].children[1].children[0].text = '내가 바꾼 문구'
write(prepare(sample), null, env.FORMA_FILE)
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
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

  const front = async (e) =>
    assert(
      await e.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      }),
    )
  const snap = async (file) =>
    page.screenshot({ path: join(dir, file + '.png'), animations: 'disabled' })

  const apply = async (name = '변경 적용') => {
    const response = page.waitForResponse(
      (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
    )
    await button(name).click()
    assert.equal((await response).status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor()
  }
  await page.goto(origin)
  await page.locator('.caption[data-layer="login-screen"]').waitFor()
  await snap('screens')
  const info = run(['components', 'primary'])
  assert.deepEqual(
    info.instances,
    info.impact.map((row) => row.id),
  )
  assert.equal(info.instances.length, 3)
  await button('라이브러리').click()
  const choose = async (name) =>
    page.locator('.library-results').getByText(name, { exact: true }).click()
  if (!(await page.locator('.library-results').getByText('로그인', { exact: true }).count()))
    await page.getByText('컴포넌트', { exact: true }).first().click()
  await choose('로그인')
  await apply('페이지에 삽입')
  assert.equal(run(['components', 'login']).instances.length, 2)
  await page.locator('.pages').getByText('원본 확인', { exact: true }).click()
  await page.locator('[aria-current="page"][aria-label="페이지 열기 원본 확인"]').waitFor()
  const target = page.locator('.layers').getByText('원본 제목', { exact: true }).first()
  if (!(await target.count()))
    await page.locator('.layers .row').filter({ hasText: '원본 카드' }).getByTitle('하위 레이어').click()
  await target.click()
  const before = raw()
  await page.keyboard.press('Backspace')
  const dialog = page.locator('.dialog.sourceRemoval')
  await dialog.getByText('수정한 값 유지').waitFor()
  assert((await dialog.innerText()).includes('내가 바꾼 문구'))
  await snap('remove')
  await button('취소').click()
  assert.equal(raw(), before)
  await page.keyboard.press('Backspace')
  await apply('삭제')
  assert.equal(run(['get', 'first']).children[0].text, '내가 바꾼 문구')
  assert.equal(run(['get', 'second']).children.length, 0)
  await page.locator('.caption[data-layer="first"]').click()
  await button('라이브러리').click()
  const summary = page.locator('.component-impact summary')
  await summary.click()
  const action = button('모두 분리하고 정의 삭제')
  await action.scrollIntoViewIfNeeded()
  await front(action)
  await snap('impact')
  await apply('모두 분리하고 정의 삭제')
  assert.equal(run(['get', 'first']).component, undefined)
  assert.equal(run(['get', 'first']).children[0].text, '내가 바꾼 문구')
  assert(!run(['components']).components.sample)
  assert.deepEqual(errors, [])
  console.log('F23 F24 passed')
} finally {
  await browser?.close()
  server.kill()
}
