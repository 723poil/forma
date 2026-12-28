import { makePainter } from './tilePaint.ts'
import { tileSize, type TileRequest } from './tiles.ts'

const painters = new Map<number, ReturnType<typeof makePainter>>()
const canvas = new OffscreenCanvas(tileSize, tileSize)
const context = canvas.getContext('2d')!
const faces = [
  ['Pretendard', 'pretendard', '100 900'],
  ['Inter', 'inter', '100 900'],
  ['Space Grotesk', 'space-grotesk', '300 700'],
]
const fonts = Promise.all(
  faces.map(async ([name, file, weight]) => {
    const face = new FontFace(name, 'url(/' + file + '.woff2)', { weight })
    const scope = self as unknown as { fonts: FontFaceSet }
    scope.fonts.add(await face.load())
  }),
).then(
  () => true,
  () => false,
)
self.onmessage = async ({ data }: MessageEvent<TileRequest>) => {
  if ('drop' in data) {
    const painter = painters.get(data.drop)
    painters.delete(data.drop)
    if (painter) (await painter).close()
    return
  }
  try {
    if (data.layers) painters.set(data.id, makePainter(data.layers))
    const [painter, loaded] = await Promise.all([painters.get(data.id)!, fonts])
    if (!loaded || !painter.complete) throw Error('preview assets unavailable')
    const width = tileSize * data.columns
    if (canvas.width !== width) canvas.width = width
    painter.draw(context, data.tile)
    const bitmap = canvas.transferToImageBitmap()
    self.postMessage(bitmap, { transfer: [bitmap] })
  } catch {
    self.postMessage(null)
  }
}
