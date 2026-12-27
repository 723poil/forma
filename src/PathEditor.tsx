import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Button, Toolbar } from '../packages/design-system/index.ts'
import { active } from './layout.ts'
import type { Entry } from './model.ts'
import type { View } from './navigation.ts'
import type { Operation } from './ops.ts'
import { pathText, readNodes, segment, split, type Contour, type Knot, type Point } from './pathNodes.ts'
import { contains, delta, identity, point, type Matrix } from './transform.ts'

type Picked = { part: number; index: number }
type Grip = 'in' | 'out' | 'anchor' | 'new'
type Drag = Picked & { grip: Grip; start: Point; base: Contour[]; matrix: Matrix; pointer: number }
type Props = {
  all: Entry[]
  entry?: Entry
  view: View
  hand: boolean
  exit: () => void
  commit: (operation: Operation) => boolean
  preview: (operation?: Operation) => void
}
const move = (p: Point, d: Point) => ({ x: p.x + d.x, y: p.y + d.y })
function shift(k: Knot, d: Point) {
  Object.assign(k, move(k, d))
  if (k.in) k.in = move(k.in, d)
  if (k.out) k.out = move(k.out, d)
}

export function PathEditor({ all, entry, view, hand, exit, commit, preview }: Props) {
  const [draft, setDraft] = useState<Knot[]>([])
  const [cursor, setCursor] = useState<Point>()
  const [selected, select] = useState<Picked>({ part: 0, index: 0 })
  const drag = useRef<Drag | null>(null)
  const parent = useRef<Entry | undefined>(undefined)
  const layer = entry?.layer
  const parts = useMemo(
    () => (layer ? readNodes(layer) : [{ points: draft, closed: false }]),
    [layer, draft],
  )
  const part = Math.min(selected.part, Math.max(0, parts.length - 1))
  const index = Math.min(selected.index, Math.max(0, (parts[part]?.points.length ?? 1) - 1))
  const current = parts[part]
  const knot = current?.points[index]
  const m = entry?.world ?? parent.current?.world ?? identity
  const { x, y, z } = view
  const screen = (p: Point) => {
    const q = point(m, p.x, p.y)
    return { x: x + q.x * z, y: y + q.y * z }
  }
  function coords(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left - x) / z, y: (e.clientY - r.top - y) / z }
  }
  function operation(nodes: Contour[]): Operation {
    return { op: 'set', id: layer!.id, props: { nodes } }
  }
  function finish(closed = false) {
    if (layer) {
      exit()
      return
    }
    if (draft.length < 2) return
    const owner = parent.current?.layer
    commit({
      op: 'add',
      type: 'path',
      parent: owner?.id,
      props: { nodes: [{ points: draft, closed }], ...(active(owner) ? { absolute: true } : {}) },
    })
  }
  function remove() {
    if (!layer) {
      select({ part: 0, index: Math.max(0, draft.length - 2) })
      setDraft(draft.slice(0, -1))
      if (draft.length <= 1) parent.current = undefined
      return
    }
    if (!knot || current.points.length <= 2) return
    const nodes = structuredClone(parts)
    nodes[part].points.splice(index, 1)
    if (commit(operation(nodes))) select({ part, index: Math.max(0, index - 1) })
  }
  function change(action: 'split' | 'curve' | 'close') {
    if (!knot) return
    const nodes = structuredClone(parts)
    const contour = nodes[part],
      pts = contour.points,
      p = pts[index]
    if (action === 'close') {
      contour.closed = !contour.closed
      if (!contour.closed) {
        delete pts[0].in
        delete pts.at(-1)!.out
      }
    } else if (action === 'split') {
      split(pts, index)
    } else if (p.in || p.out) {
      delete p.in
      delete p.out
    } else {
      const before = pts[(index + pts.length - 1) % pts.length],
        after = pts[(index + 1) % pts.length]
      const left = contour.closed || index > 0,
        right = contour.closed || index < pts.length - 1
      const a = left ? before : p,
        b = right ? after : p
      const dx = b.x - a.x,
        dy = b.y - a.y
      const d = dx || dy ? { x: dx / 4, y: dy / 4 } : { x: 0, y: 24 / z }
      if (left) p.in = { x: p.x - d.x, y: p.y - d.y }
      if (right) p.out = move(p, d)
    }
    if (commit(operation(nodes)) && action === 'split') select({ part, index: index + 1 })
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (hand || e.button === 1) return
    if (e.button !== 0) {
      e.stopPropagation()
      return
    }
    e.stopPropagation()
    if (drag.current) return
    e.currentTarget.parentElement?.focus({ preventScroll: true })
    const hit = (e.target as SVGElement).dataset
    const start = coords(e)
    let grip = hit.grip as Grip
    let picked = { part: Number(hit.part), index: Number(hit.index) }
    if (!layer) {
      if (grip === 'anchor' && picked.index === 0 && draft.length >= 2) {
        finish(true)
        return
      }
      if (draft.length >= 4095) return
      if (!draft.length)
        parent.current = all.findLast(
          (a) => a.layer.type === 'frame' && !a.locked && !a.hidden && contains(a, start.x, start.y),
        )
      grip = 'new'
      picked = { part: 0, index: draft.length }
      setCursor(undefined)
    } else if (!grip) {
      exit()
      return
    }
    const matrix = entry?.world ?? parent.current?.world ?? identity
    const base = structuredClone(parts)
    if (grip === 'new') {
      base[0].points.push(delta(matrix, start.x - matrix.x, start.y - matrix.y))
      setDraft(base[0].points)
    }
    select(picked)
    drag.current = { ...picked, grip, start, base, matrix, pointer: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function motion(e: PointerEvent<SVGSVGElement>, end = false) {
    if ((hand || e.buttons === 4 || e.button === 1) && !drag.current) return
    e.stopPropagation()
    const d = drag.current,
      q = coords(e)
    if (!d) {
      if (!layer && draft.length) setCursor(delta(m, q.x - m.x, q.y - m.y))
      return
    }
    if (d.pointer !== e.pointerId) return
    const diff = delta(d.matrix, q.x - d.start.x, q.y - d.start.y)
    const nodes = structuredClone(d.base),
      p = nodes[d.part].points[d.index]
    const moved = Math.hypot(diff.x, diff.y) * z >= 2
    if (end) drag.current = null
    if (d.grip === 'new') {
      if (moved) {
        p.out = move(p, diff)
        p.in = { x: p.x - diff.x, y: p.y - diff.y }
      }
      setDraft(nodes[0].points)
    } else if (!moved) preview()
    else {
      if (d.grip === 'anchor') shift(p, diff)
      else p[d.grip] = move(p[d.grip]!, diff)
      if (end) commit(operation(nodes))
      else preview(operation(nodes))
    }
  }
  function cancel() {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (d.grip === 'new') {
      setDraft(d.base[0].points.slice(0, -1))
      if (d.index === 0) parent.current = undefined
    } else preview()
  }
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        svg.current?.closest('[inert]') ||
        document.querySelector('.dialog,.menu,.drawer') ||
        (e.target as Element).closest('input,textarea,select,[contenteditable=true]')
      )
        return
      const k = e.key
      if (k === 'Escape') {
        if (drag.current) cancel()
        else exit()
      } else if (drag.current) {
        e.stopPropagation()
        return
      } else if (k === 'Enter' && !(e.target as Element).closest('button')) finish()
      else if (
        k === 'Delete' ||
        k === 'Backspace' ||
        (!layer && (e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z')
      )
        remove()
      else if (k.startsWith('Arrow')) {
        if (layer && knot) {
          const nodes = structuredClone(parts),
            step = e.shiftKey ? 10 : 1
          shift(
            nodes[part].points[index],
            delta(
              m,
              step * (+(k === 'ArrowRight') - +(k === 'ArrowLeft')),
              step * (+(k === 'ArrowDown') - +(k === 'ArrowUp')),
            ),
          )
          commit(operation(nodes))
        }
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', cancel)
    }
  })
  const last = draft.at(-1)
  const arc = layer && /[Aa]/.test(layer.vector!.d)
  return (
    <>
      <svg
        ref={svg}
        className="path-editor"
        style={{ pointerEvents: hand ? 'none' : undefined }}
        aria-label={layer ? '경로 점 편집' : '펜'}
        onPointerDown={down}
        onPointerMove={(e) => motion(e)}
        onPointerUp={(e) => motion(e, true)}
        onLostPointerCapture={cancel}
        onPointerCancel={cancel}
        onPointerLeave={() => setCursor(undefined)}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <g
          transform={`translate(${x} ${y}) scale(${z}) matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.x} ${m.y})`}
          fill="none"
        >
          <path d={pathText(parts)} strokeWidth={(layer ? 1.5 : 2) / z} />
          {last && cursor && (
            <path
              d={`M${last.x} ${last.y}` + segment(last, cursor)}
              strokeWidth={1 / z}
              strokeDasharray={`${4 / z} ${3 / z}`}
            />
          )}
        </g>
        {parts.map(({ points }, i) =>
          points.map((p, j) => {
            const a = screen(p),
              chosen = i === part && j === index
            return (
              <g key={i + '-' + j}>
                {(['in', 'out'] as const).map((grip) => {
                  if (!p[grip]) return null
                  const b = screen(p[grip])
                  if (Math.hypot(a.x - b.x, a.y - b.y) < 1) return null
                  return (
                    <g key={grip}>
                      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                      <circle data-grip={grip} data-part={i} data-index={j} cx={b.x} cy={b.y} r={4} />
                    </g>
                  )
                })}
                <rect
                  data-grip="anchor"
                  data-part={i}
                  data-index={j}
                  x={a.x - 5}
                  y={a.y - 5}
                  width={10}
                  height={10}
                  rx={2}
                  className={chosen ? 'picked' : ''}
                />
              </g>
            )
          }),
        )}
      </svg>
      <Toolbar
        label="경로 작업"
        className="floating path-actions"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {layer ? (
          <>
            <Button
              disabled={!knot || (!current.closed && index === current.points.length - 1)}
              onClick={() => change('split')}
            >
              점 추가
            </Button>
            <Button disabled={!knot || current.points.length <= 2} onClick={remove}>
              점 삭제
            </Button>
            <Button disabled={!knot} onClick={() => change('curve')}>
              {knot?.in || knot?.out ? '꺾인 점' : '곡선 점'}
            </Button>
            <Button disabled={!knot} onClick={() => change('close')}>
              {current?.closed ? '경로 열기' : '경로 닫기'}
            </Button>
          </>
        ) : (
          <>
            <span>{draft.length ? '드래그로 곡선 그리기' : '클릭으로 첫 점 찍기'}</span>
            <Button disabled={!draft.length} onClick={remove}>
              점 취소
            </Button>
            <Button disabled={draft.length < 2} onClick={() => finish(true)}>
              경로 닫기
            </Button>
            <Button onClick={exit}>취소</Button>
          </>
        )}
        <Button variant="primary" disabled={!layer && draft.length < 2} onClick={() => finish()}>
          완료
        </Button>
        {arc && <small>편집하면 타원호가 베지어 곡선으로 바뀝니다.</small>}
      </Toolbar>
    </>
  )
}
