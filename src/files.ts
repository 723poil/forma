import { fontAlias, localReferences, type LocalFont } from './fontNames.ts'
import { rasterFont } from './localFonts.ts'
import { serialize } from './format.ts'
import type { Extent } from './paint.ts'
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
export async function imageSource(layers: Layer[], extent: Extent, raster: boolean) {
  const families = ['Inter', 'Space Grotesk']
  if (needsPretendard(layers)) families.push('Pretendard')
  const css = await Promise.all(families.map(bundledCSS))
  if (raster) {
    const names = new Set<LocalFont>()
    function visit(layer: Layer) {
      if (layer.hidden) return
      for (const name of localReferences(layer)) names.add(name)
      layer.children?.forEach(visit)
    }
    layers.forEach(visit)
    for (const name of names) {
      const file = rasterFont(name)
      if (file) css.push(`@font-face{font-family:${fontAlias(name)};src:url(${await dataURL(file)})}`)
    }
  }
  return svg(layers, needsKnot(layers) ? await local('knot.png') : 'knot.png', css.join(''), extent)
}
export async function exportImage(
  layers: Layer[],
  name: string,
  format: string,
  scale: number,
  extent: Extent = 'crop',
) {
  const source = await imageSource(layers, extent, format === 'PNG')
  const vector = new Blob([source], { type: 'image/svg+xml;charset=utf-8' })
  if (format === 'SVG') {
    download(vector, name + '.svg')
    return
  }
  const image = new Image()
  image.src = await dataURL(vector)
  await image.decode()
  if (image.width * image.height * scale ** 2 > 64000000)
    throw Error('이미지가 너무 큽니다. 배율을 낮춰 주세요.')
  // Chrome may decode the SVG before its embedded fonts paint. Start a
  // raster pass and let the browser finish painting before taking the PNG.
  document.createElement('canvas').getContext('2d')!.drawImage(image, 0, 0, 1, 1)
  await new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready())))
  const canvas = document.createElement('canvas')
  canvas.width = image.width * scale
  canvas.height = image.height * scale
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  canvas.toBlob((blob) => {
    if (blob) download(blob, name + '.png')
    else alert('PNG 변환에 실패했습니다.')
  })
}
