import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { make } from '../src/model.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-links-'))
const file = join(dir, 'review.json')
const env = {
  ...process.env,
  PORT: '4487',
  FORMA_FILE: file,
  FORMA_DESIGN_FILE: join(dir, 'theme.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
function screen(name, x, y, next = '', hidden = false) {
  const label = (name, text, y) => make('text', { name, text, y, x: 20, w: 800, fontSize: 26 })
  return make('group', {
    name,
    x,
    y,
    hidden,
    w: 1740,
    h: 1050,
    children: [
      make('group', {
        name: '전환 안내',
        w: 1740,
        h: 150,
        children: [label('상태 이름', name, 10), label('이동할 상태', '다음 ' + next, 65)],
      }),
      make('frame', { y: 150, w: 1740, h: 900 }),
    ],
  })
}
const source = JSON.stringify({
  version: 1,
  name: '연결 동작',
  pages: [
    {
      id: 'work',
      name: '검토',
      children: [
        screen('A01 목록', 0, 0, 'A02 B01 C01 D01 D02 D03 A02'),
        screen('A02 필터', 0, 1200),
        screen('B01 상세', 2020, 0, 'A02'),
        screen('C01 설정', 4040, 0),
        screen('D01 숨김', 0, 2400, '', true),
        screen('D02 중복', 0, 3600),
        screen('D02 같은 번호', 0, 4800),
      ],
    },
    { id: 'other', name: '독립', children: [make('frame', { name: '별도 화면' })] },
  ],
})
writeFileSync(file, source)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  let puts = 0
  page.on('request', (r) => {
    if (r.method() === 'PUT') puts++
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const current = page.locator('.screen-current')
  await page.goto('http://127.0.0.1:' + env.PORT)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 880 })
    await button('화면 연결').click()
    assert.deepEqual(await page.locator('.screen-jumps button').allTextContents(), [
      '필터',
      '상세',
      '설정',
    ])
    await page.screenshot({ path: join(dir, 'routes-' + width + '.png') })
    await page.locator('.screen-wires g').filter({ hasText: '상세 이동' }).locator('.tip').click()
    assert.equal(await current.innerText(), 'B01 상세')
    const selection = await page.locator('.selection').boundingBox()
    const board = await page.locator('.board').boundingBox()
    assert.ok(Math.abs(selection.x + selection.width / 2 - board.x - board.width / 2) < 2)
    await button('A02 필터 이동').press('Enter')
    assert.equal(await current.innerText(), 'A02 필터')
    await button('이전 화면').click()
    assert.equal(await current.innerText(), 'B01 상세')
    await button('이전 화면').click()
    assert.equal(await current.innerText(), 'A01 목록')
    assert.ok(await button('이전 화면').isDisabled())
    await button('화면 연결').click()
    assert.equal(await page.locator('.screen-wires').count(), 0)
  }
  await button('레이어 패널').click()
  await button('페이지 열기 독립').click()
  await page
    .locator('[aria-current="page"][aria-label="페이지 열기 독립"]')
    .waitFor({ state: 'attached' })
  assert.equal(await page.locator('.screen-links').count(), 0)
  assert.equal(puts, 0)
  assert.equal(readFileSync(file, 'utf8'), source)
  console.log('F08 screen links passed', dir)
} finally {
  await browser?.close()
  server.kill()
}
