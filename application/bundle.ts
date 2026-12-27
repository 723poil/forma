import { lstatSync, readFileSync } from 'node:fs'
import { maxBundleBytes, type BundleInfo } from '../src/api/projects.ts'
import { maxBytes, serialize } from '../src/format.ts'
import { prepare, type Doc, type Layer } from '../src/model.ts'

type Face = { data: string; license: string }
type Bundle = {
  format: 'forma-project'
  version: 1
  document: Doc
  images: Record<string, string>
  fonts: Record<string, Face>
  systemFonts: string[]
}

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url))
const builtIn = ['Inter', 'Space Grotesk', 'Pretendard']
function face(name: string): Face {
  if (!builtIn.includes(name)) throw Error('지원하지 않는 글꼴입니다.')
  const family = name.toLowerCase().replace(' ', '-')
  const root = 'node_modules/@fontsource-variable/' + family + '/'
  const [file, license] =
    name === 'Pretendard'
      ? ['assets/pretendard.woff2', 'assets/pretendard-LICENSE.txt']
      : [root + 'files/' + family + '-latin-wght-normal.woff2', root + 'LICENSE']
  return { data: read(file).toString('base64'), license: read(license).toString('utf8') }
}

// Component definitions may contain images even when no instance is visible.
function visit(doc: Doc, image: (l: Layer) => void) {
  const fonts = new Set<string>(),
    system = new Set<string>()
  function walk(layer: Layer, depth: number) {
    if (
      !layer ||
      typeof layer !== 'object' ||
      (layer.children !== undefined && !Array.isArray(layer.children))
    )
      throw Error('레이어를 확인하세요.')
    if (depth > 32) throw Error('레이어 중첩 깊이를 확인하세요.')
    if (layer.type === 'image') image(layer)
    if (layer.type === 'text') {
      if (builtIn.includes(layer.font!)) fonts.add(layer.font!)
      else if (layer.textWrap !== 'word') system.add(layer.font!)
      if (layer.textWrap === 'word') fonts.add('Pretendard')
    }
    for (const child of layer.children ?? []) walk(child, depth + 1)
  }
  if (!Array.isArray(doc.pages)) throw Error('페이지 목록을 확인하세요.')
  for (const page of doc.pages) {
    if (!Array.isArray(page?.children)) throw Error('페이지의 레이어 목록을 확인하세요.')
    for (const child of page.children) walk(child, 1)
  }
  for (const item of Object.values(doc.library?.components ?? {})) if (item.tree) walk(item.tree, 1)
  return { fonts: [...fonts], systemFonts: [...system] }
}

function checkSize(n: number) {
  if (n > maxBundleBytes) throw Error('이동용 파일은 40MiB까지 열 수 있습니다.')
}

export function pack(doc: Doc) {
  const document = structuredClone(doc)
  const images: Bundle['images'] = {}
  const ids = new Map<string, string>()
  let example: string | undefined
  const { fonts, systemFonts } = visit(document, (l) => {
    const src =
      l.src === 'knot.png'
        ? (example ??= 'data:image/png;base64,' + read('examples/knot.png').toString('base64'))
        : l.src!
    let id = ids.get(src)
    if (!id) {
      id = 'image-' + (ids.size + 1)
      ids.set(src, id)
      images[id] = src
    }
    l.src = 'asset:' + id
  })
  const bundle: Bundle = {
    format: 'forma-project',
    version: 1,
    document,
    images,
    fonts: Object.fromEntries(fonts.map((name) => [name, face(name)])),
    systemFonts,
  }
  const raw = Buffer.from(JSON.stringify(bundle))
  checkSize(raw.length)
  // Do not offer an export that cannot be opened as a 32 MiB v1 document.
  unpack(raw)
  return raw
}

function record(value: unknown) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png'
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpeg'
  if (['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString())) return 'gif'
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP')
    return 'webp'
  throw Error('PNG, JPEG, GIF, WebP 이미지를 선택하세요.')
}

export function unpack(bytes: Uint8Array, replacements: Record<string, string> = {}) {
  checkSize(bytes.byteLength)
  let bundle: Bundle
  try {
    bundle = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw Error('이동용 JSON 파일을 확인하세요.')
  }
  if (
    !record(bundle) ||
    bundle.format !== 'forma-project' ||
    bundle.version !== 1 ||
    !record(bundle.document) ||
    !record(bundle.images) ||
    !record(bundle.fonts) ||
    !Array.isArray(bundle.systemFonts) ||
    Object.keys(bundle).some(
      (k) => !['format', 'version', 'document', 'images', 'fonts', 'systemFonts'].includes(k),
    )
  )
    throw Error('이동용 파일의 형식과 버전을 확인하세요.')
  const { document: doc, images, fonts } = bundle
  if (doc.version !== 1) throw Error('지원하지 않는 문서 버전입니다.')
  const rows = new Map<string, BundleInfo['images'][number]>()
  let total = 0
  const used = visit(doc, (l) => {
    const id = /^asset:(image-[1-9]\d*)$/.exec(l.src ?? '')?.[1]
    if (typeof l.src !== 'string' || !id) throw Error('이미지는 묶음의 자산 ID로만 연결하세요.')
    if (Object.hasOwn(images, id) && typeof images[id] !== 'string')
      throw Error('이미지 데이터를 확인하세요.')
    const value = images[id] ?? replacements[id]
    const missing = value == null
    if (!missing) {
      if (typeof value !== 'string' || !value.startsWith('data:image/'))
        throw Error('외부 이미지를 연결할 수 없습니다.')
      total += value.length
      if (total > maxBytes) throw Error('이미지를 포함한 문서가 32MiB를 넘습니다.')
      if (!rows.has(id)) {
        const prefix = value.slice(0, value.indexOf(','))
        const type = imageType(Buffer.from(value.slice(prefix.length + 1, prefix.length + 25), 'base64'))
        if (prefix !== 'data:image/' + type + ';base64') throw Error('이미지 형식을 확인하세요.')
      }
    }
    if (!rows.has(id)) rows.set(id, { id, name: l.name, missing })
    // A placeholder is only used to validate the remaining structure during inspection.
    l.src = missing ? 'knot.png' : value
  })
  if (
    Object.keys(images).some((id) => !rows.has(id)) ||
    Object.keys(replacements).some((id) => !rows.has(id) || images[id] != null)
  )
    throw Error('누락된 이미지 ID를 확인하세요.')
  if (
    Object.keys(fonts).some((k) => !used.fonts.includes(k)) ||
    JSON.stringify(bundle.systemFonts) !== JSON.stringify(used.systemFonts)
  )
    throw Error('글꼴 목록을 확인하세요.')
  const localFonts: string[] = []
  for (const name of used.fonts) {
    const original = face(name),
      included = fonts[name]
    if (!Object.hasOwn(fonts, name)) localFonts.push(name)
    else if (
      !record(included) ||
      included.data !== original.data ||
      included.license !== original.license ||
      Object.keys(included).length !== 2
    )
      throw Error(name + ' 글꼴이나 라이선스가 설치본과 다릅니다.')
  }
  serialize(prepare(doc))
  const info: BundleInfo = {
    name: doc.name,
    pages: doc.pages.length,
    images: [...rows.values()],
    ...used,
    localFonts,
  }
  return { info, doc: info.images.some((row) => row.missing) ? undefined : doc }
}

export function readBundle(path: string, replace?: string) {
  const stat = lstatSync(path)
  if (!stat.isFile()) throw Error('일반 파일을 선택하세요.')
  checkSize(stat.size)
  const files = JSON.parse(replace ?? '{}')
  if (!record(files)) throw Error('이미지 ID와 파일 이름을 지정하세요.')
  const replacements: Record<string, string> = {}
  let total = 0
  for (const [id, name] of Object.entries(files)) {
    if (!/^image-[1-9]\d*$/.test(id) || typeof name !== 'string' || /[/\\:]/.test(name))
      throw Error('현재 폴더의 이미지 이름을 지정하세요.')
    const info = lstatSync(name)
    total += info.size
    if (!info.isFile() || info.size > 10 * 1024 * 1024 || total > maxBytes)
      throw Error('이미지 크기와 파일을 확인하세요.')
    const data = readFileSync(name)
    replacements[id] = 'data:image/' + imageType(data) + ';base64,' + data.toString('base64')
  }
  return unpack(readFileSync(path), replacements)
}
