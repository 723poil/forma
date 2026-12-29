import { ChevronDown, File, Files, MousePointer2, FileJson, FolderOpen, Plug } from 'lucide-react'
import { useState, useRef, useEffect } from 'react'
import { Button, Input } from '../packages/design-system/index.ts'
import { safeName } from './batch.ts'
import { download } from './files.ts'
import { serialize } from './format.ts'
import { portion } from './figmaScope.ts'
import './figma.css'
import { entries, type Doc, type Page } from './model.ts'

export function FigmaMark() {
  return (
    <span aria-hidden="true" className="figma-mark">
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}
type Transfer = { manifest?: string; page?: Page; ids?: string[] } & (
  { doc: Doc; choose?: never; busy?: never } | { doc?: never; choose: () => void; busy: boolean }
)

export function FigmaTransfer({ doc, manifest, choose, busy, page, ids = [] }: Transfer) {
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
  const [scope, setScope] = useState(ids.length ? '선택 항목' : '전체 문서')
  const selected = new Set(ids)
  const names =
    page && ids.length
      ? entries(page)
          .filter((e) => selected.has(e.layer.id))
          .map((e) => e.layer.name)
      : []
  const ranges = [
    {
      title: '선택 항목',
      detail: names.length ? names.join(', ') : '선택한 항목 없음',
      Icon: MousePointer2,
      disabled: !ids.length,
    },
    {
      title: '현재 페이지',
      detail: page?.name + ' / 최상위 항목 ' + page?.children.length + '개',
      Icon: File,
    },
    { title: '전체 문서', detail: doc?.name + ' / 페이지 ' + doc?.pages.length + '개', Icon: Files },
  ]
  const pages = scope === '전체 문서' ? doc?.pages : page ? [page] : []
  const count = scope === '선택 항목' ? ids.length : pages?.reduce((n, p) => n + p.children.length, 0)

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
        new Blob(
          [
            serialize(
              scope === '전체 문서'
                ? doc
                : portion(doc, [page!], scope === '선택 항목' ? new Set(ids) : undefined),
            ),
          ],
          { type: 'application/json' },
        ),
        safeName(doc.name) + '.figma.json',
      )
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <>
      {doc ? (
        <>
          <strong className="range-heading">내보낼 범위</strong>
          <div className="figma-ranges">
            {ranges.map(({ title, detail, Icon, disabled }) => (
              <label key={title} className={scope === title ? 'chosen' : ''}>
                <Icon />
                <span>
                  <strong>{title}</strong>
                  <small title={detail}>{detail}</small>
                </span>
                <Input
                  type="radio"
                  name="scope"
                  aria-label={title}
                  checked={scope === title}
                  disabled={disabled}
                  onChange={() => setScope(title)}
                />
              </label>
            ))}
          </div>
          <p className="range-note">
            {!count
              ? '내보낼 항목이 없습니다.'
              : scope === '전체 문서'
                ? '모든 페이지와 라이브러리를 포함합니다.'
                : '선택한 항목에 연결된 컴포넌트와 스타일도 포함합니다.'}
          </p>
          <Button variant="primary" className="transfer-action" disabled={!count} onClick={save}>
            Figma용 JSON 저장
          </Button>
          <p className="transfer-tip">Figma에서 Forma JSON을 열고 저장한 파일을 선택하세요.</p>
        </>
      ) : (
        <>
          <div className="drop-zone">
            <FileJson />
            <strong>여기에 JSON 파일을 놓으세요</strong>
            <small>Forma JSON 플러그인에서 저장한 파일, 최대 128 MiB</small>
            <Button variant="primary" aria-label="JSON 파일 선택" disabled={busy} onClick={choose}>
              <FolderOpen />
              파일 선택
            </Button>
          </div>
          <p className="transfer-tip">Figma에서 항목 선택 → Forma JSON 실행 → JSON 저장</p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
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
