import { fontAlias, localReferences, type LocalFont } from './fontNames.ts'
import { rasterFont } from './localFonts.ts'
import { serialize } from './format.ts'
import type { Extent } from './paint.ts'
import { type Doc, type Layer } from './model.ts'
import { svg, needsPretendard, fontCSS } from './render.ts'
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
export async function exportImage(
  layers: Layer[],
  name: string,
  format: string,
  scale: number,
  extent: Extent = 'crop',
) {
  const css = await Promise.all(
    ['Inter', 'Space Grotesk'].map(async (font) => {
      const id = font.toLowerCase().replace(' ', '-')
      return fontCSS(font, await local(id + '.woff2'), await (await asset(id + '-LICENSE.txt')).text())
    }),
  )
  if (needsPretendard(layers)) {
    css.push(
      fontCSS(
        'Pretendard',
        await local('pretendard.woff2'),
        await (await asset('pretendard-LICENSE.txt')).text(),
      ),
    )
  }
  if (format === 'PNG') {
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
  const source = svg(layers, await local('knot.png'), css.join(''), extent)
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
