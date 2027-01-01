import { useLayoutEffect, useRef } from 'react'
import { tileSize, tileGrid, tileRow, type Tile, type TileRequest } from './tiles.ts'
import { restorePreview, savePreview } from './previewDisk.ts'
import { makePainter } from './tilePaint.ts'
import { type Box, type Entry, type Layer, type Page } from './model.ts'
import { cornerRadii, enabled } from './paint.ts'
import { localReferences } from './fontNames.ts'
import { fitPage, type View } from './navigation.ts'
import { renderWindow } from './canvasWindow.ts'

// At editing scale and for artwork needing SVG compositing, keep native SVG.
export function canPreview(entries: Entry[]) {
  return entries.every(
    ({ layer: l, hidden }) =>
      hidden ||
      !(
        l.maskId ||
        l.union ||
        l.maskStart ||
        l.figText ||
        l.clipContent === false ||
        l.imageMatrix ||
        l.imageOpacity !== undefined ||
        (l.src && l.type === 'frame') ||
        l.vector ||
        l.verticalAlign ||
        l.effects?.some((f) => f.type === 'shadow' && (f.inner || f.spread)) ||
        l.rotation ||
        l.flipX ||
        l.flipY ||
        l.type === 'path' ||
        l.strokeAlign === 'outside' ||
        (l.glyph && l.fills) ||
        (l.type === 'group' && (l.fills || l.stroke !== 'none')) ||
        l.textStyles?.length ||
        l.textRendering ||
        l.imageTint ||
        (l.type === 'text' && (localReferences(l).length || l.fills || l.stroke !== 'none')) ||
        (l.type === 'image' && (l.src?.startsWith('data:image/gif') || l.src?.startsWith('asset:'))) ||
        (l.effects?.length &&
          (l.effects.length > 1 || l.effects[0].type === 'blur' || l.fill === 'none'))
      ),
  )
}

function inFrame(l: Layer, x: number, y: number) {
  if (x < 0 || y < 0 || x > l.w || y > l.h) return false
  if (!l.radius && !l.corners) return true
  const radii = cornerRadii(l)
  return radii.every((r, i) => {
    const dx = r - (i === 0 || i === 3 ? x : l.w - x),
      dy = r - (i < 2 ? y : l.h - y)
    return dx <= 0 || dy <= 0 || dx * dx + dy * dy <= r * r
  })
}

// Match the transparent hit rectangles in draw(), walking front to back.
export function overviewHit(layers: Layer[], x: number, y: number): string {
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i]
    if (l.locked || l.hidden) continue
    const px = x - l.x,
      py = y - l.y
    if (l.children && (l.type !== 'frame' || inFrame(l, px, py))) {
      const id = overviewHit(l.children, px, py)
      if (id) return id
    }
    if (
      (l.type !== 'group' || l.fill !== 'none') &&
      px >= 0 &&
      py >= 0 &&
      px <= l.w &&
      py <= Math.max(6, l.h)
    )
      return l.id
  }
  return ''
}

// Start loading the bundled faces while the editor is fetching its document.
// Leave the project picker and documents without an overview free of idle workers.
let starting: Worker | undefined
export function startOverview() {
  try {
    const worker = (starting = new Worker('/tileWorker.js'))
    const release = () => {
      if (starting !== worker) return
      starting = undefined
      worker.terminate()
    }
    worker.onerror = (e) => {
      e.preventDefault()
      release()
    }
    setTimeout(release, 5000)
  } catch {
    /* The first draw will retry or use the main thread. */
  }
}

type Surface = {
  id: number
  page: Page
  canvas: HTMLCanvasElement
  grid: ReturnType<typeof tileGrid>
  drawn: Set<string>
  pending: Tile[]
  sent: boolean
  reading?: Promise<void>
  saved?: string
  fallback?: ReturnType<typeof makePainter>
}
const key = (t: Tile) => t.x + ',' + t.y

function position(s: Surface, grid: Surface['grid']) {
  const { canvas, grid: old } = s
  const { x, y, scale, width, height, tiles } = grid
  if (
    canvas.dataset.ready !== undefined &&
    old.scale === scale &&
    old.x === x &&
    old.y === y &&
    old.width === width &&
    old.height === height
  )
    return
  const c = canvas.getContext('2d')!
  c.resetTransform()
  if (old.scale !== scale || canvas.width !== width || canvas.height !== height) {
    // Keep a scaled preview during continuous zoom. A finished tile replaces
    // its full rectangle, including transparent pixels.
    const preview = document.createElement('canvas')
    if (canvas.dataset.ready !== undefined) {
      preview.width = canvas.width
      preview.height = canvas.height
      preview.getContext('2d')!.drawImage(canvas, 0, 0)
    }
    canvas.width = width
    canvas.height = height
    if (canvas.dataset.ready !== undefined) {
      const factor = scale / old.scale
      c.drawImage(
        preview,
        old.x * factor - x,
        old.y * factor - y,
        preview.width * factor,
        preview.height * factor,
      )
    }
    s.drawn.clear()
  } else if (old.x !== x || old.y !== y) {
    // Pixel-aligned copy within the same canvas preserves the overlapping tiles.
    c.globalCompositeOperation = 'copy'
    c.drawImage(canvas, old.x - x, old.y - y)
    c.globalCompositeOperation = 'source-over'
  }
  s.grid = grid
  s.drawn = new Set(tiles.map(key).filter((k) => s.drawn.has(k)))
  s.pending = tiles.filter((t) => !s.drawn.has(key(t)))
  if (canvas.dataset.ready === undefined) canvas.dataset.initial = ''
  canvas.dataset.ready = String(!s.pending.length)
  Object.assign(canvas.style, {
    position: 'absolute',
    left: x / scale + 'px',
    top: y / scale + 'px',
    width: width / scale + 'px',
    height: height / scale + 'px',
  })
  c.setTransform(scale, 0, 0, scale, -x, -y)
}

export function overviewCache() {
  const cache = new Map<Page, Surface>()
  let worker: Worker | undefined
  let disabled = false
  let serial = 0
  let active: Surface | undefined
  let busy = false
  let disposed = false

  function persist(page: Page) {
    const s = cache.get(page)
    if (!s || disabled || s.pending.length || !s.sent) return
    const grid = s.grid
    const save = () => {
      if (cache.get(page) === s && s.grid === grid && !s.pending.length && !disabled)
        s.saved = savePreview(page, grid, s.canvas, s.saved)
    }
    if ('requestIdleCallback' in window) requestIdleCallback(save, { timeout: 800 })
    else setTimeout(save, 0)
  }

  function restore(s: Surface) {
    const { page, grid, canvas } = s
    const lookup = restorePreview(page, grid)
    if (!lookup) return
    s.reading = lookup.then((bitmap) => {
      if (cache.get(page) !== s) {
        bitmap?.close()
        return
      }
      s.reading = undefined
      if (bitmap && s.grid === grid) {
        const c = canvas.getContext('2d')!
        c.save()
        c.resetTransform()
        c.drawImage(bitmap, 0, 0)
        c.restore()
        s.drawn = new Set(grid.tiles.map(key))
        s.pending = []
        canvas.dataset.source = 'disk'
        canvas.dataset.ready = 'true'
        delete canvas.dataset.initial
      }
      bitmap?.close()
      pump()
    })
  }

  function drop(s: Surface) {
    cache.delete(s.page)
    if (s.sent) worker?.postMessage({ drop: s.id } satisfies TileRequest)
    void s.fallback?.then((p) => p.close())
    if (active === s) active = undefined
  }

  // One in-flight row keeps navigation ahead of speculative work. Each new
  // grid replaces the queue, so scrolling never builds a backlog of old frames.
  function pump() {
    if (busy || disposed) return
    const s =
      active?.pending.length && !active.reading
        ? active
        : [...cache.values()].find((item) => item.pending.length && !item.reading)
    if (!s) return
    dispatch(s)
  }

  function dispatch(s: Surface) {
    busy = true
    const row = tileRow(s.pending)
    const tile = row[0]
    const current = () =>
      cache.get(s.page) === s &&
      tile.scale === s.grid.scale &&
      s.pending.some((t) => row.some((part) => key(t) === key(part)))
    function finish(image: ImageBitmap | HTMLCanvasElement) {
      if (current()) {
        const { canvas, grid } = s
        const c = canvas.getContext('2d')!
        c.save()
        c.resetTransform()
        c.clearRect(tile.x - grid.x, tile.y - grid.y, image.width, image.height)
        c.drawImage(image, tile.x - grid.x, tile.y - grid.y)
        c.restore()
        for (const part of row) if (s.pending.some((t) => key(t) === key(part))) s.drawn.add(key(part))
        s.pending = s.pending.filter((t) => !s.drawn.has(key(t)))
        if (!s.pending.length) {
          canvas.dataset.ready = 'true'
          canvas.dataset.source = disabled ? 'fallback' : 'worker'
          if (canvas.dataset.initial !== undefined) persist(s.page)
          delete canvas.dataset.initial
        }
      }
      if ('close' in image) image.close()
      busy = false
      pump()
    }
    function fallback() {
      disabled = true
      worker?.terminate()
      worker = undefined
      const painter = (s.fallback ??= makePainter(s.page.children))
      void Promise.all([painter, document.fonts.ready]).then(([p]) =>
        requestAnimationFrame(() => {
          const canvas = document.createElement('canvas')
          canvas.width = tileSize * row.length
          canvas.height = tileSize
          if (current()) p.draw(canvas.getContext('2d')!, tile)
          finish(canvas)
        }),
      )
    }
    if (disabled) return fallback()
    try {
      worker ??= starting ?? new Worker('/tileWorker.js')
      starting = undefined
      worker.onerror = (event) => {
        event.preventDefault()
        fallback()
      }
      worker.onmessage = ({ data }: MessageEvent<ImageBitmap | null>) =>
        data ? finish(data) : fallback()
      worker.postMessage({
        id: s.id,
        tile,
        columns: row.length,
        layers: s.sent ? undefined : s.page.children,
      } satisfies TileRequest)
      s.sent = true
    } catch {
      fallback()
    }
  }

  function render(page: Page, area: Box, z: number, warming = false) {
    const grid = tileGrid(area, devicePixelRatio * z)
    let s = cache.get(page)
    if (!s) {
      for (const previous of cache.values()) if (previous.page.id === page.id) drop(previous)
      s = {
        page,
        grid,
        id: ++serial,
        canvas: document.createElement('canvas'),
        drawn: new Set(),
        pending: [],
        sent: false,
      }
    }
    cache.delete(page)
    cache.set(page, s)
    if (!warming) active = s
    if (cache.size > 6) drop(cache.values().next().value!)
    const fresh = s.canvas.dataset.ready === undefined
    position(s, grid)
    if (fresh) restore(s)
    pump()
    return s.canvas
  }

  function warm(pages: Page[], current: Page, w: number, h: number, lookup: (p: Page) => Entry[]) {
    for (const s of cache.values()) if (s !== active && !pages.includes(s.page)) drop(s)
    if (!window.requestIdleCallback || !w || !h) return
    const at = pages.indexOf(current)
    const queue = pages
      .slice(at + 1, at + 6)
      .concat(pages.slice(Math.max(0, at - 5), at).reverse())
      .slice(0, 5)
    let cancelled = false
    let task = 0
    let timer = 0
    // Decode one speculative PNG at a time. Starting five decodes at once
    // competes with the first paint and can exhaust the disk lookup deadline.
    function schedule() {
      if (cancelled || !queue.length || cache.size >= 6) return
      task = requestIdleCallback(next)
    }
    function next() {
      if (active?.canvas.dataset.initial !== undefined) {
        timer = window.setTimeout(schedule, 24)
        return
      }
      const page = queue.shift()!
      if (cache.has(page)) return schedule()
      const view = fitPage(page, w, h)
      if (view.z > 0.18) return schedule()
      const all = lookup(page)
      if (all.length >= 1000 && all.length <= 20000 && canPreview(all)) {
        render(page, renderWindow(view, w, h), view.z, true)
        const reading = cache.get(page)?.reading
        if (reading) return void reading.then(schedule)
      }
      schedule()
    }
    schedule()
    return () => {
      cancelled = true
      clearTimeout(timer)
      cancelIdleCallback(task)
    }
  }
  function dispose() {
    disposed = true
    for (const s of cache.values()) drop(s)
    worker?.terminate()
  }
  return { render, warm, dispose, persist }
}

export function Overview({
  page,
  area,
  view,
  render,
}: {
  page: Page
  area: Box
  view: View
  render: ReturnType<typeof overviewCache>
}) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = host.current!
    const canvas = render.render(page, area, view.z)
    if (el.firstChild !== canvas) el.replaceChildren(canvas)
  }, [page, area, view.z, render])
  return <div ref={host} className="overview" />
}
