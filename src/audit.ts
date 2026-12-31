import { absolute, entries, type Doc, type Box, type Entry, type Layer, type Page } from './model.ts'
import { extentOf } from './transform.ts'
import { active, inFlow, pads } from './layout.ts'
import { textLayout, manualWidth } from './text.ts'
import type { Operation } from './ops.ts'

export const rules = {
  overflow: '프레임 넘침',
  text_clipped: '문구 잘림',
  overlap: '겹침',
  contrast: '글자 대비',
  target: '클릭 영역',
  reference: '연결 끊김',
}
export type Rule = keyof typeof rules
export type Finding = {
  rule: Rule
  status: 'issue' | 'review' | 'ignored'
  id: string
  name: string
  page: string
  box: Box
  measured: string
  expected: string
  related?: string
  reason?: string
  locked: boolean
  fix?: Operation[]
}
const round = (v: number) => Math.round(v * 100) / 100
const solid = (c: string) => /^#[a-f\d]{6}$/i.test(c)
export function contrast(a: string, b: string) {
  function luminance(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
function intersection(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0.01 && h > 0.01 ? { w, h } : undefined
}
function covers(a: Box, b: Box) {
  return a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h
}
// A rounded rectangle is solid across its two central strips. Stay
// conservative near curved corners, where the backdrop can show through.
function insideFill(layer: Layer, rect: Box, text: Box) {
  const radius = layer.corners
    ? Math.max(...layer.corners)
    : Math.min(layer.radius, rect.w / 2, rect.h / 2)
  const inset =
    layer.stroke === 'none' || layer.strokeOpacity === 0 || layer.strokeAlign === 'outside'
      ? 0
      : layer.strokeWidth
  const inner = { x: rect.x + inset, y: rect.y + inset, w: rect.w - inset * 2, h: rect.h - inset * 2 }
  if (!covers(inner, text)) return false
  return (
    (text.x >= rect.x + radius && text.x + text.w <= rect.x + rect.w - radius) ||
    (text.y >= rect.y + radius && text.y + text.h <= rect.y + rect.h - radius)
  )
}
function complex(l: Layer) {
  return l.opacity !== 1 || l.fills?.length || l.effects?.length || l.maskId || l.rotation
}
// Only a solid, fully covering background can establish a contrast ratio.
function background(entry: Entry, index: Map<string, Entry>) {
  if (complex(entry.layer) || entry.layer.textStyles?.some((s) => s.color)) return
  const box = absolute(entry)
  let color: string | undefined
  let cursor: Entry | undefined = entry
  while (cursor) {
    const parent: Layer | Page = cursor.parent
    const siblings: Layer[] = parent.children!
    if (!color) {
      for (let i = siblings.indexOf(cursor.layer) - 1; i >= 0; i--) {
        const other = siblings[i]
        if (other.hidden || other.opacity === 0) continue
        const bounds = absolute(index.get(other.id)!)
        if (!intersection(box, bounds)) continue
        if (
          other.type === 'rect' &&
          !complex(other) &&
          !other.glyph &&
          solid(other.fill) &&
          insideFill(other, bounds, box)
        ) {
          color = other.fill
          break
        }
        return
      }
    }
    if (!('type' in parent)) break
    if (parent.opacity !== 1 || parent.maskId || parent.effects?.length || parent.rotation) return
    if (!color) {
      if (parent.fills?.length) return
      if (solid(parent.fill)) {
        if (!insideFill(parent, absolute(index.get(parent.id)!), box)) return
        color = parent.fill
      }
    }
    cursor = index.get(parent.id)
  }
  return color
}
export function audit(doc: Doc, pageId?: string) {
  const pages = doc.pages.filter((p) => pageId === undefined || p.id === pageId)
  if (!pages.length) throw Error('검사할 페이지를 찾을 수 없습니다.')
  const all = doc.pages.map((page) => ({ page, items: entries(page) }))
  const index = new Map(all.flatMap(({ items }) => items.map((e) => [e.layer.id, e] as const)))
  const bounds = new Map(Array.from(index.values(), (e) => [e.layer.id, extentOf(e.layer)]))
  const findings: Finding[] = []
  const click = (l: Layer) =>
    !!l.interaction ||
    !!(
      l.component &&
      doc.library?.components[l.component]?.transitions?.some(
        (t) => t.on === 'click' || t.on === 'press',
      )
    )
  for (const { page, items } of all) {
    if (pageId !== undefined && page.id !== pageId) continue
    for (const e of items) {
      const { layer: l, parent } = e
      if (e.hidden) {
        if (l.flowStart)
          findings.push({
            id: l.id,
            name: l.name,
            page: page.id,
            box: absolute(e),
            rule: 'reference',
            status: 'issue',
            locked: e.locked,
            measured: '숨긴 시작 화면',
            expected: '표시된 시작 화면',
          })
        continue
      }
      const box = bounds.get(l.id)!
      const flow = active(parent) && inFlow(l)
      const absoluteBox = absolute(e)
      function add(
        rule: Rule,
        measured: string,
        expected: string,
        props?: Partial<Layer>,
        extra: Partial<Finding> = {},
      ) {
        const fix = !e.locked && props ? [{ op: 'set', id: l.id, props }] : undefined
        findings.push({
          rule,
          status: 'issue',
          id: l.id,
          name: l.name,
          page: page.id,
          box: absoluteBox,
          measured,
          expected,
          locked: e.locked,
          fix,
          ...extra,
        })
      }
      if ('type' in parent && parent.type === 'frame') {
        const [t, r, b, left] = flow ? pads(parent) : [0, 0, 0, 0]
        const limits = [
          t - box.y,
          box.x + box.w + r - parent.w,
          box.y + box.h + b - parent.h,
          left - box.x,
        ].map((v) => Math.max(0, round(v)))
        const [up, right, down, west] = limits
        if (limits.some(Boolean)) {
          const patch =
            !flow && box.w <= parent.w && box.h <= parent.h
              ? {
                  ...(west || right ? { x: l.x + west - right } : {}),
                  ...(up || down ? { y: l.y + up - down } : {}),
                }
              : undefined
          add(
            'overflow',
            limits
              .map((v, i) => (v ? ['위', '오른쪽', '아래', '왼쪽'][i] + ' ' + v + 'px' : ''))
              .filter(Boolean)
              .join(', '),
            flow ? '안쪽 여백 안에 배치' : '부모 프레임 안에 배치',
            patch,
            { related: parent.id },
          )
        }
      }
      if (l.type === 'text' && l.text?.trim()) {
        const layout = textLayout(l)
        const manual = l.textWrap !== 'word'
        const width = manual
          ? manualWidth(l)
          : layout.lines.reduce((v, line) => Math.max(v, line.width ?? 0), 0)
        const tall = layout.height > l.h
        const wide = width > l.w + 0.01
        if (tall || wide) {
          const patch = {
            ...(tall &&
            (!l.heightMode || l.heightMode === 'fixed') &&
            layout.height <= 50000 &&
            (!l.maxH || l.maxH >= layout.height)
              ? { h: layout.height }
              : {}),
            ...(wide &&
            (!l.widthMode || l.widthMode === 'fixed') &&
            width <= 50000 &&
            (!l.maxW || l.maxW >= width)
              ? { w: Math.ceil(width) }
              : {}),
          }
          add(
            'text_clipped',
            l.w + ' × ' + l.h + 'px',
            '필요 ' + Math.ceil(width) + ' × ' + layout.height + 'px',
            Object.keys(patch).length ? patch : undefined,
            { status: manual ? 'review' : 'issue' },
          )
        }
        const bg = background(e, index)
        const ratio = bg && solid(l.fill) ? contrast(bg, l.fill) : undefined
        const minimum = l.fontSize! >= 24 || (l.fontSize! >= 18.67 && l.weight! >= 700) ? 3 : 4.5
        const expected = minimum + ':1 이상'
        if (ratio === undefined)
          add('contrast', '배경이나 글자색을 직접 확인하세요.', expected, undefined, {
            status: 'review',
          })
        else if (ratio < minimum) {
          const best = contrast(bg!, '#000000') > contrast(bg!, '#ffffff') ? '#000000' : '#ffffff'
          const bound =
            l.bindings?.foreground ||
            l.sharedStyle ||
            ('type' in parent && (parent.component || parent.sharedStyle || parent.bindings?.foreground))
          add('contrast', round(ratio) + ':1', expected, bound ? undefined : { fill: best })
        }
      }
      if (click(l) && (l.w < 24 || l.h < 24)) {
        const canResize =
          !l.component &&
          !l.sharedStyle &&
          !l.bindings &&
          !active(l) &&
          (!l.widthMode || l.widthMode === 'fixed') &&
          (!l.heightMode || l.heightMode === 'fixed') &&
          (l.maxW ?? 24) >= 24 &&
          (l.maxH ?? 24) >= 24
        add(
          'target',
          l.w + ' × ' + l.h + 'px',
          '24 × 24px 이상',
          canResize ? { w: Math.max(l.w, 24), h: Math.max(l.h, 24) } : undefined,
        )
      }
      if (l.interaction?.target) {
        const target = index.get(l.interaction.target)
        if (!target || target.hidden || target.layer.type !== 'frame')
          add('reference', l.interaction.target, '표시된 목적지 프레임', undefined, {
            related: l.interaction.target,
          })
      }
      if ('type' in parent && parent.maskId) continue
      const siblings = parent.children!
      for (let i = siblings.indexOf(l) - 1; i >= 0; i--) {
        const lower = siblings[i]
        if (lower.hidden || !lower.opacity || !l.opacity) continue
        const behind = bounds.get(lower.id)!
        const overlap = intersection(box, behind)
        if (!overlap) continue
        // A containing background is normal in freely positioned artwork.
        if (
          !click(lower) &&
          !lower.glyph &&
          ['rect', 'image', 'ellipse'].includes(lower.type) &&
          covers(behind, box) &&
          (behind.w > box.w || behind.h > box.h)
        )
          continue
        add(
          'overlap',
          lower.name + ' 영역 ' + round(overlap.w) + ' × ' + round(overlap.h) + 'px',
          '겹침 의도 확인',
          undefined,
          { status: l.overlapReason ? 'ignored' : 'review', reason: l.overlapReason, related: lower.id },
        )
      }
    }
  }
  return findings
}
