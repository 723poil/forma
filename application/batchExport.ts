import { listFonts, fontBytes } from './fonts.ts'
import { rasterCSS, visibleFonts } from '../src/fontNames.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { renderSVG } from './export.ts'
import { runBatch, numbered, pngURL, type Format } from '../src/batch.ts'
import type { Doc } from '../src/model.ts'

async function renderer() {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    return await browser.newPage({ offline: true })
  } catch (error) {
    await browser.close()
    throw error
  }
}

export async function exportBatch(doc: Doc, directory: string, opts: Record<string, string>) {
  if (
    !directory.trim() ||
    !opts.ids ||
    Object.keys(opts).some(
      (key) => !['ids', 'formats', 'scales', 'suffix', 'extent', 'mode', 'fallback'].includes(key),
    ) ||
    (opts.fallback !== undefined && !['true', 'false'].includes(opts.fallback))
  )
    throw Error('출력 폴더와 --ids, 형식, 배율 옵션을 확인하세요.')
  const fonts = new Map(listFonts().map((f) => [f.name, f]))
  let chrome: Promise<Page> | undefined
  try {
    return await runBatch(
      doc,
      {
        ids: opts.ids.split(','),
        formats: (opts.formats ?? 'png').toLowerCase().split(',') as Format[],
        scales: (opts.scales ?? '1').split(',').map(Number),
        suffix: opts.suffix ?? '',
        extent: (opts.extent ?? 'crop') as 'crop' | 'effects',
        mode: opts.mode as 'light' | 'dark' | undefined,
        fallback: opts.fallback === 'true',
      },
      {
        hasFont: (name) => fonts.has(name),
        source: async (frame, extent, raster) => {
          let css = ''
          if (raster)
            for (const name of visibleFonts([frame])) {
              const font = fonts.get(name)
              if (font)
                css += rasterCSS(
                  font,
                  'data:application/octet-stream;base64,' + fontBytes(font.id).toString('base64'),
                )
            }
          return renderSVG([frame], extent, css, doc.images)
        },
        png: async (data) => {
          chrome ??= renderer()
          const page = await chrome.catch(() => {
            throw Error('PNG와 PDF 변환에 필요한 Chrome을 열 수 없습니다.')
          })
          const url = await page.evaluate(pngURL, data)
          return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
        },
        save: async (name, data) => {
          mkdirSync(directory, { recursive: true })
          for (let index = 1; ; index++) {
            const candidate = numbered(name, index)
            try {
              writeFileSync(join(directory, candidate), data, { flag: 'wx', mode: 0o600 })
              return candidate
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
            }
          }
        },
      },
    )
  } finally {
    const page = await chrome?.catch(() => undefined)
    await page?.context().browser()?.close()
  }
}
