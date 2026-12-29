import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const home = mkdtempSync(join(tmpdir(), 'forma-source-'))
const executablePath = resolve(process.argv[2] || 'dist/mac-arm64/Forma.app', 'Contents/MacOS/Forma')
const source = join(home, 'projects/forma.json')
const setting = join(home, 'design-source.json')
const personal = join(home, 'forma.json')
mkdirSync(join(home, 'projects'))
const env = { ...process.env, FORMA_HOME: home }
env.HTTPS_PROXY = env.https_proxy = 'http://127.0.0.1:1'
env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1'
copyFileSync(new URL('../projects/forma.json', import.meta.url), source)
const original = readFileSync(source)
console.log(home)
for (let round = 0; round < 3; round++) {
  const app = await electron.launch({ executablePath, env })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(9000)
    if (round === 0) {
      await page.locator('.dialog.projects').waitFor()
      await page.waitForURL(/project=forma/)
      assert.equal(await page.locator('[data-project="workspace"]').count(), 0)
      assert(!existsSync(join(home, 'designs/workspace.json')))
      const close = app.waitForEvent('close', { timeout: 10000 })
      await app.evaluate(async ({ Menu, dialog, app }, path) => {
        app.relaunch = () => {}
        const open = Menu.getApplicationMenu()
          .items.find((i) => i.label === '파일')
          .submenu.items.find((i) => i.label === '디자인 원본 열기…')
        dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] })
        await open.click()
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
        await open.click()
      }, source)
      await close
      assert.equal(JSON.parse(readFileSync(setting)), source)
    } else {
      await page.locator('g[data-layer="editor-screen"]').waitFor()
      assert(!existsSync(join(home, 'designs/workspace.json')))
      assert.equal(await page.locator('.pages .row').count(), JSON.parse(original).pages.length)
      await page.locator('.pages .row').getByText('디자인 시스템').click()
      const title = page.locator('g[data-layer="type-title"]')
      if (round === 1) {
        await title.dblclick()
        await page.locator('.inline-text textarea').fill('원본 저장 확인')
        await page.getByRole('button', { name: '적용', exact: true }).click()
        await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
        assert.match(readFileSync(source, 'utf8'), /원본 저장 확인/)
        assert.deepEqual(readFileSync(personal), original)
      } else {
        await title.getByText('원본 저장 확인').waitFor()
        const close = app.waitForEvent('close', { timeout: 10000 })
        await app.evaluate(({ Menu, app }) => {
          app.relaunch = () => {}
          Menu.getApplicationMenu()
            .items.find((i) => i.label === '파일')
            .submenu.items.find((i) => i.label === '개인 디자인으로 돌아가기')
            .click()
        })
        await close
        assert.equal(existsSync(setting), false)
      }
    }
  } finally {
    await app.close().catch(() => {})
  }
}
console.log('원본 연결, 저장, 재실행, 개인 파일 보존, 연결 해제 통과')
