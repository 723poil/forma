import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button, IconButton } from './controls.tsx'

export function Dialog({
  title,
  back,
  actions,
  label,
  className,
  close,
  busy,
  children,
}: {
  back?: ReactNode
  actions?: ReactNode
  title: string
  label?: string
  className: string
  close?: () => void
  busy?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current!
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
  }, [])
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (!busy && e.target === e.currentTarget) close?.()
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label || title}
        className={'dialog ' + className}
      >
        <h2>
          {back}
          {title}
          {actions}
          {close && (
            <IconButton label="닫기" disabled={busy} onClick={close}>
              <X />
            </IconButton>
          )}
        </h2>
        {children}
      </div>
    </div>
  )
}

export function Sidebar(props: ComponentProps<'aside'>) {
  return <aside data-ui="sidebar" {...props} />
}
export function Toolbar({ label, ...props }: ComponentProps<'div'> & { label: string }) {
  return <div role="group" aria-label={label} data-ui="toolbar" {...props} />
}
export function Notice({ warning, children }: { warning?: boolean; children: ReactNode }) {
  return (
    <div role={warning ? 'alert' : 'status'} className={warning ? 'warning' : 'toast'}>
      {children}
    </div>
  )
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="ds-badge">{children}</span>
}
export function SegmentedControl({
  label,
  children,
  className = 'ds-segments',
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={className}>
      {children}
    </div>
  )
}
export function Tabs({
  items,
  selected,
  onSelect,
  label,
}: {
  items: string[]
  selected: number
  onSelect: (index: number) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="tabs">
      {items.map((text, i) => (
        <Button
          key={text}
          className={i === selected ? 'active' : ''}
          aria-pressed={i === selected}
          onClick={() => onSelect(i)}
        >
          {text}
        </Button>
      ))}
    </div>
  )
}
export function ListRow({ className = '', ...props }: ComponentProps<'div'>) {
  return <div className={'row ' + className} {...props} />
}
