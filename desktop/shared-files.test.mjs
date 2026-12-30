import { _electron as electron } from 'playwright-core'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  realpathSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { make, prepare } from '../src/model.ts'
import { readBundle } from '../application/bundle.ts'

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-files-')))
console.log(dir)
const contents = resolve(process.argv[2] || 'dist/shared-preview/mac-arm64/Forma.app', 'Contents')
const home = join(dir, 'profile')
const cloud = join(dir, 'Library/Mobile Documents/com~apple~CloudDocs/디자인')
const local = join(home, 'designs/workspace.json')
mkdirSync(join(home, 'designs'), { recursive: true })
mkdirSync(cloud, { recursive: true })
const file = join(cloud, '매출.forma.json')
const moved = join(cloud, '매출 2.forma.json')
const relocated = join(cloud, '새 위치.forma.json')
const copy = join(cloud, '사본.forma.json')
const doc = prepare({
  version: 1,
  name: '매출 대시보드',
  pages: [
    {
      id: 'first',
      name: '대시보드',
      children: [make('frame', { id: 'canvas', name: '시작', w: 980, h: 600 })],
    },
    {
      id: 'other',
      name: '분기별 실적',
      children: [
        make('frame', {
          id: 'second',
          name: '매출',
          w: 980,
          h: 600,
          children: [make('text', { id: 'amount', name: '제목', text: '분기 매출', x: 40, y: 40 })],
        }),
      ],
    },
  ],
})
writeFileSync(local, JSON.stringify(doc))
const env = {
  ...process.env,
  HOME: dir,
  FORMA_HOME: home,
  HTTPS_PROXY: 'http://127.0.0.1:1',
  NO_PROXY: 'localhost,127.0.0.1',
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const cli = (id, ...args) =>
  JSON.parse(
    execFileSync(join(contents, 'Resources/runtime/forma'), args, {
      env: { ...env, FORMA_PROJECT: id },
      encoding: 'utf8',
    }),
  )
const app = await electron.launch({ executablePath: join(contents, 'MacOS/Forma'), env })
const page = await app.firstWindow()
page.setDefaultTimeout(9500)
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e.message)
})
page.on('response', (r) => {
  if (r.status() >= 400) console.log(r.status(), r.url())
})
const click = (label) => page.getByRole('button', { name: label, exact: true }).click()
const snap = (name) =>
  page.screenshot({ path: join(dir, name + '.png'), scale: 'css', animations: 'disabled' })
const menu = async (label) =>
  app.evaluate(
    ({ Menu }, label) =>
      Menu.getApplicationMenu()
        .items.find((i) => i.label === '파일')
        .submenu.items.find((i) => i.label === label)
        .click(),
    label,
  )
const openShared = async (path) => {
  await page.waitForURL(/project=shared-/)
  await page.locator('.project-caption').filter({ hasText: 'iCloud Drive' }).waitFor()
  await page.locator('.saved').filter({ hasText: '이 Mac에 저장됨' }).waitFor()
  const id = new URL(page.url()).searchParams.get('project')
  assert.equal(cli(id, 'validate').valid, true)
  assert.equal(cli(undefined, 'current').FORMA_PROJECT, id)
  assert(existsSync(path))
  return id
}
try {
  await page.locator('.dialog.projects').waitFor()
  await app.evaluate(
    ({ dialog, shell }, paths) => {
      const saves = [undefined, paths.file, paths.file, paths.moved, paths.copy]
      const opens = [paths.file, paths.relocated]
      dialog.showSaveDialog = async () => {
        const filePath = saves.shift()
        return { canceled: !filePath, filePath }
      }
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [opens.shift()] })
      dialog.showMessageBox = async () => ({ response: 0 })
      shell.showItemInFolder = (path) => {
        globalThis.revealed = path
      }
    },
    { file, moved, copy, relocated },
  )
  await page.locator('[data-project="workspace"]').click()
  await page.locator('.pages .row').getByText('분기별 실적').click()
  await page.locator('g[data-layer="amount"]').click()
  await menu('파일로 저장…')
  await page.waitForFunction(() => !document.querySelector('.app [inert][style*="display: contents"]'))
  assert(!existsSync(file))
  await menu('파일로 저장…')
  const savedId = await openShared(file)
  await page.locator('g[data-layer="amount"]').waitFor()
  assert.equal(readBundle(file).doc.name, doc.name)
  assert.equal(JSON.parse(readFileSync(local)).name, doc.name)
  await menu('Finder에서 보기')
  await page.waitForFunction(() => !document.querySelector('.app [inert][style*="display: contents"]'))
  assert.equal(await app.evaluate(() => globalThis.revealed), file)
  await page.locator('.project .trigger').click()
  await snap('location')
  await page.keyboard.press('Escape')
  await menu('프로젝트 열기')
  await page.locator('nav[aria-label="작업 공간"]').getByText('최근 작업', { exact: true }).click()
  await page.locator('.move-to-file').waitFor()
  const gap = async () =>
    page.evaluate(
      () =>
        document.querySelector('.shared-row').getBoundingClientRect().top -
        document.querySelector('.shared-head').getBoundingClientRect().bottom,
    )
  assert.equal(await gap(), 8)
  await page.locator('.shared-choice').last().click()
  assert.equal(await gap(), 8)
  await page.locator('.shared-choice').first().click()
  const heading = await page.locator('.file-header h1').boundingBox()
  console.log('recent gap', await gap(), 'header height', heading.height)
  assert(heading.height < 45)
  await snap('recent')
  await page
    .locator('.shared-recent')
    .screenshot({ path: join(dir, 'rows.png'), scale: 'css', animations: 'disabled' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await snap('recent-dark')
  await page.emulateMedia({ colorScheme: 'light' })
  const win = await app.browserWindow(page)
  await win.evaluate((w) => w.setSize(810, 600))
  await page.waitForFunction(() => innerWidth <= 820)
  await snap('recent-small')
  assert.equal(await page.locator('.file-main').evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await win.evaluate((w) => w.setSize(1440, 930))
  await page.waitForFunction(() => innerWidth === 1440)
  await page.getByLabel('파일 검색').fill('iCloud Drive')
  assert.equal(await page.locator('.shared-row').count(), 1)
  await page.getByLabel('파일 검색').fill('')

  await page.locator('.move-to-file').first().click()
  await page.waitForURL((url) => url.searchParams.get('project') !== savedId)
  const newId = await openShared(moved)
  assert.notEqual(newId, savedId)
  await menu('프로젝트 열기')
  await click('휴지통')
  await page.locator('[data-project="workspace"]').waitFor()
  await click('복원')
  await click('전체 파일')
  await page.locator('[data-project="workspace"]').waitFor()
  await page.keyboard.press('Escape')
  await menu('파일 열기…')
  await page.waitForURL((url) => url.searchParams.get('project') === savedId)
  await openShared(file)
  await page.locator('.project .trigger').click()
  await click('문서 이름 변경')
  await page.locator('.dialog input').fill('새 매출')
  await click('적용')
  await page.locator('.saved').filter({ hasText: '이 Mac에 저장됨' }).waitFor()
  assert.equal(readBundle(file).doc.name, '새 매출')
  const state = cli(savedId, 'validate')
  cli(savedId, 'set', 'amount', '--text', '다른 Mac', '--revision', state.revision)
  await page.getByText(/파일이 다른 곳에서 변경/).waitFor()
  const sizes = await page.locator('.shared-buttons button').evaluateAll((els) =>
    els.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return [
        width,
        height,
        getComputedStyle(el).borderRadius,
        el.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
        y,
      ]
    }),
  )
  console.log('conflict', sizes)
  assert.deepEqual(
    sizes.map(([w, h, r, front]) => [w, h, r, front]),
    [
      [74, 38, '8px', true],
      [100, 38, '8px', true],
      [132, 38, '8px', true],
    ],
  )
  assert.equal(new Set(sizes.map((v) => v[4])).size, 1)
  await snap('conflict')
  await page
    .locator('.dialog.sharedConflict')
    .screenshot({ path: join(dir, 'buttons.png'), scale: 'css', animations: 'disabled' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('.shared-buttons .accent')).backgroundColor ===
      'rgb(226, 181, 198)',
  )
  await snap('conflict-dark')
  await page
    .locator('.dialog.sharedConflict')
    .screenshot({ path: join(dir, 'buttons-dark.png'), scale: 'css', animations: 'disabled' })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.keyboard.press('Escape')
  await click('저장 옵션')
  await click('사본 저장…')
  await page.waitForURL((url) => url.searchParams.get('project') !== savedId)
  const cliId = await openShared(copy)
  assert.equal(readBundle(file).doc.pages[1].children[0].children[0].text, '다른 Mac')
  assert.equal(readBundle(copy).doc.pages[1].children[0].children[0].text, '분기 매출')
  renameSync(file, relocated)
  await menu('프로젝트 열기')
  await page.locator('nav[aria-label="작업 공간"]').getByText('최근 작업', { exact: true }).click()
  await click('다시 찾기…')
  await page.waitForURL(
    (url) =>
      url.searchParams.get('project') !== savedId &&
      url.searchParams.get('project') !== newId &&
      url.searchParams.get('project') !== null &&
      url.searchParams.get('project') !== cliId,
  )
  const relinked = await openShared(relocated)
  assert.equal(readBundle(relocated).doc.pages[1].children[0].children[0].text, '다른 Mac')
  await page.locator('.pages .row').getByText('분기별 실적').click()
  await page.locator('g[data-layer="amount"]').click()
  const archived = join(dir, 'recovered.forma.json')
  const last = join(cloud, '마지막 위치.forma.json')
  await app.evaluate(
    ({ dialog, shell }, args) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: args.last })
      shell.trashItem = async (path) => {
        if (path !== args.relocated) throw Error('unexpected source')
        process.getBuiltinModule('node:fs').renameSync(path, args.archived)
      }
    },
    { relocated, archived, last },
  )
  await menu('공유 폴더로 이동…')
  await page.waitForURL((url) => url.searchParams.get('project') !== relinked)
  const lastId = await openShared(last)
  await page.locator('g[data-layer="amount"]').waitFor()
  assert.deepEqual(readBundle(archived).doc, readBundle(last).doc)
  assert(!existsSync(relocated))
  assert.equal(await page.locator('.documents .document-tab').count(), 3)
  assert.equal(cli(lastId, 'get', 'amount').text, '다른 Mac')
  assert.deepEqual(errors, [])
  console.log('Mac shared document, cancel, move, conflict, CLI, reconnect passed')
} catch (error) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(0, 750))
  await snap('failed')
  throw error
} finally {
  await app.close()
}

const restarted = await electron.launch({ executablePath: join(contents, 'MacOS/Forma'), env })
try {
  const again = await restarted.firstWindow()
  again.setDefaultTimeout(9500)
  await again.locator('nav[aria-label="작업 공간"]').getByText('최근 작업', { exact: true }).click()
  const row = again.locator('.shared-choice').filter({ hasText: '마지막 위치.forma.json' })
  await row.press('Enter')
  await again.locator('.saved').filter({ hasText: '이 Mac에 저장됨' }).waitFor()
  const activeId = new URL(again.url()).searchParams.get('project')
  assert.equal(cli(activeId, 'get', 'amount').text, '다른 Mac')
  console.log('recent file re-opened after desktop restart')
} finally {
  await restarted.close()
}
