import type { Box, Entry, Layer } from './model.ts'

export type Transform = {
  rotation?: number
  flipX?: boolean
  flipY?: boolean
  pivotX?: number
  pivotY?: number
}
export type Matrix = { a: number; b: number; c: number; d: number; x: number; y: number }
export const identity: Matrix = { a: 1, b: 0, c: 0, d: 1, x: 0, y: 0 }
export const oriented = (m: Matrix) => m.a !== 1 || m.d !== 1 || m.b !== 0 || m.c !== 0

export function local(l: Layer): Matrix {
  if (!(l.rotation || l.flipX || l.flipY)) return { ...identity, x: l.x, y: l.y }
  // Chrome and Node can differ in the last bits of trigonometric results.
  const angle = (((l.rotation ?? 0) % 360) * Math.PI) / 180
  const cos = +Math.cos(angle).toFixed(14)
  const sin = +Math.sin(angle).toFixed(14)
  const a = l.flipX ? -cos : cos,
    b = l.flipX ? -sin : sin,
    c = l.flipY ? sin : -sin,
    d = l.flipY ? -cos : cos
  const px = (l.w * (l.pivotX ?? 50)) / 100,
    py = (l.h * (l.pivotY ?? 50)) / 100
  return { a, b, c, d, x: l.x + (1 - a) * px - c * py, y: l.y - b * px + (1 - d) * py }
}
export function point(m: Matrix, x: number, y: number) {
  return { x: m.x + m.a * x + m.c * y, y: m.y + m.b * x + m.d * y }
}
export function compose(p: Matrix, m: Matrix): Matrix {
  return {
    a: p.a * m.a + p.c * m.b,
    b: p.b * m.a + p.d * m.b,
    c: p.a * m.c + p.c * m.d,
    d: p.b * m.c + p.d * m.d,
    ...point(p, m.x, m.y),
  }
}
// Rotation and reflection have orthogonal axes. Their inverse is the transpose.
export function delta(m: Matrix, x: number, y: number) {
  return { x: m.a * x + m.b * y, y: m.c * x + m.d * y }
}
export function contains(e: Entry, x: number, y: number) {
  const p = delta(e.world, x - e.world.x, y - e.world.y)
  return p.x >= 0 && p.y >= 0 && p.x <= e.layer.w && p.y <= e.layer.h
}
export function projected(m: Matrix, { x, y, w, h }: Box): Box {
  const p = point(m, x, y)
  return {
    x: p.x + Math.min(0, m.a * w) + Math.min(0, m.c * h),
    y: p.y + Math.min(0, m.b * w) + Math.min(0, m.d * h),
    w: Math.abs(m.a * w) + Math.abs(m.c * h),
    h: Math.abs(m.b * w) + Math.abs(m.d * h),
  }
}
export function extentOf(l: Layer, m = local(l)) {
  return projected(m, { x: 0, y: 0, w: l.w, h: l.h })
}
export function svgTransform(l: Layer) {
  const m = local(l)
  return oriented(m) ? `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.x} ${m.y})` : `translate(${l.x} ${l.y})`
}

// Express a rigid transform in the destination's axes while keeping the pivot.
export function place(l: Layer, world: Matrix, parent = identity) {
  const origin = delta(parent, world.x - parent.x, world.y - parent.y)
  const axis = delta(parent, world.a, world.b)
  const reflected =
    (world.a * world.d - world.b * world.c) * (parent.a * parent.d - parent.b * parent.c) < 0
  l.rotation = +((Math.atan2(axis.y, axis.x) * 180) / Math.PI).toFixed(12)
  l.flipX = false
  l.flipY = reflected
  const m = local(l)
  l.x += origin.x - m.x
  l.y += origin.y - m.y
}
export function forExport(e: Entry) {
  if (!oriented(e.container)) return e.layer
  const copy = { ...e.layer }
  place(copy, e.world)
  return copy
}
