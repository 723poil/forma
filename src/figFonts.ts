import { copyDoc } from './sharedImages.ts'
import type { Doc } from './model.ts'
import { eachText, fontName, isLocalFont, fontUsage, type FontInfo } from './fontNames.ts'

export type Faces = Map<string, FontInfo>
export function fileFamily(face: FontInfo) {
  const name = fontName(face.name)
  return face.family.replace(/ (TTF|OTF)$/i, '') === name ? name : face.family
}

export function figFace(font: string, weight: number, faces: Faces, familyFor = fileFamily) {
  const face = faces.get(font)
  if (face) {
    const fontWeight = face.range
      ? Math.min(face.range[1], Math.max(face.range[0], weight))
      : face.weight
    return { fontFamily: familyFor(face), fontWeight, fontStyle: face.range ? null : face.style }
  }
  const family = fontName(font)
  return {
    fontFamily: family,
    fontWeight: ['Arial', 'Georgia', 'Courier New', 'Malgun Gothic'].includes(family)
      ? weight >= 600
        ? 700
        : 400
      : weight,
    fontStyle: null,
  }
}

// Keep plugin JSON valid v1, including component definitions. Only substitute
// names and weights on the export copy, never in the source design.
export function pluginDocument(doc: Doc, faces: Faces) {
  if (!faces.size) return doc
  const copy = copyDoc(doc)
  eachText(copy, (l) => {
    const base = l.font!,
      weight = l.weight!
    function apply(target: { font?: string; weight?: number }) {
      const name = target.font ?? base
      if (!faces.has(name)) return
      const face = figFace(name, target.weight ?? weight, faces, (face) => face.family)
      const ref = 'local:' + face.fontFamily
      if (isLocalFont(ref) && target.font) target.font = ref
      target.weight = Math.max(100, Math.min(900, face.fontWeight))
    }
    for (const run of l.textStyles ?? []) {
      if (run.font && !run.weight && faces.has(base)) run.weight = weight
      if (run.font || run.weight) apply(run)
    }
    apply(l)
  })
  return copy
}

export function figFontNotice(doc: Doc, faces: Pick<Faces, 'has'>) {
  const used = [...fontUsage(doc).keys()].filter(isLocalFont)
  const missing = used.filter((name) => !faces.has(name))
  if (!used.length) return ''
  return (
    'Figma에서도 해당 글꼴을 설치하세요. 글꼴 파일은 포함되지 않습니다.' +
    (missing.length ? '\n등록되지 않은 글꼴: ' + missing.map(fontName).join(', ') : '')
  )
}
