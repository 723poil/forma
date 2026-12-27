import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export function Tooltip({ label, anchor }: { label: string; anchor: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const tip = ref.current!
    function place() {
      const box = anchor.getBoundingClientRect()
      const gap = parseFloat(getComputedStyle(tip).getPropertyValue('--space-8'))
      tip.style.left =
        Math.max(
          gap,
          Math.min(innerWidth - tip.offsetWidth - gap, box.left + (box.width - tip.offsetWidth) / 2),
        ) + 'px'
      tip.style.top =
        (box.bottom + gap + tip.offsetHeight < innerHeight
          ? box.bottom + gap
          : box.top - tip.offsetHeight - gap) + 'px'
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor, label])
  return createPortal(
    <div ref={ref} className="ds-tooltip" role="tooltip">
      {label}
    </div>,
    document.body,
  )
}
