import { LibraryToolLayout } from './LibraryToolLayout.tsx'
import { useEffect, useState } from 'react'
import { Badge, Button, Select } from '../packages/design-system/index.ts'
import { librarySync } from './api/client.ts'
import type { SyncPlan, SyncStatus } from './api/sync.ts'

export function LibrarySync({
  name,
  busy,
  revision,
  refresh,
  close,
}: {
  name: string
  busy: boolean
  revision: string
  refresh: () => Promise<void>
  close: () => void
}) {
  const [status, setStatus] = useState<SyncStatus>()
  const [source, pick] = useState('')
  const [component, select] = useState('')
  const [plan, preview] = useState<SyncPlan>()
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  const [saving, save] = useState(false)
  const [attempt, reload] = useState(0)
  const linked = status?.connection
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const current = await librarySync.status()
        if (active) setStatus(current)
      } catch (e) {
        if (active) fail((e as Error).message)
      }
    }
    if (!saving) void check()
    const timer = linked && !saving ? setInterval(check, 1500) : undefined
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [linked, saving, attempt, revision])
  useEffect(() => {
    let active = true
    preview(undefined)
    if (source && !linked) {
      fail('')
      librarySync
        .run({ action: 'plan', source, components: component ? [component] : undefined })
        .then((data) => {
          if (active) preview(data)
        })
        .catch((e) => {
          if (active) fail(e.message)
        })
    }
    return () => {
      active = false
    }
  }, [source, component, linked, revision, attempt])
  async function run(action: 'link' | 'unlink' | 'pull') {
    save(true)
    fail('')
    notify('')
    try {
      const data = await librarySync.run(
        action === 'link'
          ? {
              action,
              source,
              components: plan!.components,
              revision,
              sourceRevision: plan!.sourceRevision!,
            }
          : { action, revision, connection: linked! },
      )
      setStatus({ ...data, projects: [] })
      pick('')
      select('')
      await refresh()
      notify(
        action === 'unlink'
          ? '연결을 해제했습니다. 현재 정의는 유지됩니다.'
          : action === 'pull'
            ? '최신 변경을 확인했습니다.'
            : '원본을 연결했습니다.',
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      save(false)
    }
  }
  const info = linked ? status : plan
  const rows = info?.rows ?? []
  const count = rows.filter((r) => r.kind === 'component').length
  const styles = rows.filter((r) => r.kind === 'style').length
  const disabled = busy || saving
  return (
    <LibraryToolLayout
      actions={
        <>
          <Button onClick={close} disabled={saving}>
            돌아가기
          </Button>
          {error && (
            <Button
              disabled={disabled}
              onClick={() => {
                fail('')
                reload(attempt + 1)
              }}
            >
              다시 확인
            </Button>
          )}
          {linked ? (
            <>
              <Button disabled={disabled} onClick={() => run('unlink')}>
                연결 해제
              </Button>
              <Button variant="primary" disabled={disabled} onClick={() => run('pull')}>
                지금 동기화
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              disabled={disabled || !plan || plan.revision !== revision}
              onClick={() => run('link')}
            >
              원본 연결
            </Button>
          )}
        </>
      }
    >
      <div className="library-heading">
        <h3>라이브러리 동기화</h3>
        {linked && <Badge>{status?.error ? '중단됨' : status?.pending ? '갱신 중' : '연결됨'}</Badge>}
      </div>
      <p className="library-hint">
        원본이 바뀌면 이 프로젝트도 자동으로 갱신됩니다. 여기서 수정한 내용은 원본에 반영되지 않습니다.
      </p>
      {!status && !error && <p>연결 확인 중</p>}
      {status && !linked && (
        <>
          <label>
            원본 프로젝트
            <Select
              aria-label="원본 프로젝트"
              value={source}
              disabled={disabled}
              onChange={(e) => {
                pick(e.target.value)
                select('')
                notify('')
                fail('')
              }}
            >
              <option value="">프로젝트 선택</option>
              {status.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          {plan?.choices && (
            <label>
              연결 범위
              <Select
                aria-label="연결 범위"
                value={component}
                disabled={disabled}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">전체 라이브러리</option>
                {plan.choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.id})
                  </option>
                ))}
              </Select>
            </label>
          )}
          {!source && (
            <p className="library-hint">
              기본 작업, Forma 디자인, 가져온 사본을 선택할 수 있습니다. 다른 파일은 CLI에서 연결하세요.
            </p>
          )}
        </>
      )}
      {info && (
        <>
          <div className="sync-summary">
            <div>
              <small>원본</small>
              <strong>{info.name}</strong>
            </div>
            <div>
              <small>대상</small>
              <strong>{name}</strong>
            </div>
            <div>
              <small>범위</small>
              <strong>{info.components?.join(', ') ?? '전체 라이브러리'}</strong>
            </div>
          </div>
          <div className="library-subheading">
            <h3>{linked ? '연결한 정의' : '연결할 정의'}</h3>
            <Badge>토큰 {rows.length - count - styles}개</Badge>
            {styles > 0 && <Badge>스타일 {styles}개</Badge>}
            <Badge>컴포넌트 {count}개</Badge>
          </div>
          <p className="library-hint">
            {linked
              ? '이 프로젝트에서 연결된 정의를 수정하면 동기화가 멈춥니다. 연결을 해제해도 현재 정의는 남습니다.'
              : '정의가 같으면 기존 사용처도 연결합니다. ID만 같으면 새 ID로 추가합니다.'}
          </p>
        </>
      )}
      {(error || status?.error) && <p role="alert">{error || status?.error}</p>}
      {message && <p role="status">{message}</p>}
      <div className="merge-table">
        {[...rows]
          .sort((a, b) => Number(b.kind === 'component') - Number(a.kind === 'component'))
          .map((row) => (
            <div className="library-inline" key={row.kind + row.id}>
              <span>
                {row.kind === 'component' ? '컴포넌트' : row.kind === 'style' ? '스타일' : '토큰'}
              </span>
              <code>
                {row.id}
                {row.target !== row.id ? ' → ' + row.target : ''}
              </code>
              <Badge>{linked ? '연결' : row.reuse ? '재사용' : '추가'}</Badge>
            </div>
          ))}
      </div>
    </LibraryToolLayout>
  )
}
