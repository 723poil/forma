import { Button, Select, Input, Dialog } from '../packages/design-system/index.ts'
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, FileJson } from 'lucide-react'
import { needsKnot, svg } from './render.ts'
import { FigmaTransfer, FigmaMark } from './FigmaExport.tsx'
import { dataURL } from './files.ts'
import { convertFig } from './figTransfer.ts'
import { portion } from './figmaScope.ts'
import type { Doc, Layer } from './model.ts'
import type { Folder } from './api/projects.ts'
import { documents, projectFiles } from './api/client.ts'
import { backupPath, checkSize, parseDocument, serialize, summary } from './format.ts'

function Thumbnail({ layer, images }: { layer: Layer; images?: Doc['images'] }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current!
    let active = true,
      url = ''
    const observer = new IntersectionObserver((records) => {
      if (!records.some((v) => v.isIntersecting)) return
      observer.disconnect()
      const load = async () => {
        const art = needsKnot([layer])
          ? await dataURL(await (await fetch('/knot.png')).blob())
          : 'knot.png'
        if (!active) return
        const image = new Image()
        image.alt = ''
        url = URL.createObjectURL(
          new Blob([svg([{ ...layer, hidden: false }], art, '', 'crop', images)], {
            type: 'image/svg+xml',
          }),
        )
        image.src = url
        el.replaceChildren(image)
      }
      void load().catch(() => {
        if (active) el.textContent = '미리보기 없음'
      })
    })
    observer.observe(el)
    return () => {
      active = false
      observer.disconnect()
      if (url) URL.revokeObjectURL(url)
    }
  }, [layer, images])
  return <span className="item-thumb" ref={ref} />
}
type Candidate = { doc: Doc; source: File; bytes: ArrayBuffer; info: ReturnType<typeof summary> }
type Props = {
  figma?: boolean
  insert?: (source: Doc, current: boolean) => void
  folders?: Folder[]
  folder?: string
  manifest?: string
  projects?: () => void
  filename?: string
  revision?: string
  failure?: string
  close?: () => void
}

export function ImportDialog({
  figma,
  insert,
  folders,
  folder,
  manifest,
  projects,
  filename,
  revision,
  failure,
  close,
}: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [candidate, setCandidate] = useState<Candidate>()
  const [destination, setDestination] = useState(insert ? 'current' : 'document')
  const [name, setName] = useState('')
  const [project, setProject] = useState(folder ?? '')
  const [selected, setSelected] = useState(new Set<string>())
  const roots = candidate?.doc.pages.flatMap((p) => p.children) ?? []
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (!e.isComposing && e.keyCode !== 229 && e.key === 'Escape' && !busy) close?.()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close, busy])
  async function check(file: File) {
    setBusy(true)
    setCandidate(undefined)
    setConfirm(false)
    setError('')
    try {
      checkSize(file.size)
      const bytes = await file.arrayBuffer()
      const doc =
        figma && /\.fig$/i.test(file.name)
          ? await convertFig({ bytes, filename: file.name })
          : parseDocument(new Uint8Array(bytes))
      setName(doc.name)
      setSelected(new Set(doc.pages.flatMap((p) => p.children.map((l) => l.id))))
      setCandidate({ doc, source: file, bytes, info: summary(doc) })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function save(restore: boolean) {
    if (!candidate || busy || (restore && (!revision || !confirm))) return
    setBusy(true)
    setError('')
    try {
      // A file picker can refer to a file replaced since the initial inspection.
      const latest = await candidate.source.arrayBuffer().catch(() => null)
      const current = latest && new Uint8Array(latest)
      if (
        !current ||
        current.length !== candidate.bytes.byteLength ||
        new Uint8Array(candidate.bytes).some((value, i) => value !== current[i])
      ) {
        setCandidate(undefined)
        throw Error('원본이 바뀌었거나 파일을 읽을 수 없습니다. 파일을 다시 선택하세요.')
      }
      let bytes = candidate.bytes
      if (figma) {
        const source =
          selected.size === roots.length
            ? candidate.doc
            : portion(candidate.doc, candidate.doc.pages, selected)
        if (destination !== 'document' && insert) {
          insert(source, destination === 'current')
          return
        }
        const raw = serialize({ ...source, name: name.trim() })
        if (folders) {
          const result = await projectFiles.importDesign(raw, project)
          location.assign('?project=' + encodeURIComponent(result.id))
          return
        }
        bytes = new TextEncoder().encode(raw).buffer
      }
      const result = await documents.import(bytes, restore ? revision : undefined)
      if (restore) location.reload()
      else location.assign('?copy=' + result.copy)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const title = figma ? 'Figma에서 가져오기' : failure ? '파일 열기 실패' : 'JSON 가져오기'
  const dismiss = () => {
    if (!busy) close?.()
  }
  return (
    <Dialog
      title={title}
      back={figma ? <FigmaMark /> : undefined}
      className={figma ? 'recovery figma' : 'recovery'}
      close={close ? dismiss : undefined}
      busy={busy}
    >
      {failure && (
        <p role="alert">
          {filename && filename + ', '}
          {failure}
        </p>
      )}
      {projects && (
        <Button disabled={busy} onClick={projects}>
          프로젝트 열기
        </Button>
      )}
      {!figma && <p>128MiB 이하의 JSON 백업을 선택하면 호환성을 검사합니다.</p>}
      <Input
        hidden
        ref={input}
        type="file"
        accept={figma ? '.fig,.json' : '.json,application/json'}
        aria-label={figma ? 'Figma 또는 JSON 파일' : 'JSON 파일'}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void check(f)
        }}
      />
      {figma && !candidate ? (
        <div
          className="figma-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const file = e.dataTransfer.files[0]
            if (file && !busy) void check(file)
          }}
        >
          <FigmaTransfer
            manifest={manifest}
            busy={busy}
            choose={(json) => {
              if (input.current) {
                input.current.accept = json ? '.json,application/json' : '.fig'
                input.current.click()
              }
            }}
          />
        </div>
      ) : figma && candidate ? (
        <div className="checked-file">
          <CheckCircle2 aria-label="검사 통과" />
          <strong>{candidate.source.name}</strong>
          <Button
            disabled={busy}
            onClick={() => {
              if (input.current) {
                input.current.accept = '.fig,.json'
                input.current.click()
              }
            }}
          >
            파일 변경
          </Button>
        </div>
      ) : (
        <Button className="choose-file" autoFocus disabled={busy} onClick={() => input.current?.click()}>
          <FileJson />
          {candidate ? '다른 파일 선택' : 'JSON 파일 선택'}
        </Button>
      )}
      {!figma && candidate && (
        <div className="file-summary" role="status">
          <strong className="passed">
            <CheckCircle2 />
            검사 통과
          </strong>
          <p>{candidate.source.name}</p>
          <strong>{candidate.info.name}</strong>
          <p>
            버전 {candidate.info.version}, 페이지 {candidate.info.pages}개, 레이어{' '}
            {candidate.info.layers}개
          </p>
        </div>
      )}
      {figma && candidate && (
        <fieldset disabled={busy} className="figma-options">
          {insert && (
            <div className="destinations" role="group" aria-label="가져올 위치">
              {[
                ['current', '현재 페이지'],
                ['pages', '새 페이지'],
                ['document', '새 문서'],
              ].map(([key, label]) => (
                <Button key={key} aria-pressed={destination === key} onClick={() => setDestination(key)}>
                  {label}
                </Button>
              ))}
            </div>
          )}
          {destination === 'document' && (
            <label className="figma-field">
              문서 이름
              <Input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          {folders && (
            <label className="figma-field">
              프로젝트
              <Select value={project} onChange={(e) => setProject(e.target.value)}>
                <option value="">미분류</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <div className="pick-count">
            <strong>가져올 항목</strong>
            <span>
              {selected.size} / {roots.length}
            </span>
            <Button
              disabled={!roots.length}
              onClick={() =>
                setSelected(new Set(selected.size === roots.length ? [] : roots.map((l) => l.id)))
              }
            >
              {selected.size === roots.length ? '선택 해제' : '전체 선택'}
            </Button>
          </div>
          <div className="figma-items">
            {!roots.length && <p>가져올 항목이 없습니다.</p>}
            {candidate.doc.pages.map((p) =>
              p.children.map((l) => (
                <label key={l.id}>
                  <Input
                    type="checkbox"
                    checked={selected.has(l.id)}
                    onChange={(e) => {
                      const next = new Set(selected)
                      if (e.target.checked) next.add(l.id)
                      else next.delete(l.id)
                      setSelected(next)
                    }}
                  />
                  <Thumbnail layer={l} images={candidate.doc.images} />
                  <span>
                    <strong>{l.name}</strong>
                    <small>
                      {p.name}　/　{Math.round(l.w)} × {Math.round(l.h)}
                    </small>
                  </span>
                </label>
              )),
            )}
          </div>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      {candidate &&
        (confirm && filename && revision ? (
          <>
            <p>
              <strong>{filename}</strong>의 내용을 선택한 문서로 교체합니다. 실행 취소 기록이
              초기화됩니다.
            </p>
            <p>
              같은 폴더에 이전 내용을 백업합니다.
              <br />
              <code>{backupPath(filename, revision)}</code>
            </p>
            <div className="recovery-actions">
              <Button
                disabled={busy}
                onClick={() => {
                  setConfirm(false)
                  setError('')
                }}
              >
                취소
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => save(true)}>
                백업 후 복구
              </Button>
            </div>
          </>
        ) : (
          <>
            {!figma && <p>작업 폴더에 새 파일로 저장합니다. 현재 파일과 백업은 그대로 남습니다.</p>}
            <div className="recovery-actions">
              {figma && (
                <Button disabled={busy} onClick={dismiss}>
                  취소
                </Button>
              )}
              {revision && (
                <Button disabled={busy} onClick={() => setConfirm(true)}>
                  현재 파일 복구
                </Button>
              )}
              <Button
                variant="primary"
                disabled={
                  busy || (figma && (!selected.size || (destination === 'document' && !name.trim())))
                }
                onClick={() => save(false)}
              >
                {!figma
                  ? '새 파일로 열기'
                  : destination === 'document'
                    ? '새 문서 만들기'
                    : selected.size + '개 추가'}
              </Button>
            </div>
          </>
        ))}
      {failure && (
        <Button className="retry" disabled={busy} onClick={() => location.reload()}>
          파일 다시 열기
        </Button>
      )}
    </Dialog>
  )
}
