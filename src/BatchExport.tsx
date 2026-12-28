import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { zipSync } from 'fflate'
import { Button, Input, Select, IconButton } from '../packages/design-system/index.ts'
import { entries, type Doc } from './model.ts'
import { registeredFonts } from './localFonts.ts'
import { download, imageSource } from './files.ts'
import { formats, pngURL, runBatch, safeName, type BatchOptions, type Format } from './batch.ts'

function toggle<T>(items: T[], item: T) {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item]
}
type Report = Awaited<ReturnType<typeof runBatch>>
export function BatchExport({
  doc,
  initial,
  back,
}: {
  doc: Doc
  initial: BatchOptions
  back: () => void
}) {
  const frames = useMemo(
    () =>
      doc.pages.flatMap((page) =>
        entries(page)
          .filter((e) => !e.hidden && e.layer.type === 'frame')
          .map((e) => ({ layer: e.layer, page: page.name })),
      ),
    [doc],
  )
  const [settings, set] = useState(initial)
  const { ids, formats: types, scales, extent, suffix, mode, fallback } = settings
  const [query, search] = useState('')
  const [progress, update] = useState('')
  const [report, show] = useState<Report>()
  const [error, fail] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const byId = new Map(frames.map((f) => [f.layer.id, f]))
  const order = new Map(ids.map((id, index) => [id, index]))
  const rows = [
    ...ids.map((id) => byId.get(id)!),
    ...frames.filter((f) => !order.has(f.layer.id)),
  ].filter((f) =>
    (f.page + ' ' + f.layer.name + ' ' + f.layer.id).toLowerCase().includes(query.toLowerCase().trim()),
  )
  function move(index: number, delta: number) {
    const next = ids.slice()
    next.splice(index + delta, 0, ...next.splice(index, 1))
    set({ ...settings, ids: next })
  }
  async function run() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    update('출력 준비 중')
    fail('')
    try {
      const files: Record<string, Uint8Array> = Object.create(null)
      let size = 0
      const fonts = new Set<string>(registeredFonts())
      const result = await runBatch(doc, settings, {
        signal: controller.signal,
        hasFont: (name) => fonts.has(name),
        source: (frame, extent, raster) => imageSource([frame], extent, raster),
        png: async (data) => {
          const url = await pngURL(data)
          const bytes = atob(url.slice(url.indexOf(',') + 1))
          const buffer = new Uint8Array(bytes.length)
          for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i)
          return buffer
        },
        save: async (name, bytes) => {
          if (size + bytes.byteLength > 256 * 1024 * 1024)
            throw Error('묶음 크기 한도 256MB를 넘었습니다. 따로 저장하세요.')
          size += bytes.byteLength
          files[name] = bytes
          return name
        },
        progress: (n, total) => update('변환 중 ' + n + ' / ' + total),
      })
      if (controller.signal.aborted) return
      if (result.files.length) {
        const single = result.files.length === 1
        const name = single ? result.files[0] : safeName(doc.name) + '.zip'
        const bytes = single ? files[name] : zipSync(files, { level: 0 })
        const mime = single
          ? name.endsWith('.pdf')
            ? 'application/pdf'
            : name.endsWith('.svg')
              ? 'image/svg+xml'
              : 'image/png'
          : 'application/zip'
        download(new Blob([new Uint8Array(bytes)], { type: mime }), name)
      }
      show(result)
    } catch (e) {
      if (!controller.signal.aborted) fail((e as Error).message)
    } finally {
      active.current = null
      update('')
    }
  }
  if (report) {
    const ok = report.results.filter((row) => !row.error).length
    return (
      <>
        <h3 role="status">
          완료 {ok}개, 실패 {report.results.length - ok}개
        </h3>
        <div className="batch-list">
          {report.results.map((r) => (
            <div className="batch-result" key={[r.id, r.format, r.scale].join('/')}>
              <strong>
                {r.name}
                {r.page ? ' / ' + r.page + '쪽' : ''}
              </strong>
              <small>
                {byId.get(r.id)?.layer.name} ({r.id})
              </small>
              {r.error ? (
                <span role="alert">{r.error}</span>
              ) : (
                <span>
                  {Number(r.width!.toFixed(2))} × {Number(r.height!.toFixed(2))} {r.page ? 'pt' : 'px'}{' '}
                  {r.warning}
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="batch-actions">
          <Button onClick={() => show(undefined)}>다시 설정</Button>
          {!!report.retry.length && (
            <Button
              onClick={() => {
                set({ ...settings, ids: report.retry })
                search('')
                show(undefined)
              }}
            >
              실패 항목 선택
            </Button>
          )}
        </div>
      </>
    )
  }
  return (
    <>
      <fieldset disabled={!!progress}>
        <div className="batch-actions">
          <strong>프레임 {ids.length}개</strong>
          <Button
            onClick={() =>
              set({ ...settings, ids: [...new Set([...ids, ...rows.map((f) => f.layer.id)])] })
            }
          >
            {query ? '검색 결과 선택' : '전체 선택'}
          </Button>
          <Button onClick={() => set({ ...settings, ids: [] })}>선택 해제</Button>
        </div>
        <Input
          aria-label="프레임 검색"
          value={query}
          placeholder="페이지, 프레임 이름, ID 검색"
          onChange={(e) => search(e.target.value)}
        />
        <div className="batch-list">
          {rows.map(({ layer, page }) => {
            const i = order.get(layer.id) ?? -1
            return (
              <div key={layer.id} className="batch-row">
                <label>
                  <Input
                    type="checkbox"
                    checked={i >= 0}
                    aria-label={layer.name + ' (' + layer.id + ')'}
                    onChange={() => set({ ...settings, ids: toggle(ids, layer.id) })}
                  />
                  <span>
                    {i >= 0 ? i + 1 + '. ' : ''}
                    {layer.name}
                    <small>
                      {page} / {layer.id}　{+layer.w.toFixed(2)} × {+layer.h.toFixed(2)}
                    </small>
                  </span>
                </label>
                {i >= 0 && (
                  <>
                    <IconButton label={layer.id + ' 위로'} disabled={!i} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </IconButton>
                    <IconButton
                      label={layer.id + ' 아래로'}
                      disabled={i === ids.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown />
                    </IconButton>
                  </>
                )}
              </div>
            )
          })}
          {!rows.length && <p>표시할 프레임이 없습니다.</p>}
        </div>
        <div className="batch-choice">
          형식
          {formats.map((f) => (
            <label key={f}>
              <Input
                type="checkbox"
                checked={types.includes(f)}
                onChange={() => set({ ...settings, formats: toggle<Format>(types, f) })}
              />
              {f.toUpperCase()}
            </label>
          ))}
        </div>
        <div className="batch-choice">
          배율
          {[1, 2, 3].map((s) => (
            <label key={s}>
              <Input
                type="checkbox"
                checked={scales.includes(s)}
                onChange={() => set({ ...settings, scales: toggle(scales, s) })}
              />
              {s}x
            </label>
          ))}
        </div>
        <div className="grid">
          <label>
            접미사
            <Input
              value={suffix}
              maxLength={16}
              placeholder="_final"
              onChange={(e) => set({ ...settings, suffix: e.target.value })}
            />
          </label>
          <label>
            출력 범위
            <Select
              value={extent}
              onChange={(e) => set({ ...settings, extent: e.target.value as BatchOptions['extent'] })}
            >
              <option value="crop">선택 크기로 자르기</option>
              <option value="effects">효과 포함</option>
            </Select>
          </label>
          {doc.library?.scope === 'project' && (
            <label>
              출력 모드
              <Select
                value={mode ?? ''}
                onChange={(e) =>
                  set({ ...settings, mode: (e.target.value || undefined) as BatchOptions['mode'] })
                }
              >
                <option value="">시안 모드</option>
                <option value="light">라이트</option>
                <option value="dark">다크</option>
              </Select>
            </label>
          )}
        </div>
        <label className="batch-fallback">
          <Input
            type="checkbox"
            checked={fallback}
            onChange={(e) => set({ ...settings, fallback: e.target.checked })}
          />
          누락된 글꼴 대체
        </label>
        <small>
          {types.includes('pdf')
            ? 'PDF는 선택한 순서대로 최고 배율의 이미지를 한 파일에 넣습니다. '
            : ''}
          결과 파일이 여러 개면 ZIP으로 저장합니다.
        </small>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="batch-footer">
        <Button disabled={!!progress} onClick={back}>
          단일 출력
        </Button>
        <Button
          variant="primary"
          disabled={!!progress || !ids.length || !types.length || !scales.length}
          onClick={run}
        >
          {progress || '내보내기 시작'}
        </Button>
      </div>
    </>
  )
}
