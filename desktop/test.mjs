import { studio } from '../examples/studio.ts'
import { prepare } from '../src/model.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'
const profile = mkdtempSync(join(tmpdir(), 'forma-desktop-'))
// Exercise migration of an existing installation without seeding new profiles in the app.
mkdirSync(join(profile, 'designs'))
writeFileSync(join(profile, 'designs/workspace.json'), JSON.stringify(prepare(studio())))
mkdirSync(join(profile, 'updates'))
writeFileSync(join(profile, 'updates/manual'), 'off')
const contents = realpathSync(resolve(process.argv[2] || 'dist/mac-arm64/Forma.app', 'Contents'))
const executablePath = join(contents, 'MacOS/Forma')
assert(readFileSync(join(contents, 'Resources/runtime/playwright-core/index.mjs')).length > 0)
const env = { ...process.env, FORMA_HOME: profile }
if (!process.env.FORMA_TEST_LIVE) {
  env.HTTPS_PROXY = env.https_proxy = 'http://127.0.0.1:1'
  env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1'
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
const command = join(profile, 'forma')
symlinkSync(join(contents, 'Resources/runtime/forma'), command)
const cli = (...args) => JSON.parse(execFileSync(command, args, { env, cwd: profile, encoding: 'utf8' }))
console.log(profile)
let origin
for (const round of [1, 2]) {
  const app = await electron.launch({ executablePath, env, timeout: 20000 })
  try {
    const page = await app.firstWindow({ timeout: 15000 })
    page.setDefaultTimeout(8500)
    page.on('pageerror', console.error)
    await page.locator('.dialog.projects').waitFor()
    assert.deepEqual(cli('current'), {})
    for (const [name, tool] of [
      ['Codex', '.agents'],
      ['Claude Code', '.claude'],
    ]) {
      const skill = join(profile, tool, 'skills/forma-local/SKILL.md')
      const checked = await app.evaluate(({ Menu }, name) => {
        const item = Menu.getApplicationMenu()
          .items[0].submenu.items.find((i) => i.label === 'AI 도구 연결')
          .submenu.items.find((i) => i.label === name)
        item.click()
        return item.checked
      }, name)
      assert.equal(checked, round === 1)
      if (round === 1) {
        const guide = readFileSync(skill, 'utf8')
        const script = guide.split('```sh')[1].split('```')[0].replace('.agents', tool)
        const output = execFileSync('/bin/sh', ['-ec', script], {
          env: { ...env, HOME: profile, PATH: '/usr/bin:/bin' },
          cwd: profile,
          encoding: 'utf8',
        })
        assert.match(output, /Forma CLI/)
        assert.match(output.trim(), /\{\}$/)
      } else assert.throws(() => readFileSync(skill), { code: 'ENOENT' })
    }
    const ready = app.waitForEvent('window')
    await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()
        .items[0].submenu.items.find((i) => i.label === 'Forma 정보')
        .click(),
    )
    const info = await ready
    info.setDefaultTimeout(16000)
    await info
      .locator('#version')
      .filter({ hasText: JSON.parse(readFileSync('package.json', 'utf8')).version })
      .waitFor()
    assert.equal(await info.locator('#auto').count(), 0)
    await info.waitForFunction(() => !document.querySelector('#check').disabled)
    if (!process.env.FORMA_TEST_LIVE)
      assert.match(
        await info.locator('#status').innerText(),
        /GitHub CLI|업데이트를 확인하지 못했습니다/,
      )
    assert.equal(await info.locator('details[open]').count(), 1)
    assert.equal(await info.locator('#install').isVisible(), false)
    assert.equal(await page.evaluate(() => typeof window.updates), 'undefined')
    if (round === 1) {
      await info.locator('details').last().locator('summary').click()
      await info.locator('main').hover()
      await info.mouse.wheel(0, 360)
      await info.waitForFunction(() => document.querySelector('main').scrollTop > 0)
      await info.locator('main').evaluate((el) => (el.scrollTop = 0))
      await info.screenshot({ path: join(profile, 'updates.png'), scale: 'css' })
      // Preview a future release without changing the main process or calling brew.
      await info.evaluate(async () => {
        const state = await window.updates.request('info')
        const target = '9.1.0'
        const entries = [
          { version: target, notes: '파일 목록을 개선했습니다.', date: '2027-01-01' },
          ...state.entries,
        ]
        window.show({ ...state, entries, target, managed: true })
      })
      assert.equal(await info.locator('#install').innerText(), 'Homebrew로 업데이트')
      const install = info.locator('#install')
      const before = await install.boundingBox()
      await info.locator('details').last().locator('summary').click()
      await info.locator('main').hover()
      await info.mouse.wheel(0, 460)
      await info.waitForFunction(() => document.querySelector('main').scrollTop > 0)
      assert.deepEqual(await install.boundingBox(), before)
      assert(
        await install.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
        }),
      )
      await install.click()
      await install.waitFor({ state: 'hidden' })
      if (process.env.FORMA_TEST_LIVE) {
        await info.locator('#check').click()
        await info.locator('#status').filter({ hasText: '최신 버전입니다.' }).waitFor()
        console.log('live update check passed')
      }
    }
    const closed = info.waitForEvent('close', { timeout: 3000 })
    await info.keyboard.down('Escape').catch((err) => {
      if (!info.isClosed()) throw err
    })
    await closed

    if (round === 1) {
      await page.locator('.folder-add').click()
      await page.locator('.file-edit input').fill('제품')
      await page.locator('.file-edit input').press('Enter')
      await page.locator('.folder-head').waitFor()
      await page.getByText('전체 파일', { exact: true }).click()
    }
    await page.locator('.file-home nav').getByText('제품', { exact: true }).waitFor()
    await page.screenshot({ path: join(profile, 'files.png'), scale: 'css' })
    if (round === 1) {
      const workspace = page.locator('[data-project="workspace"]').locator('..')
      const brand = page.locator('.home-brand')
      const homeWindow = await app.browserWindow(page)
      const size = await homeWindow.evaluate((w) => w.getSize())
      for (const width of [960, 1160]) {
        await homeWindow.evaluate((w, width) => w.setSize(width, 800), width)
        await page.waitForFunction((width) => innerWidth === width, width)
        const box = await brand.boundingBox()
        assert(box.y >= 34 && box.height === 30)
        assert(await brand.evaluate((el) => el.scrollWidth <= el.clientWidth))
        await page.screenshot({
          path: join(profile, 'brand-' + width + '.png'),
          scale: 'css',
          clip: { x: 0, y: 0, width: 224, height: 144 },
        })
      }
      await homeWindow.evaluate((w, size) => w.setSize(...size), size)
      const sidebar = page.locator('.file-home nav')
      await workspace.getByTitle('더보기').click()
      await workspace.getByRole('button', { name: '휴지통으로 이동' }).click()
      await workspace.waitFor({ state: 'hidden' })
      assert.equal(await page.locator('[data-recent="workspace"]').count(), 0)
      await sidebar.getByText('휴지통').click()
      await workspace.getByTitle('복원').focus()
      await page.keyboard.press('Enter')
      await workspace.waitFor({ state: 'hidden' })
      await sidebar.getByText('전체 파일').click()
      await workspace.getByTitle('더보기').click()
      await workspace.getByRole('button', { name: '파일 복제' }).click()
      await page.locator('.file-edit input').fill('안내 화면')
      await page.locator('.file-edit input').press('Enter')
      const row = page.locator('.file-line').filter({ hasText: '안내 화면' })
      await row.getByTitle('더보기').click()
      await row.getByRole('button', { name: '파일 이동' }).click()
      await page.locator('.file-edit select').selectOption({ label: '제품' })
      await page.locator('.file-edit [type=submit]').click()
      await row.getByText(/제품/).waitFor()
      await row.getByTitle('즐겨찾기').click()
      await row.locator('[aria-pressed=true]').waitFor()
      await row.getByTitle('더보기').click()
      await row.getByRole('button', { name: '휴지통으로 이동' }).click()
      await row.waitFor({ state: 'hidden' })
      const nav = page.locator('.file-home nav')
      await nav.getByText('휴지통').click()
      await row.getByTitle('복원').click()
      await row.waitFor({ state: 'hidden' })
      await nav.getByText('전체 파일').click()
      await row.locator('[aria-pressed=true]').waitFor()
    }
    await page.locator('.file-line').filter({ hasText: '안내 화면' }).getByText(/제품/).waitFor()
    await page.locator('[data-project="workspace"]').first().click()
    await page.locator('.project .trigger').waitFor()
    assert.deepEqual(cli('current'), { FORMA_PROJECT: 'workspace' })
    const url = new URL(page.url()).origin
    assert.equal((await fetch(url + '/api/document')).status, 403)
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
    if (round === 1) {
      origin = url
      const window = await app.browserWindow(page)
      const frame = await window.evaluate((w) => [
        w.getBounds(),
        w.getContentBounds(),
        w.getWindowButtonPosition(),
      ])
      assert.equal(frame[0].height, frame[1].height)
      assert.deepEqual(frame[2], { x: 18, y: 10 })
      for (const width of [760, 1061, 1440]) {
        await window.evaluate((w, x) => w.setSize(x, 800), width)
        await page.waitForFunction((x) => innerWidth === x, width)
        const metrics = await page.locator('.documents').evaluate((h) => {
          const buttons = [...document.querySelectorAll('.documents button, header button')].filter(
            (b) => b.offsetWidth && !b.disabled,
          )
          return {
            height: h.offsetHeight,
            drag: getComputedStyle(h).getPropertyValue('app-region'),
            first: buttons[0].getBoundingClientRect().left,
            blocked: buttons
              .filter((b) => {
                const r = b.getBoundingClientRect()
                return (
                  !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ||
                  getComputedStyle(b).getPropertyValue('app-region') !== 'no-drag'
                )
              })
              .map((b) => b.title || b.textContent),
          }
        })
        console.log(width, metrics)
        assert.equal(metrics.height, 34)
        assert.equal(metrics.drag, 'drag')
        assert(metrics.first >= 94)
        assert.deepEqual(metrics.blocked, [])
        const publish = (state) =>
          window.evaluate((w, value) => w.webContents.send('update:notice', value), state)
        const release = { version: '0.6.2', target: '9.1.0', managed: true }
        await publish(release)
        const pill = page.locator('.update-pill')
        const card = page.locator('.update-card')
        await pill.waitFor()
        const zoom = await page.locator('.zoom.floating').boundingBox()
        const rect = await pill.boundingBox()
        if (width === 1440) {
          assert.equal(rect.x + rect.width, zoom.x + zoom.width)
          assert.equal(zoom.y - rect.y - rect.height, 12)
          await page.screenshot({ path: join(profile, 'notice.png'), scale: 'css' })
        }
        await pill.press('Enter')
        await card.waitFor()
        assert.equal(await pill.isVisible(), false)
        if (width === 1440) {
          const expanded = await card.boundingBox()
          assert.equal(expanded.x + expanded.width, zoom.x + zoom.width)
          assert.equal(zoom.y - expanded.y - expanded.height, 12)
        }
        assert.match(await card.innerText(), /종료 후 업데이트/)
        assert.doesNotMatch(await card.innerText(), /자동 확인|30분/)
        assert(
          await card.locator('button').evaluateAll((buttons) =>
            buttons.every((b) => {
              const r = b.getBoundingClientRect()
              return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            }),
          ),
        )
        await page.screenshot({ path: join(profile, 'notice-' + width + '.png'), scale: 'css' })
        await page.keyboard.press('Escape')
        await pill.click()
        await publish({ ...release, managed: false })
        await card.getByText('DMG 다운로드').waitFor()
        await card.getByLabel('업데이트 닫기').click()
        await pill.waitFor()
        await publish(null)
        await pill.waitFor({ state: 'detached' })
        if (width <= 900) await page.keyboard.press('Meta+k')
        else await page.getByTitle('명령 검색', { exact: true }).first().click()
        await page.locator('.dialog').waitFor()
        await page.keyboard.press('Escape')
        await page.locator('.dialog').waitFor({ state: 'hidden' })
        await page.locator('header .primary').click()
        await page.locator('.dialog').waitFor()
        if (width === 760) {
          const btn = (name) => page.getByRole('button', { name, exact: true })
          await page.screenshot({ path: join(profile, 'export-options.png'), scale: 'css' })
          await btn('Figma로 내보내기').click()
          const downloadAs = async (button, path) => {
            await app.evaluate(({ session }, path) => {
              globalThis.exportState = ''
              session.defaultSession.once('will-download', (_, item) => {
                item.setSavePath(path)
                item.once('done', (_, state) => {
                  globalThis.exportState = state
                })
              })
            }, path)
            await btn(button).click()
            for (let i = 0; i < 100 && !(await app.evaluate(() => globalThis.exportState)); i++)
              await new Promise((resolve) => setTimeout(resolve, 100))
            assert.equal(
              await app.evaluate(() => globalThis.exportState),
              'completed',
              await page.locator('.dialog.figma').innerText(),
            )
          }
          await downloadAs('Figma 파일 저장 (.fig)', join(profile, 'export.fig'))
          await btn('플러그인용 JSON').click()
          const help = btn('Figma 플러그인 등록')
          assert.equal(await help.getAttribute('aria-expanded'), 'false')
          const saveBox = await btn('플러그인용 JSON 저장').boundingBox()
          await help.press('Enter')
          await page.getByText(/매니페스트에서 플러그인 가져오기/).waitFor()
          const steps = page.locator('.dialog.figma .registration li')
          assert.deepEqual(await steps.allTextContents(), [
            '설치 경로 복사를 누르세요.',
            'Figma에서 플러그인 → 개발 → 매니페스트에서 플러그인 가져오기를 선택하세요.',
            '⇧⌘G를 누르고 경로를 붙여 넣으세요.',
          ])
          assert.doesNotMatch(await page.locator('.dialog.figma').innerText(), /ZIP|압축/i)
          const expandedBox = await btn('플러그인용 JSON 저장').boundingBox()
          assert.equal(expandedBox.width, saveBox.width)
          assert(expandedBox.y + expandedBox.height < (await help.boundingBox()).y)
          await page.screenshot({ path: join(profile, 'figma-floating.png'), scale: 'css' })
          await page.keyboard.press('Escape')
          assert.equal(await help.getAttribute('aria-expanded'), 'false')
          const manifest = join(contents, 'Resources/runtime/dist/figma/manifest.json')
          await page.evaluate(() => {
            navigator.clipboard.writeText = async (text) => {
              window.manifest = text
            }
          })
          await help.click()
          await btn('설치 경로 복사').click()
          assert.equal(await page.evaluate(() => window.manifest), manifest)
          const plugin = JSON.parse(readFileSync(manifest, 'utf8'))
          for (const name of [plugin.main, plugin.ui]) {
            assert.deepEqual(
              readFileSync(join(manifest, '..', name)),
              readFileSync('../dist/figma/' + name),
            )
          }
          await app.evaluate(({ shell }) => {
            shell.showItemInFolder = (path) => {
              globalThis.shownManifest = path
            }
          })
          await btn('Finder에서 보기').click()
          await page.waitForLoadState()
          assert.equal(await app.evaluate(() => globalThis.shownManifest), manifest)
          await page.screenshot({ path: join(profile, 'figma-export.png'), scale: 'css' })
          const path = join(profile, 'export.figma.json')
          await page.getByRole('radio', { name: '전체 문서' }).check()
          await downloadAs('플러그인용 JSON 저장', path)
          assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), cli('get'))
          await page.evaluate(() => {
            navigator.clipboard.writeText = async () => {
              throw Error('blocked')
            }
          })
          await btn('설치 경로 복사').click()
          assert.equal(await page.getByLabel('설치 경로', { exact: true }).inputValue(), manifest)
          await btn('다른 형식 선택').click()
          await page.keyboard.press('Escape')
          await page.locator('.project .trigger').click()
          await btn('Figma에서 가져오기').click()
          await page.getByLabel('Figma 또는 JSON 파일').setInputFiles(join(profile, 'export.fig'))
          await page.getByLabel('검사 통과').waitFor()
          await page.keyboard.press('Escape')
          await page.locator('.project .trigger').click()
          await btn('Figma에서 가져오기').click()
          await btn('플러그인용 JSON').click()
          await help.click()
          await btn('Finder에서 보기').waitFor()
          await page
            .locator('.dialog.figma')
            .screenshot({ path: join(profile, 'figma-in.png'), scale: 'css' })
          await page.keyboard.press('Escape')
          const chooser = page.waitForEvent('filechooser')
          await btn('JSON 파일 선택').click()
          await (await chooser).setFiles(path)
          await btn('새 문서').click()
          await page.locator('.figma').getByRole('button', { name: '새 문서 만들기' }).waitFor()
          assert.equal(await btn('현재 파일 복구').count(), 0)
        }
        await page.keyboard.press('Escape')
        await page.locator('.dialog').waitFor({ state: 'hidden' })
        assert.equal(await page.getByTitle('속성 패널', { exact: true }).count(), 0)
        if (width === 1440) {
          await page.getByTitle('명령 검색', { exact: true }).first().click()
          await page.getByRole('combobox', { name: '명령 검색' }).fill('속성 패널 열기')
          await page.keyboard.press('Enter')
          await page.waitForFunction(() => document.activeElement.closest('.right'))
        }
        await page.locator('.right').waitFor()
        if (width === 1440) await page.locator('.floating.help').click()
        else await page.keyboard.press('?')
        const help = page.locator('.dialog.help')
        await help.waitFor()
        const box = await help.boundingBox()
        console.log('help', box)
        assert(box.width > 300 && box.height > 120)
        await page.screenshot({ path: join(profile, 'shortcuts-' + width + '.png'), scale: 'css' })
        await help.hover()
        await page.mouse.wheel(0, 400)
        await page.waitForFunction(() => document.querySelector('.dialog.help').scrollTop > 0)
        await page.keyboard.press('Escape')
        await help.waitFor({ state: 'hidden' })
        await page.screenshot({ path: join(profile, 'editor-' + width + '.png'), scale: 'css' })
      }
      await page.locator('.project .trigger').click()
      await page.getByText('문서 이름 변경', { exact: true }).click()
      await page.locator('.dialog input').fill('데스크톱 확인')
      const saved = page.waitForResponse(
        (r) => r.request().method() === 'PUT' && r.url().includes('api/document'),
      )
      await page.locator('.dialog input').press('Enter')
      assert.equal((await saved).status(), 200)
      assert.equal(cli('get').name, '데스크톱 확인')
      await page.getByTitle('CLI 공개 설정', { exact: true }).first().click()
      await page.getByText('CLI 사용 가능').waitFor()
      await page.evaluate(() => {
        navigator.clipboard.writeText = async (text) => {
          window.guide = text
        }
      })
      const help = page.getByRole('button', { name: 'CLI 사용 가능 도움말' })
      const permission = page.getByRole('button', { name: '조회만', exact: true })
      const permissionBox = await permission.boundingBox()
      await help.click()
      await page.getByText(/Forma → AI 도구 연결/).waitFor()
      assert.deepEqual(await permission.boundingBox(), permissionBox)
      await page.screenshot({ path: join(profile, 'cli-floating.png'), scale: 'css' })
      await help.press('Enter')
      assert.equal(await help.getAttribute('aria-expanded'), 'false')
      const guide = page.getByRole('button', { name: 'AI 안내 복사' })
      await guide.click()
      await page.getByText('AI 안내 복사 완료').waitFor()
      const lines = (await page.evaluate(() => window.guide)).split('\n')
      for (const arg of ['tools', '--help', 'list']) {
        const path = join(contents, 'Resources/runtime/forma')
        const line = lines.find((line) => line.endsWith(' ' + arg))
        assert.equal(line, "FORMA_PROJECT=workspace '" + path.replaceAll("'", "'\\''") + "' " + arg)
        const result = execFileSync('/bin/sh', ['-c', line], {
          env: { ...env, PATH: '/usr/bin:/bin' },
          cwd: profile,
          encoding: 'utf8',
        })
        if (arg === '--help') assert.doesNotMatch(result, /node cli.ts|FORMA_FILE/)
        else assert.deepEqual(JSON.parse(result), cli(arg))
      }
      await page.screenshot({ path: join(profile, 'ai-guide.png'), scale: 'css' })
      await page.getByRole('switch', { name: '프로젝트 관리' }).click()
      assert(await guide.isDisabled())
      await page.getByRole('button', { name: '설정 저장' }).click()
      await page
        .getByText(/forma' project list/)
        .first()
        .waitFor()
      await page.keyboard.press('Escape')
      cli('set', 'title', '--text', 'Desktop sync')
      await page.locator('[data-layer="title"]').getByText('Desktop sync').waitFor()
      cli('export', 'title.svg', '--id', 'title')
      const svg = readFileSync(join(profile, 'title.svg'), 'utf8')
      assert.match(svg, /Inter Project Authors/)
      assert.match(svg, /Space Grotesk Project Authors/)
    } else {
      assert.equal(origin, url)
      assert.equal(
        await page
          .locator('.project .trigger')
          .innerText()
          .then((t) => t.trim()),
        '데스크톱 확인',
      )
      await page.locator('[data-layer="title"]').getByText('Offline edit').waitFor()
      assert.ok(readFileSync(join(profile, 'forma.json'), 'utf8').endsWith('\n\n'))
      await app.evaluate(({ Menu }) => {
        const item = Menu.getApplicationMenu().items.find((i) => i.label === '파일').submenu.items[0]
        item.click()
      })
      await page.getByText('이동용 파일 열기', { exact: true }).waitFor()
      await page
        .locator('input[aria-label="이동용 파일"]')
        .setInputFiles(join(profile, 'copy.forma.json'))
      await page.getByText('새 프로젝트로 열기', { exact: true }).click()
      await page.waitForURL(/project=[a-f0-9-]{36}/)
      const project = new URL(page.url()).searchParams.get('project')
      assert.deepEqual(cli('current'), { FORMA_PROJECT: project })
      const openCLI = page.getByTitle('CLI 공개 설정', { exact: true }).first()
      await openCLI.click()
      await page.getByText('CLI 사용 가능').waitFor()
      const tools = page.locator('.command code').first()
      assert.equal(
        await tools.textContent(),
        'FORMA_PROJECT=' +
          project +
          " '" +
          join(contents, 'Resources/runtime/forma').replaceAll("'", "'\\''") +
          "' tools",
      )
      await page.evaluate(() => {
        navigator.clipboard.writeText = async () => {
          throw Error('blocked')
        }
      })
      await page.getByRole('button', { name: 'AI 안내 복사' }).click()
      await page.getByText(/AI 안내를 복사하지 못했습니다/).waitFor()
      await page.keyboard.press('Escape')
      await page.route('**/api/cli-access*', (route) =>
        route.fulfill({ json: { allowed: [], revision: 'initial', executable: null } }),
      )
      await openCLI.click()
      await page.getByText(/CLI 실행을 확인하지 못했습니다/).waitFor()
      assert.equal(await page.getByRole('button', { name: 'AI 안내 복사' }).count(), 0)
      assert.equal(await tools.count(), 0)
      await page.keyboard.press('Escape')
      const tabBounds = () =>
        page.locator('.document-tab').evaluateAll((tabs) =>
          tabs.map((tab) => {
            const { x, width } = tab.getBoundingClientRect()
            return [x, width]
          }),
        )
      const before = await tabBounds()
      assert.equal(before.length, 2)
      for (const id of ['workspace', project]) {
        await page.locator('.document-tab[data-current=false] button:first-child').click()
        await page.waitForURL((url) => url.searchParams.get('project') === id)
        await page.locator('.project .trigger').waitFor()
        await page.evaluate(() => document.fonts.ready.then(() => true))
        assert.deepEqual(await tabBounds(), before)
        await page.locator('.documents').screenshot({
          path: join(profile, id === project ? 'tabs-return.png' : 'tabs-switch.png'),
          scale: 'css',
        })
      }
    }
  } finally {
    await app.close()
  }
  assert.deepEqual(cli('current'), {})
  await assert.rejects(fetch(origin + '/api/document'))
  assert(!readdirSync(join(profile, 'designs')).some((n) => n.endsWith('.lock.tmp')))
  if (round === 1) {
    writeFileSync(join(profile, 'forma.json'), '\n\n', { flag: 'a' })
    cli('set', 'title', '--text', 'Offline edit')
    cli('project', 'pack', 'copy.forma.json')
  }
}
console.log('Forma desktop passed')
