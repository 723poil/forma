import { useMemo, useRef, type DragEvent } from 'react'
import type { Entry, Layer, Page } from './model.ts'
import type { Operation } from './ops.ts'

type Drag = DragEvent<HTMLDivElement>
type Hint = 'before' | 'inside' | 'after' | 'copy' | 'blocked'

export function useTreeDrag(
  page: Page,
  all: Entry[],
  selection: string[],
  editing: { current: boolean },
  submit: (op: Operation) => void,
  notify: (message: string) => void,
) {
  const source = useRef<string[]>([])
  const marker = useRef<HTMLElement | null>(null)
  const byId = useMemo(() => new Map(all.map((e) => [e.layer.id, e])), [all])
  function clear() {
    if (marker.current) delete marker.current.dataset.drop
    marker.current = null
  }
  function stop() {
    clear()
    source.current = []
    editing.current = false
  }
  function target(event: Drag, row: Page | Layer): { hint: Hint; operation?: Operation } {
    const ids = source.current
    if (!('type' in row) && row !== page)
      return { hint: 'copy', operation: { op: 'copyToPage', ids, targetPage: row.id } }
    let parent: Page | Layer = row
    let hint: Hint = 'inside'
    if ('type' in row) {
      const entry = byId.get(row.id)!
      if (entry.locked || entry.hidden || ids.includes(row.id)) return { hint: 'blocked' }
      const rect = event.currentTarget.getBoundingClientRect()
      const ratio = (event.clientY - rect.top) / rect.height
      if (!row.children || ratio < 0.25 || ratio > 0.75) {
        parent = entry.parent
        hint = ratio < 0.5 ? 'before' : 'after'
      }
    }
    let ancestor = parent
    while ('type' in ancestor) {
      if (ids.includes(ancestor.id)) return { hint: 'blocked' }
      ancestor = byId.get(ancestor.id)!.parent
    }
    const rest = parent.children!.filter((l) => !ids.includes(l.id))
    const index =
      hint === 'inside'
        ? rest.length
        : rest.findIndex((l) => l.id === row.id) + (hint === 'after' ? 1 : 0)
    const unchanged =
      parent === byId.get(ids[0])?.parent && ids.every((id, i) => parent.children![index + i]?.id === id)
    return { hint, operation: unchanged ? undefined : { op: 'reparent', ids, parent: parent.id, index } }
  }
  function events(row: Page | Layer) {
    const entry = byId.get(row.id)
    return {
      draggable: !!entry && !entry.locked && !entry.hidden,
      onDragStart(event: Drag) {
        if (!entry || entry.locked || entry.hidden) return event.preventDefault()
        source.current = selection.includes(row.id) ? selection : [row.id]
        editing.current = true
        event.dataTransfer.effectAllowed = 'copyMove'
        event.dataTransfer.setData('application/x-forma-layer', row.id)
      },
      onDragEnd: stop,
      onDragOver(event: Drag) {
        if (!source.current.length) return
        event.preventDefault()
        const { hint } = target(event, row)
        event.dataTransfer.dropEffect = hint === 'copy' ? 'copy' : hint === 'blocked' ? 'none' : 'move'
        if (marker.current !== event.currentTarget) clear()
        marker.current = event.currentTarget
        marker.current.dataset.drop = hint
      },
      onDragLeave(event: Drag) {
        if (
          marker.current === event.currentTarget &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        )
          clear()
      },
      onDrop(event: Drag) {
        if (!source.current.length) return
        event.preventDefault()
        const { operation, hint } = target(event, row)
        stop()
        if (operation) submit(operation)
        else if (hint === 'blocked') notify('이 위치로 옮길 수 없습니다.')
      },
    }
  }
  return { events, source }
}
