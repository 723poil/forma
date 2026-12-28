import { chromium } from 'playwright-core'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { make, prepare } from '../src/model.ts'

const plugin = process.argv[2] || 'dist/figma'
const dir = mkdtempSync(join(tmpdir(), 'forma-figma-'))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 450, height: 600 } })
  console.log(dir, browser.version())
  page.on('pageerror', (e) => console.error(e))
  page.setDefaultTimeout(5000)
  await page.evaluate(
    (html) => {
      window.__html__ = html
      const iframe = document.createElement('iframe')
      document.body.style.margin = '0'
      document.body.append(iframe)
      const currentPage = {
        selection: [],
        children: [],
        appendChild(n) {
          this.children.push(n)
        },
      }
      window.figma = {
        currentPage,
        showUI(html, { width, height }) {
          iframe.width = width
          iframe.height = height
          iframe.srcdoc = html
        },
        createFrame() {
          return {
            type: 'FRAME',
            children: [],
            resize(width, height) {
              Object.assign(this, { width, height })
            },
            setPluginData(k, v) {
              this[k] = v
            },
            getPluginData(k) {
              return this[k]
            },
          }
        },
        ui: {
          postMessage(pluginMessage) {
            iframe.contentWindow.postMessage({ pluginMessage }, '*')
          },
        },
        commitUndo() {},
        viewport: { scrollAndZoomIntoView() {} },
      }
      window.onmessage = (e) => window.figma.ui.onmessage(e.data.pluginMessage)
    },
    readFileSync(join(plugin, 'ui.html'), 'utf8'),
  )
  await page.addScriptTag({ path: join(plugin, 'main.js') })
  const f = page.frameLocator('iframe'),
    doc = {
      version: 1,
      name: '예제',
      pages: ['a', 'b'].map((id) => ({
        id,
        name: id,
        children: [make('frame', { id: id + '1', layout: 'horizontal', gap: 8 })],
      })),
    }
  const file = (d) => ({
    name: 'test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(d)),
  })
  if (process.argv[3]) {
    const data = JSON.parse(readFileSync(process.argv[3], 'utf8'))
    const expected = data.pages.flatMap((p) =>
      p.children.filter((l) => l.type === 'frame').map((l) => l.id),
    )
    assert(expected.length)
    await f.locator('#file').setInputFiles(process.argv[3])
    await f.getByRole('checkbox').first().waitFor()
    assert.deepEqual(
      await f.getByRole('checkbox').evaluateAll((items) => items.map((i) => i.value)),
      expected,
    )
    console.log('Exported frame IDs', expected)
  }
  await f.locator('#file').setInputFiles(file({ ...doc, version: 2 }))
  await f.getByText(/검사 불가/).waitFor()
  await f.locator('#file').setInputFiles(file(doc))
  await f.getByRole('checkbox').last().check()
  await f.locator('#inspect').click()
  await f.locator('#confirm').click()
  await f.getByText(/1개 가져왔습니다/).waitFor()
  await f.locator('#export').click()
  await f.locator('#cancel').click()
  await f.getByText(/취소했습니다/).waitFor()
  await f.locator('#export').click()
  const download = page.waitForEvent('download')
  await f.locator('#confirm').click()
  const result = prepare(JSON.parse(readFileSync(await (await download).path(), 'utf8')))
  assert.deepEqual(
    result.pages[0].children.map((l) => l.id),
    ['b1'],
  )
  await f.locator('#copy').setInputFiles(file(result))
  await f.getByText(/차이 0건/).waitFor()
  result.pages[0].children[0].gap = 12
  await f.locator('#copy').setInputFiles(file(result))
  await f.getByText(/gap 8 → 12/).waitFor()
  await page.screenshot({ path: join(dir, 'figma.png') })
  await f.locator('#reset').click()
  await f.locator('#export').click()
  const second = page.waitForEvent('download')
  await f.locator('#confirm').press('Enter')
  const copy = JSON.parse(readFileSync(await (await second).path(), 'utf8'))
  await f.locator('#file').setInputFiles(file(copy))
  await f.getByRole('checkbox').check()
  await f.locator('#inspect').click()
  await f.locator('#confirm').click()
  await f.getByText(/1개 가져왔습니다/).waitFor()
  await f.locator('#check').click()
  await f.getByText(/Figma → Forma → Figma 차이 0건/).waitFor()
  await page.evaluate(() => {
    window.figma.currentPage.selection[0].itemSpacing = 12
  })
  await f.locator('#check').click()
  await f.getByText(/gap 8 → 12/).waitFor()
  await page.screenshot({ path: join(dir, 'reverse.png') })
} finally {
  await browser.close()
}
