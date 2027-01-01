import { imageSource } from './sharedImages.ts'
import UPNG from '@pdf-lib/upng'
import { computeImageHash, imageHeader } from '@open-pencil/scene-graph/images'
import { entries, type Doc, type Layer } from './model.ts'

async function pixels(data: Uint8Array, type: string) {
  if (typeof ImageDecoder === 'undefined')
    throw Error('이미지 변환에는 최신 Forma 앱이나 Chrome이 필요합니다.')
  const decoder = new ImageDecoder({ data: Uint8Array.from(data), type })
  try {
    await decoder.tracks.ready
    if (decoder.tracks.selectedTrack?.animated)
      throw Error('움직이는 이미지는 정지 이미지로 바꿔 주세요.')
    const { image } = await decoder.decode()
    try {
      const { codedWidth: width, codedHeight: height, format } = image
      const rgba = new Uint8Array(width * height * 4)
      // Copy native RGB directly to avoid a canvas premultiply/unpremultiply round trip.
      if (format === 'BGRA' || format === 'RGBA' || format === 'BGRX' || format === 'RGBX') {
        await image.copyTo(rgba)
        for (let i = 0; i < rgba.length; i += 4) {
          if (format.startsWith('B')) {
            const blue = rgba[i]
            rgba[i] = rgba[i + 2]
            rgba[i + 2] = blue
          }
          if (format.endsWith('X')) rgba[i + 3] = 255
        }
      } else await image.copyTo(rgba, { format: 'RGBA' })
      return { rgba, width, height }
    } finally {
      image.close()
    }
  } finally {
    decoder.close()
  }
}

function png({ rgba, width, height }: Awaited<ReturnType<typeof pixels>>, tint: Layer['imageTint']) {
  const result = tint?.[3] ? rgba.slice() : rgba
  if (tint?.[3]) {
    const a = tint[3]
    for (let i = 0; i < result.length; i += 4)
      for (let c = 0; c < 3; c++) result[i + c] = Math.round(rgba[i + c] * (1 - a) + 255 * tint[c] * a)
  }
  return new Uint8Array(UPNG.encode([result.buffer], width, height, 0))
}

export async function figImages(doc: Doc, images: Map<string, Uint8Array>, knot?: Uint8Array) {
  const groups = new Map<string, Layer[]>()
  for (const page of doc.pages)
    for (const { layer } of entries(page)) {
      if (layer.type !== 'image' || !layer.src) continue
      const src = imageSource(layer.src, doc.images)
      const group = groups.get(src) ?? []
      group.push(layer)
      groups.set(src, group)
    }
  const hashes = new Map<Layer, string>()
  // Decode one source at a time. Reuse its pixels across all tint variants and pages.
  for (const [src, layers] of groups) {
    try {
      const data =
        src === 'knot.png' ? knot : Uint8Array.from(atob(src.split(',')[1]), (c) => c.charCodeAt(0))
      if (!data) throw Error('기본 이미지를 읽을 수 없습니다.')
      const header = imageHeader(data)
      if (!header || (src.startsWith('data:image/webp;') && header.type !== 'image/webp')) throw Error()
      let decoded
      const variants = new Map<string, string>()
      for (const layer of layers) {
        const tint = layer.imageTint
        const key = tint?.[3] ? tint.join(',') : ''
        let hash = variants.get(key)
        if (!hash) {
          let bytes = data
          if (header.type === 'image/webp' || key) {
            decoded ??= await pixels(data, header.type)
            bytes = png(decoded, tint)
          }
          hash = computeImageHash(bytes)
          images.set(hash, bytes)
          variants.set(key, hash)
        }
        hashes.set(layer, hash)
      }
    } catch (error) {
      const reason =
        error instanceof Error && /[가-힣]/.test(error.message)
          ? error.message
          : '이미지를 PNG로 변환할 수 없습니다.'
      throw Error(layers[0].name + ' 이미지 확인: ' + reason)
    }
  }
  return hashes
}
