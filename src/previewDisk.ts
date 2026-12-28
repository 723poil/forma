import type { Page } from './model.ts'
import type { tileGrid } from './tiles.ts'

type Grid = ReturnType<typeof tileGrid>
type Key = [string, number]
type Row = { signature: string; png: Blob; written: number }
const maxBytes = 2 * 1024 * 1024
const maxPages = 24
const keys = new WeakMap<Page, Key>()
let database: Promise<IDBDatabase> | undefined

function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('forma-previews', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('pages').createIndex('age', 'written')
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        database = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(Error('preview database blocked'))
  }))
}

// Associate only snapshots accepted by the server, never an edit in progress.
export function rememberPages(pages: Page[], revision: string) {
  pages.forEach((page, index) => keys.set(page, [revision, index]))
}

// Bump when the renderer or the bundled assets change.
function signature(page: Page, g: Grid) {
  return JSON.stringify([1, page.id, g.scale, g.x, g.y, g.width, g.height])
}

async function read(key: Key) {
  try {
    const db = await open()
    const row = await new Promise<Row | undefined>((resolve, reject) => {
      const request = db.transaction('pages').objectStore('pages').get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    if (row && row.png instanceof Blob && row.png.size <= maxBytes && row.png.type === 'image/png')
      return { signature: row.signature, bitmap: await createImageBitmap(row.png) }
  } catch {
    /* The tile renderer remains authoritative. */
  }
}

// Decode page zero while the response body is still being downloaded and parsed.
let first: { revision: string; result: ReturnType<typeof read> } | undefined
export function prefetchPreview(revision: string) {
  const item = (first = { revision, result: read([revision, 0]) })
  setTimeout(() => {
    if (first === item) {
      first = undefined
      void item.result.then((row) => row?.bitmap.close())
    }
  }, 5000)
}

export function restorePreview(page: Page, grid: Grid) {
  const key = keys.get(page)
  if (!key) return
  let result
  if (key[1] === 0 && first?.revision === key[0]) {
    result = first.result
    first = undefined
  } else result = read(key)
  return new Promise<ImageBitmap | undefined>((resolve) => {
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      resolve(undefined)
    }, 90)
    void result.then((row) => {
      clearTimeout(timer)
      if (
        !expired &&
        row?.signature === signature(page, grid) &&
        row.bitmap.width === grid.width &&
        row.bitmap.height === grid.height
      )
        resolve(row.bitmap)
      else {
        row?.bitmap.close()
        resolve(undefined)
      }
    })
  })
}

async function write(key: Key, row: Row) {
  try {
    const db = await open()
    const store = db.transaction('pages', 'readwrite').objectStore('pages')
    store.put(row, key)
    const count = store.count()
    count.onsuccess = () => {
      let extra = count.result - maxPages
      if (extra <= 0) return
      const oldest = store.index('age').openKeyCursor()
      oldest.onsuccess = () => {
        const cursor = oldest.result
        if (!cursor) return
        store.delete(cursor.primaryKey)
        if (--extra > 0) cursor.continue()
      }
    }
  } catch {
    /* Storage is optional, including in private windows. */
  }
}

export function savePreview(page: Page, grid: Grid, canvas: HTMLCanvasElement, previous?: string) {
  const key = keys.get(page)
  if (!key || key[0] === previous) return previous
  const stamp = signature(page, grid)
  canvas.toBlob((png) => {
    if (png && png.size <= maxBytes) void write(key, { png, signature: stamp, written: Date.now() })
  })
  return key[0]
}
