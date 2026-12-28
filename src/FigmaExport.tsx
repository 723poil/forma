import { HelpRow } from './HelpRow.tsx'
import { useState } from 'react'
import { Button, Input } from '../packages/design-system/index.ts'
import { safeName } from './batch.ts'
import { download } from './files.ts'
import { serialize } from './format.ts'
import type { Doc } from './model.ts'

export function FigmaExport({ doc, manifest, back }: { doc: Doc; manifest?: string; back: () => void }) {
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [fallback, setFallback] = useState(false)
  const count = doc.pages.reduce((n, p) => n + p.children.filter((l) => l.type === 'frame').length, 0)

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
      <HelpRow title="Figma 플러그인">
        <p>
          Figma 데스크톱에서 디자인 파일을 열고 플러그인 → 개발 → 매니페스트에서 플러그인 가져오기를
          선택하세요.
        </p>
        <p>
          {manifest
            ? '⇧⌘G를 누르고 복사한 경로를 붙여 넣으세요.'
            : 'ZIP을 풀고 manifest.json을 선택하세요. 세 파일은 같은 폴더에 두세요.'}
        </p>
      </HelpRow>
      <div className="batch-actions">
        <Button onClick={install}>{manifest ? '설치 경로 복사' : '플러그인 ZIP 받기'}</Button>
        {manifest && (
          <Button onClick={() => window.open('/show-figma-plugin', '_blank')}>Finder에서 보기</Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {fallback && (
        <Input aria-label="설치 경로" readOnly value={manifest} onFocus={(e) => e.target.select()} />
      )}
      <hr />
      <HelpRow title="전체 문서">
        Figma에서 플러그인 → 개발 → Forma JSON을 실행하고 저장한 파일에서 프레임을 고르세요.
      </HelpRow>
      <p>{doc.name}</p>
      <p>
        페이지 {doc.pages.length}개, 최상위 프레임 {count}개
      </p>
      {!count && <p role="alert">페이지에 프레임을 추가하세요.</p>}
      <Button variant="primary" disabled={!count} onClick={save}>
        Figma용 JSON 저장
      </Button>
      <Button onClick={back}>다른 형식 선택</Button>
    </>
  )
}
