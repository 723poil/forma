import { glyphStrokeWidth } from './appearance.ts'
import { icons } from '../packages/design-system/catalog.ts'
import { imageFocuses, type Layer } from './model.ts'
import { cornerRadii, enabled } from './paint.ts'
import { fontStack } from './fontNames.ts'
import { textLayout } from './text.ts'
import { canvasIndex } from './canvasWindow.ts'
import { type Tile } from './tiles.ts'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const paths = new Map<string, Path2D>()
function geometry(c: Context, l: Layer) {
  c.beginPath()
  if (l.type === 'ellipse') c.ellipse(l.w / 2, l.h / 2, l.w / 2, l.h / 2, 0, 0, 2 * Math.PI)
  else if (l.type === 'line') {
    c.moveTo(0, 0)
    c.lineTo(l.w, l.h - 1)
  } else if (l.corners || l.radius) c.roundRect(0, 0, l.w, l.h, cornerRadii(l))
  else c.rect(0, 0, l.w, l.h)
}

function image(c: Context, l: Layer, img?: ImageBitmap) {
  if (!img) return
  const fit = l.imageFit === 'contain' ? Math.min : Math.max
  const scale =
    fit(l.w / img.width, l.h / img.height) * (l.imageFit === 'crop' ? (l.imageZoom ?? 150) / 100 : 1)
  const w = img.width * scale,
    h = img.height * scale
  const index = imageFocuses.indexOf(l.imageFocus ?? 'center')
  c.clip()
  c.drawImage(img, ((l.w - w) * (index % 3)) / 2, ((l.h - h) * Math.floor(index / 3)) / 2, w, h)
}

function label(c: Context, l: Layer) {
  if (l.fill === 'none') return
  const { font, lines, height } = textLayout(l)
  if (l.textWrap === 'word' && height > l.h) {
    geometry(c, l)
    c.clip()
  }
  c.font = l.weight + ' ' + l.fontSize + 'px ' + fontStack(font)
  c.letterSpacing = l.tracking + 'px'
  c.fillStyle = l.fill
  for (const line of lines) {
    c.textAlign = line.align ?? l.align!
    if (line.width) c.fillText(line.text, line.x, line.y, line.width)
    else c.fillText(line.text, line.x, line.y)
  }
}

function shape(c: Context, l: Layer, scale: number) {
  const shadow = l.effects?.[0]
  if (shadow?.type === 'shadow' && enabled(shadow)) {
    c.shadowColor =
      shadow.color +
      Math.round(255 * (shadow.opacity ?? 1))
        .toString(16)
        .padStart(2, '0')
    c.shadowOffsetX = shadow.x * scale
    c.shadowOffsetY = shadow.y * scale
    c.shadowBlur = shadow.blur * scale * 2
  }
  if (l.fills) {
    for (const p of l.fills) {
      if (!enabled(p)) continue
      c.save()
      c.globalAlpha *= p.opacity ?? 1
      if (p.type === 'solid') c.fillStyle = p.color
      else {
        const a = (p.angle * Math.PI) / 180,
          x = Math.cos(a),
          y = Math.sin(a)
        const half = (l.w * Math.abs(x) + l.h * Math.abs(y)) / 2
        const g = c.createLinearGradient(
          l.w / 2 - x * half,
          l.h / 2 - y * half,
          l.w / 2 + x * half,
          l.h / 2 + y * half,
        )
        for (const stop of p.stops)
          g.addColorStop(
            stop.offset,
            stop.color +
              Math.round(255 * (stop.opacity ?? 1))
                .toString(16)
                .padStart(2, '0'),
          )
        c.fillStyle = g
      }
      c.fill()
      c.restore()
    }
  } else if (l.fill !== 'none') {
    c.fillStyle = l.fill
    c.fill()
  }
  if (shadow) c.shadowColor = 'transparent'
  if (l.stroke !== 'none' && l.strokeWidth) {
    c.save()
    c.globalAlpha *= l.strokeOpacity ?? 1
    c.strokeStyle = l.stroke
    if (l.strokeAlign === 'inside') c.clip()
    c.lineWidth = l.strokeWidth * (l.strokeAlign === 'inside' ? 2 : 1)
    if (l.dash) c.setLineDash(l.dash)
    c.stroke()
    c.restore()
  }
}

function paint(c: Context, layers: Layer[], images: Map<string, ImageBitmap>, scale: number) {
  for (const l of layers) {
    if (l.hidden || !l.opacity) continue
    if (
      l.type === 'rect' &&
      !l.glyph &&
      !l.fills &&
      !l.effects?.length &&
      !l.radius &&
      !l.corners &&
      l.stroke === 'none' &&
      l.opacity === 1
    ) {
      if (l.fill !== 'none') {
        c.fillStyle = l.fill
        c.fillRect(l.x, l.y, l.w, l.h)
      }
      continue
    }
    c.save()
    c.translate(l.x, l.y)
    c.globalAlpha *= l.opacity
    if (l.type === 'text') label(c, l)
    else if (l.glyph) {
      let path = paths.get(l.glyph)
      if (!path) paths.set(l.glyph, (path = new Path2D(icons[l.glyph])))
      c.scale(l.w / 24, l.h / 24)
      c.lineWidth = glyphStrokeWidth(l)
      c.lineCap = c.lineJoin = 'round'
      if (l.fill !== 'none') {
        c.strokeStyle = l.fill
        c.stroke(path)
      }
    } else {
      geometry(c, l)
      if (l.type === 'image') image(c, l, images.get(l.src!))
      else shape(c, l, scale)
      if (l.children?.length) {
        if (l.type === 'frame') c.clip()
        paint(c, l.children, images, scale)
      }
    }
    c.restore()
  }
}

async function decode(src: string) {
  if (src === 'knot.png') return createImageBitmap(await (await fetch('/knot.png')).blob())
  // Only embedded document images are allowed. Keep them out of network requests.
  const split = src.indexOf(',')
  const data = atob(src.slice(split + 1))
  const bytes = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i)
  return createImageBitmap(new Blob([bytes], { type: src.slice(5, src.indexOf(';')) }))
}

export async function makePainter(layers: Layer[]) {
  const images = new Map<string, ImageBitmap>()
  const sources = new Set<string>()
  function collect(list: Layer[]) {
    for (const l of list) {
      if (l.hidden) continue
      if (l.src) sources.add(l.src)
      if (l.children) collect(l.children)
    }
  }
  collect(layers)
  await Promise.allSettled([...sources].map(async (src) => images.set(src, await decode(src))))
  const visible = canvasIndex()
  return {
    complete: images.size === sources.size,
    draw(c: Context, { x, y, scale }: Tile) {
      c.resetTransform()
      c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      c.setTransform(scale, 0, 0, scale, -x, -y)
      paint(
        c,
        visible(layers, {
          x: x / scale,
          y: y / scale,
          w: c.canvas.width / scale,
          h: c.canvas.height / scale,
        }),
        images,
        scale,
      )
    },
    close() {
      for (const image of images.values()) image.close()
    },
  }
}
