import { useEffect, useState } from 'react'
import { Archive, Clock3, ChevronRight, Files, History, ArrowLeft } from 'lucide-react'
import { Button, Dialog, Input, Select } from '../packages/design-system/index.ts'
import { historyFiles } from './api/client.ts'
import type { ConflictPair, Difference, VersionEntry, Versions } from './api/history.ts'

const names: Record<string, string> = {
  w: '너비',
  h: '높이',
  x: 'X',
  y: 'Y',
  name: '이름',
  text: '문구',
  fill: '채우기',
  stroke: '테두리',
  opacity: '불투명도',
  parent: '부모',
  index: '순서',
  documentX: '문서 X',
  documentY: '문서 Y',
  imageHash: '이미지',
  font: '글꼴',
  fontSize: '글자 크기',
  hidden: '숨김',
  locked: '잠금',
  page: '페이지',
  type: '유형',
  radius: '반경',
}
function value(v: unknown, key: string) {
  if (v == null) return '없음'
  if (typeof v === 'boolean') return v ? '켬' : '끔'
  if (key === 'imageHash') return String(v).slice(0, 8)
  if (v === '') return '빈 문구'
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}
const stamp = (item: VersionEntry) =>
  new Date(item.created).toLocaleString('ko-KR', { hour12: false }) + ' / ' + item.id.slice(0, 8)
function Changes({ diff }: { diff: Difference }) {
  const { name, library, changes } = diff
  return (
    <div className="version-diff">
      {name && (
        <p>
          문서 이름 {name.before} → {name.after}
        </p>
      )}
      {library && <p>라이브러리 정의가 달라졌습니다.</p>}
      {!changes.length && !name && !library && <p>두 버전의 내용이 같습니다.</p>}
      {!!changes.length && <p>페이지와 레이어 변경 {changes.length}건</p>}
      {changes.map((item) => (
        <div key={item.id} className="version-change">
          <strong>{item.name}</strong> <small>{item.id}</small>
          <span>{{ add: '추가', remove: '삭제', edit: '변경' }[item.action]}</span>
          {item.fields.map(({ key, before, after }) => (
            <div key={key} className="version-field">
              <small>{names[key] ?? key}</small>
              <span>{value(before, key)}</span>
              <span>→</span>
              <span>{value(after, key)}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

type Props = { revision: string; pair?: ConflictPair; close: () => void; restored: () => void }
export function HistoryDialog({ revision, pair, close, restored }: Props) {
  const [list, setList] = useState<Versions>()
  const [diff, setDiff] = useState<Difference>()
  const [confirm, setConfirm] = useState(false)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  const selected = list?.versions.find((row) => row.id === diff?.to)
  const title = confirm ? '버전 복원' : diff ? '버전 비교' : '버전 기록'
  async function run(task: () => Promise<void>) {
    setBusy(true)
    fail('')
    notify('')
    try {
      await task()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void run(async () => {
      const data = await historyFiles.list()
      if (!pair && data.revision !== revision)
        throw Error('파일이 변경되었습니다. 창을 닫고 최신 파일을 확인하세요.')
      setList(data)
      if (pair)
        setDiff(
          await historyFiles.compare(
            pair.revision === data.revision ? 'current' : pair.disk,
            pair.draft,
            data.revision,
          ),
        )
    })
  }, [pair, revision])
  function back() {
    if (busy) return
    if (confirm) setConfirm(false)
    else if (diff) setDiff(undefined)
    else close()
    fail('')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!e.isComposing && e.keyCode !== 229 && !e.repeat && e.key === 'Escape') back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function compare(from: string, to: string) {
    void run(async () => setDiff(await historyFiles.compare(from, to, list!.revision)))
  }
  function restore() {
    if (!diff || !list || busy) return
    void run(async () => {
      if (!confirm) {
        if (diff.from !== 'current')
          setDiff(await historyFiles.compare('current', diff.to, list.revision))
        setConfirm(true)
        return
      }
      await historyFiles.restore(diff.to, list.revision)
      restored()
    })
  }
  return (
    <Dialog title={title} key={title} className="versions" close={back} busy={busy}>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {list &&
        (diff && selected ? (
          <>
            {confirm ? (
              <p>
                현재 파일을{' '}
                <strong>
                  {selected.label} / {selected.id.slice(0, 8)}
                </strong>{' '}
                버전으로 되돌립니다. 지금 내용은 ‘복원 직전’으로 보관하고 실행 취소 기록은 비웁니다.
              </p>
            ) : (
              <>
                <div className="version-select">
                  <label>
                    기준
                    <Select
                      aria-label="기준"
                      disabled={busy}
                      value={diff.from}
                      onChange={(e) => compare(e.target.value, diff.to)}
                    >
                      <option value="current">현재 파일</option>
                      {list.versions.map((row) => (
                        <option key={row.id} value={row.id} disabled={row.id === diff.to}>
                          {row.label} / {row.id.slice(0, 8)}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label>
                    복원할 버전
                    <Select
                      aria-label="복원할 버전"
                      disabled={busy}
                      value={diff.to}
                      onChange={(e) => compare(diff.from, e.target.value)}
                    >
                      {list.versions.map((row) => (
                        <option key={row.id} value={row.id} disabled={row.id === diff.from}>
                          {row.label} / {row.id.slice(0, 8)}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                {pair && (
                  <p>
                    충돌한 두 버전을 보관했습니다.{' '}
                    {pair.revision !== list.revision && '충돌 후 파일이 다시 변경되었습니다.'}
                  </p>
                )}
              </>
            )}
            <Changes diff={diff} />
            <div className="version-actions">
              <Button disabled={busy} onClick={back}>
                <ArrowLeft />
                {confirm ? '취소' : '기록 목록'}
              </Button>
              <Button
                disabled={busy || (!pair && list.revision === selected.revision)}
                variant="primary"
                onClick={restore}
              >
                {confirm ? '복원 확정' : '이 버전 복원'}
              </Button>
            </div>
          </>
        ) : (
          <>
            {!pair && (
              <form
                className="version-save"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!label.trim() || busy) return
                  void run(async () => {
                    await historyFiles.save(label, revision)
                    setList(await historyFiles.list())
                    notify('‘' + label.trim() + '’ 버전을 보관했습니다.')
                    setLabel('')
                  })
                }}
              >
                <Input
                  aria-label="버전 이름"
                  placeholder="버전 이름 입력"
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <Button type="submit" variant="primary" disabled={!label.trim() || busy}>
                  현재 버전 보관
                </Button>
              </form>
            )}
            {list.unreadable > 0 && (
              <p role="alert">읽을 수 없는 기록 {list.unreadable}건을 목록에서 제외했습니다.</p>
            )}
            <p>
              {list.versions.length
                ? '버전을 선택해 현재 파일과 비교하세요.'
                : '아직 보관한 버전이 없습니다.'}
            </p>
            <div className="version-list">
              {list.versions.map((row) => {
                const Icon =
                  row.kind === 'manual'
                    ? Archive
                    : row.kind === 'auto'
                      ? Clock3
                      : row.kind === 'restore'
                        ? History
                        : Files
                return (
                  <Button
                    className="version-row"
                    key={row.id}
                    data-version={row.id}
                    disabled={busy}
                    onClick={() => compare('current', row.id)}
                  >
                    <Icon />
                    <span>
                      <strong>{row.label}</strong>
                      <small>{stamp(row)}</small>
                    </span>
                    {row.revision === list.revision && <small>현재와 같음</small>}
                    <ChevronRight />
                  </Button>
                )
              })}
            </div>
          </>
        ))}
    </Dialog>
  )
}
