import { useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent as ReactKey } from 'react'
import { Button, Input } from '../packages/design-system/index.ts'
import { Search, X } from 'lucide-react'

export type Side = 'left' | 'right'
export const narrow = (side: Side) =>
  matchMedia(side === 'left' ? '(max-width: 900px)' : '(max-width: 650px)')
export function focusCanvas() {
  document.querySelector<HTMLElement>('.board')?.focus({ preventScroll: true })
}

export function focusPanel(side: Side) {
  const el = document.querySelector<HTMLElement>('.' + side)
  if (!el || !el.getClientRects().length) return focusCanvas()
  const target =
    side === 'left'
      ? (el.querySelector<HTMLElement>('.layers .selected [role=button]') ??
        el.querySelector<HTMLElement>('.pages .current [role=button]'))
      : el.querySelector<HTMLElement>('.tabs button.active')
  const next = target ?? el.querySelector('button')
  next?.focus()
}

export function Panel({
  side,
  collapsed,
  drawer,
  close,
  children,
}: {
  side: Side
  collapsed?: boolean
  drawer: Side | ''
  close: () => void
  children: ReactNode
}) {
  const active = drawer === side
  const label = side === 'left' ? '레이어' : '속성'
  return (
    <div
      className={active ? 'drawer ' + side + '-drawer' : collapsed ? 'panel-hidden' : 'panel-host'}
      inert={!!drawer && !active}
      role={active ? 'dialog' : undefined}
      aria-modal={active || undefined}
      aria-label={active ? label : undefined}
    >
      {active && (
        <div className="drawer-head">
          {label}
          <Button aria-label={label + ' 닫기'} onClick={close}>
            <X />
          </Button>
        </div>
      )}
      {children}
    </div>
  )
}

const focusables = 'button,input,textarea,select,a[href],[tabindex]'
export function cycleFocus(e: KeyboardEvent, root: HTMLElement) {
  const list = Array.from(root.querySelectorAll<HTMLElement>(focusables)).filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length,
  )
  const i = list.indexOf(document.activeElement as HTMLElement)
  const next = e.shiftKey || e.key === 'ArrowUp' ? -1 : 1
  if (e.key === 'Tab' && i >= 0 && list[i + next]) return
  e.preventDefault()
  const first = e.key === 'Home' || (i < 0 && next === 1)
  const last = e.key === 'End' || (i < 0 && next === -1)
  list[first ? 0 : last ? list.length - 1 : (i + next + list.length) % list.length]?.focus()
}

export function rowKeys(e: ReactKey<HTMLSpanElement>, activate: () => void) {
  const el = e.currentTarget
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    activate()
  } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
    e.preventDefault()
    const list = Array.from(
      el.closest('.layers,.pages')!.querySelectorAll<HTMLElement>('.row [role=button]'),
    )
    const i = list.indexOf(el)
    list[
      e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1)
    ]?.focus()
  }
}

export type Command = { name: string; key?: string; run: () => void; disabled?: boolean }
export function CommandSearch({
  commands,
  execute,
}: {
  commands: Command[]
  execute: (command: Command) => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = commands.filter((cmd) =>
    cmd.name.toLowerCase().replaceAll(' ', '').includes(query.trim().toLowerCase().replaceAll(' ', '')),
  )
  const results = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    results.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [query, index])
  return (
    <>
      <label className="command-field">
        <Search />
        <Input
          autoFocus
          aria-label="명령 검색"
          placeholder="명령 입력"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={list[index] ? 'option-' + index : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (!list.length) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex((index + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length)
            }
            if (e.key === 'Enter' && !e.repeat && list[index] && !list[index].disabled) {
              e.preventDefault()
              execute(list[index])
            }
          }}
        />
      </label>
      <div id="command-list" ref={results} role="listbox" aria-label="명령 목록">
        {!list.length && <p role="status">일치하는 명령이 없습니다.</p>}
        {list.map((cmd, i) => (
          <Button
            key={cmd.name}
            tabIndex={-1}
            id={'option-' + i}
            role="option"
            aria-selected={i === index}
            disabled={cmd.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execute(cmd)}
          >
            {cmd.name}
            {cmd.key && <kbd>{cmd.key}</kbd>}
          </Button>
        ))}
      </div>
    </>
  )
}
