import { FlowPreview } from './FlowPreview.tsx'
import type { connections } from './prototype.ts'
import { layerTheme } from './library.ts'
import { extentOf, forExport } from './transform.ts'
import { Button, Input, Select } from '../packages/design-system/index.ts'
import { useMemo, useState } from 'react'
import { bounds, entries, type Doc, type Layer } from './model.ts'
import { previewFrame } from './ops.ts'
import { Playback } from './Playback.tsx'
import { draw } from './render.ts'

export function Preview({
  flow,
  ...props
}: Parameters<typeof SizePreview>[0] & { flow: ReturnType<typeof connections> }) {
  const { doc, frame } = props
  const [trial, setTrial] = useState(false)
  const start = flow.frames.find((e) => e.layer.flowStart)?.layer ?? frame ?? flow.frames[0]?.layer
  if (!start || (!flow.start && !flow.links.length)) return <SizePreview {...props} />
  if (trial)
    return (
      <>
        <Button onClick={() => setTrial(false)}>화면 재생</Button>
        <SizePreview {...props} />
      </>
    )
  return <FlowPreview doc={doc} start={start} frames={flow.frames} trial={() => setTrial(true)} />
}
function SizePreview({
  doc,
  frame,
  visible,
  apply,
}: {
  doc: Doc
  frame?: Layer
  visible: Layer[]
  apply: (doc: Doc) => void
}) {
  const [mode, setMode] = useState('')
  const [width, setWidth] = useState(String(frame?.w ?? ''))
  const [height, setHeight] = useState('')
  const result = useMemo(() => {
    if (!frame) return
    const w = Number(width)
    const h = height === '' ? undefined : Number(height)
    if (![w, h ?? 1].every((n) => Number.isFinite(n) && n >= 1 && n <= 50000))
      return { error: '크기는 1~50000px로 입력하세요.' }
    try {
      return previewFrame(doc, frame.id, w, h)
    } catch (error) {
      return { error: (error as Error).message }
    }
  }, [doc, frame, width, height])
  const trial = result && 'frame' in result ? result : undefined
  const display = useMemo(
    () => (mode && trial ? previewFrame(trial.doc, trial.frame.id, undefined, undefined, mode) : trial),
    [trial, mode],
  )
  const error = result && 'error' in result ? result.error : undefined
  const current = display?.frame ?? frame
  const missing = useMemo(() => {
    if (!current || doc.library?.scope !== 'project') return []
    const info = layerTheme(display?.doc ?? doc, current.id)
    return info.mode === 'dark' ? info.missingDark.map((id) => doc.library!.tokens[id]?.name || id) : []
  }, [current, display, doc])
  const target = current
    ? [forExport((display?.doc ?? doc).pages.flatMap(entries).find((e) => e.layer.id === current.id)!)]
    : visible
  const box = bounds(target.map((l) => extentOf(l)))
  const interactive = Object.values(doc.library?.components ?? {}).some((c) => c.transitions?.length)
  const changed = frame && current && (current.w !== frame.w || current.h !== frame.h)
  return (
    <>
      {frame && (
        <div className="preview-controls">
          <label>
            너비
            <Input
              aria-label="미리보기 너비"
              type="number"
              min="1"
              max="50000"
              value={width}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setWidth(e.target.value)}
            />
          </label>
          <label>
            높이
            <Input
              aria-label="미리보기 높이"
              type="number"
              min="1"
              max="50000"
              placeholder="유지"
              value={height}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setHeight(e.target.value)}
            />
          </label>
          <Button
            onClick={() => {
              setWidth(String(frame.w))
              setHeight('')
              setMode('')
            }}
          >
            초기화
          </Button>
          {doc.library?.scope === 'project' && (
            <Select
              className="trial-mode"
              aria-label="미리보기 모드"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="">시안 모드</option>
              <option value="light">라이트</option>
              <option value="dark">다크</option>
            </Select>
          )}
          <output>{error ?? `${current?.w} × ${current?.h} px${trial?.locked ? ' (잠김)' : ''}`}</output>
          <Button
            variant="primary"
            disabled={!trial?.doc || trial.locked || !changed}
            onClick={() => trial?.doc && apply(trial.doc)}
          >
            크기 적용
          </Button>
        </div>
      )}
      {!!missing.length && (
        <p role="status" className="tips">
          {missing.join(', ')} 다크 값이 없어 기본색을 씁니다.
        </p>
      )}
      {interactive ? (
        <Playback
          key={width + '-' + height + mode}
          base={display?.doc ?? doc}
          targets={target}
          box={box}
        />
      ) : (
        <svg
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          dangerouslySetInnerHTML={{
            __html: target.map((l) => draw(l, false, 'knot.png', 'preview-')).join(''),
          }}
        />
      )}
    </>
  )
}
