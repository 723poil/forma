import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { fitPage, pageKey, restoreView, type PageView, type View } from './navigation.ts'
import type { State } from './api/client.ts'
import type { Page } from './model.ts'

// Only the canvas and inline editor subscribe to navigation.
function viewStore() {
  let current: View = { x: 0, y: 0, z: 1 }
  const listeners = new Set<() => void>()
  return {
    read: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setView(next: React.SetStateAction<View>) {
      current = typeof next === 'function' ? next(current) : next
      listeners.forEach((listener) => listener())
    },
  }
}
export type Viewport = ReturnType<typeof useViewport>
export function useView(store: ReturnType<typeof viewStore>) {
  return useSyncExternalStore(store.subscribe, store.read)
}

// Browser navigation never goes through document history or the save queue.
export function useViewport(
  main: RefObject<HTMLElement | null>,
  file: State,
  page: Page,
  id: string,
  select: (id: string, page: Page) => void,
) {
  const [store] = useState(viewStore)
  const { setView } = store
  const memory = useRef(new Map<string, PageView>())
  const latest = useRef(page)
  latest.current = page
  function fit(p = page) {
    const el = main.current!
    setView(fitPage(p, el.clientWidth, el.clientHeight))
  }
  function visit(p: Page) {
    const el = main.current!
    const key = pageKey(file, p.id)
    let saved = memory.current.get(key)
    if (!saved) {
      try {
        saved = JSON.parse(localStorage.getItem(key) || 'null')
      } catch {
        /* Storage may be unavailable. */
      }
    }
    const state = restoreView(p, saved, el.clientWidth, el.clientHeight)
    select(state.id, p)
    setView(state.view)
  }
  useLayoutEffect(() => {
    const el = main.current!
    let w = el.clientWidth,
      h = el.clientHeight
    visit(page)
    const observer = new ResizeObserver(() => {
      const width = el.clientWidth,
        height = el.clientHeight
      if (width === w && height === h) return
      const before = fitPage(latest.current, w, h),
        dx = (width - w) / 2,
        dy = (height - h) / 2
      const after = fitPage(latest.current, width, height)
      setView((v) =>
        v.x === before.x && v.y === before.y && v.z === before.z
          ? after
          : { ...v, x: v.x + dx, y: v.y + dy },
      )
      w = width
      h = height
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { store, setView, fit, visit, latest, memory, main, page, id, file }
}

export function useCanvasView({ store, main, id, page, file, memory, latest }: Viewport) {
  const view = useView(store)
  const ready = useRef(false)
  const flush = useRef<() => void>(() => {})
  useLayoutEffect(() => () => flush.current(), [])
  useLayoutEffect(() => {
    if (!ready.current) {
      ready.current = true
      return
    }
    const el = main.current!
    const key = pageKey(file, page.id)
    const snapshot = { id, view, w: el.clientWidth, h: el.clientHeight }
    memory.current.set(key, snapshot)
    // Coalesce wheel and pan updates. Flush the final position even on reload.
    const save = () => {
      try {
        localStorage.setItem(key, JSON.stringify(snapshot))
      } catch {
        /* Keep the in-memory copy. */
      }
    }
    flush.current = save
    const timer = window.setTimeout(save, 120)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pagehide', save)
      if (latest.current.id !== page.id) save()
    }
  }, [page.id, id, view])
  return view
}
