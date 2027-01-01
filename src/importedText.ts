import type { Layer } from './model.ts'

export type ImportedText = { key: string; paths: { d: string; color?: string }[] }

// Geometry is only valid for the original text and typography. Moving a layer,
// changing the base paint or rotating it does not change its glyph positions.
export function textKey(l: Layer) {
  return JSON.stringify([
    l.text,
    l.font,
    l.fontSize,
    l.weight,
    l.leading,
    l.tracking,
    l.align,
    l.verticalAlign,
    l.textStyles?.map(({ colorToken, ...values }) => values),
    l.paragraphAlign,
    l.textWrap,
    l.w,
    l.h,
  ])
}

export function validImportedText(value: ImportedText) {
  return (
    value &&
    typeof value.key === 'string' &&
    Array.isArray(value.paths) &&
    value.paths.length > 0 &&
    value.paths.every(
      (p) =>
        p &&
        typeof p.d === 'string' &&
        p.d.length <= 4_000_000 &&
        /^M[MLQCZ0-9.e+ -]+$/.test(p.d) &&
        (p.color === undefined || (typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color))),
    )
  )
}
