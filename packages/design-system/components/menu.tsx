import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// All menus share a viewport layer, outside transformed canvases and scrolling panels.
export function Menu({
  anchor,
  children,
  className = '',
}: {
  className?: string
  anchor: HTMLElement | null
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    if (!anchor) return
    function place() {
      const b = anchor!.getBoundingClientRect(),
        margin = parseFloat(getComputedStyle(el).getPropertyValue('--space-8')) || 8
      const below = b.bottom + margin / 2
      const top =
        below + el.offsetHeight <= innerHeight - margin ? below : b.top - el.offsetHeight - margin / 2
      el.style.top = Math.max(margin, Math.min(innerHeight - el.offsetHeight - margin, top)) + 'px'
      el.style.left = Math.max(margin, Math.min(innerWidth - el.offsetWidth - margin, b.left)) + 'px'
    }
    place()
    el.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [anchor])
  return createPortal(
    <div ref={ref} className={className ? 'menu ' + className : 'menu'} role="group">
      {children}
    </div>,
    document.body,
  )
}
