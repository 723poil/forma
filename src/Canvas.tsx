import type { Images } from './sharedImages.ts'
import { canPreview, Overview, overviewCache, overviewHit } from './Overview.tsx'
import { ScreenLinks } from './ScreenLinks.tsx'
import { PathEditor } from './PathEditor.tsx'
import { delta, contains, point, local, place, oriented, extentOf } from './transform.ts'
import { targets, measure, snapMove, type Guide, type Targets } from './guides.ts'
import { GuideOverlay, Rulers } from './GuideOverlay.tsx'
import { Button, Menu, Toolbar } from '../packages/design-system/index.ts'
import { inside } from './selection.ts'
import type { Operation } from './ops.ts'
import { active, constrainSize } from './layout.ts'
import {
  memo,
  startTransition,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  useEffect,
  type PointerEvent as ReactPointer,
} from 'react'
import { Minus, Plus, Scan, Keyboard, Ruler, Check } from 'lucide-react'
import {
  absolute,
  bounds,
  make,
  names,
  type Layer,
  type Page,
  type Box,
  type Kind,
  type Entry,
} from './model.ts'
import { canvasIndex, renderWindow } from './canvasWindow.ts'
import { useCanvasView, type Viewport } from './useViewport.ts'
import { draw, imageDefs } from './render.ts'
import type { View } from './navigation.ts'
export type Tool = Exclude<Kind, 'image' | 'group'> | 'select' | 'hand'
export const zoom = (v: View, z: number, x: number, y: number) => {
  z = Math.min(6, Math.max(0.03, z))
  return { x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z, z }
}
const zoomSteps = [
  0.03,
  0.05,
  0.1,
  0.15,
  0.2,
  0.25,
  1 / 3,
  0.4,
  0.5,
  2 / 3,
  0.8,
  1,
  1.25,
  1.5,
  2,
  2.5,
  3,
  4,
  5,
  6,
]
const handles = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']
type Drag = {
  sx: number
  sy: number
  v: View
  tool: Tool
  entry?: Entry
  handle: string
  draw?: Layer
  parent?: Entry
  region?: Layer | Page
  ids?: string[]
  previous?: string[]
  targets?: Targets
  point?: { clientX: number; clientY: number; shiftKey: boolean; target: EventTarget }
}
type Props = {
  images?: Images
  pageIndex: Map<string, Entry>
  pagesToWarm: Page[]
  revision: string
  pageEntries: (page: Page) => Entry[]
  inline: boolean
  all: Entry[]
  nodeId: string
  editPath: (id: string) => void
  stopPath: () => void
  commitPath: (op: Operation) => boolean
  page: Page
  sel?: Entry
  others: Entry[]
  selectMany: (ids: string[]) => void
  select: (s: string, shift?: boolean) => void
  viewport: Viewport
  tool: Tool
  hand: boolean
  fit: () => void
  edit: (op: Operation) => void
  preview: (op?: Operation) => void
  insert: (layer: Layer, parent?: string) => void
  designMode: React.ReactNode
  guideMenu: boolean
  toggleMenu: () => void
  rulers: boolean
  toggleRulers: () => void
  help: () => void
  editText: (id: string) => void
}
// Each group retains its SVG nodes when the roots it owns are unchanged.
const LayerGroup = memo(
  function LayerGroup({ layers }: { layers: Layer[] }) {
    return <g dangerouslySetInnerHTML={{ __html: layers.map((l) => draw(l, true)).join('') }} />
  },
  (prev, next) =>
    prev.layers.length === next.layers.length && prev.layers.every((l, i) => l === next.layers[i]),
)

export function Canvas({
  images,
  pageIndex: byId,
  pagesToWarm,
  revision,
  pageEntries,
  inline,
  all,
  nodeId,
  editPath,
  stopPath,
  commitPath,
  page,
  sel,
  select,
  selectMany,
  others,
  viewport,
  tool,
  hand,
  fit,
  edit,
  preview,
  insert,
  help,
  designMode,
  guideMenu,
  toggleMenu,
  rulers,
  toggleRulers,
  editText,
}: Props) {
  const v = useCanvasView(viewport)
  const { setView } = viewport
  const board = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = sheet.current!
    // Reuse the SVG raster during navigation, then repaint at the final scale.
    el.style.willChange = 'transform'
    const timer = window.setTimeout(() => {
      el.style.willChange = ''
    }, 160)
    return () => clearTimeout(timer)
  }, [v])
  const drag = useRef<Drag | null>(null)
  const guideButton = useRef<HTMLButtonElement>(null)
  const [snapping, setSnapping] = useState(true)
  const [grid, setGrid] = useState(false)
  const [pages, setPages] = useState(new Map<string, Guide[]>())
  const guides = pages.get(page.id) ?? []
  function changeGuides(items: Guide[]) {
    setPages((prev) => new Map(prev).set(page.id, items))
  }
  const [feedback, showFeedback] = useState<ReturnType<typeof snapMove>>()
  const [alt, setAlt] = useState(false)
  const [hover, setHover] = useState('')
  const [region, setRegion] = useState<{ box: Box; ids: string[] }>()
  const [draft, setDraft] = useState<Layer>()
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = board.current!
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const [windows] = useState(() => new WeakMap<Page, Box>())
  const areaToDraw = renderWindow(v, size.w, size.h, windows.get(page))
  useLayoutEffect(() => {
    if (size.w && size.h) windows.set(page, areaToDraw)
  }, [page, areaToDraw, size, windows])
  const [renderOverview] = useState(overviewCache)
  useEffect(() => renderOverview.dispose, [renderOverview])
  useEffect(() => renderOverview.persist(page), [renderOverview, page, revision])
  useEffect(() => {
    if (!pagesToWarm.includes(page)) return
    return renderOverview.warm(pagesToWarm, page, size.w, size.h, pageEntries)
  }, [pagesToWarm, page, size, pageEntries, renderOverview])
  const supported = useMemo(() => all.length >= 1000 && canPreview(all), [all])
  const previewable = supported && !inline && !nodeId && size.w > 0 && size.h > 0
  const small = previewable && v.z <= 0.18
  // Retain the transformed tiles through a zoom gesture. React can yield between
  // LayerGroups while preparing the detailed tree, then swap both in one commit.
  const [held, hold] = useState<Page | null>(null)
  useLayoutEffect(() => {
    if (small) hold(page)
    else if (!previewable || held !== page) hold(null)
    else if (held) {
      const timer = window.setTimeout(() => startTransition(() => hold(null)), 90)
      return () => clearTimeout(timer)
    }
  }, [small, previewable, page, held, v])
  const overview = small || (previewable && held === page)
  const [visible] = useState(canvasIndex)
  const large = all.length >= 500
  const defs = useMemo(() => imageDefs(page.children, images), [page, images])
  const svg = useMemo(() => {
    if (overview || !size.w || !size.h) return null
    const layers = large ? visible(page.children, areaToDraw) : page.children
    const groups = []
    for (let i = 0; i < layers.length;) {
      const start = i++
      // Keep large containers separate so a neighbour entering the viewport
      // doesn't replace the SVG and hit targets of an unchanged frame.
      if (!layers[start].children) {
        while (i < layers.length && i - start < 32 && !layers[i].children) i++
      }
      groups.push(<LayerGroup key={layers[start].id} layers={layers.slice(start, i)} />)
    }
    return groups
  }, [page, areaToDraw, large, visible, size, overview])
  const find = (id?: string) => (id ? byId.get(id) : undefined)
  const captions = useMemo(
    () =>
      page.children.filter((l) => l.type === 'frame' && !l.hidden).map((l) => ({ l, box: extentOf(l) })),
    [page],
  )
  const selected = sel ? [sel, ...others] : []
  const pathEntry =
    nodeId &&
    sel?.layer.id === nodeId &&
    sel.layer.type === 'path' &&
    !sel.locked &&
    !sel.hidden &&
    !others.length
      ? sel
      : undefined
  const pathMode = tool === 'path' || !!pathEntry
  const mode = hand ? 'hand' : tool
  const { x, y, z } = v
  const area = (box: Box) => ({
    left: x + z * box.x,
    top: y + z * box.y,
    width: z * box.w,
    height: z * box.h,
  })
  function outline(e: Entry) {
    const { a, b, c, d, x, y } = e.world
    return {
      ...area({ ...e.layer, x, y }),
      transformOrigin: '0 0',
      transform: oriented(e.world) ? `matrix(${a},${b},${c},${d},0,0)` : undefined,
    }
  }
  function sizeLabel(entry: Entry) {
    const m = entry.world
    if (others.length || !oriented(m)) return
    const box = absolute(entry)
    const center = delta(m, (box.x + box.w / 2 - m.x) * z, (box.y + box.h - m.y) * z + 20)
    return {
      left: center.x,
      top: center.y,
      transform: `translate(-50%,-50%) matrix(${m.a},${m.c},${m.b},${m.d},0,0)`,
    }
  }
  function cursor(handle: string, m: Entry['world']) {
    if (!oriented(m)) return
    const x = Number(handle.includes('e')) - Number(handle.includes('w'))
    const y = Number(handle.includes('s')) - Number(handle.includes('n'))
    const angle = Math.atan2(m.b * x + m.d * y, m.a * x + m.c * y)
    return ['ew', 'nwse', 'ns', 'nesw'][(Math.round((angle * 4) / Math.PI) + 4) % 4] + '-resize'
  }
  function hit(e: { target: EventTarget; clientX: number; clientY: number }) {
    const target = e.target as Element
    const id = target.closest('[data-layer]')?.getAttribute('data-layer')
    if (id || !overview || !target.closest('.overview')) return id ?? ''
    const box = board.current!.getBoundingClientRect()
    return overviewHit(page.children, (e.clientX - box.left - x) / z, (e.clientY - box.top - y) / z)
  }
  function down(e: ReactPointer<HTMLDivElement>) {
    if (drag.current || e.button === 2 || (e.target as HTMLElement).closest('button,.rulers')) return
    const canvas = board.current!
    const b = canvas.getBoundingClientRect()
    const sx = e.clientX - b.left,
      sy = e.clientY - b.top
    const handle = (e.target as Element).getAttribute('data-handle') || ''
    const d: Drag = { sx, sy, v, tool: e.button === 1 ? 'hand' : mode, handle }
    if (d.tool === 'select') {
      const target = handle ? sel : find(hit(e))
      let entry = target
      // Drag a selected container from any of its descendants.
      if (!handle && !e.shiftKey && target && (others.length || sel?.layer.type === 'group')) {
        let ancestor: Entry | undefined = target
        while (ancestor) {
          const match = selected.find((q) => q.layer === ancestor?.layer)
          if (match) {
            entry = match
            break
          }
          ancestor = find(ancestor.parent.id)
        }
      }
      if (entry && !entry.locked) {
        if (!handle && e.shiftKey) {
          select(entry.layer.id, true)
          return
        }
        if (others.length && selected.includes(entry)) {
          d.entry = entry
          d.ids = selected.map((q) => q.layer.id)
        } else if (
          !handle &&
          entry.layer.type === 'frame' &&
          entry.layer.children?.length &&
          !active(entry.parent) &&
          !(e.target as Element).closest('.caption') &&
          !e.altKey
        ) {
          d.region = entry.layer
        } else {
          d.entry = entry
          d.previous = selected.map((e) => e.layer.id)
          select(entry.layer.id)
        }
      } else d.region = page
    } else if (d.tool === 'path') return
    else if (d.tool !== 'hand') {
      const ax = Math.round((sx - x) / z),
        ay = Math.round((sy - y) / z)
      d.parent = all.findLast(
        (a) =>
          ((a.layer.type === 'frame' && d.tool !== 'frame') || active(a.layer)) &&
          !a.locked &&
          !a.hidden &&
          contains(a, ax, ay),
      )
      const count = all.filter((a) => a.layer.type === d.tool).length + 1
      d.draw = make(d.tool, { x: ax, y: ay, name: names[d.tool] + ' ' + count })
    }
    if (d.entry && !d.handle && (!active(d.entry.parent) || d.entry.layer.absolute)) {
      const moving = d.ids ? selected : [d.entry]
      if (!active(d.entry.parent) || moving.every((e) => e.layer.absolute))
        d.targets = targets(all, moving)
    }
    drag.current = d
    canvas.setPointerCapture(e.pointerId)
  }
  function move(
    e: Pick<ReactPointer, 'clientX' | 'clientY' | 'target' | 'shiftKey' | 'altKey'>,
    end = false,
  ) {
    const d = drag.current
    if (!d) {
      if (!end) {
        let key = hit(e)
        if (sel && (key === sel.parent.id || !key)) {
          // Locked SVG nodes pass input through. They can still be measured as siblings.
          const rect = board.current!.getBoundingClientRect()
          const px = (e.clientX - rect.left - x) / z,
            py = (e.clientY - rect.top - y) / z
          const locked = all.findLast(
            (q) => q.parent === sel.parent && q.locked && !q.hidden && contains(q, px, py),
          )
          if (locked) key = locked.layer.id
        }
        setHover(key)
      }
      return
    }
    const b = board.current!.getBoundingClientRect()
    const dx = e.clientX - b.left - d.sx,
      dy = e.clientY - b.top - d.sy
    let a = Math.round(dx / z),
      c = Math.round(dy / z)
    if (d.tool === 'hand') {
      setView({ ...d.v, x: d.v.x + dx, y: d.v.y + dy })
    } else if (d.region) {
      const box = {
        x: (d.sx + Math.min(0, dx) - d.v.x) / d.v.z,
        y: (d.sy + Math.min(0, dy) - d.v.y) / d.v.z,
        w: Math.abs(dx) / d.v.z,
        h: Math.abs(dy) / d.v.z,
      }
      const moved = Math.hypot(dx, dy) > 3
      if (end) {
        if (moved) selectMany(inside(all, d.region, box))
        else select(d.region === page ? '' : d.region.id)
        setRegion(undefined)
      } else setRegion(moved ? { box, ids: inside(all, d.region, box) } : undefined)
    } else if (d.draw) {
      const l = { ...d.draw }
      if (Math.hypot(dx, dy) > 4) {
        l.w = Math.max(1, Math.abs(a))
        l.h = l.type === 'line' ? 1 : e.shiftKey ? l.w : Math.max(1, Math.abs(c))
        if (a < 0) l.x -= l.w
        if (c < 0 && l.type !== 'line') l.y -= l.h
      }
      if (end) {
        if (d.parent) {
          if (oriented(d.parent.world)) place(l, local(l), d.parent.world)
          else {
            l.x -= d.parent.x
            l.y -= d.parent.y
          }
        }
        insert(l, d.parent?.layer.id)
        setDraft(undefined)
      } else setDraft(l)
    } else if (d.entry) {
      const s = d.entry.layer,
        h = d.handle
      let operation: Operation
      if (h) {
        const offset = delta(d.entry.world, dx / z, dy / z)
        a = Math.round(offset.x)
        c = Math.round(offset.y)
        const l = { ...s }
        l.w = Math.max(1, s.w + (h.includes('w') ? -a : h.includes('e') ? a : 0))
        l.h = Math.max(1, s.h + (h.includes('n') ? -c : h.includes('s') ? c : 0))
        if (e.shiftKey) l.h = Math.max(1, Math.round((l.w * s.h) / s.w))
        constrainSize(l)
        if (l.widthMode && l.w !== s.w) l.widthMode = 'fixed'
        if (l.heightMode && l.h !== s.h) l.heightMode = 'fixed'
        // Keep the opposite edge stationary even when the pivot moves with size.
        const anchor = point(local(s), h.includes('w') ? s.w - l.w : 0, h.includes('n') ? s.h - l.h : 0)
        const next = local(l)
        l.x += anchor.x - next.x
        l.y += anchor.y - next.y
        const { x, y, w, h: height, widthMode, heightMode } = l
        operation = { op: 'set', id: s.id, props: { x, y, w, h: height, widthMode, heightMode } }
      } else {
        if (d.targets) {
          d.point = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, target: e.target }
          const result = snapMove(
            d.targets,
            dx / z,
            dy / z,
            z,
            rulers ? guides : [],
            grid,
            snapping && !e.altKey,
          )
          a = result.dx
          c = result.dy
          if (!end) showFeedback(result)
        }
        const movement = delta(d.entry.container, a, c)
        a = movement.x
        c = movement.y
        operation = { op: 'move', ...(d.ids ? { ids: d.ids } : { id: s.id }), dx: a, dy: c }
      }
      if (!a && !c) preview()
      else if (end) edit(operation)
      else preview(operation)
    }
    if (end) {
      drag.current = null
      showFeedback(undefined)
      setHover('')
    }
  }
  useEffect(() => {
    const el = board.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      if (drag.current || el.querySelector('.rulers[data-moving]')) return
      const { deltaX, deltaY } = e
      if (e.ctrlKey || e.metaKey) {
        const b = el.getBoundingClientRect()
        const px = e.clientX - b.left
        const py = e.clientY - b.top
        setView((prev) => zoom(prev, prev.z * Math.exp(-deltaY * 0.012), px, py))
      } else setView((prev) => ({ ...prev, x: prev.x - deltaX, y: prev.y - deltaY }))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [setView])
  function cancel() {
    if (!drag.current) return
    if (drag.current.previous) selectMany(drag.current.previous)
    drag.current = null
    showFeedback(undefined)
    setRegion(undefined)
    setDraft(undefined)
    setHover('')
    preview()
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (!e.isComposing && e.keyCode !== 229 && e.key === 'Escape' && drag.current) {
        e.stopPropagation()
        cancel()
      }
    }
    function modifier(e: KeyboardEvent) {
      if (
        e.key !== 'Alt' ||
        e.repeat ||
        e.isComposing ||
        (e.type === 'keydown' && board.current?.closest('[inert]'))
      )
        return
      const held = e.type === 'keydown'
      setAlt(held)
      if (drag.current?.point) move({ ...drag.current.point, altKey: held })
    }
    function blur() {
      setAlt(false)
      cancel()
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('keydown', modifier)
    window.addEventListener('keyup', modifier)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('keydown', modifier)
      window.removeEventListener('keyup', modifier)
      window.removeEventListener('blur', blur)
    }
  })
  const regionIds = region && new Set(region.ids)
  const outlined = regionIds
    ? all.filter((e) => regionIds.has(e.layer.id))
    : others.length
      ? selected
      : []
  const hovered = find(hover)
  function hoverGaps() {
    if (!alt || !sel || sel.hidden || !hovered || hovered.hidden || mode !== 'select' || drag.current)
      return []
    const box = bounds(selected.map(absolute))
    let ref: Entry | undefined = hovered
    while (ref && ref.parent !== sel.parent && ref.layer !== sel.parent) ref = find(ref.parent.id)
    if (!ref) return []
    if (selected.some((item) => item.layer === ref?.layer)) ref = find(sel.parent.id)
    return ref ? measure(box, absolute(ref), ref.layer === sel.parent) : []
  }
  const gaps = feedback?.gaps ?? hoverGaps()
  const zoomTo = (scale: number) =>
    setView(zoom(v, scale, board.current!.clientWidth / 2, board.current!.clientHeight / 2))
  return (
    <>
      <div
        className={'board ' + mode}
        role="region"
        aria-label="캔버스"
        tabIndex={0}
        ref={board}
        style={{ backgroundPosition: x + 'px ' + y + 'px' }}
        onPointerDown={down}
        onPointerMove={(e) => move(e)}
        onPointerUp={(e) => move(e, true)}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onPointerLeave={() => setHover('')}
        onDoubleClick={(e) => {
          const element = document.elementFromPoint(e.clientX, e.clientY)
          const target = find(
            hit({ target: element ?? e.target, clientX: e.clientX, clientY: e.clientY }) || hit(e),
          )
          if (mode === 'select' && target?.layer.type === 'path' && !target.locked)
            editPath(target.layer.id)
          if (target?.layer.type === 'text' && !target.locked) editText(target.layer.id)
        }}
      >
        <div ref={sheet} className="sheet" style={{ transform: `translate(${x}px,${y}px) scale(${z})` }}>
          {overview ? (
            <Overview page={page} area={areaToDraw} view={v} render={renderOverview} />
          ) : (
            <svg width="1" height="1" overflow="visible">
              {defs.length > 0 && (
                <defs>
                  {defs.map(({ id, aspect, src }) => (
                    <image
                      key={id}
                      id={id}
                      width="100%"
                      height="100%"
                      preserveAspectRatio={aspect}
                      href={src}
                    />
                  ))}
                </defs>
              )}
              {svg}
            </svg>
          )}
          {draft && (
            <svg
              className="draft"
              width="1"
              height="1"
              overflow="visible"
              dangerouslySetInnerHTML={{ __html: draw(draft) }}
            />
          )}
        </div>
        {captions
          .filter(
            ({ l, box }) =>
              !large ||
              (y + z * box.y >= -32 &&
                y + z * box.y <= size.h + 32 &&
                x + z * box.x <= size.w + 32 &&
                x + z * box.x >= -32 * (l.name.length + 1)),
          )
          .map(({ l, box }) => (
            <span
              data-layer={l.id}
              key={l.id}
              className={'caption ' + (sel?.layer.id === l.id ? 'emphasis' : '')}
              style={{ left: x + z * box.x, top: y + z * box.y - 24 }}
            >
              {l.name}
            </span>
          ))}
        {!pathMode &&
          hovered &&
          mode === 'select' &&
          !drag.current &&
          hovered !== sel &&
          !hovered.locked && <div className="hover" style={outline(hovered)} />}
        <GuideOverlay view={v} marks={feedback?.marks ?? []} gaps={gaps} grid={grid} />
        {region && <div className="marquee" style={area(region.box)} />}
        {outlined.map((o) => (
          <div className="multi-outline" key={o.layer.id} style={outline(o)} />
        ))}
        {!pathMode && !region && sel && !sel.hidden && (
          <div
            className="selection"
            style={others.length ? area(bounds(selected.map(absolute))) : outline(sel)}
          >
            {!others.length &&
              !sel.locked &&
              mode === 'select' &&
              handles.map((h) => (
                <i
                  className={'handle ' + h}
                  data-handle={h}
                  style={{ cursor: cursor(h, sel.world) }}
                  key={h}
                />
              ))}
            {!gaps.length && (
              <span style={sizeLabel(sel)}>
                {others.length ? others.length + 1 + '개 선택' : sel.layer.w + ' × ' + sel.layer.h}
              </span>
            )}
          </div>
        )}
        {pathMode && (
          <PathEditor
            key={page.id + ':' + (pathEntry?.layer.id ?? '')}
            entry={pathEntry}
            all={all}
            view={v}
            hand={hand}
            exit={stopPath}
            commit={commitPath}
            preview={preview}
          />
        )}
        {rulers && <Rulers key={page.id} view={v} guides={guides} change={changeGuides} />}
      </div>
      <ScreenLinks
        key={page.id}
        page={page}
        entries={all}
        selection={sel}
        select={select}
        view={v}
        setView={setView}
        rulers={rulers}
        editing={mode !== 'select' || pathMode}
      />
      <div className={'view-tools' + (rulers ? ' with-rulers' : '')}>
        {designMode}
        <Toolbar label="배율" className="zoom floating">
          <Button title="축소" onClick={() => zoomTo(zoomSteps.findLast((s) => s < z - 0.001) ?? 0.03)}>
            <Minus />
          </Button>
          <Button title="100%로 보기" onClick={() => zoomTo(1)}>
            {Math.round(z * 100)}%
          </Button>
          <Button title="확대" onClick={() => zoomTo(zoomSteps.find((s) => s > z + 0.001) ?? 6)}>
            <Plus />
          </Button>
          <b />
          <Button title="화면에 맞추기 (Shift + 1)" onClick={fit}>
            <Scan />
          </Button>
          <Button
            ref={guideButton}
            className="trigger"
            title="스냅과 가이드"
            aria-expanded={guideMenu}
            onClick={toggleMenu}
          >
            <Ruler />
          </Button>
          {guideMenu && (
            <Menu anchor={guideButton.current}>
              <Button aria-pressed={snapping} onClick={() => setSnapping(!snapping)}>
                스냅{snapping && <Check />}
              </Button>
              <Button aria-pressed={grid} onClick={() => setGrid(!grid)}>
                격자 16px{grid && <Check />}
              </Button>
              <Button aria-pressed={rulers} onClick={toggleRulers}>
                눈금자와 가이드{rulers && <Check />}
              </Button>
              <Button disabled={!guides.length} onClick={() => changeGuides([])}>
                가이드 모두 지우기
              </Button>
            </Menu>
          )}
        </Toolbar>
      </div>
      <Button title="키보드 단축키" className="help floating" onClick={help}>
        <Keyboard />
      </Button>
    </>
  )
}
