import { extentOf } from './transform.ts'
import { absolute, bounds, entries, type Box, type Entry, type Page } from './model.ts'
import type { State } from './api/client.ts'

export type View = { x: number; y: number; z: number }
export type PageView = { id: string; view: View; w: number; h: number }
export function pageKey(file: Pick<State, 'project' | 'filename' | 'copy'>, page: string) {
  return 'forma.view.1:' + JSON.stringify([file.project, file.copy, file.filename, page])
}
export function frameView(box: Box, w: number, h: number, maxZoom = 1) {
  const z = Math.max(0.03, Math.min(maxZoom, (w - 94) / box.w, (h - 194) / box.h))
  return {
    z,
    x: Math.round((w - box.w * z) / 2 - box.x * z),
    y: Math.round((h - box.h * z) / 2 - box.y * z - 18),
  }
}
export function selectionView(selected: Entry[], w: number, h: number) {
  if (!selected.length || selected.some((e) => e.hidden)) return
  return frameView(bounds(selected.map(absolute)), w, h, 6)
}
export function fitPage(page: Page, w: number, h: number) {
  return frameView(bounds(page.children.filter((l) => !l.hidden).map((l) => extentOf(l))), w, h)
}
export function restoreView(page: Page, saved: unknown, w: number, h: number) {
  const s = saved as PageView | null
  if (
    s?.view &&
    Number.isFinite(s.w) &&
    s.w > 0 &&
    Number.isFinite(s.h) &&
    s.h > 0 &&
    Number.isFinite(s.view.x) &&
    Number.isFinite(s.view.y) &&
    Number.isFinite(s.view.z) &&
    s.view.z >= 0.03 &&
    s.view.z <= 6 &&
    (s.id === '' || entries(page).some((e) => e.layer.id === s.id && !e.hidden))
  ) {
    return { id: s.id, view: { x: s.view.x + (w - s.w) / 2, y: s.view.y + (h - s.h) / 2, z: s.view.z } }
  }
  return { id: page.children[0]?.id || '', view: fitPage(page, w, h) }
}
