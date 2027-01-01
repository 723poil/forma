import { rasterCSS, visibleFonts, fontName } from './fontNames.ts'
import { pngURL } from './batch.ts'
import { snapshotFonts, refreshFonts } from './localFonts.ts'
import { serialize } from './format.ts'
import { exportBounds, type Extent } from './paint.ts'
import { type Doc, type Layer } from './model.ts'
import { svg, needsKnot, needsPretendard, fontCSS } from './render.ts'
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
export function json(doc: Doc) {
  download(new Blob([serialize(doc)], { type: 'application/json' }), doc.name + '.json')
}
export function dataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}
async function asset(file: string) {
  const response = await fetch(file)
  if (!response.ok) throw Error('내보내기 파일을 읽을 수 없습니다. ' + file)
  return response
}
const local = async (file: string) => dataURL(await (await asset(file)).blob())
// Only immutable application assets are shared between exports.
const embedded = new Map<string, string>()
async function bundledCSS(font: string) {
  const cached = embedded.get(font)
  if (cached) return cached
  const id = font.toLowerCase().replace(' ', '-')
  const [data, license] = await Promise.all([
    local(id + '.woff2'),
    asset(id + '-LICENSE.txt').then((r) => r.text()),
  ])
  const css = fontCSS(font, data, license)
  embedded.set(font, css)
  return css
}
export async function imageSource(
  layers: Layer[],
  extent: Extent,
  raster: boolean,
  fonts = snapshotFonts(),
  images?: Doc['images'],
) {
  const families = ['Inter', 'Space Grotesk']
  if (needsPretendard(layers)) families.push('Pretendard')
  const css = await Promise.all(families.map(bundledCSS))
  if (raster) {
    for (const name of visibleFonts(layers)) {
      const entry = fonts.get(name)
      if (entry)
        css.push(
          rasterCSS(
            entry.info,
            await dataURL(new Blob([entry.bytes], { type: 'application/octet-stream' })),
          ),
        )
    }
  }
  return svg(
    layers,
    needsKnot(layers) ? await local('knot.png') : 'knot.png',
    css.join(''),
    extent,
    images,
  )
}
export async function exportImage(
  layers: Layer[],
  name: string,
  format: string,
  scale: number,
  extent: Extent = 'crop',
  images?: Doc['images'],
) {
  const refs = visibleFonts(layers)
  const fonts = refs.length ? await refreshFonts() : snapshotFonts()
  const missing = refs.filter((name) => !fonts.has(name))
  if (
    format === 'PNG' &&
    missing.length &&
    !confirm('글꼴 누락: ' + missing.map(fontName).join(', ') + '. Pretendard로 대체할까요?')
  )
    return
  const source = await imageSource(layers, extent, format === 'PNG', fonts, images)
  if (format === 'SVG') {
    download(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }), name + '.svg')
    return refs.length ? 'SVG에서 로컬 글꼴을 Pretendard로 대체했습니다.' : undefined
  }
  const box = exportBounds(
    layers.filter((l) => !l.hidden),
    extent,
  )
  const width = Math.max(1, Math.round(box.w * scale)),
    height = Math.max(1, Math.round(box.h * scale))
  if (width * height > 64000000 || Math.max(width, height) > 32767)
    throw Error('이미지가 너무 큽니다. 배율을 낮춰 주세요.')
  const url = await pngURL({ source, width, height })
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  download(new Blob([bytes], { type: 'image/png' }), name + '.png')
}
