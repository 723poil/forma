// Two independent profiles, one temporary provider folder. Pass a packaged .app to exercise Electron.
import assert from 'node:assert/strict'
import { chromium, _electron } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  renameSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pack } from '../application/bundle.ts'
import { metadata } from '../application/fontMetadata.ts'
import { make, prepare } from '../src/model.ts'
import { fontName } from '../src/fontNames.ts'
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-font-check-')))
const cloud = join(dir, 'Designs')
mkdirSync(cloud)
const file = join(cloud, 'Sample.forma.json')
const appPath = process.argv[2] && resolve(process.argv[2], 'Contents')
console.log(dir, appPath || 'Chrome')
const paths = ['dist/inter.woff2', 'dist/space-grotesk.woff2'].map((p) => resolve(p))
const [first, second] = paths.map((p) => metadata(readFileSync(p)).name)
const title = make('text', {
  id: 'title',
  text: 'Sample heading for a test',
  font: first,
  fontSize: 24,
  w: 160,
  h: 120,
  textWrap: 'word',
  textStyles: [{ start: 0, end: 6, weight: 700 }],
})
const card = make('frame', {
  id: 'card',
  name: 'Card',
  fill: '#ffffff',
  w: 250,
  h: 140,
  children: [title],
})
const extra = make('text', { id: 'extra', text: 'Extra', font: second, x: 310 })
const doc = prepare({
  version: 1,
  name: 'Sample',
  pages: [{ id: 'sample', name: 'Page', children: [card, extra] }],
})
writeFileSync(file, pack(doc))
const original = readFileSync(file)
const list = () => JSON.parse(readFileSync(file + '.fonts.json'))
for (const profile of ['author', 'reader']) {
  const home = join(dir, profile),
    links = join(home, 'file-links')
  mkdirSync(links, { recursive: true })
  const id = 'shared-' + randomUUID()
  writeFileSync(
    join(links, id + '.link'),
    JSON.stringify({ id, path: file, name: doc.name, pages: 1, library: false }),
  )
  const env = {
    ...process.env,
    FORMA_FILE: join(home, 'designs/workspace.json'),
    FORMA_HOME: home,
    FORMA_SHARED_DIR: links,
    HOME: home,
    PORT: '0',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: 'localhost,127.0.0.1',
  }
  delete env.FORMA_PROJECT
  delete env.FORMA_COPY
  const cli = (...args) =>
    JSON.parse(
      execFileSync(
        appPath ? join(appPath, 'Resources/runtime/forma') : process.execPath,
        [...(appPath ? [] : ['cli.ts']), ...args],
        { encoding: 'utf8', env: { ...env, FORMA_PROJECT: id } },
      ),
    )
  let browser, server, page, app
  try {
    if (appPath) {
      app = await _electron.launch({ executablePath: join(appPath, 'MacOS/Forma'), env })
      page = await app.firstWindow({ timeout: 15000 })
      page.setDefaultTimeout(15000)
      page.on('pageerror', (e) => console.log(e.message))
      console.log(profile, 'opening')
      await page.locator('.dialog.projects').waitFor()
      await page.goto(new URL('/?project=' + id, page.url()).href)
    } else {
      server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
      const [buffer] = await once(server.stdout, 'data')
      browser = await chromium.launch({ channel: 'chrome' })
      page = await browser.newPage({ viewport: { width: 1100, height: 760 } })
      await page.goto(buffer.toString().match(/http:\/\/\S+/)[0] + '/?project=' + id)
    }
    page.setDefaultTimeout(13000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const snap = (name) =>
      page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled', scale: 'css' })
    async function hit(loc) {
      await loc.scrollIntoViewIfNeeded()
      assert(
        await loc.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        }),
        await loc.innerText(),
      )
      await loc.click()
    }
    async function open() {
      await page.locator('g[data-layer="card"]').waitFor()
      await page.locator('.project .trigger').click()
      await hit(btn('글꼴 관리'))
    }
    await open()
    console.log(profile, 'manager')
    const before = cli('font-check')
    assert.deepEqual(before.missing.sort(), [first, second].sort())
    if (profile === 'author') {
      await page.getByLabel('등록할 글꼴 파일').setInputFiles(paths)
      await btn('등록 2').waitFor()
      await hit(btn('글꼴 공유'))
      const check = page.getByRole('checkbox', { name: fontName(first), exact: true })
      await check.focus()
      await page.keyboard.press('Space')
      assert(await check.isChecked())
      await snap('selection')
      if (!appPath) await page.setViewportSize({ width: 390, height: 465 })
      else await (await app.browserWindow(page)).evaluate((w) => w.setSize(760, 560))
      const panel = page.locator('.font-sharing')
      await panel.hover()
      await page.mouse.wheel(0, 550)
      await page.waitForFunction(() => document.querySelector('.font-sharing')?.scrollTop > 0)
      assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth))
      await snap('small')
      await hit(btn('선택 적용'))
      await page.getByText('복사할 글꼴 1개를 선택했습니다.').waitFor()
      assert.deepEqual(readFileSync(file), original)
      assert.equal(list().fonts.length, 1)
      assert.deepEqual(readdirSync(join(cloud, 'fonts')), [list().fonts[0].id])
      assert.equal(list().fonts[0].name, first)
      const saved = cli(
        'set',
        'title',
        '--text',
        'Sample heading after editing',
        '--revision',
        before.revision,
      )
      assert.equal(list().revision, saved.revision)
      assert.equal(saved.fontWarning, undefined)
    } else {
      const snapshot = readFileSync(file)
      const font = join(cloud, 'fonts', list().fonts[0].id)
      renameSync(font, font + '.waiting')
      await hit(btn('글꼴 공유'))
      await hit(btn('자동 등록 허용'))
      await page.getByRole('alert').filter({ hasText: '다운로드' }).first().waitFor()
      assert.equal(cli('font-check').missing.length, 2)
      await snap('waiting')
      renameSync(font + '.waiting', font)
      await hit(btn('다시 시도'))
      await page.getByText('글꼴 1개를 등록했습니다.').waitFor()
      await snap('registered')
      await hit(btn('목록으로'))
      await btn('등록 1').waitFor()
      await hit(btn(fontName(first) + ' 등록 해제'))
      await hit(btn('등록 해제'))
      await btn('등록 0').waitFor()
      assert.equal(cli('font-check').missing.length, 2)
      await page.keyboard.press('Escape')
      await page.reload()
      await open()
      await btn('등록 1').waitFor()
      await page.keyboard.press('Escape')
      await page.reload()
      await open()
      await btn('등록 1').waitFor()
      assert.deepEqual(cli('font-check').missing, [second])
      assert.deepEqual(readFileSync(file), snapshot)
      await page.keyboard.press('Escape')
      const result = cli('export-batch', join(dir, 'output'), '--ids', 'card', '--formats', 'png')
      assert.deepEqual(result.retry, [])
      await btn('내보내기').click()
      await btn('일괄 내보내기').click()
      const png = join(dir, 'app.png')
      if (app) {
        await app.evaluate(
          ({ session }, path) =>
            session.defaultSession.once('will-download', (_, item) => {
              item.setSavePath(path)
              item.once('done', (_, s) => {
                globalThis.exportState = s
              })
            }) && true,
          png,
        )
        await btn('내보내기 시작').click()
        for (let i = 0; i < 100 && !(await app.evaluate(() => globalThis.exportState)); i++)
          await new Promise((r) => setTimeout(r, 100))
        assert.equal(await app.evaluate(() => globalThis.exportState), 'completed')
      } else {
        const pending = page.waitForEvent('download')
        await btn('내보내기 시작').click()
        await (await pending).saveAs(png)
      }
      const output = readFileSync(png),
        command = readFileSync(join(dir, 'output/Card.png'))
      console.log('PNG bytes', output.length, command.length, output.equals(command))
      assert(output.equals(command))
    }
    assert.deepEqual(errors, [])
    console.log(profile, 'ok')
  } catch (e) {
    if (page) {
      console.error(e, page.url())
      await page.screenshot({ path: join(dir, 'error.png'), timeout: 3000 }).catch(() => {})
    }
    throw e
  } finally {
    await app?.close()
    await browser?.close()
    server?.kill()
  }
}
