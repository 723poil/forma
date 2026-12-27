// Standalone ADR 0005 comparison. Canvas uses the original fonts and a
// separate greedy word fitter, without importing the product width table.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const cases = [
  { text: '이용약관을 확인하고 동의합니다', w: 342 },
  { text: '이용약관을 확인하고 동의합니다', w: 88 },
  { text: '한글 Forma 2026 🧑‍💻 https://example.com/verylongpath', w: 88 },
]
const start = performance.now()
const { textLayout } = await import('../src/text.ts')
const ready = performance.now()
const shared = cases.map(({ text, w }) =>
  textLayout({
    text,
    w,
    font: 'Inter',
    weight: 500,
    fontSize: 16,
    leading: 1.5,
    tracking: 0,
    align: 'left',
    textWrap: 'word',
  }).lines.map(({ text, width }) => [text, width]),
)
console.log('Node import / layout (ms)', ready - start, performance.now() - ready)
console.log('Shared', shared)
const fonts = ['inter', 'pretendard'].map(
  (name) => 'data:font/woff2;base64,' + readFileSync('dist/' + name + '.woff2').toString('base64'),
)
const opening = performance.now()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  console.log(browser.version(), 'launch + page (ms)', performance.now() - opening)
  const measured = await page.evaluate(
    async ({ cases, fonts }) => {
      const start = performance.now()
      await Promise.all(
        fonts.map(async (url, i) => {
          const face = new FontFace(i ? 'Pretendard' : 'Inter', 'url(' + url + ')', {
            weight: '100 900',
          })
          document.fonts.add(await face.load())
        }),
      )
      const loaded = performance.now()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.font = '500 16px Inter, Pretendard'
      ctx.fontKerning = 'none'
      const width = (s) => ctx.measureText(s).width
      const results = cases.map(({ text, w }) => {
        const lines = []
        let line = ''
        for (const word of text.split(' ')) {
          const next = line ? line + ' ' + word : word
          if (width(next) <= w) {
            line = next
            continue
          }
          if (line) lines.push(line)
          line = ''
          for (const { segment } of new Intl.Segmenter('ko').segment(word)) {
            if (line && width(line + segment) > w) {
              lines.push(line)
              line = ''
            }
            line += segment
          }
        }
        return [...lines, line].map((s) => [s, width(s)])
      })
      return { results, load: loaded - start, layout: performance.now() - loaded }
    },
    { cases, fonts },
  )
  console.log('Chrome load / layout (ms)', measured.load, measured.layout)
  console.log('Canvas', measured.results)
  for (const i of [0, 1])
    assert.deepEqual(
      shared[i].map(([s]) => s),
      measured.results[i].map(([s]) => s),
    )
} finally {
  await browser.close()
}
