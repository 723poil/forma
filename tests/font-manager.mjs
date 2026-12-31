import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { metadata } from '../application/fontMetadata.ts'
import { make } from '../src/model.ts'
import { projectLibrary } from '../src/projectLibrary.ts'
import { write } from '../store.ts'
import { listFonts, unregister } from '../application/fonts.ts'

const home = mkdtempSync(join(tmpdir(), 'forma-font-manager-'))
const file = join(home, 'workspace.json')
const other = join(home, 'forma-project-' + randomUUID() + '.json')
const files = process.argv.slice(2)
if (!files.length) files.push('dist/inter.woff2', 'dist/space-grotesk.woff2')
const fonts = files.map((path) => metadata(readFileSync(path)))
const target = fonts[0].name
const label = target.slice(6)
const text = make('text', {
  id: 'caption',
  text: '푸른 하늘  Forma',
  w: 350,
  h: 80,
  x: 12,
  y: 20,
  font: fonts[1].name,
  textStyles: [{ start: 0, end: 2, font: target }],
})
const card = make('frame', { id: 'card', name: '안내', w: 390, h: 150, children: [text] })
const doc = { version: 1, name: '여행 안내서', pages: [{ id: 'p', name: '본문', children: [card] }] }
write(doc, null, file)
// The other document uses this face only in a component definition.
const library = projectLibrary()
library.components.title = { name: '표지 제목', props: {}, tree: structuredClone(card) }
write(
  { ...doc, name: '도시 소개', pages: [{ id: 'p', name: '표지', children: [] }], library },
  null,
  other,
)
const bad = join(home, 'Sample.ttf')
writeFileSync(bad, 'bad font')
writeFileSync(join(home, 'forma-project-' + randomUUID() + '.json'), '{')
const before = [file, other].map((path) => readFileSync(path))
const env = { ...process.env, FORMA_FILE: file, FORMA_HOME: home, PORT: '4796' }
delete env.FORMA_PROJECT
delete env.FORMA_COPY
delete env.FORMA_SHARED_DIR
process.env.FORMA_HOME = home
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await once(server.stdout, 'data')
  browser = await chromium.launch({ channel: 'chrome' })
  console.log(home, browser.version())
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(12000)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const dialog = p.getByRole('dialog', { name: '글꼴 관리' })
  const hit = async (locator) => {
    await locator.scrollIntoViewIfNeeded()
    assert(
      await locator.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    )
  }
  const snap = async (name) => {
    await p.mouse.move(4, 4)
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: join(home, name + '.png'), animations: 'disabled' })
  }
  const open = async () => {
    await p.locator('.project .trigger').click()
    await hit(btn('글꼴 관리'))
    await btn('글꼴 관리').click()
    await dialog.waitFor()
  }
  const pick = async (button, paths) => {
    const event = p.waitForEvent('filechooser')
    await hit(button)
    await button.click()
    const chooser = await event
    assert.equal(chooser.isMultiple(), button === register)
    await chooser.setFiles(paths)
  }
  const register = btn('글꼴 등록')
  const remove = btn(label + ' 등록 해제')
  await p.goto('http://127.0.0.1:' + env.PORT)
  await p.locator('g[data-layer="card"]').waitFor()
  await open()
  await btn('누락 2').click()
  assert.equal(await dialog.locator('.font-missing').count(), 2)
  await snap('missing')
  await pick(register, [...files, bad])
  await dialog.getByText(new RegExp(files.length + '개 등록 완료')).waitFor()
  await dialog.getByText(/Sample.ttf.*읽을 수 없습니다/).waitFor()
  await snap('upload')
  assert.equal(listFonts().length, files.length)
  await btn('누락 0').waitFor()
  assert.equal(await dialog.locator('.font-list h3').count(), new Set(fonts.map((f) => f.family)).size)
  for (const group of await dialog.locator('.font-list > div:has(h3)').all()) {
    const weights = await group
      .locator('.font-sample')
      .evaluateAll((rows) => rows.map((r) => Number(r.style.fontWeight)))
    assert.deepEqual(
      weights,
      [...weights].sort((a, b) => a - b),
    )
  }
  await pick(register, [files[0]])
  await dialog.getByText(/이미 등록/).waitFor()
  await p.keyboard.press('Escape')
  await p.reload()
  await open()
  await btn('등록 ' + files.length).waitFor()
  await snap('registered')
  await btn('이 문서 2').click()
  assert.equal(await dialog.locator('.font-face').count(), 2)
  await p.getByLabel('글꼴 검색').fill(label)
  assert.equal(await dialog.locator('.font-face').count(), 1)
  await p.getByLabel('미리보기 문구').fill('산과 바다 Ocean')
  assert.equal(await dialog.locator('.font-sample').textContent(), '산과 바다 Ocean')
  await hit(remove)
  await remove.click()
  await dialog.getByText('여행 안내서 (현재 문서)').waitFor()
  await dialog.getByText('도시 소개').waitFor()
  await dialog.getByText('확인하지 못한 문서 1개').waitFor()
  await snap('impact')
  await p.keyboard.press('Escape')
  await remove.waitFor()
  assert.equal(listFonts().length, files.length)
  assert(await remove.evaluate((el) => el === document.activeElement))
  await p.keyboard.press('Enter')
  await hit(btn('등록 해제'))
  await btn('등록 해제').click()
  await btn('누락 1').click()
  assert.equal(listFonts().length, files.length - 1)
  await p.keyboard.press('Escape')
  await btn('내보내기').click()
  await btn('Figma로 내보내기').click()
  await p.locator('.font-note').waitFor()
  assert((await p.locator('.font-note').innerText()).includes(label))
  await btn('플러그인용 JSON').click()
  assert((await p.locator('.font-note').innerText()).includes(label))
  await snap('figma')
  await p.keyboard.press('Escape')
  await open()
  await btn('누락 1').click()
  await pick(btn(label + ' 글꼴 등록'), files[0])
  await btn('누락 0').waitFor()
  await btn('등록 ' + files.length).click()
  await p.setViewportSize({ width: 390, height: 540 })
  await p.emulateMedia({ colorScheme: 'dark' })
  const list = dialog.locator('.font-list')
  await list.hover()
  await p.mouse.wheel(0, 500)
  await p.waitForFunction(() => document.querySelector('.font-list').scrollTop > 0)
  await hit(list.locator('button').last())
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert(await list.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await p.setViewportSize({ width: 390, height: 720 })
  await list.evaluate((el) => el.scrollTo(0, 0))
  await snap('small')
  await p.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  assert.deepEqual(
    [file, other].map((path) => readFileSync(path)),
    before,
  )
  console.log(
    'F20 font manager passed',
    fonts.map((f) => f.family + ' ' + f.style),
  )
} finally {
  await browser?.close()
  server.kill()
  for (const { name, id } of listFonts()) unregister(name, id)
}
