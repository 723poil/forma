import { ChevronDown, FileText, FolderOpen, Plug } from 'lucide-react'
import { useState, useRef, useEffect } from 'react'
import { Button, Input } from '../packages/design-system/index.ts'
import { safeName } from './batch.ts'
import { download } from './files.ts'
import { serialize } from './format.ts'
import type { Doc } from './model.ts'

type Transfer = { manifest?: string } & (
  { doc: Doc; choose?: never; busy?: never } | { doc?: never; choose: () => void; busy: boolean }
)

export function FigmaTransfer({ doc, manifest, choose, busy }: Transfer) {
  const [expanded, setExpanded] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!expanded) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.stopPropagation()
      event.preventDefault()
      setExpanded(false)
      toggle.current?.focus()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [expanded])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [fallback, setFallback] = useState(false)
  const count = doc?.pages.reduce((n, p) => n + p.children.filter((l) => l.type === 'frame').length, 0)

  async function install() {
    setError('')
    setNotice('')
    if (manifest) {
      try {
        await navigator.clipboard.writeText(manifest)
        setNotice('경로 복사 완료')
        setFallback(false)
      } catch {
        setFallback(true)
        setError('아래 경로를 직접 복사하세요.')
      }
      return
    }
    try {
      const response = await fetch('/forma-figma.zip')
      if (!response.ok) throw Error()
      download(await response.blob(), 'Forma-Figma.zip')
    } catch {
      setError('플러그인을 받지 못했습니다.')
    }
  }
  function save() {
    if (!doc) return
    setError('')
    try {
      download(
        new Blob([serialize(doc)], { type: 'application/json' }),
        safeName(doc.name) + '.figma.json',
      )
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <>
      <div className="transfer-file">
        <span>{doc ? <FileText /> : <FolderOpen />}</span>
        <div>
          <strong>{doc ? doc.name : 'Forma JSON 파일'}</strong>
          <p>
            {doc
              ? `페이지 ${doc.pages.length}개, 최상위 프레임 ${count}개`
              : 'Figma 플러그인에서 저장한 JSON을 선택하세요.'}
          </p>
        </div>
        {doc && <small>전체 문서</small>}
      </div>
      {doc && !count && <p role="alert">페이지에 프레임을 추가하세요.</p>}
      <Button
        variant="primary"
        className="transfer-action"
        disabled={doc ? !count : busy}
        onClick={doc ? save : choose}
      >
        {doc ? 'Figma용 JSON 저장' : 'JSON 파일 선택'}
      </Button>
      {error && <p role="alert">{error}</p>}
      <ol className="transfer-steps">
        {doc ? (
          <>
            <li>Figma에서 Forma JSON을 실행하고 저장한 파일을 여세요.</li>
            <li>가져올 프레임을 선택한 뒤 가져오기를 누르세요.</li>
          </>
        ) : (
          <>
            <li>Figma에서 프레임을 선택하고 Forma JSON을 실행하세요.</li>
            <li>Forma JSON으로 내보내기 → JSON 저장을 누르세요.</li>
          </>
        )}
      </ol>
      <div className="transfer-setup">
        <Button
          ref={toggle}
          aria-label="Figma 플러그인 등록"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Plug /> Figma 플러그인 등록 <small>최초 1회</small>
          <ChevronDown />
        </Button>
        {expanded && (
          <div className="registration">
            {manifest ? (
              <ol>
                <li>
                  <strong>설치 경로 복사</strong>를 누르세요.
                </li>
                <li>
                  Figma에서 <strong>플러그인 → 개발 → 매니페스트에서 플러그인 가져오기</strong>를
                  선택하세요.
                </li>
                <li>
                  <kbd>⇧⌘G</kbd>를 누르고 경로를 붙여 넣으세요.
                </li>
              </ol>
            ) : (
              <ol>
                <li>
                  <strong>플러그인 ZIP 받기</strong>를 누르고 압축을 푸세요.
                </li>
                <li>
                  Figma에서 <strong>플러그인 → 개발 → 매니페스트에서 플러그인 가져오기</strong>를
                  선택하세요.
                </li>
                <li>
                  압축을 푼 폴더에서 <strong>manifest.json</strong>을 선택하세요.
                </li>
              </ol>
            )}

            <div className="batch-actions">
              <Button onClick={install}>{manifest ? '설치 경로 복사' : '플러그인 ZIP 받기'}</Button>
              {manifest && (
                <Button onClick={() => window.open('/show-figma-plugin', '_blank')}>
                  Finder에서 보기
                </Button>
              )}
            </div>
            {notice && <p role="status">{notice}</p>}
            {fallback && (
              <Input
                aria-label="설치 경로"
                readOnly
                value={manifest}
                onFocus={(e) => e.target.select()}
              />
            )}
          </div>
        )}
      </div>
    </>
  )
}
