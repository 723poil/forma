import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react'
import type { View } from './navigation.ts'
import { gridSize, type Gap, type Guide, type Mark, type Axis } from './guides.ts'

const strip = 20
const format = (n: number) => String(Math.round(n * 1000) / 1000)

function ticks(length: number, offset: number, z: number) {
  const target = 62 / z
  const base = Math.pow(10, Math.floor(Math.log10(target)))
  const step = [1, 2, 5, 10].find((n) => n * base >= target)! * base
  const list = []
  for (
    let i = Math.ceil((strip - offset) / ((step * z) / 5));
    (i * step * z) / 5 + offset < length;
    i++
  ) {
    const value = (i * step) / 5
    list.push(
      <i key={i} style={{ left: offset + value * z }}>
        {i % 5 === 0 && <span>{format(value)}</span>}
      </i>,
    )
  }
  return list
}

type Moving = { axis: Axis; index: number; at: number; remove: boolean }
export function Rulers({
  view: v,
  guides,
  change,
}: {
  view: View
  guides: Guide[]
  change: (g: Guide[]) => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ w: 0, h: 0 })
  const startAt = useRef({ x: 0, y: 0 })
  const [draft, setDraft] = useState<Moving>()
  useEffect(() => {
    const el = root.current!
    const observer = new ResizeObserver(() => resize({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    const cancel = (e: KeyboardEvent) => {
      if (!e.isComposing && e.keyCode !== 229 && e.key === 'Escape' && el.hasAttribute('data-moving')) {
        e.stopPropagation()
        setDraft(undefined)
      }
    }
    window.addEventListener('keydown', cancel, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('keydown', cancel, true)
    }
  }, [])
  function position(e: ReactPointer, axis: Axis, index: number) {
    const b = root.current!.getBoundingClientRect()
    const x = e.clientX - b.left,
      y = e.clientY - b.top
    const at = Math.round(((axis === 'x' ? x : y) - v[axis]) / v.z)
    return { axis, index, at, remove: x <= strip || y <= strip || x >= b.width || y >= b.height }
  }
  function start(e: ReactPointer, axis: Axis, index = -1) {
    if (e.button !== 0 || draft) return
    startAt.current = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDraft(position(e, axis, index))
  }
  function move(e: ReactPointer, end = false) {
    if (!draft) return
    const next = position(e, draft.axis, draft.index)
    if (!end) return setDraft(next)
    if (Math.hypot(e.clientX - startAt.current.x, e.clientY - startAt.current.y) < 3)
      return setDraft(undefined)
    const result = guides.filter((_, i) => i !== next.index)
    if (!next.remove && !result.some((g) => g.axis === next.axis && g.at === next.at))
      result.push({ axis: next.axis, at: next.at })
    change(result)
    setDraft(undefined)
  }
  return (
    <div
      ref={root}
      className="rulers"
      data-moving={draft ? 'true' : undefined}
      onPointerMove={(e) => move(e)}
      onPointerUp={(e) => move(e, true)}
      onPointerCancel={() => setDraft(undefined)}
      onLostPointerCapture={() => setDraft(undefined)}
    >
      <div className="ruler horizontal" title="가로 가이드 만들기" onPointerDown={(e) => start(e, 'y')}>
        {ticks(size.w, v.x, v.z)}
      </div>
      <div className="ruler vertical" title="세로 가이드 만들기" onPointerDown={(e) => start(e, 'x')}>
        <div style={{ width: size.h }}>{ticks(size.h, v.y, v.z)}</div>
      </div>
      <div className="ruler-origin" />
      {guides.map(({ axis, at }, i) => {
        const pos = v[axis] + at * v.z
        if (pos <= strip) return null
        return (
          <div
            key={i}
            className={'user-guide ' + axis}
            data-position={at}
            style={axis === 'x' ? { left: pos } : { top: pos }}
          >
            {i !== draft?.index && <i />}
            <b
              title={axis.toUpperCase() + ' ' + at + ', 끌어서 이동'}
              onPointerDown={(e) => start(e, axis, i)}
            />
          </div>
        )
      })}
      {draft && !draft.remove && (
        <div
          className={'user-guide moving ' + draft.axis}
          style={draft.axis === 'x' ? { left: v.x + draft.at * v.z } : { top: v.y + draft.at * v.z }}
        >
          <i />
          <span>
            {draft.axis.toUpperCase()} {draft.at}
          </span>
        </div>
      )}
    </div>
  )
}

export function GuideOverlay({
  view: v,
  marks,
  gaps,
  grid,
}: {
  view: View
  marks: Mark[]
  gaps: Gap[]
  grid: boolean
}) {
  let step = gridSize * v.z
  while (step < 6) step *= 2
  return (
    <div className="guide-overlay">
      {grid && (
        <div
          className="snap-grid"
          style={{
            backgroundSize: step + 'px ' + step + 'px',
            backgroundPosition: v.x + 'px ' + v.y + 'px',
          }}
        />
      )}
      {marks.map(({ axis, kind, at, from, to }) => {
        const x = axis === 'x',
          length = (to - from) * v.z
        return (
          <i
            key={axis}
            data-snap={kind}
            className={'snap-mark ' + axis}
            style={{
              left: v.x + (x ? at : from) * v.z,
              top: v.y + (x ? from : at) * v.z,
              ...(x ? { height: length } : { width: length }),
            }}
          />
        )
      })}
      {gaps.map(({ axis, start, end, cross, equal, extension }, i) => {
        const x = axis === 'x',
          length = (end - start) * v.z
        return (
          <div
            key={i}
            data-equal={equal}
            className={'distance ' + axis}
            style={{
              left: v.x + (x ? start : cross) * v.z,
              top: v.y + (x ? cross : start) * v.z,
              ...(x ? { width: length } : { height: length }),
            }}
          >
            {extension && (
              <i
                className="extension"
                style={
                  x
                    ? {
                        left: extension.atEnd ? length : 0,
                        top: Math.min(0, extension.delta * v.z),
                        height: Math.abs(extension.delta * v.z),
                      }
                    : {
                        top: extension.atEnd ? length : 0,
                        left: Math.min(0, extension.delta * v.z),
                        width: Math.abs(extension.delta * v.z),
                      }
                }
              />
            )}
            <span>{format(end - start)}</span>
          </div>
        )
      })}
    </div>
  )
}
