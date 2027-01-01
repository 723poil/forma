import { refreshFonts, registeredFonts } from './localFonts.ts'
import { figFontNotice, pluginDocument } from './figFonts.ts'
import { convertFig } from './figTransfer.ts'
import { ChevronDown, File, Files, MousePointer2, FileJson, FolderOpen, Plug } from 'lucide-react'
import { useState, useRef, useEffect, useMemo } from 'react'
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
  | { doc: Doc; choose?: never; busy?: never }
  | { doc?: never; choose: (json: boolean) => void; busy: boolean }
)

export function FigmaTransfer({ doc, manifest, choose, busy, page, ids = [] }: Transfer) {
  const [json, setJson] = useState(false)
  const [writing, setWriting] = useState(false)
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
  const [fonts, setFonts] = useState(registeredFonts)
  useEffect(() => {
    if (!doc) return
    const update = () => setFonts(registeredFonts())
    window.addEventListener('forma-fonts', update)
    refreshFonts().catch(() => setError('글꼴 목록을 확인하지 못했습니다.'))
    return () => window.removeEventListener('forma-fonts', update)
  }, [doc])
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

  const scoped = useMemo(() => {
    if (!doc || !count) return
    try {
      return scope === '전체 문서'
        ? doc
        : portion(doc, [page!], scope === '선택 항목' ? new Set(ids) : undefined)
    } catch (error) {
      return error as Error
    }
  }, [doc, page, scope, count, ids])
  const fontNotice = useMemo(
    () => (scoped && !(scoped instanceof Error) ? figFontNotice(scoped, new Set<string>(fonts)) : ''),
    [scoped, fonts],
  )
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
  async function save() {
    if (!doc || !scoped || writing) return
    setError('')
    setWriting(true)
    try {
      if (scoped instanceof Error) throw scoped
      const source = scoped
      const name = safeName(doc.name)
      const faces = new Map([...(await refreshFonts())].map(([name, { info }]) => [name, info]))
      if (json)
        download(
          new Blob([serialize(pluginDocument(source, faces))], { type: 'application/json' }),
          name + '.figma.json',
        )
      else
        download(
          new Blob([await convertFig({ doc: source })], { type: 'application/octet-stream' }),
          name + '.fig',
        )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setWriting(false)
    }
  }
  return (
    <>
      <div role="group" aria-label="Figma 파일 형식" className="fig-formats">
        {[false, true].map((v) => (
          <Button
            key={String(v)}
            disabled={busy || writing}
            aria-pressed={v === json}
            onClick={() => {
              setJson(v)
              setExpanded(false)
              setError('')
            }}
          >
            {v ? '플러그인용 JSON' : 'Figma 파일 (.fig)'}
          </Button>
        ))}
      </div>
      <p className="fig-hint">
        {json
          ? 'Forma JSON 플러그인이 필요합니다.'
          : doc
            ? '플러그인 없이 Figma에서 바로 가져올 수 있습니다.'
            : '플러그인 없이 Figma 로컬 사본을 가져올 수 있습니다.'}
      </p>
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
                  disabled={disabled || writing}
                  onChange={() => setScope(title)}
                />
              </label>
            ))}
          </div>
          <p className="range-note">
            {!count
              ? '내보낼 항목이 없습니다.'
              : !json
                ? '토큰, 공유 스타일과 컴포넌트 트리의 인스턴스 연결을 포함합니다.'
                : scope === '전체 문서'
                  ? '모든 페이지와 라이브러리를 포함합니다.'
                  : '선택한 항목에 연결된 컴포넌트와 스타일도 포함합니다.'}
          </p>
          {fontNotice && (
            <p role="status" className="font-note">
              {fontNotice}
            </p>
          )}
          <Button
            variant="primary"
            className="transfer-action"
            disabled={!count || writing}
            onClick={save}
          >
            {writing ? '변환 중…' : json ? '플러그인용 JSON 저장' : 'Figma 파일 저장 (.fig)'}
          </Button>
          <p className="transfer-tip">
            {json
              ? 'Figma의 Forma JSON 플러그인에서 파일을 여세요.'
              : '저장한 파일을 Figma 파일 목록에 끌어 놓으세요.'}
          </p>
        </>
      ) : (
        <>
          <div className="drop-zone">
            {json ? <FileJson /> : <File />}
            <strong>여기에 {json ? 'JSON' : '.fig'} 파일을 놓으세요</strong>
            <small>
              {json ? 'Forma JSON 플러그인에서 저장한 파일' : 'Figma에서 저장한 로컬 사본'}, 최대 128 MiB
            </small>
            <Button
              variant="primary"
              aria-label={json ? 'JSON 파일 선택' : 'Figma 파일 선택'}
              disabled={busy}
              onClick={() => choose(json)}
            >
              <FolderOpen />
              {busy ? '변환 중…' : '파일 선택'}
            </Button>
          </div>
          <p className="transfer-tip">
            {json
              ? 'Figma에서 항목 선택 → Forma JSON 실행 → JSON 저장'
              : 'Figma에서 파일 → 로컬 복사본 저장을 선택하세요.'}
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {json && (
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
      )}
    </>
  )
}
