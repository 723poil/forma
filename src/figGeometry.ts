import { readGeometryBlob } from '@open-pencil/scene-graph/geometry'
import type { SceneNode } from '@open-pencil/scene-graph'
import type { Layer } from './model.ts'
import { textKey, type ImportedText } from './importedText.ts'

// Geometry blobs use local pixels for shapes and y-up em units for glyphs.
export function geometryPath(bytes: Uint8Array, x = 0, y = 0, sx = 1, sy = 1) {
  let d = ''
  readGeometryBlob(bytes, (cmd, coords) => {
    if (!cmd && !d) return
    d +=
      'ZMLQC'[cmd] +
      coords
        .map((v, i) => {
          const value = i % 2 ? y + v * sy : x + v * sx
          if (!Number.isFinite(value) || Math.abs(value) > 1e6) throw Error('벡터 좌표를 확인하세요.')
          return Math.round(value * 1000) / 1000
        })
        .join(' ')
  })
  return d
}

export function glyphs(n: SceneNode, l: Layer): ImportedText | undefined {
  const paths: ImportedText['paths'] = []
  if (!n.derivedTextGlyphs?.length) return
  for (const glyph of n.derivedTextGlyphs) {
    if (glyph.rotation || !glyph.commandsBlob) return
    const d = geometryPath(glyph.commandsBlob, glyph.x, glyph.y, glyph.fontSize, -glyph.fontSize)
    if (!d) continue
    const position = glyph.firstCharacter ?? 0
    const color = l.textStyles?.find((s) => position >= s.start && position < s.end)?.color
    const last = paths.at(-1)
    if (last && last.color === color && last.d.length + d.length <= 4_000_000) last.d += d
    else paths.push({ d, ...(color ? { color } : {}) })
  }
  if (paths.length) return { paths, key: textKey(l) }
}
