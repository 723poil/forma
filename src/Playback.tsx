import { extentOf, forExport } from './transform.ts'
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { entries, type Layer, type Doc, type Entry, type Box } from './model.ts'
import { inheritedVariant } from './library.ts'
import { draw } from './render.ts'
import { rules, simulate, type PlaybackEvent } from './transitions.ts'
import { Button } from '../packages/design-system/index.ts'

function Hotspot({ doc, entry, set }: { doc: Doc; entry: Entry; set: Dispatch<SetStateAction<Doc>> }) {
  const { layer: l, world: m, parent } = entry
  const def = doc.library!.components[l.component!]
  const variant = l.variant ?? inheritedVariant(doc, l) ?? 'default'
  const applicable = rules(doc, { ...l, variant }, 'type' in parent ? parent : undefined)
  const timer = applicable.find((rule) => rule.on === 'delay')
  const key = l.id
  function fire(...events: PlaybackEvent['on'][]) {
    if (events.some((on) => applicable.some((rule) => rule.on === on)))
      set((current) =>
        simulate(
          current,
          events.map((on) => ({ id: key, on })),
        ),
      )
  }
  useEffect(() => {
    if (!timer) return
    const id = setTimeout(
      () => set((current) => simulate(current, [{ id: key, on: 'delay', ms: timer.ms }])),
      timer.ms,
    )
    return () => clearTimeout(id)
  }, [key, timer?.from, timer?.ms, set])
  return (
    <rect
      role="button"
      tabIndex={0}
      aria-label={l.name + ' 전환'}
      data-instance={key}
      data-state={variant}
      transform={`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.x} ${m.y})`}
      width={l.w}
      height={l.h}
      fill="transparent"
      className="preview-hit"
      onPointerEnter={() => fire('enter')}
      onPointerLeave={() => fire('leave')}
      onPointerDown={(e) => {
        if (e.button === 0) fire('press')
      }}
      onPointerUp={() => fire('release')}
      onPointerCancel={() => fire('leave')}
      onClick={() => fire('click')}
      onKeyDown={(e) => {
        if (['Enter', ' '].includes(e.key)) {
          e.preventDefault()
          if (!e.repeat) fire('press')
        }
      }}
      onKeyUp={(e) => {
        if (['Enter', ' '].includes(e.key)) {
          e.preventDefault()
          fire('release', 'click')
        }
      }}
    >
      <title>{def.name}</title>
    </rect>
  )
}

type Follow = (layer: Layer) => void
function LinkHit({ entry, follow }: { entry: Entry; follow: Follow }) {
  const { layer, world: m } = entry
  return (
    <rect
      className="preview-hit"
      data-link={layer.id}
      role="button"
      tabIndex={0}
      aria-label={layer.name}
      width={layer.w}
      height={layer.h}
      fill="transparent"
      transform={`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.x} ${m.y})`}
      onClick={() => follow(layer)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (!e.repeat) follow(layer)
        }
      }}
    />
  )
}
export function Playback({
  base,
  targets,
  box,
  follow,
  prefix = 'preview-',
}: {
  base: Doc
  targets: Layer[]
  box: Box
  follow?: Follow
  prefix?: string
}) {
  const [doc, set] = useState(base)
  const [restart, reset] = useState(0)
  const all = new Map(doc.pages.flatMap(entries).map((e) => [e.layer.id, e]))
  const layers = targets.map((t) => forExport(all.get(t.id)!))
  const nodes = entries({ id: 'preview', name: '미리보기', children: layers })
  const actions = nodes.filter(
    (e) =>
      !e.hidden && e.layer.component && doc.library?.components[e.layer.component].transitions?.length,
  )
  const view = layers.length === 1 ? extentOf(layers[0]) : box
  return (
    <>
      {!follow && !!actions.length && (
        <div className="preview-playback">
          <span>상태 전환 레이어 {actions.length}개</span>
          <Button
            onClick={() => {
              set(base)
              reset((n) => n + 1)
            }}
          >
            상태 초기화
          </Button>
        </div>
      )}
      <svg
        width={follow ? view.w : undefined}
        height={follow ? view.h : undefined}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      >
        <g
          dangerouslySetInnerHTML={{
            __html: layers.map((l) => draw(l, false, 'knot.png', prefix)).join(''),
          }}
        />
        {actions
          .filter((e) => !follow || !e.layer.interaction)
          .map((entry) => (
            <Hotspot key={restart + entry.layer.id} entry={entry} doc={doc} set={set} />
          ))}
        {follow &&
          nodes
            .filter((e) => !e.hidden && e.layer.interaction)
            .map((entry) => <LinkHit key={entry.layer.id} entry={entry} follow={follow} />)}
      </svg>
    </>
  )
}
