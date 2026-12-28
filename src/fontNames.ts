export type LocalFont = `local:${string}`

export function isLocalFont(value: unknown): value is LocalFont {
  return (
    typeof value === 'string' &&
    /^local:[\p{L}\p{N}_-][\p{L}\p{N}\p{M} ._()-]{0,95}$/u.test(value) &&
    value === value.trim()
  )
}

export function fontName(value: string) {
  return isLocalFont(value) ? value.slice(6) : value
}

// Use a private CSS family, never a filename as a CSS expression or a URL.
export function fontAlias(value: LocalFont) {
  return 'FormaLocal_' + Array.from(value.slice(6), (c) => c.codePointAt(0)!.toString(16)).join('_')
}

export function fontStack(value: string) {
  if (isLocalFont(value)) return fontAlias(value) + ', Pretendard, sans-serif'
  return value === 'Pretendard' ? 'Pretendard, sans-serif' : value + ', Pretendard, sans-serif'
}

export function localReferences(layer: { font?: string; textStyles?: { font?: string }[] }) {
  return [...new Set([layer.font, ...(layer.textStyles ?? []).map((s) => s.font)].filter(isLocalFont))]
}
