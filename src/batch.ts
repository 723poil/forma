import { entries, type Doc, type Layer } from './model.ts'
import { exportBounds, type Extent } from './paint.ts'
import { forExport } from './transform.ts'
import { visibleFonts, type LocalFont } from './fontNames.ts'
import { previewFrame } from './ops.ts'
import type { PDFDocument } from 'pdf-lib'

export const formats = ['png', 'svg', 'pdf'] as const
export type Format = (typeof formats)[number]
export type BatchOptions = {
  ids: string[]
  formats: Format[]
  scales: number[]
  suffix: string
  extent: Extent
  mode?: 'light' | 'dark'
  fallback: boolean
}
type Result = {
  id: string
  format: Format
  scale: number
  name: string
  width?: number
  height?: number
  page?: number
  missing?: LocalFont[]
  substituted?: LocalFont[]
  warning?: string
  error?: string
}
type Output = {
  signal?: AbortSignal
  hasFont: (name: LocalFont) => boolean
  source: (frame: Layer, extent: Extent, raster: boolean) => Promise<string>
  png: (data: { source: string; width: number; height: number }) => Promise<Uint8Array>
  save: (name: string, data: Uint8Array) => Promise<string>
  progress?: (n: number, total: number) => void
}
export function safeName(value: string) {
  let text = Array.from(
    value
      .normalize('NFC')
      .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '_')
      .trim(),
  )
    .slice(0, 40)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '')
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(text)) text = '_' + text
  return text || 'frame'
}
export function numbered(name: string, index: number) {
  const dot = name.lastIndexOf('.')
  return index === 1 ? name : name.slice(0, dot) + '-' + index + name.slice(dot)
}
function validate(opt: BatchOptions) {
  for (const list of [opt.ids, opt.formats, opt.scales]) {
    if (!list.length || new Set<number | string>(list).size !== list.length)
      throw Error('프레임, 형식과 배율은 중복 없이 선택하세요.')
  }
  if (
    opt.ids.some((id) => !/^[\w-]{1,80}$/.test(id)) ||
    opt.formats.some((f) => !formats.includes(f)) ||
    opt.scales.some((s) => ![1, 2, 3].includes(s)) ||
    !['crop', 'effects'].includes(opt.extent) ||
    (opt.mode !== undefined && !['light', 'dark'].includes(opt.mode))
  )
    throw Error('프레임 ID, 형식, 배율, 범위와 모드를 확인하세요.')
  if (Array.from(opt.suffix).length > 16) throw Error('접미사는 16자까지 입력하세요.')
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
export async function runBatch(doc: Doc, opt: BatchOptions, out: Output) {
  validate(opt)
  const all = new Map(doc.pages.flatMap(entries).map((e) => [e.layer.id, e]))
  const used = new Set<string>()
  function reserve(base: string) {
    let index = 1,
      name = base
    while (used.has(name.toLowerCase())) name = numbered(base, ++index)
    used.add(name.toLowerCase())
    return name
  }
  const rows: Result[] = []
  const suffix = opt.suffix.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '_').trim()
  const pdfName = reserve(safeName(doc.name) + suffix + '.pdf')
  const pdfScale = Math.max(...opt.scales)
  const tasks = opt.formats.flatMap((format) =>
    (format === 'pdf' ? [pdfScale] : opt.scales).map((scale) => ({ format, scale })),
  )
  let pdf: PDFDocument | undefined,
    pdfPixels = 0
  for (const id of opt.ids) {
    const entry = all.get(id)
    let frame: Layer | undefined, problem: string | undefined
    let fonts: LocalFont[] = []
    try {
      if (!entry || entry.hidden || entry.layer.type !== 'frame')
        throw Error('표시된 프레임을 찾을 수 없습니다.')
      const chosen = opt.mode
        ? previewFrame(doc, id, undefined, undefined, opt.mode)
            .doc.pages.flatMap(entries)
            .find((e) => e.layer.id === id)!
        : entry
      frame = forExport(chosen)
      fonts = visibleFonts([frame])
    } catch (e) {
      problem = message(e)
    }
    const sources = new Map<boolean, string>()
    // The highest-resolution PNG can also supply this frame's PDF page.
    let pageRaster: Uint8Array | undefined
    const base = safeName(entry?.layer.name ?? id) + suffix
    for (const { format, scale } of tasks) {
      out.signal?.throwIfAborted()
      const row: Result = {
        id,
        format,
        scale,
        name:
          format === 'pdf'
            ? pdfName
            : reserve(base + (scale === 1 ? '' : '@' + scale + 'x') + '.' + format),
      }
      rows.push(row)
      try {
        if (problem || !frame) throw Error(problem)
        const box = exportBounds([frame], opt.extent)
        const width = Math.max(1, Math.round(box.w * scale)),
          height = Math.max(1, Math.round(box.h * scale))
        const raster = format !== 'svg'
        row.width = format === 'pdf' ? box.w : width
        row.height = format === 'pdf' ? box.h : height
        if (raster && (width * height > 64000000 || Math.max(width, height) > 32767))
          throw Error('크기 한도 초과. 배율을 낮춰 주세요.')
        if (
          format === 'pdf' &&
          (Math.max(box.w, box.h) > 14400 || pdfPixels + width * height > 64000000)
        )
          throw Error('PDF 크기 한도 초과. 배율이나 페이지 수를 줄이세요.')
        const missing = fonts.filter((name) => !out.hasFont(name))
        if (missing.length) {
          row.missing = missing
          if (!opt.fallback) throw Error('글꼴 누락: ' + missing.map((name) => name.slice(6)).join(', '))
        }
        const replaced = raster ? missing : fonts
        if (replaced.length) {
          row.substituted = replaced
          row.warning =
            (raster ? '누락된 글꼴' : 'SVG 로컬 글꼴') +
            ' 대체: ' +
            replaced.map((name) => name.slice(6)).join(', ') +
            ' → Pretendard'
        }
        let source = sources.get(raster)
        if (!source) {
          source = await out.source(frame, opt.extent, raster)
          sources.set(raster, source)
        }
        if (format === 'svg') {
          const scaled =
            scale === 1
              ? source
              : source.replace(
                  /width="[^"]+" height="[^"]+"/,
                  'width="' + width + '" height="' + height + '"',
                )
          row.name = await out.save(row.name, new TextEncoder().encode(scaled))
        } else {
          const shared = scale === pdfScale && opt.formats.includes('pdf') && opt.formats.includes('png')
          const data = (shared && pageRaster) || (await out.png({ source, width, height }))
          if (shared) pageRaster = data
          if (format === 'png') row.name = await out.save(row.name, data)
          else {
            if (!pdf) pdf = await (await import('pdf-lib')).PDFDocument.create()
            const image = await pdf.embedPng(data)
            const page = pdf.addPage([box.w, box.h])
            page.drawImage(image, { x: 0, y: 0, width: box.w, height: box.h })
            pdfPixels += width * height
            row.page = pdf.getPageCount()
          }
        }
      } catch (e) {
        row.error = message(e)
      }
      out.progress?.(rows.length, opt.ids.length * tasks.length)
    }
  }
  out.signal?.throwIfAborted()
  if (pdf?.getPageCount()) {
    const pages = rows.filter((r) => r.page)
    try {
      const name = await out.save(pdfName, await pdf.save())
      for (const r of pages) r.name = name
    } catch (e) {
      for (const r of pages) r.error = message(e)
    }
  }
  return {
    results: rows,
    files: [...new Set(rows.filter((r) => !r.error).map((r) => r.name))],
    retry: [...new Set(rows.filter((r) => r.error).map((r) => r.id))],
  }
}

// This function also runs in an isolated Chrome page for CLI exports.
export async function pngURL({
  source,
  width,
  height,
}: {
  source: string
  width: number
  height: number
}) {
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('캔버스를 만들 수 없습니다.')
    ctx.drawImage(image, 0, 0, 1, 1)
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(image, 0, 0, width, height)
    const data = canvas.toDataURL('image/png')
    if (!data.startsWith('data:image/png;base64,')) throw Error('PNG 변환에 실패했습니다.')
    return data
  } finally {
    URL.revokeObjectURL(url)
  }
}
