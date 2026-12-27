import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Layer } from './model.ts'

export type LayerRow = { layer: Layer; depth: number }
type Props = { rows: LayerRow[]; selected: string; renderRow: (row: LayerRow) => ReactNode }

// The sidebar scrolls as a whole, including the pages above the layer list.
// Measure its actual row pitch so changing the editor theme also changes scrolling.
export function LayerList({ rows, selected, renderRow }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState([0, 40])
  const [focus, setFocus] = useState('')
  const [drag, setDrag] = useState('')
  const count = rows.length
  useLayoutEffect(() => {
    const list = root.current!
    const panel = list.closest('aside')!
    function update() {
      const box = list.getBoundingClientRect()
      if (!box.height) return
      const viewport = panel.getBoundingClientRect()
      const pitch = box.height / count
      const start = Math.max(0, Math.floor((viewport.top - box.top) / pitch) - 8)
      const end = Math.min(count, Math.ceil((viewport.bottom - box.top) / pitch) + 8)
      setRange((prev) => (prev[0] === start && prev[1] === end ? prev : [start, end]))
    }
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    observer.observe(list)
    observer.observe(panel.querySelector('.pages')!)
    update()
    panel.addEventListener('scroll', update)
    return () => {
      panel.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [count])
  const [start, end] = range
  const keep = new Set<number>()
  // Retain Home/End and adjacent keyboard destinations even across large jumps.
  function around(i: number) {
    if (i < 0) return
    if (i > 0) keep.add(i - 1)
    keep.add(i)
    if (i + 1 < count) keep.add(i + 1)
  }
  around(0)
  around(count - 1)
  for (const id of [selected, focus, drag]) if (id) around(rows.findIndex((r) => r.layer.id === id))
  for (let i = start; i < Math.min(count, end); i++) keep.add(i)
  return (
    <div
      ref={root}
      className="layer-window"
      style={{ height: 'calc(' + count + ' * var(--row-pitch))' }}
    >
      {[...keep]
        .sort((a, b) => a - b)
        .map((i) => {
          const row = rows[i]
          return (
            <div
              key={row.layer.id}
              className="layer-slot"
              style={{ top: 'calc(' + i + ' * var(--row-pitch))' }}
              onFocusCapture={() => setFocus(row.layer.id)}
              onDragStartCapture={() => setDrag(row.layer.id)}
              onDragEndCapture={() => setDrag('')}
            >
              {renderRow(row)}
            </div>
          )
        })}
    </div>
  )
}
