import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'forma-recovery-'))
console.log(dir)
const file = join(dir, 'work.json'),
  source = join(dir, 'example.json')
const env = { ...process.env, PORT: '4402', FORMA_FILE: file }
const cli = (path, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_FILE: path },
      encoding: 'utf8',
    }),
  )
cli(source, 'apply', 'examples/responsive.json')
const example = cli(source, 'get')
example.name = '가입 화면 백업'
writeFileSync(source, JSON.stringify(example))
const original = readFileSync(source)
const broken = '{"version":1,"name":"작업"'
writeFileSync(file, broken)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(6000)
  const errors = [],
    writes = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (['POST', 'PUT'].includes(r.method())) writes.push(r.url())
  })
  const base = 'http://127.0.0.1:4402/'
  const btn = (name) => page.getByRole('button', { name, exact: true }).first()
  const dialog = page.locator('.dialog.recovery')
  const trigger = page.locator('.project .trigger')
  const snap = (name) => page.screenshot({ path: join(dir, 'captures', name + '.png') })
  const front = async (locator) => {
    await locator.hover()
    assert(
      await locator.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      }),
    )
  }
  const open = async () => {
    await trigger.click()
    await front(btn('JSON 가져오기'))
    await btn('JSON 가져오기').click()
  }
  const choose = async (file) => {
    const event = page.waitForEvent('filechooser')
    await dialog.locator('.choose-file').click()
    await (await event).setFiles(file)
  }
  const valid = async (path) => {
    await choose(path)
    await dialog.getByText('검사 통과').waitFor()
  }
  const load = async (action) => {
    await Promise.all([page.waitForEvent('load'), action()])
    await trigger.waitFor()
  }
  await page.goto(base)
  await dialog.getByText(/잘렸/).waitFor()
  await front(btn('JSON 파일 선택'))
  await snap('broken')
  await valid(source)
  await front(btn('현재 파일 복구'))
  await btn('현재 파일 복구').click()
  const name = await dialog.locator('code').textContent()
  assert.equal(writes.length, 0)
  assert.equal(readFileSync(file, 'utf8'), broken)
  await front(btn('백업 후 복구'))
  await snap('restore')
  await load(() => btn('백업 후 복구').click())
  assert.equal(readFileSync(join(dir, name), 'utf8'), broken)
  assert.deepEqual(cli(file, 'get'), example)
  assert(await page.getByTitle('실행 취소', { exact: true }).isDisabled())
  console.log('startup recovery', name)
  await trigger.click()
  const download = page.waitForEvent('download')
  await btn('JSON 백업 다운로드').click()
  const backup = join(dir, 'browser.json')
  await (await download).saveAs(backup)
  assert.deepEqual(JSON.parse(readFileSync(backup, 'utf8')), example)
  const current = readFileSync(file),
    files = readdirSync(dir)
  await open()
  for (const [data, msg] of [
    ['{', /잘렸/],
    ['{"version":2}', /새 버전/],
    [JSON.stringify({ ...example, pages: [...example.pages, example.pages[0]] }), /중복 id/],
  ]) {
    await choose({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(data) })
    await dialog.getByRole('alert').filter({ hasText: msg }).waitFor()
    assert.equal(await btn('새 파일로 열기').count(), 0)
  }
  await snap('invalid')
  const changed = join(dir, 'changed.json')
  writeFileSync(changed, original)
  await valid(changed)
  await btn('현재 파일 복구').click()
  writeFileSync(changed, '{"version":2}')
  await btn('백업 후 복구').click()
  await dialog.getByText(/파일을 다시 선택하세요/).waitFor()
  assert.deepEqual(readFileSync(file), current)
  assert.equal(writes.length, 1)
  await valid(backup)
  assert.match(await dialog.innerText(), /버전 1, 페이지 2개, 레이어 \d+개/)
  await front(btn('새 파일로 열기'))
  await snap('check')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(writes.length, 1)
  assert.deepEqual(readFileSync(file), current)
  assert.deepEqual(readdirSync(dir), [...files, 'changed.json'].sort())
  await open()
  await valid(backup)
  await page.setViewportSize({ width: 390, height: 360 })
  await dialog.hover()
  await page.mouse.wheel(0, 600)
  await page.waitForFunction(() => document.querySelector('.recovery').scrollTop > 0)
  assert.equal(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await front(btn('새 파일로 열기'))
  await load(() => btn('새 파일로 열기').click())
  await page.setViewportSize({ width: 1280, height: 800 })
  const id = new URL(page.url()).searchParams.get('copy')
  assert(id)
  const copy = join(dir, 'forma-copy-' + id + '.json')
  assert.deepEqual(cli(copy, 'get'), example)
  assert.match(await trigger.innerText(), /사본/)
  const checkCopy = JSON.parse(
    execFileSync(process.execPath, ['cli.ts', 'validate'], {
      env: { ...env, FORMA_COPY: id },
      encoding: 'utf8',
    }),
  )
  assert.equal(checkCopy.file, copy)
  await btn('CLI').click()
  await page.getByText('FORMA_COPY=' + id + ' node cli.ts validate', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  const select = async () => {
    await page.getByText('반응형 예제', { exact: true }).click()
    await page.locator('.row').getByText('가입 화면', { exact: true }).click()
  }
  await select()
  await page.getByTitle('미리보기', { exact: true }).click()
  const modal = page.locator('.dialog.preview')
  const pw = page.getByLabel('미리보기 너비', { exact: true })
  for (const [w, x, card, lines] of [
    [430, 390, 390, 1],
    [300, 260, 260, 3],
  ]) {
    await pw.fill(String(w))
    const measured = await modal.evaluate((el) => {
      const children = el
        .querySelector('#preview-clip-signup-screen')
        .closest('g')
        .querySelectorAll(':scope > g > g')
      return [
        children[2].transform.baseVal[0].matrix.e,
        children[5].querySelector(':scope > rect').width.baseVal.value,
        children[5].querySelectorAll('text')[1].querySelectorAll('tspan').length,
      ]
    })
    console.log(w, measured)
    assert.deepEqual(measured, [x, card, lines])
    await snap('trial-' + w)
  }
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT')
  await btn('크기 적용').click()
  assert.equal((await saved).status(), 200)
  assert.deepEqual(
    cli(copy, 'get', 'signup-screen'),
    cli(source, 'preview', 'signup-screen', '--w', '300').frame,
  )
  assert.deepEqual(readFileSync(file), current)
  await page.reload()
  await select()
  assert.equal(
    await page.locator('g[data-layer="nav-close"]').getAttribute('transform'),
    'translate(260 20)',
  )
  await btn('내보내기').click()
  await page.locator('.dialog.export select').first().selectOption('SVG')
  const exported = page.waitForEvent('download')
  await btn('SVG 내보내기').click()
  const svg = join(dir, 'screen.svg')
  await (await exported).saveAs(svg)
  const vector = readFileSync(svg, 'utf8')
  assert.match(vector, /translate\(260 20\)/)
  for (const word of ['이용약관을', '확인하고', '동의합니다'])
    assert(vector.includes('>' + word + '</tspan>'))
  assert.deepEqual(readFileSync(source), original)
  const edited = page.waitForResponse((r) => r.request().method() === 'PUT')
  await page.keyboard.press('ArrowRight')
  assert.equal((await edited).status(), 200)
  await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  const beforeRestore = readFileSync(copy)
  const undo = page.getByTitle('실행 취소', { exact: true })
  assert(await undo.isEnabled())
  await open()
  await valid(backup)
  await btn('현재 파일 복구').click()
  await btn('취소').click()
  await page.keyboard.press('Escape')
  assert(await undo.isEnabled())
  assert.deepEqual(readFileSync(copy), beforeRestore)
  await open()
  await valid(backup)
  await btn('현재 파일 복구').click()
  const copyBackup = await dialog.locator('code').textContent()
  await load(() => btn('백업 후 복구').click())
  assert.deepEqual(readFileSync(join(dir, copyBackup)), beforeRestore)
  assert.deepEqual(cli(copy, 'get'), example)
  assert.deepEqual(readFileSync(file), current)
  assert(await undo.isDisabled())
  await page.goto(base)
  await open()
  await valid(backup)
  await btn('현재 파일 복구').click()
  const blocked = await dialog.locator('code').textContent()
  mkdirSync(join(dir, blocked))
  await btn('백업 후 복구').click()
  await dialog.getByText(/백업을 만들 수 없습니다/).waitFor()
  assert.deepEqual(readFileSync(file), current)
  cli(file, 'set', 'signup-screen', '--w', '412')
  const conflict = page.waitForResponse((r) => r.status() === 409)
  await btn('백업 후 복구').click()
  await conflict
  await dialog.getByText(/파일이 변경/).waitFor()
  assert.equal(cli(file, 'get', 'signup-screen').w, 412)
  await snap('conflict')
  writeFileSync(file, '{"version":3}')
  await page.reload()
  await dialog.getByText(/새 버전/).waitFor()
  await valid(backup)
  assert.equal(await btn('현재 파일 복구').count(), 0)
  assert.equal(readFileSync(file, 'utf8'), '{"version":3}')
  const invalid = await page.request.get(base + 'api/document?copy=../work.json')
  assert.equal(invalid.status(), 400)
  assert.deepEqual(errors, [])
  console.log(
    'F09 check, recovery, copy isolation, F01/F02/F03, SVG, backup failure, 409, future version passed',
  )
} finally {
  await browser?.close()
  server.kill()
}
