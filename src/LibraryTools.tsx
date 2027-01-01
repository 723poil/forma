import screenKit from '../examples/screen-kit.json' with { type: 'json' }
import { LibraryToolLayout } from './LibraryToolLayout.tsx'
import { useMemo, useState, useRef } from 'react'
import { Button, Input, Select, Badge, Toggle } from '../packages/design-system/index.ts'
import { mergeLibrary } from './merge.ts'
import { treeLayers } from './componentTree.ts'
import { parseDocument, maxBytes } from './format.ts'
import { drawLayers } from './render.ts'
import { changeLibrary } from './library.ts'
import type { Doc, Layer } from './model.ts'

export function LibraryTools({
  doc,
  layer,
  merge,
  busy,
  cancel,
  done,
}: {
  doc: Doc
  layer?: Layer
  merge: boolean
  busy: boolean
  cancel: () => void
  done: (doc: Doc, key?: string) => void
}) {
  const [id, identify] = useState('')
  const [name, rename] = useState(layer?.name.slice(0, 80) ?? '')
  const [auto, setAuto] = useState(true)
  const [existing, replace] = useState('')
  const [source, load] = useState<Doc>()
  const [choice, choose] = useState('')
  const [error, fail] = useState('')
  const plan = useMemo(() => {
    if (!source) return
    try {
      return { ...mergeLibrary(doc, source, choice ? [choice] : undefined), error: undefined }
    } catch (e) {
      return { doc: undefined, rows: [], error: (e as Error).message }
    }
  }, [doc, source, choice])
  const reading = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  function loadKit() {
    reading.current++
    if (fileInput.current) fileInput.current.value = ''
    fail('')
    choose('login')
    load(parseDocument(new TextEncoder().encode(JSON.stringify(screenKit))))
  }
  async function read(file?: File) {
    const request = ++reading.current
    load(undefined)
    fail('')
    choose('')
    if (!file) return
    try {
      if (file.size > maxBytes) throw Error('128MiB 이하의 프로젝트 JSON을 선택하세요.')
      const bytes = await file.arrayBuffer()
      if (request === reading.current) load(parseDocument(new Uint8Array(bytes)))
    } catch (e) {
      if (request === reading.current) fail((e as Error).message)
    }
  }
  function register() {
    if (!layer) return
    try {
      const key = existing || id
      const next = changeLibrary(doc, [
        { op: 'register', id: key, name, layer: layer.id, replace: !!existing, auto },
      ])
      done(next, key)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  const rows = plan?.rows ?? []
  const added = rows.filter((row) => !row.reuse)
  const renamed = rows.filter((row) => row.id !== row.target)
  const trees = Object.entries(doc.library?.components ?? {}).filter(([, c]) => !!c.tree)
  return (
    <LibraryToolLayout
      actions={
        <>
          <Button onClick={cancel}>취소</Button>
          {merge ? (
            <Button
              variant="primary"
              disabled={busy || !added.length}
              onClick={() =>
                plan?.doc &&
                done(
                  plan.doc,
                  rows.find((r) => r.kind === 'component' && r.id === choice)?.target ??
                    rows.find((r) => r.kind === 'component')?.target,
                )
              }
            >
              병합 적용
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={busy || !layer || !(existing || id) || !name}
              onClick={register}
            >
              {existing ? '트리 갱신' : '컴포넌트 등록'}
            </Button>
          )}
        </>
      }
    >
      {merge ? (
        <>
          <h3>프로젝트 병합</h3>
          <p className="library-hint">
            다른 프로젝트의 JSON 백업에서 정의만 가져옵니다. 페이지와 원본 파일은 바뀌지 않습니다.
          </p>
          <label>
            원본 파일
            <Input
              ref={fileInput}
              aria-label="병합 파일"
              type="file"
              accept=".json,application/json"
              onChange={(e) => read(e.target.files?.[0])}
            />
          </label>
          <Button onClick={loadKit}>화면 키트 불러오기</Button>
          {source?.library && (
            <>
              <label>
                가져올 범위
                <Select aria-label="병합 범위" value={choice} onChange={(e) => choose(e.target.value)}>
                  <option value="">전체 라이브러리</option>
                  {Object.entries(source.library.components).map(([key, c]) => (
                    <option key={key} value={key}>
                      {c.name} ({key})
                    </option>
                  ))}
                </Select>
              </label>
              <div className="library-subheading">
                <h3>{source.name}</h3>
                <Badge>추가 {added.length}개</Badge>
                <Badge>재사용 {rows.length - added.length}개</Badge>
              </div>
              <p className="library-hint">
                같은 ID에 다른 정의가 있으면 새 이름으로 가져옵니다. ID 변경 {renamed.length}개
              </p>
              <div className="merge-table">
                {[...rows]
                  .sort((a, b) => Number(b.id !== b.target) - Number(a.id !== a.target))
                  .map((r) => (
                    <div className="library-inline" key={r.kind + r.id}>
                      <span>
                        {r.kind === 'token' ? '토큰' : r.kind === 'style' ? '스타일' : '컴포넌트'}
                      </span>
                      <code>
                        {r.id}
                        {r.target !== r.id ? ' → ' + r.target : ''}
                      </code>
                      <Badge>{r.reuse ? '재사용' : '추가'}</Badge>
                    </div>
                  ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <h3>레이어 트리 등록</h3>
          {!layer ? (
            <p>창을 닫고 원본 레이어를 선택하세요.</p>
          ) : (
            <>
              <p className="library-hint">
                ‘{layer.name}’부터 하위 레이어까지 총 {treeLayers(layer).length}개를 복사합니다. 원본은
                그대로 남습니다.
              </p>
              <div className="library-preview">
                <svg
                  width={layer.w}
                  height={layer.h}
                  viewBox={`${layer.x} ${layer.y} ${layer.w} ${layer.h}`}
                  dangerouslySetInnerHTML={{ __html: drawLayers([layer], doc.images, 'source-') }}
                />
              </div>
              {trees.length > 0 && (
                <label>
                  등록 대상
                  <Select
                    aria-label="등록 대상"
                    value={existing}
                    onChange={(e) => {
                      replace(e.target.value)
                      rename(doc.library?.components[e.target.value]?.name ?? layer.name.slice(0, 80))
                    }}
                  >
                    <option value="">새 컴포넌트</option>
                    {trees.map(([key, c]) => (
                      <option key={key} value={key}>
                        {c.name} ({key})
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              {!existing && (
                <label>
                  새 ID
                  <Input
                    aria-label="트리 ID"
                    placeholder="예시  product-card"
                    value={id}
                    onChange={(e) => identify(e.target.value)}
                  />
                </label>
              )}
              <label>
                이름
                <Input
                  aria-label="트리 이름"
                  value={name}
                  maxLength={80}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <Toggle
                label="원본 자동 반영"
                detail="원본 변경을 인스턴스에 반영하고 개별 수정은 유지합니다."
                checked={auto}
                onChange={(e) => setAuto(e.target.checked)}
              />
            </>
          )}
        </>
      )}
      {(error || plan?.error) && <p role="alert">{error || plan?.error}</p>}
    </LibraryToolLayout>
  )
}
