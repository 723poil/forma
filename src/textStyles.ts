export type TextStyle = { start: number; end: number; weight: number }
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
      Object.keys(s).length !== 3 ||
      s.start < last ||
      !(s.start < s.end) ||
      !boundary(s.start) ||
      !boundary(s.end) ||
      !Number.isFinite(s.weight) ||
      s.weight < 100 ||
      s.weight > 900
    )
      return false
    last = s.end
  }
  return true
}

// Read disjoint, ordered intervals in one pass, including unstyled gaps.
export function styleReader(styles: TextStyle[]) {
  let i = 0
  return (start: number, end: number, base: number) => {
    const runs: TextStyle[] = []
    if (start >= end) return runs
    while (i < styles.length && styles[i].end <= start) i++
    for (let j = i; j < styles.length && styles[j].start < end; j++) {
      const s = styles[j]
      if (start < s.start) runs.push({ start, end: s.start, weight: base })
      runs.push({ start: Math.max(start, s.start), end: Math.min(s.end, end), weight: s.weight })
      start = s.end
    }
    if (start < end) runs.push({ start, end, weight: base })
    return runs
  }
}

function replace(styles: TextStyle[], start: number, end: number, size: number, weight?: number) {
  const delta = size - (end - start)
  const result: TextStyle[] = []
  function add(a: number, b: number, w: number) {
    if (a >= b) return
    const prev = result.at(-1)
    if (prev?.end === a && prev.weight === w) prev.end = b
    else result.push({ start: a, end: b, weight: w })
  }
  for (const s of styles) add(s.start, Math.min(start, s.end), s.weight)
  if (weight !== undefined) add(start, start + size, weight)
  for (const s of styles) add(Math.max(s.start, end) + delta, s.end + delta, s.weight)
  return result
}

export function toggleBold(styles: TextStyle[], start: number, end: number, base: number) {
  if (start === end) return styles
  const bold = styleReader(styles)(start, end, base).every((r) => r.weight >= 700)
  const weight = bold ? (base >= 700 ? 400 : base) : Math.max(700, base)
  return replace(styles, start, end, end - start, weight === base ? undefined : weight)
}

// Bound the common prefix by the pre-edit selection so repeated letters stay distinguishable.
export function editStyles(styles: TextStyle[], before: string, after: string, at = before.length) {
  if (!styles.length || before === after) return styles
  let a = 0,
    b = before.length,
    c = after.length
  while (a < at && a < c && before[a] === after[a]) a++
  while (b > a && c > a && before[b - 1] === after[c - 1]) {
    b--
    c--
  }
  const inside = styles.find(
    (s) => s.start <= a && b <= s.end && (a !== b || (s.start < a && a < s.end)),
  )
  const next = replace(styles, a, b, c - a, inside?.weight)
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
