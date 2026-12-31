import { brotliDecompressSync, inflateSync } from 'node:zlib'
import { isLocalFont, maxFontBytes, type FontInfo } from '../src/fontNames.ts'

// Read only the OpenType tables needed for registration. WOFF2 transforms glyph
// and metrics data, but leaves name, OS/2 and fvar in their original form.
function tables(data: Buffer) {
  const format = data.toString('latin1', 0, 4)
  const woff = format === 'wOFF',
    woff2 = format === 'wOF2'
  const header = woff || woff2 ? 4 : 0
  if (![0x10000, 0x4f54544f, 0x74727565].includes(data.readUInt32BE(header))) throw Error()
  const count = data.readUInt16BE(header ? 12 : 4)
  if (!count || count > 256) throw Error()
  const offsets = new Map<string, { start: number; size: number; stored: number }>()
  let cursor = woff2 ? 48 : woff ? 44 : 12
  function length() {
    let value = 0
    for (let i = 0; i < 5; i++) {
      const next = data.readUInt8(cursor++)
      value = value * 128 + (next & 127)
      if (value > maxFontBytes) throw Error()
      if (!(next & 128)) return value
    }
    throw Error()
  }
  let total = 0
  for (let i = 0; i < count; i++) {
    if (woff2) {
      const flags = data.readUInt8(cursor++)
      const index = flags & 63
      const tag =
        index === 63
          ? data.toString('latin1', cursor, (cursor += 4))
          : (['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2'][index] ??
            (index === 47 ? 'fvar' : ''))
      let size = length()
      const transformed = flags >> 6
      if (index === 10 || index === 11 ? transformed === 0 : transformed !== 0) size = length()
      offsets.set(tag, { start: total, size, stored: size })
      total += size
    } else {
      const tag = data.toString('latin1', cursor, cursor + 4)
      const start = data.readUInt32BE(cursor + (woff ? 4 : 8))
      const stored = data.readUInt32BE(cursor + (woff ? 8 : 12))
      const size = data.readUInt32BE(cursor + 12)
      if (stored > size || start + stored > data.length) throw Error()
      offsets.set(tag, { start, size, stored })
      cursor += woff ? 20 : 16
    }
  }
  if (!offsets.has('cmap') || !offsets.has('head') || !offsets.has('maxp')) throw Error()
  if (woff2) {
    if (total > 2 * maxFontBytes) throw Error()
    data = brotliDecompressSync(data.subarray(cursor, cursor + data.readUInt32BE(20)), {
      maxOutputLength: total,
    })
    if (data.length !== total) throw Error()
  }
  return (tag: string) => {
    const row = offsets.get(tag)
    if (!row) return
    const { start, stored, size } = row
    const bytes = data.subarray(start, start + stored)
    return stored === size
      ? bytes
      : inflateSync(bytes, { maxOutputLength: Math.min(size, maxFontBytes) })
  }
}

function weightRange(table?: Buffer): [number, number] | undefined {
  if (!table) return
  const count = table.readUInt16BE(8),
    stride = table.readUInt16BE(10)
  let pos = table.readUInt16BE(4)
  for (let i = 0; i < count; i++, pos += stride) {
    if (table.toString('latin1', pos, pos + 4) !== 'wght') continue
    const min = table.readInt32BE(pos + 4) / 65536,
      max = table.readInt32BE(pos + 12) / 65536
    if (min >= 1 && max <= 1000 && min < max) return [min, max]
  }
}

const weights = new Map(
  Object.entries({
    thin: 100,
    extralight: 200,
    ultralight: 200,
    light: 300,
    medium: 500,
    semibold: 600,
    demibold: 600,
    bold: 700,
    extrabold: 800,
    ultrabold: 800,
    black: 900,
    heavy: 900,
  }),
)
export function metadata(data: Buffer, requested?: string): FontInfo {
  if (!data.length || data.length > maxFontBytes) throw Error('64MiB 이하의 글꼴 파일을 선택하세요.')
  if (requested !== undefined && !isLocalFont(requested)) throw Error('local: 등록 이름을 확인하세요.')
  try {
    const table = tables(data),
      names = table('name')!
    const count = names.readUInt16BE(2),
      offset = names.readUInt16BE(4)
    const values = new Map<number, Map<number, string>>()
    const decoder = new TextDecoder('utf-16be')
    for (let i = 0; i < count; i++) {
      const p = 6 + 12 * i,
        platform = names.readUInt16BE(p),
        id = names.readUInt16BE(p + 6)
      if (![0, 3].includes(platform) || ![1, 2, 16, 17].includes(id)) continue
      const lang = names.readUInt16BE(p + 4),
        len = names.readUInt16BE(p + 8)
      const start = offset + names.readUInt16BE(p + 10)
      if (len > 512 || start + len > names.length) continue
      const value = decoder
        .decode(names.subarray(start, start + len))
        .normalize('NFC')
        .trim()
      if (!value || /[\x00-\x1f\ufffd]/.test(value)) continue
      if (!values.has(lang)) values.set(lang, new Map())
      values.get(lang)!.set(id, value)
    }
    const primary = values.get(1033) ?? values.values().next().value!
    const family = primary.get(16) ?? primary.get(1)!
    if (!family) throw Error()
    const style = primary.get(17) ?? primary.get(2) ?? 'Regular'
    const label = values.get(1042)?.get(16) ?? values.get(1042)?.get(1) ?? family
    const name =
      requested ??
      'local:' +
        (style === 'Regular' || label.endsWith(' ' + style) ? label : label + ' ' + style)
          .replace(/[^\p{L}\p{N}\p{M} ._()-]/gu, ' ')
          .trim()
    if (!isLocalFont(name)) throw Error()
    const range = weightRange(table('fvar'))
    const raw = table('OS/2')?.readUInt16BE(4) || 400
    const named = weights.get(style.toLowerCase().replace(/italic|oblique|[\s-]/g, ''))
    const weight = (!range && named) || Math.min(1000, raw)
    return { name, family, style, weight, range }
  } catch {
    throw Error('글꼴 파일을 읽을 수 없습니다. TTF, OTF, WOFF, WOFF2 파일을 확인하세요.')
  }
}
