import type { Layer } from './model.ts'
import { textLayout, manualWidth } from './text.ts'
import { graphemes } from './textStyles.ts'
import widths from './noto-kr-widths.json' with { type: 'json' }

// Noto Sans KR, 1000 units/em. Printable ASCII, then the common Hangul advance.
// The Latin-only subset uses a different space from the full face in Figma.
function advance(char: string, face: keyof typeof widths) {
  const row = widths[face]
  const index = char.charCodeAt(0) - 32
  if (index >= 0 && index < 95) return row[index]
  if (/^[가-힣]$/.test(char)) return row[95]
  if (char === '·') return face === '400' ? 561 : face === '500' ? 574 : 592
  if (char === '₩') return row[16]
  if ('‘’'.includes(char)) return row[7]
  if ('“”'.includes(char)) return row[2]
  if (char === '–') return 536
  if (char === '↳') return 722
  return 1000
}

export function fitKoreanText(layer: Layer) {
  const font = layer.fontSize!
  const weight = layer.weight!
  const face = weight >= 850 ? '900' : weight >= 550 ? '700' : weight >= 450 ? '500' : '400'
  const tracking = layer.tracking!
  const lines = textLayout(layer).lines
  // Figma prefers punctuation over a mid-word break in a URL. Reserve the
  // second line for the suffix without inserting a newline into the address.
  const samples = lines.map(({ text, width }) => ({ text, width }))
  if (lines.length === 2 && /^https?:\/\/\S+$/.test(layer.text!)) {
    const split = Math.max(lines[0].text.lastIndexOf('/'), lines[0].text.lastIndexOf('-'))
    if (split > 7) samples.push({ text: layer.text!.slice(split + 1), width: layer.w })
  }
  const measured = samples.flatMap((line) => {
    let units = 0,
      count = 0
    for (const { segment } of graphemes.segment(line.text)) {
      units += advance(segment.normalize('NFC'), face)
      count++
    }
    if (!count) return []
    const original = line.width ?? manualWidth({ ...layer, text: line.text, textStyles: undefined })
    // Figma quantizes glyphs to fractional pixels and adds spacing between glyphs only.
    const target = Math.min(original, layer.w - 0.12 - count * 0.01)
    return [{ em: units / 1000, gaps: count - 1, target }]
  })
  let size = font
  // Limit compression between adjacent glyphs. Use one size and tracking for the layer.
  const minimum = tracking - font * 0.04
  for (const { target, em, gaps } of measured) {
    size = Math.min(size, (target - minimum * gaps) / em)
  }
  size = Math.max(1, font * 0.88, size)
  let spacing = tracking
  for (const { target, em, gaps } of measured) {
    if (gaps) spacing = Math.min(spacing, (target - em * size) / gaps)
  }
  return {
    fontWeight: Number(face),
    fontSize: size,
    letterSpacing: { unit: 'PIXELS' as const, value: Math.max(tracking - font * 0.085, spacing) },
  }
}
