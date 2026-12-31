import {
  faceWeight,
  fontName,
  maxFontBytes,
  type RegisteredFont,
  fontAlias,
  isLocalFont,
  type LocalFont,
  type FontImpact,
} from './fontNames.ts'

type SavedFont = { name: LocalFont; bytes: ArrayBuffer }
type Entry = { info: RegisteredFont; face: FontFace; bytes: ArrayBuffer }
const active = new Map<LocalFont, Entry>()
export const snapshotFonts = () => new Map(active)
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

async function request(query = '', init?: RequestInit) {
  const res = await fetch('/api/fonts' + query, {
    ...init,
    headers: { 'X-Forma-Fonts': '1', ...init?.headers },
  })
  if (!res.ok) throw Error((await res.json()).error || '글꼴 저장소를 확인하세요.')
  return res
}

async function upload(bytes: ArrayBuffer, name?: LocalFont, legacy = false): Promise<RegisteredFont> {
  return (
    await request(name ? (legacy ? '?legacy=' : '?name=') + encodeURIComponent(name) : '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes,
    })
  ).json()
}

async function activate(info: RegisteredFont, bytes: ArrayBuffer) {
  if (!isLocalFont(info.name)) throw Error('글꼴 이름을 확인하세요.')
  const face = await new FontFace(fontAlias(info.name), bytes, { weight: faceWeight(info) }).load()
  const old = active.get(info.name)
  if (old) document.fonts.delete(old.face)
  document.fonts.add(face)
  active.set(info.name, { info, face, bytes })
}

async function sync() {
  const fonts: RegisteredFont[] = await (await request()).json()
  const names = new Set(fonts.map((f) => f.name))
  let changed = false
  for (const [name, entry] of active) {
    if (names.has(name)) continue
    document.fonts.delete(entry.face)
    active.delete(name)
    changed = true
  }
  for (const info of fonts) {
    if (active.get(info.name)?.info.id === info.id) continue
    try {
      await activate(info, await (await request('?id=' + info.id)).arrayBuffer())
    } catch {
      const old = active.get(info.name)
      if (old) document.fonts.delete(old.face)
      active.delete(info.name)
    }
    changed = true
  }
  if (changed) window.dispatchEvent(new Event('forma-fonts'))
  return snapshotFonts()
}
let pending = Promise.resolve(snapshotFonts())
export function refreshFonts() {
  pending = pending.then(sync, sync)
  return pending
}

export async function restoreFonts() {
  const rows: SavedFont[] = await store('readonly', (s) => s.getAll()).catch(() => [])
  for (const { name, bytes } of rows) {
    try {
      if (!isLocalFont(name)) continue
      await new FontFace(fontAlias(name), bytes).load()
      const info = await upload(bytes, name, true)
      await activate(info, bytes)
      await store('readwrite', (s) => s.delete(name))
    } catch {
      console.warn('기존 글꼴을 이전하지 못해 브라우저에 보존했습니다.', name)
    }
  }
  window.addEventListener('focus', () => refreshFonts().catch(() => undefined))
  await refreshFonts()
}

async function registerFont(file: File, name?: LocalFont) {
  if (!file.size || file.size > maxFontBytes)
    throw Error('64MiB 이하의 TTF, OTF, WOFF, WOFF2 파일을 선택하세요.')
  const bytes = await file.arrayBuffer()
  await new FontFace('FormaCheck', bytes).load().catch(() => {
    throw Error('글꼴 파일을 읽을 수 없습니다.')
  })
  const info = await upload(bytes, name)
  await activate(info, bytes)
  return info.name
}

export const fontFiles = '.otf,.ttf,.woff,.woff2'
export async function registerFiles(files: File[], name?: LocalFont) {
  const added: string[] = [],
    errors: string[] = []
  for (const file of files) {
    try {
      added.push(fontName(await registerFont(file, name)))
    } catch (error) {
      errors.push(file.name + '  ' + (error as Error).message)
    }
  }
  if (added.length) window.dispatchEvent(new Event('forma-fonts'))
  return { added, errors }
}

export async function fontImpact(name: LocalFont): Promise<FontImpact> {
  return (await request('?impact=' + encodeURIComponent(name))).json()
}

export async function removeFont({ name, id }: RegisteredFont) {
  await request('?name=' + encodeURIComponent(name) + '&id=' + id, { method: 'DELETE' })
  await refreshFonts()
}
