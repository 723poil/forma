import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'
import { backupPath } from '../src/format.ts'
import { revision } from '../store.ts'

const home = mkdtempSync(join(tmpdir(), 'forma-source-'))
const executablePath = resolve(process.argv[2] || 'dist/mac-arm64/Forma.app', 'Contents/MacOS/Forma')
const source = join(home, 'projects/forma.json')
const setting = join(home, 'design-source.json')
const local = join(home, 'forma.json')
const marker = join(home, 'design-default.sha256')
const cli = resolve(executablePath, '../../Resources/runtime/forma')
mkdirSync(join(home, 'projects'))
const env = { ...process.env, FORMA_HOME: home }
env.HTTPS_PROXY = env.https_proxy = 'http://127.0.0.1:1'
env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1'
copyFileSync(new URL('../projects/forma.json', import.meta.url), source)
const original = readFileSync(source)
const legacy = JSON.parse(original)
legacy.pages = legacy.pages.filter((p) => ['editor', 'system', 'access'].includes(p.id))
const before = JSON.stringify(legacy)
writeFileSync(local, before)
const backup = backupPath(local, revision(local))
function validate(profile) {
  return JSON.parse(
    execFileSync(cli, ['validate'], {
      env: { ...env, FORMA_HOME: profile, FORMA_PROJECT: 'forma' },
      encoding: 'utf8',
      stdio: 'pipe',
    }),
  )
}
console.log(home)
for (let round = 0; round < 4; round++) {
  const app = await electron.launch({ executablePath, env })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(9000)
    if (round === 0 || round === 3) {
      await page.locator('.dialog.projects').waitFor()
      await page.waitForURL(/project=forma/)
      assert.equal(await page.locator('[data-project="workspace"]').count(), 0)
      assert(!existsSync(join(home, 'designs/workspace.json')))
      assert.deepEqual(readFileSync(local), original)
      assert.equal(readFileSync(backup, 'utf8'), before)
      assert.equal(readFileSync(marker, 'utf8'), revision(local))
      assert.equal(validate(home).revision, revision(local))
      await page.locator('.pages .row').getByText('글꼴 관리').waitFor({ state: 'attached' })
      if (round === 3) {
        assert.match(readFileSync(source, 'utf8'), /원본 저장 확인/)
        continue
      }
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
      // A newer bundle becomes available while the repository is connected.
      writeFileSync(marker, '0'.repeat(64))
      writeFileSync(local, before + '\n')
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
        assert.equal(validate(home).revision, revision(source))
        assert.equal(readFileSync(local, 'utf8'), before + '\n')
        assert.equal(readFileSync(marker, 'utf8'), '0'.repeat(64))
      } else {
        await title.getByText('원본 저장 확인').waitFor()
        const close = app.waitForEvent('close', { timeout: 10000 })
        await app.evaluate(({ Menu, app }) => {
          app.relaunch = () => {}
          Menu.getApplicationMenu()
            .items.find((i) => i.label === '파일')
            .submenu.items.find((i) => i.label === '기본 디자인으로 돌아가기')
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
const offline = mkdtempSync(join(tmpdir(), 'forma-cli-first-'))
const target = join(offline, 'forma.json')
mkdirSync(join(offline, 'designs'))
mkdirSync(join(offline, 'fonts'))
const unrelated = ['designs/workspace.json', 'fonts/registry.sqlite']
for (const name of unrelated) writeFileSync(join(offline, name), name)
writeFileSync(target, before)
const saved = backupPath(target, revision(target))
assert.equal(validate(offline).revision, revision(local))
assert.equal(readFileSync(saved, 'utf8'), before)
writeFileSync(target, '\n', { flag: 'a' })
const edited = revision(target)
assert.equal(validate(offline).revision, edited)
const missing = join(offline, 'missing/forma.json')
writeFileSync(join(offline, 'design-source.json'), JSON.stringify(missing))
assert.throws(() => validate(offline), /파일이 없습니다/)
assert(!existsSync(missing))
assert.equal(revision(target), edited)
for (const name of unrelated) assert.equal(readFileSync(join(offline, name), 'utf8'), name)
console.log('기본 디자인 갱신, 백업, 원본 연결, 저장, 재실행, 해제, CLI 우선 실행과 원본 이동 통과')
