import { isLocalFont, type LocalFont } from './fontNames.ts'
export const alignments = ['left', 'center', 'right'] as const
export type ParagraphAlign = (typeof alignments)[number] | null

export function validParagraphs(text: string, values: ParagraphAlign[]) {
  return (
    Array.isArray(values) &&
    values.length <= text.split(/\r\n?|\n/).length &&
    values.every((v) => v === null || alignments.includes(v))
  )
}

// Textarea offsets refer to LF-normalized text, including the final empty paragraph.
function paragraphAt(text: string, offset: number) {
  return text.slice(0, offset).split('\n').length - 1
}

export function paragraphRange(text: string, start: number, end: number) {
  return [paragraphAt(text, start), paragraphAt(text, Math.max(start, end - 1))]
}

function trimParagraphs(values: ParagraphAlign[]) {
  while (values.length && values.at(-1) === null) values.pop()
  return values
}

export function alignParagraphs(
  values: ParagraphAlign[],
  first: number,
  last: number,
  value: ParagraphAlign,
) {
  const next = values.slice()
  while (next.length <= last) next.push(null)
  return trimParagraphs(next.fill(value, first, last + 1))
}

export function editParagraphs(
  values: ParagraphAlign[],
  before: string,
  after: string,
  at = before.length,
) {
  if (!values.length || before === after) return values
  const [a, b, c] = changedRange(before, after, at)
  const first = paragraphAt(before, a)
  if (first >= values.length) return values
  const removed = paragraphAt(before, b) - first
  const added = paragraphAt(after, c) - first
  if (!removed && !added) return values
  const next = values.slice(0, first + 1)
  return trimParagraphs(next.concat(Array(added).fill(values[first]), values.slice(first + 1 + removed)))
}

export const rangeFonts = ['Inter', 'Space Grotesk', 'Pretendard'] as const
export type RangeFont = (typeof rangeFonts)[number] | LocalFont
export type TextStyle = {
  start: number
  end: number
  weight?: number
  underline?: true
  color?: string
  colorToken?: string
  font?: RangeFont
  fontSize?: number
  lineHeight?: number
  hyperlink?: string
}
export const graphemes = new Intl.Segmenter('ko', { granularity: 'grapheme' })

export function validStyles(text: string, styles: TextStyle[]) {
  if (!Array.isArray(styles)) return false
  const segments = graphemes.segment(text)
  const boundary = (i: number) =>
    Number.isInteger(i) && (i === text.length || segments.containing(i)?.index === i)
  let last = 0
  for (const s of styles) {
    if (
      !s ||
      Object.keys(s).some(
        (k) =>
          ![
            'start',
            'end',
            'weight',
            'underline',
            'color',
            'colorToken',
            'font',
            'fontSize',
            'lineHeight',
            'hyperlink',
          ].includes(k),
      ) ||
      (s.weight === undefined &&
        !s.underline &&
        !s.color &&
        !s.font &&
        !s.fontSize &&
        !s.lineHeight &&
        !s.hyperlink) ||
      (s.fontSize !== undefined &&
        (!Number.isFinite(s.fontSize) || s.fontSize < 1 || s.fontSize > 2000)) ||
      (s.lineHeight !== undefined &&
        (!Number.isFinite(s.lineHeight) || s.lineHeight <= 0 || s.lineHeight > 20000)) ||
      (s.hyperlink !== undefined &&
        (typeof s.hyperlink !== 'string' ||
          s.hyperlink.length > 4096 ||
          !/^https?:\/\/[^\s]+$/iu.test(s.hyperlink))) ||
      (s.font !== undefined && !isLocalFont(s.font) && !rangeFonts.includes(s.font)) ||
      (s.underline !== undefined && s.underline !== true) ||
      (s.colorToken !== undefined && (!s.color || typeof s.colorToken !== 'string')) ||
      (s.color !== undefined && (typeof s.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(s.color))) ||
      s.start < last ||
      !(s.start < s.end) ||
      !boundary(s.start) ||
      !boundary(s.end) ||
      (s.weight !== undefined && (!Number.isFinite(s.weight) || s.weight < 100 || s.weight > 900))
    )
      return false
    last = s.end
  }
  return true
}

// Read disjoint, ordered intervals in one pass, including unstyled gaps.
export function styleReader(styles: TextStyle[]) {
  let i = 0
  return (start: number, end: number, base?: number) => {
    const runs: TextStyle[] = []
    if (start >= end) return runs
    while (i < styles.length && styles[i].end <= start) i++
    for (let j = i; j < styles.length && styles[j].start < end; j++) {
      const s = styles[j]
      if (start < s.start) runs.push({ start, end: s.start, weight: base })
      runs.push({
        ...s,
        start: Math.max(start, s.start),
        end: Math.min(s.end, end),
        weight: s.weight ?? base,
      })
      start = s.end
    }
    if (start < end) runs.push({ start, end, weight: base })
    return runs
  }
}

function replace(styles: TextStyle[], start: number, end: number, size: number, insert: TextStyle[]) {
  const delta = size - (end - start)
  const result: TextStyle[] = []
  function add(
    a: number,
    b: number,
    { weight, color, colorToken, underline, font, fontSize, lineHeight, hyperlink }: TextStyle,
  ) {
    if (a >= b || (!weight && !color && !underline && !font && !fontSize && !lineHeight && !hyperlink))
      return
    const prev = result.at(-1)
    if (
      prev?.end === a &&
      prev.weight === weight &&
      prev.color === color &&
      prev.colorToken === colorToken &&
      prev.font === font &&
      prev.fontSize === fontSize &&
      prev.lineHeight === lineHeight &&
      prev.hyperlink === hyperlink &&
      prev.underline === underline
    ) {
      prev.end = b
      return
    }
    const run: TextStyle = { start: a, end: b }
    if (weight) run.weight = weight
    if (color) run.color = color
    if (colorToken && color) run.colorToken = colorToken
    if (font) run.font = font
    if (fontSize) run.fontSize = fontSize
    if (lineHeight) run.lineHeight = lineHeight
    if (hyperlink) run.hyperlink = hyperlink
    if (underline) run.underline = underline
    result.push(run)
  }
  for (const s of styles) add(s.start, Math.min(start, s.end), s)
  for (const s of insert) add(s.start, s.end, s)
  for (const s of styles) add(Math.max(s.start, end) + delta, s.end + delta, s)
  return result
}

export function formatRange(
  styles: TextStyle[],
  start: number,
  end: number,
  patch: Omit<TextStyle, 'start' | 'end'>,
) {
  if (start === end) return styles
  const runs = styleReader(styles)(start, end).map((r) => ({
    ...r,
    ...('color' in patch ? { colorToken: undefined } : {}),
    ...patch,
  }))
  return replace(styles, start, end, end - start, runs)
}

export function toggleBold(styles: TextStyle[], start: number, end: number, base: number) {
  if (start === end) return styles
  const bold = styleReader(styles)(start, end, base).every((r) => (r.weight ?? base) >= 700)
  const weight = bold ? (base >= 700 ? 400 : base) : Math.max(700, base)
  return formatRange(styles, start, end, { weight: weight === base ? undefined : weight })
}

// Bound the common prefix by the pre-edit selection so repeated letters stay distinguishable.
function changedRange(before: string, after: string, at: number) {
  let a = 0,
    b = before.length,
    c = after.length
  while (a < at && a < c && before[a] === after[a]) a++
  while (b > a && c > a && before[b - 1] === after[c - 1]) {
    b--
    c--
  }
  return [a, b, c]
}

export function editStyles(styles: TextStyle[], before: string, after: string, at = before.length) {
  if (!styles.length || before === after) return styles
  const [a, b, c] = changedRange(before, after, at)
  const inside = styles.find(
    (s) => s.start <= a && b <= s.end && (a !== b || (s.start < a && a < s.end)),
  )
  const next = replace(styles, a, b, c - a, inside ? [{ ...inside, start: a, end: c }] : [])
  // If a combining mark joins the previous letter, keep the first character's style.
  const segments = graphemes.segment(after)
  function ceil(i: number) {
    const s = segments.containing(i)
    return s && s.index < i ? s.index + s.segment.length : i
  }
  return next
    .map((s) => ({ ...s, start: ceil(s.start), end: ceil(s.end) }))
    .filter((s) => s.start < s.end)
}

// Textarea exposes LF even when a file contains CRLF. Map both ends together.
export function textareaStyles(text: string, styles: TextStyle[], restore = false) {
  if (!text.includes('\r\n')) return styles
  const breaks = text.matchAll(/\r\n/g)
  let next = breaks.next(),
    count = 0
  function offset(i: number) {
    while (!next.done && next.value.index < i + (restore ? count : 0)) {
      count++
      next = breaks.next()
    }
    return restore ? i + count : i - count
  }
  return styles.map((s) => ({ ...s, start: offset(s.start), end: offset(s.end) }))
}
