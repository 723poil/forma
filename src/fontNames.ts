import type { Doc, Layer } from './model.ts'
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

export const maxFontBytes = 64 * 1024 * 1024
export type FontInfo = {
  name: LocalFont
  family: string
  style: string
  weight: number
  range?: [number, number]
}
export type RegisteredFont = FontInfo & { id: string }

export function visibleFonts(layers: Layer[]) {
  const names = new Set<LocalFont>()
  function visit(layer: Layer) {
    if (layer.hidden) return
    for (const name of localReferences(layer)) names.add(name)
    layer.children?.forEach(visit)
  }
  layers.forEach(visit)
  return [...names]
}

// Each static face has a private family. Do not synthesize bold over its outlines.
export function faceWeight(font: FontInfo) {
  return font.range?.join(' ') ?? '1 1000'
}
export function rasterCSS(font: FontInfo, url: string) {
  return `@font-face{font-family:${fontAlias(font.name)};font-weight:${faceWeight(font)};src:url(${url})}`
}

export function eachText(doc: Doc, visit: (layer: Layer) => void) {
  function walk(l: Layer) {
    if (l.type === 'text') visit(l)
    l.children?.forEach(walk)
  }
  for (const p of doc.pages) p.children.forEach(walk)
  for (const c of Object.values(doc.library?.components ?? {})) if (c.tree) walk(c.tree)
}

export function fontUsage(doc: Doc) {
  const uses = new Map<string, Set<string>>()
  eachText(doc, (l) => {
    for (const name of [l.font, ...(l.textStyles ?? []).map((s) => s.font)]) {
      if (!name) continue
      if (!uses.has(name)) uses.set(name, new Set())
      uses.get(name)!.add(l.id)
    }
  })
  return uses
}

export type FontImpact = {
  projects: { id: string; name: string }[]
  unchecked: string[]
}
