import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CircleQuestionMark } from 'lucide-react'
import { Button } from '../packages/design-system/index.ts'

export function HelpRow({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  const id = useId()
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const note = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!anchor || !note.current) return
    const panel = note.current
    const button = anchor
    const gap = parseFloat(getComputedStyle(panel).getPropertyValue('--space-12')) || 12
    function place() {
      const rect = button.getBoundingClientRect()
      const width = panel.offsetWidth
      const left = rect.right + gap
      const side = left + width <= innerWidth - gap
      const above = rect.top - gap
      const below = innerHeight - rect.bottom - gap
      const up = above > below
      panel.style.setProperty(
        '--help-height',
        Math.max(0, (side ? innerHeight - gap : Math.max(above, below)) - gap - 2) + 'px',
      )
      const height = panel.offsetHeight
      const x = side ? left : rect.left + (rect.width - width) / 2
      const y = side ? rect.top - gap : up ? above - height : rect.bottom + gap
      const panelX = Math.max(gap, Math.min(x, innerWidth - width - gap))
      const panelY = Math.max(gap, Math.min(y, innerHeight - height - gap))
      panel.style.left = panelX + 'px'
      panel.style.top = panelY + 'px'
      panel.dataset.side = side ? 'right' : up ? 'above' : 'below'
      const offset = side ? rect.top + rect.height / 2 - panelY : rect.left + rect.width / 2 - panelX
      panel.style.setProperty('--tip', offset + 'px')
    }
    function outside(event: Event) {
      const target = event.target as Node
      if (!button.contains(target) && !panel.contains(target)) setAnchor(null)
    }
    function key(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setAnchor(null)
      button.focus({ preventScroll: true })
    }
    place()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', outside, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor])

  return (
    <div className="help-row">
      <strong>{title}</strong>
      <Button
        aria-label={title + ' 도움말'}
        aria-expanded={!!anchor}
        aria-describedby={anchor ? id : undefined}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        <CircleQuestionMark size={16} />
      </Button>
      {action}
      {anchor && (
        <div ref={note} id={id} className="help-note" role="tooltip">
          <div className="help-content">{children}</div>
        </div>
      )}
    </div>
  )
}
