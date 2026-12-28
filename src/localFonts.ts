import { fontAlias, isLocalFont, type LocalFont } from './fontNames.ts'

type SavedFont = { name: LocalFont; bytes: ArrayBuffer }
const active = new Map<LocalFont, { face: FontFace; bytes: ArrayBuffer }>()
export const registeredFonts = () => [...active.keys()].sort()

async function store<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('forma-local-fonts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('fonts', { keyPath: 'name' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('fonts', mode)
      const request = operation(tx.objectStore('fonts'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

async function load({ name, bytes }: SavedFont) {
  if (!isLocalFont(name)) throw Error('글꼴 이름을 확인하세요.')
  return new FontFace(fontAlias(name), bytes).load()
}

function activate(font: SavedFont, face: FontFace) {
  document.fonts.add(face)
  active.set(font.name, { face, bytes: font.bytes })
}

export async function restoreFonts() {
  const rows: SavedFont[] = await store('readonly', (s) => s.getAll())
  await Promise.allSettled(rows.map(async (row) => activate(row, await load(row))))
}

export async function registerFont(file: File) {
  if (!/\.(otf|ttf|woff2?)$/i.test(file.name) || !file.size || file.size > 32 * 1024 * 1024)
    throw Error('32MB 이하의 TTF, OTF, WOFF, WOFF2 파일을 선택하세요.')
  const name =
    'local:' +
    file.name
      .replace(/\.[^.]+$/, '')
      .normalize('NFC')
      .trim()
  if (!isLocalFont(name))
    throw Error('파일 이름은 문자, 숫자, 공백, 괄호, 점, 붙임표와 밑줄로 96자 이내로 지정하세요.')
  if (active.has(name)) throw Error('이미 등록한 글꼴입니다.')
  const row = { name, bytes: await file.arrayBuffer() }
  const face = await load(row).catch(() => {
    throw Error('글꼴 파일을 읽을 수 없습니다.')
  })
  await store('readwrite', (s) => s.add(row))
  activate(row, face)
  window.dispatchEvent(new Event('forma-fonts'))
  return name
}

export async function removeFont(name: LocalFont) {
  await store('readwrite', (s) => s.delete(name))
  const entry = active.get(name)
  if (entry) document.fonts.delete(entry.face)
  active.delete(name)
  window.dispatchEvent(new Event('forma-fonts'))
}

// Only the transient PNG raster source can contain the user's font bytes.
export function rasterFont(name: LocalFont) {
  const entry = active.get(name)
  return entry && new Blob([entry.bytes], { type: 'application/octet-stream' })
}
