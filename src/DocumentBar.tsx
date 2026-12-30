import { Button } from '../packages/design-system/index.ts'
import { House, Plus, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type Tab = { id: string; name: string }
const key = 'forma.openDocuments'
const scrollKey = key + '.scrollLeft'
function readTabs(): Tab[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || '[]')
    if (Array.isArray(data))
      return data.filter((t) => typeof t?.id === 'string' && typeof t.name === 'string')
  } catch {}
  return []
}
function saveTabs(tabs: Tab[]) {
  try {
    sessionStorage.setItem(key, JSON.stringify(tabs))
  } catch {}
}

export function replaceTab(previous: string, next: Tab) {
  if (previous === next.id) return
  const tabs = readTabs()
  if (!tabs.some((tab) => tab.id === previous)) return
  saveTabs(tabs.filter((tab) => tab.id !== next.id).map((tab) => (tab.id === previous ? next : tab)))
}

export function openingTab() {
  const params = new URLSearchParams(location.search)
  const copy = params.get('copy')
  const id = copy ? 'copy:' + copy : params.get('project') || 'workspace'
  const tab = readTabs().find((item) => item.id === id)
  return tab ?? { id, name: '' }
}

export function DocumentBar({
  id,
  name,
  disabled,
  navigate,
  home,
  create,
}: Tab & {
  navigate: (tab: Tab) => void
  disabled: boolean
  home?: () => void
  create?: () => void
}) {
  const opening = !home
  const [tabs, setTabs] = useState(() => {
    const list = readTabs()
    return opening || list.some((t) => t.id === id) ? list : [...list, { id, name }]
  })
  const active = useRef<HTMLButtonElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = strip.current!
    try {
      list.scrollLeft = Number(sessionStorage.getItem(scrollKey)) || 0
    } catch {}
    const remember = () => {
      try {
        sessionStorage.setItem(scrollKey, String(list.scrollLeft))
      } catch {}
    }
    window.addEventListener('pagehide', remember)
    return () => window.removeEventListener('pagehide', remember)
  }, [])
  useLayoutEffect(() => {
    if (!opening) {
      const current = tabs.find((t) => t.id === id)
      if (!current) setTabs([...tabs, { id, name }])
      else if (current.name !== name) setTabs(tabs.map((t) => (t.id === id ? { id, name } : t)))
      else saveTabs(tabs)
    }
    active.current?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tabs, id, name, opening])
  function close(index: number) {
    const next = tabs.filter((_, i) => i !== index)
    if (tabs[index].id !== id) return setTabs(next)
    saveTabs(next)
    if (next.length) {
      setTabs(next)
      navigate(next[Math.min(index, next.length - 1)])
    } else home?.()
  }
  return (
    <nav className="documents" aria-label="열린 문서" inert={disabled}>
      <Button title="홈" disabled={!home && !disabled} onClick={home}>
        <House size={16} />
      </Button>
      <div className="document-list" ref={strip}>
        {tabs.map((tab, i) => {
          const current = tab.id === id
          const title = current ? name : tab.name
          return (
            <div key={tab.id} className="document-tab" data-current={current}>
              <Button
                title={title}
                aria-current={current ? 'page' : undefined}
                ref={current ? active : null}
                onClick={() => {
                  if (!current) navigate(tab)
                }}
              >
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinejoin="round"
                >
                  <path
                    d="M4.5 1.5H10L13.5 5v7.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"
                    fill={current ? 'currentColor' : 'none'}
                  />
                  <path
                    d="M9.5 2v3.5H13M5.5 8.5h5m-5 2.75h3"
                    stroke={current ? 'var(--panel)' : 'currentColor'}
                    strokeLinecap="round"
                  />
                </svg>
                <span data-title={title}>
                  <em>{title}</em>
                </span>
              </Button>
              <Button aria-label={title + ' 탭 닫기'} onClick={() => close(i)}>
                <X size={14} />
              </Button>
            </div>
          )
        })}
      </div>
      <Button title="새 문서 만들기" disabled={!create && !disabled} onClick={create}>
        <Plus size={16} />
      </Button>
    </nav>
  )
}

const widthKey = 'forma.layersWidth'
export function PanelGrip() {
  const start = useRef<number | null>(null)
  const grip = useRef<HTMLDivElement>(null)
  function resize(width: number) {
    const app = grip.current?.closest<HTMLElement>('.app')
    const value = Math.max(200, Math.min(480, Math.round(width)))
    if (width) app?.style.setProperty('--user-layers', value + 'px')
    else app?.style.removeProperty('--user-layers')
    try {
      localStorage.setItem(widthKey, String(width ? value : 0))
    } catch {}
  }
  useEffect(() => {
    try {
      resize(Number(localStorage.getItem(widthKey)))
    } catch {}
  }, [])
  return (
    <div
      ref={grip}
      className="panel-grip"
      role="separator"
      aria-label="레이어 패널 너비"
      aria-orientation="vertical"
      tabIndex={0}
      onDoubleClick={() => resize(0)}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        start.current = e.currentTarget.getBoundingClientRect().left + 4 - e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (start.current !== null) resize(e.clientX + start.current)
      }}
      onLostPointerCapture={() => {
        start.current = null
      }}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
        e.stopPropagation()
        e.preventDefault()
        resize(e.currentTarget.getBoundingClientRect().left + 4 + (e.key === 'ArrowLeft' ? -16 : 16))
      }}
    />
  )
}

const splitKey = 'forma.pagePanelPercent'
export function PageDivider() {
  const grip = useRef<HTMLDivElement>(null)
  const offset = useRef<number | null>(null)
  function resize(height: number | null, save = true) {
    const handle = grip.current!
    const panel = handle.parentElement!
    const ratio = height === null ? 0 : Math.min(70, Math.max(10, (100 * height) / panel.clientHeight))
    if (ratio) panel.style.setProperty('--page-height', ratio + '%')
    else panel.style.removeProperty('--page-height')
    if (save) {
      try {
        localStorage.setItem(splitKey, String(ratio))
      } catch {}
    }
  }
  useEffect(() => {
    const panel = grip.current!.parentElement!
    try {
      const ratio = Number(localStorage.getItem(splitKey))
      if (ratio >= 10 && ratio <= 70) panel.style.setProperty('--page-height', ratio + '%')
    } catch {}
    const observer = new ResizeObserver(() => {
      const handle = grip.current
      if (handle && panel.clientHeight)
        handle.setAttribute(
          'aria-valuenow',
          String(Math.round((handle.previousElementSibling!.clientHeight * 100) / panel.clientHeight)),
        )
    })
    observer.observe(grip.current!.previousElementSibling!)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      className="page-divider"
      ref={grip}
      role="separator"
      aria-label="페이지와 레이어 높이 조절"
      aria-orientation="horizontal"
      tabIndex={0}
      onDoubleClick={() => resize(null)}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        offset.current =
          e.clientY - e.currentTarget.previousElementSibling!.getBoundingClientRect().bottom
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (offset.current === null) return
        resize(
          e.clientY - offset.current - e.currentTarget.parentElement!.getBoundingClientRect().top,
          false,
        )
      }}
      onLostPointerCapture={(e) => {
        offset.current = null
        const value = e.currentTarget.parentElement!.style.getPropertyValue('--page-height')
        if (value)
          try {
            localStorage.setItem(splitKey, String(parseFloat(value)))
          } catch {}
      }}
      onKeyDown={(e) => {
        if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        resize(e.currentTarget.previousElementSibling!.clientHeight + (e.key === 'ArrowDown' ? 16 : -16))
      }}
    />
  )
}
