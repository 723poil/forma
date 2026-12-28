import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = mkdtempSync(join(tmpdir(), 'forma-panel-'))
console.log(dir)
const previous = JSON.parse(readFileSync('desktop/previous.json'))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 530, height: 600 } })
  await page.addInitScript((entries) => {
    window.updates = {
      listen(fn) { window.updateState = fn },
      request: async () => ({ version: '0.3.0', managed: true, entries }),
    }
  }, [{ version: '0.3.0', date: '2026-12-27', notes: '' }, previous, ...previous.history])
  await page.goto(new URL('../desktop/updater/index.html', import.meta.url).href)
  const headings = page.locator('details[open] h3')
  assert.deepEqual(await headings.allTextContents(), ['새로운 기능', '개선 사항'])
  await page.screenshot({ path: join(dir, 'updates.png') })
  await page.locator('summary').first().click()
  await page.locator('summary').nth(1).press('Enter')
  assert.deepEqual(await headings.allTextContents(), ['새로운 기능', '개선 사항', '오류 수정'])
  assert.doesNotMatch(await page.locator('main').innerText(), /brew upgrade/)
  await page.evaluate(async () => {
    const state = await window.updates.request()
    state.target = '1.0.0'
    state.entries.unshift({
      version: state.target, date: '2027-01-01',
      notes: '## 새로운 기능\n## 오류 수정\n- <img>\n## 설치 안내\n- brew upgrade',
    })
    window.updateState(state)
  })
  assert.deepEqual(await headings.allTextContents(), ['오류 수정'])
  assert.equal(await page.locator('details[open] li').innerText(), '<img>')
  await page.locator('summary').nth(2).click()
  await page.locator('main').hover()
  await page.mouse.wheel(0, 400)
  await page.waitForFunction(() => document.querySelector('main').scrollTop > 0)
  assert(await page.locator('#install').evaluate(el => {
    const r = el.getBoundingClientRect()
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
  }))
} finally {
  await browser.close()
}
