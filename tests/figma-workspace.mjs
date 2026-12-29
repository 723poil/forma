import { portion } from '../src/figmaScope.ts'
import { writeFig } from '../src/figFile.ts'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'forma-exchange-'))
console.log(dir)
const env = {
  ...process.env,
  FORMA_FILE: join(dir, 'design.json'),
  FORMA_PROJECT: undefined,
  FORMA_COPY: undefined,
  PORT: '4487',
}
const origin = 'http://127.0.0.1:' + env.PORT
const design = JSON.parse(readFileSync('projects/forma.json', 'utf8'))
const screens = design.pages.flatMap((p) => p.children)
const previews = (id) =>
  screens
    .find((l) => l.id === id)
    .children.filter((l) => l.name === '문서 미리보기')
    .slice(0, 3)
const names = ['디온즈 어드민 디자인 시스템', 'Forma Studio', '모바일 뱅킹']
const docs = previews('project-screen').map((l, i) => ({
  ...portion(
    design,
    Array.from({ length: [52, 1, 8][i] }, (_, j) => ({
      id: 'p' + j,
      name: '페이지 ' + (j + 1),
      children: j ? [] : [l],
    })),
  ),
  name: names[i],
}))
writeFileSync(env.FORMA_FILE, JSON.stringify(docs[0]))
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1160, height: 752 } })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const post = async (path, data, folder) => {
    const res = await page.request.post(origin + '/api/projects/' + path, {
      data,
      headers: { origin, ...(folder ? { 'X-Forma-Folder': folder } : {}) },
    })
    assert.equal(res.status(), 200)
    return res.json()
  }
  const recent = ['workspace']
  for (const [i, name] of ['디온즈', '스튜디오', '모바일 앱'].entries()) {
    const { id } = await post('catalog', { action: 'folder', name })
    if (i) recent.push((await post('import', docs[i], id)).id)
    else await post('catalog', { action: 'move', id: 'workspace', folder: id })
  }
  await page.addInitScript((ids) => localStorage.setItem('forma.recent.v1', JSON.stringify(ids)), recent)
  await page.goto(origin + '/?start')
  const home = page.locator('.projects.home')
  const button = (name) => page.locator('.dialog').getByRole('button', { name, exact: true })
  const dialog = page.locator('.dialog.figma')
  const snap = async (name, el = page) =>
    el.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  await home.locator('.recent-card').last().waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.querySelectorAll('.cover img')].map((img) => img.decode()))
  })
  await snap('home')
  await page.getByLabel('파일 검색').fill('스튜디오')
  assert.equal(await home.locator('.project-row').count(), 1)
  await page.getByLabel('파일 검색').fill('')
  await home.locator('.file-line').first().getByTitle('더보기').click()
  await button('파일 이름 변경').focus()
  await page.keyboard.press('Escape')
  await home.waitFor()
  await page.setViewportSize({ width: 360, height: 540 })
  assert(await home.evaluate((e) => e.scrollWidth <= e.clientWidth))
  await snap('mobile')
  await page.setViewportSize({ width: 1160, height: 752 })
  await button('디온즈').click()
  await button('Figma에서 가져오기').click()
  await snap('choose', dialog)
  const items = previews('figma-select').map((l, i) => ({
    ...l,
    name: ['대시보드', '로그인', '모바일 홈'][i],
  }))
  const source = {
    ...portion(design, [
      { id: 'admin', name: '관리자', children: items.slice(0, 2) },
      { id: 'mobile', name: '모바일', children: items.slice(2) },
    ]),
    name: '디온즈 어드민',
  }
  const fig = await writeFig(source)
  await dialog.locator('.drop-zone').evaluate((el, data) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(
      new File([new Uint8Array(data)], 'Dionz Admin.fig', { type: 'application/octet-stream' }),
    )
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }))
  }, Array.from(fig))
  await dialog.getByRole('checkbox').last().uncheck()
  assert.equal(await dialog.locator('select option:checked').innerText(), '디온즈')
  await dialog.locator('.item-thumb img').last().waitFor()
  await snap('pick', dialog)
  await page.setViewportSize({ width: 320, height: 390 })
  await button('새 문서 만들기').scrollIntoViewIfNeeded()
  assert(await dialog.evaluate((el) => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth))
  await snap('narrow', dialog)
  await button('새 문서 만들기').click()
  await page.waitForURL(/project=/)
  const id = new URL(page.url()).searchParams.get('project')
  const saved = JSON.parse(readFileSync(join(dir, 'forma-project-' + id + '.json')))
  assert.equal(saved.pages.length, 1)
  assert.equal(saved.pages[0].name, source.pages[0].name)
  assert.deepEqual(
    saved.pages[0].children.map((l) => [l.name, l.w, l.h]),
    source.pages[0].children.map((l) => [l.name, l.w, l.h]),
  )
  const { files, folders } = await (await page.request.get(origin + '/api/projects/catalog')).json()
  assert.equal(files.find((f) => f.id === id).folder, folders.find((f) => f.name === '디온즈').id)
  await page.setViewportSize({ width: 1160, height: 752 })
  await page.locator('.project .trigger').click()
  await page.getByRole('button', { name: 'Figma에서 가져오기', exact: true }).click()
  await button('플러그인용 JSON').click()
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'Dionz Admin.figma.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(source)),
  })
  await dialog.getByRole('checkbox').last().uncheck()
  await dialog.locator('.item-thumb img').last().waitFor()
  await snap('editor-pick', dialog)
  await button('취소').click()
  await page.waitForFunction(() => !document.querySelector('.dialog'))
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'forma-project-' + id + '.json'))), saved)
  assert.deepEqual(errors, [])
  console.log('F10 F39 passed')
} finally {
  await browser?.close()
  server.kill()
}
