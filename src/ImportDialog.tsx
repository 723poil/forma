import { Button, Input, Dialog } from '../packages/design-system/index.ts'
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, FileJson } from 'lucide-react'
import { FigmaTransfer } from './FigmaExport.tsx'
import { documents } from './api/client.ts'
import { backupPath, checkSize, parseDocument, summary } from './format.ts'

type Candidate = { source: File; bytes: ArrayBuffer; info: ReturnType<typeof summary> }
type Props = {
  figma?: boolean
  manifest?: string
  projects?: () => void
  filename?: string
  revision?: string
  failure?: string
  close?: () => void
}

export function ImportDialog({ figma, manifest, projects, filename, revision, failure, close }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [candidate, setCandidate] = useState<Candidate>()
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
      const info = summary(parseDocument(new Uint8Array(bytes)))
      setCandidate({ source: file, bytes, info })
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
      const result = await documents.import(candidate.bytes, restore ? revision : undefined)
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
        accept=".json,application/json"
        aria-label="JSON 파일"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void check(f)
        }}
      />
      {figma && !candidate ? (
        <FigmaTransfer manifest={manifest} busy={busy} choose={() => input.current?.click()} />
      ) : (
        <Button className="choose-file" autoFocus disabled={busy} onClick={() => input.current?.click()}>
          <FileJson />
          {candidate ? '다른 파일 선택' : 'JSON 파일 선택'}
        </Button>
      )}
      {candidate && (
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
            <p>작업 폴더에 새 파일로 저장합니다. 현재 파일과 백업은 그대로 남습니다.</p>
            <div className="recovery-actions">
              {revision && (
                <Button disabled={busy} onClick={() => setConfirm(true)}>
                  현재 파일 복구
                </Button>
              )}
              <Button variant="primary" disabled={busy} onClick={() => save(false)}>
                새 파일로 열기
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
