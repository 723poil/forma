import { isLocalFont } from './fontNames.ts'
import metrics from './font-metrics.json' with { type: 'json' }
import type { Layer } from './model.ts'

import { graphemes, styleReader, type TextStyle } from './textStyles.ts'
type Line = {
  align?: Layer['align']
  runs?: TextStyle[]
  text: string
  width?: number
  x: number
  y: number
}
type TextLayout = { lines: Line[]; height: number; font: string }
const cache = new WeakMap<Layer, { inputs: unknown[]; result: TextLayout }>()

// The bundled Latin faces use Pretendard for Korean. System fonts are not
// reproducible in the CLI, so use Pretendard for the whole line in that case.
function wrapFont(font: string) {
  return font === 'Inter' || font === 'Space Grotesk' ? font : 'Pretendard'
}

function advances(l: Layer, font: string, weightValue: number) {
  const face =
    font === 'Inter'
      ? metrics.inter
      : font === 'Space Grotesk'
        ? metrics['space-grotesk']
        : metrics.pretendard
  const weight = weightValue / 100 - 1
  const lo = Math.floor(weight)
  const hi = Math.ceil(weight)
  function em(index: number) {
    if (index < 0) return 1
    const { rows, em } = face.rows[lo][index] ? face : metrics.pretendard
    const a = rows[lo][index]
    return (a + (rows[hi][index] - a) * (weight - lo)) / em
  }
  return (cluster: string) => {
    const c = cluster.normalize('NFC')
    const key = /^[가-힣]$/.test(c) ? '가' : c === '\t' ? ' ' : c
    const i = key.length === 1 ? metrics.chars.indexOf(key) : -1
    return Math.max(0, em(i) * l.fontSize! + l.tracking!)
  }
}

function wrapParagraph(
  paragraph: string,
  limit: number,
  advance: (cluster: string, index: number) => number,
  emit: (text: string, width: number, start: number) => void,
) {
  let start = 0
  let line = '',
    width = 0
  let gap = '',
    gapWidth = 0
  let word = '',
    wordWidth = 0
  function finishWord() {
    line += gap + word
    width += gapWidth + wordWidth
    gap = word = ''
    gapWidth = wordWidth = 0
  }
  // Hold separators until the following word fits. Only a soft break
  // consumes them. An oversized word splits at grapheme boundaries.
  for (const { segment, index } of graphemes.segment(paragraph)) {
    const next = advance(segment, index)
    if (segment === ' ' || segment === '\t' || segment === '　') {
      if (word) finishWord()
      gap += segment
      gapWidth += next
      continue
    }
    if (width + gapWidth + wordWidth + next > limit) {
      if (line) emit(line, width, start)
      start = index - word.length
      line = gap = ''
      width = gapWidth = 0
      if (word && wordWidth + next > limit) {
        emit(word, wordWidth, start)
        start = index
        word = ''
        wordWidth = 0
      }
    }
    word += segment
    wordWidth += next
  }
  if (word || width + gapWidth <= limit) finishWord()
  emit(line, width, start)
}

// Cache only derived display data. Layer objects can be mutated during
// layout, and a freshly deserialized document has no cache entries.
export function textLayout(l: Layer): TextLayout {
  const inputs = [
    l.text,
    l.textStyles && JSON.stringify(l.textStyles),
    l.w,
    l.font,
    l.fontSize,
    l.weight,
    l.tracking,
    l.leading,
    l.align,
    JSON.stringify(l.paragraphAlign),
    l.textWrap,
    l.labelFit,
  ]
  const previous = cache.get(l)
  if (previous && inputs.every((v, i) => v === previous.inputs[i])) return previous.result
  const auto = l.textWrap === 'word'
  const font = auto || isLocalFont(l.font) ? wrapFont(l.font!) : l.font!
  let paragraphIndex = 0
  const lines: Line[] = []
  const styles = l.textStyles ?? []
  const read = styleReader(styles)
  let offset = 0
  const emit = (text: string, width?: number, start = 0) => {
    const align = l.paragraphAlign?.[paragraphIndex] ?? l.align
    const x = align === 'left' ? 0 : align === 'right' ? l.w : l.w / 2
    const line: Line = { text, width, x, y: (lines.length * l.leading! + 0.82) * l.fontSize! }
    if (align !== l.align) line.align = align
    if (styles.length) {
      const from = offset + start
      line.runs = read(from, from + text.length, l.weight!).map((r) => ({
        ...r,
        start: r.start - from,
        end: r.end - from,
      }))
    }
    lines.push(line)
  }
  let i = 0
  const measurements = new Map<string, Map<number, ReturnType<typeof advances>>>()
  function advance(cluster: string, index: number) {
    const at = offset + index
    while (i < styles.length && styles[i].end <= at) i++
    const run = styles[i]?.start <= at ? styles[i] : undefined
    const weight = run?.weight ?? l.weight!
    const family = run?.font ?? font
    let weights = measurements.get(family)
    if (!weights) measurements.set(family, (weights = new Map()))
    let measure = weights.get(weight)
    if (!measure) weights.set(weight, (measure = advances(l, family, weight)))
    return measure(cluster)
  }
  for (const match of l.text!.matchAll(/\r\n?|\n|$/g)) {
    const paragraph = l.text!.slice(offset, match.index)
    if (auto) wrapParagraph(paragraph, l.w, advance, emit)
    else emit(paragraph)
    offset = match.index + match[0].length
    paragraphIndex++
  }
  const height = Math.max(1, Math.ceil(l.fontSize! * l.leading! * lines.length))
  // Center the cap/ideograph ink around the line midpoint for button labels.
  if (l.labelFit && auto && l.align === 'center') {
    const step = l.leading! * l.fontSize!
    lines.forEach(
      (line, i) => (line.y = height / 2 + (i - (lines.length - 1) / 2) * step + l.fontSize! * 0.36),
    )
  }
  const result = { lines, height, font }
  cache.set(l, { inputs, result })
  return result
}

// Textarea offsets use UTF-16. Expand a partial selection, but keep a caret collapsed.
export function textRange(text: string, start: number, end: number): [number, number] {
  const segments = graphemes.segment(text)
  const first = segments.containing(start)
  const last = segments.containing(end)
  const right = last && last.index < end ? last.index + last.segment.length : end
  return [start === end ? right : (first?.index ?? start), right]
}

// Manual text is not forced to a textLength in the SVG. Its width is an estimate.
export function manualWidth(layer: Layer) {
  let widest = 0
  const meters = new Map<string, ReturnType<typeof advances>>()
  for (const line of textLayout(layer).lines) {
    let width = 0,
      i = 0
    const runs = line.runs ?? []
    for (const { segment, index } of graphemes.segment(line.text)) {
      while (i < runs.length && runs[i].end <= index) i++
      const run = runs[i]?.start <= index ? runs[i] : undefined
      const face = wrapFont(run?.font ?? layer.font!),
        weight = run?.weight ?? layer.weight!
      const key = face + '-' + weight
      if (!meters.has(key)) meters.set(key, advances(layer, face, weight))
      width += meters.get(key)!(segment)
    }
    widest = Math.max(widest, width)
  }
  return widest
}
