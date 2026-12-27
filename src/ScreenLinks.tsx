import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, GitFork, Scan } from 'lucide-react'
import { Button } from '../packages/design-system/index.ts'
import { bounds, type Box, type Entry, type Layer, type Page } from './model.ts'
import { extentOf } from './transform.ts'
import type { View } from './navigation.ts'
import './screen-links.css'

type Screen = { layer: Layer; box: Box; code: string; title: string; next: string[] }

// Only an explicit transition guide opts a group in. Never guess from frame names.
function readScreens(page: Page) {
  const screens = new Map<string, Screen>()
  const seen = new Set<string>()
  for (const layer of page.children) {
    if (layer.hidden) continue
    const guide = layer.children?.find((l) => !l.hidden && l.name === '전환 안내')
    const text = (name: string) =>
      guide?.children?.find((l) => !l.hidden && l.type === 'text' && l.name === name)?.text?.trim() ?? ''
    if (!guide) continue
    const [code, ...words] = text('상태 이름').split(/\s+/)
    if (!code || !words.length) continue
    if (seen.has(code)) {
      screens.delete(code)
      continue
    }
    seen.add(code)
    const next = [
      ...new Set(
        text('이동할 상태')
          .replace(/^다음\s+/, '')
          .split(/\s+/),
      ),
    ]
    screens.set(code, { layer, box: extentOf(layer), code, title: words.join(' '), next })
  }
  return screens
}

type Props = {
  page: Page
  entries: Entry[]
  selection?: Entry
  select: (id: string) => void
  view: View
  setView: (v: View) => void
  rulers: boolean
  editing: boolean
}

export function ScreenLinks({
  page,
  entries,
  selection,
  select,
  view,
  setView,
  rulers,
  editing,
}: Props) {
  const screens = useMemo(() => readScreens(page), [page])
  const [active, setActive] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [hover, setHover] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [fit, setFit] = useState<'screen' | 'routes' | null>(null)
  const list = [...screens.values()]
  const last = useRef<string | undefined>(undefined)
  let owner = selection
  while (owner && owner.depth > 0) {
    const parent = owner.parent
    owner = entries.find((e) => e.layer === parent)
  }
  const current =
    list.find((s) => s.layer === owner?.layer) ??
    list.find((s) => s.layer.x === owner?.layer.x) ??
    list.find((s) => s.layer.id === last.current) ??
    list[0]
  useLayoutEffect(() => {
    last.current = current?.layer.id
  }, [current])
  const destinations =
    current?.next.flatMap((key) => {
      const target = screens.get(key)
      return target && target !== current ? [target] : []
    }) ?? []
  const previous = history.findLastIndex((id) => list.some((s) => s.layer.id === id && s !== current))
  const back = list.find((s) => s.layer.id === history[previous])
  // Measure after the labels wrap. Keep the destination clear of both toolbars.
  useLayoutEffect(() => {
    const el = root.current
    if (!fit || !el || !current) return
    const area = el.parentElement!
    const top = el.offsetTop + el.offsetHeight + 26
    const w = area.clientWidth,
      h = area.clientHeight - top - 94
    const boxes = [current, ...destinations].map((s) => s.box)
    if (
      destinations.some(
        (s) => Math.abs(s.box.x - current.box.x) > Math.max(s.box.w, current.box.w) * 1.5,
      )
    ) {
      boxes.push({ ...current.box, y: Math.min(...list.map((s) => s.box.y)) - 20, h: 0 })
    }
    const b = fit === 'routes' ? bounds(boxes) : current.box
    const z = Math.max(0.03, Math.min(2, (w - 88) / b.w, h / b.h))
    // At minimum zoom the entire graph can exceed a phone. Keep the source visible.
    const anchor = (
      space: number,
      origin: number,
      size: number,
      start: number,
      extent: number,
      pad: number,
    ) => {
      const centered = (space - size * z) / 2 - origin * z
      const upper = space - pad - (start + extent) * z
      const lower = pad - start * z
      return lower > upper
        ? (space - extent * z) / 2 - start * z
        : Math.min(upper, Math.max(lower, centered))
    }
    const a = current.box
    setView({ z, x: anchor(w, b.x, b.w, a.x, a.w, 30), y: top + anchor(h, b.y, b.h, a.y, a.h, 0) })
    setFit(null)
    toggle.current?.focus({ preventScroll: true })
  }, [fit, current, destinations, setView])

  if (!current || editing) return null
  function jump(target: Screen, goingBack = false) {
    setHover('')
    setHistory((h) => (goingBack ? h.slice(0, previous) : [...h.slice(-49), current.layer.id]))
    select(target.layer.id)
    setFit('screen')
  }
  function point(box: Box, right: boolean) {
    return {
      x: view.x + view.z * (box.x + (right ? box.w : 0)),
      y: view.y + view.z * (box.y + Math.min(92, box.h / 2)),
    }
  }
  const routes = destinations.map((target, i) => {
    const a = current.box,
      b = target.box
    const sameColumn = a.x === b.x
    const right = b.x > a.x
    const start = point(a, right)
    const end = point(b, !right && !sameColumn)
    const direction = right || sameColumn ? -1 : 1
    const gap = Math.max(13, view.z * (64 + (108 * (i + 1)) / (destinations.length + 1)))
    const mid = end.x + direction * gap
    // Cross distant columns in the space just above the first row of screens.
    const distant = !sameColumn && Math.abs(a.x - b.x) > Math.max(a.w, b.w) * 1.5
    const above = view.y + view.z * (Math.min(...list.map((s) => s.box.y)) - 20)
    const detour = distant ? ' H' + (start.x - direction * gap) + ' V' + above : ''
    const path = 'M' + start.x + ' ' + start.y + detour + ' H' + mid + ' V' + end.y + ' H' + end.x
    const events = {
      onClick: () => jump(target),
      onPointerEnter: () => setHover(target.code),
      onPointerLeave: () => setHover(''),
    }
    return { target, events, path, end, direction }
  })
  return (
    <>
      {active && (
        <svg className="screen-wires" aria-hidden="true">
          {routes.map(({ target, path, events }) => (
            <g key={target.code} className={hover === target.code ? 'hot' : ''} {...events}>
              <path className="wire" d={path} />
              <path className="hit" d={path}>
                <title>{target.title} 이동</title>
              </path>
            </g>
          ))}
          {/* Endpoints must win hit testing over all crossing wires, even at minimum zoom. */}
          {routes.map(({ target, end, direction, events }) => (
            <g key={target.code} {...events}>
              <title>{target.title} 이동</title>
              {hover === target.code && (
                <rect
                  className="wire"
                  x={view.x + target.box.x * view.z}
                  y={view.y + target.box.y * view.z}
                  width={target.box.w * view.z}
                  height={target.box.h * view.z}
                />
              )}
              <circle className="endpoint" cx={end.x + direction * 5} cy={end.y} r={11} />
              <path
                className="tip"
                d={'M' + end.x + ' ' + end.y + ' l' + direction * 11 + ' -6 v12 Z'}
              />
            </g>
          ))}
        </svg>
      )}
      <div
        ref={root}
        className={'screen-links' + (rulers ? ' ruled' : '')}
        data-linked-selection={
          active && selection?.layer === current.layer && !editing ? 'true' : undefined
        }
        role="group"
        aria-label="화면 연결 탐색"
      >
        <div className="floating screen-actions">
          <Button
            ref={toggle}
            aria-label="화면 연결"
            aria-pressed={active}
            onClick={() => {
              if (!active) {
                select(current.layer.id)
                setFit('routes')
              }
              setActive(!active)
              setHover('')
            }}
          >
            <GitFork />
            화면 연결
          </Button>
          {active && (
            <>
              <Button
                aria-label="이전 화면"
                title="이전 화면"
                disabled={!back}
                onClick={() => back && jump(back, true)}
              >
                <ArrowLeft />
              </Button>
              <Button
                aria-label="연결 전체 보기"
                title="연결 전체 보기"
                onClick={() => setFit('routes')}
              >
                <Scan />
              </Button>
              <Button
                className="screen-current"
                aria-live="polite"
                title="현재 화면 맞춤"
                onClick={() => setFit('screen')}
              >
                {current.code} {current.title}
              </Button>
            </>
          )}
        </div>
        {active && destinations.length > 0 && (
          <div className="screen-jumps" key={current.layer.id}>
            {destinations.map((target) => (
              <Button
                key={target.code}
                aria-label={target.code + ' ' + target.title + ' 이동'}
                onFocus={() => setHover(target.code)}
                onBlur={() => setHover('')}
                onPointerEnter={() => setHover(target.code)}
                onPointerLeave={() => setHover('')}
                className={hover === target.code ? 'chosen' : ''}
                onClick={() => jump(target)}
              >
                <ArrowRight />
                {target.title}
              </Button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
