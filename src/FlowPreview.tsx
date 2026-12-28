import { useLayoutEffect, useRef, useState } from 'react'
import type { Doc, Entry, Layer } from './model.ts'
import type { Interaction } from './prototype.ts'
import { Playback } from './Playback.tsx'
import { Button, IconButton } from '../packages/design-system/index.ts'
import { X } from 'lucide-react'
import { cycleFocus } from './NavigationControls.tsx'

type Scene = { id: string; via?: Interaction; caller?: string; scroll?: number }
export function FlowPreview({
  doc,
  start,
  frames,
  trial,
}: {
  doc: Doc
  start: Layer
  frames: Entry[]
  trial: () => void
}) {
  const [scenes, setScenes] = useState<Scene[]>([{ id: start.id }])
  const [error, say] = useState('')
  const stage = useRef<HTMLDivElement>(null)
  const restore = useRef<string | undefined>(undefined)
  const current = scenes.at(-1)!
  const first = scenes.findLastIndex((scene) => scene.via?.action !== 'overlay')
  const modal = first < scenes.length - 1
  const frameMap = new Map(frames.map((e) => [e.layer.id, e.layer]))
  function back() {
    if (scenes.length === 1) {
      say('이전 화면이 없습니다.')
      return
    }
    say('')
    restore.current = current.caller
    setScenes(scenes.slice(0, -1))
  }
  function follow(layer: Layer) {
    const link = layer.interaction!
    if (link.action === 'back' || link.action === 'close') {
      if (link.action === 'close' && !modal) {
        say('열린 패널이 없습니다.')
        return
      }
      return back()
    }
    if (!link.target || !frameMap.has(link.target)) {
      say('연결 끊김 ' + link.target)
      return
    }
    if (scenes.length >= 100 || (link.action === 'overlay' && scenes.length - first >= 8)) {
      say('화면을 닫거나 처음부터 다시 시작하세요.')
      return
    }
    say('')
    const scroll = stage.current?.querySelector<HTMLElement>('.flow-active .flow-scroll')?.scrollTop
    setScenes([
      ...scenes.slice(0, -1),
      { ...current, scroll },
      { id: link.target, via: link, caller: layer.id },
    ])
  }
  useLayoutEffect(() => {
    const top = stage.current!.querySelector<HTMLElement>('.flow-active')!
    const viewport = top.querySelector<HTMLElement>('.flow-scroll')!
    viewport.scrollTop = current.scroll ?? 0
    const caller = restore.current
    restore.current = undefined
    const focus = caller ? top.querySelector<SVGElement>('[data-link="' + caller + '"]') : null
    ;(focus ?? top).focus({ preventScroll: true })
    if (!modal) return
    function trap(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!e.repeat) back()
      } else if (e.key === 'Tab') {
        cycleFocus(e, top)
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', trap, true)
    return () => window.removeEventListener('keydown', trap, true)
  }, [scenes])
  return (
    <>
      <div className="flow-nav" inert={modal}>
        <Button disabled={scenes.length === 1} onClick={back}>
          뒤로
        </Button>
        <strong>{frameMap.get(current.id)?.name}</strong>
        <Button
          onClick={() => {
            say('')
            setScenes([{ id: start.id }])
          }}
        >
          처음부터
        </Button>
        <Button onClick={trial}>크기 시험</Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="flow-stage" ref={stage}>
        {scenes.slice(first).map((scene, index) => {
          const frame = frameMap.get(scene.id)!
          const active = scene === current
          const link = scene.via
          const position = index ? (link?.position ?? 'center') : 'center'
          return (
            <div
              key={first + index}
              className={
                'flow-scene flow-' +
                position +
                (index ? ' overlay' : '') +
                (active ? ' flow-active' : '')
              }
              data-frame={frame.id}
              inert={!active}
              tabIndex={-1}
              role={index ? 'dialog' : 'group'}
              aria-label={frame.name}
              onClick={(e) => {
                if (index && e.target === e.currentTarget) back()
              }}
            >
              <div
                className={'flow-window ' + (link?.transition ?? 'instant')}
                style={{ animationDuration: (link?.duration ?? 200) + 'ms' }}
              >
                {index > 0 && (
                  <IconButton className="flow-close" label="패널 닫기" onClick={back}>
                    <X />
                  </IconButton>
                )}
                <div className="flow-scroll">
                  <Playback
                    base={doc}
                    box={frame}
                    targets={[frame]}
                    follow={follow}
                    prefix={'flow-' + index + '-'}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
