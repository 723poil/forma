import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, Select } from '../packages/design-system/index.ts'
import { audit, rules, type Finding } from './audit.ts'
import { documents } from './api/client.ts'
import type { Doc } from './model.ts'
import type { Operation } from './ops.ts'

const labels: Record<string, string> = {
  x: '부모 기준 X',
  y: '부모 기준 Y',
  w: '너비',
  h: '높이',
  fill: '색상',
  documentX: '문서 기준 X',
  documentY: '문서 기준 Y',
  overlapReason: '예외 사유',
}
const display = (value: unknown) =>
  value === undefined ? '없음' : typeof value === 'string' ? value : JSON.stringify(value)
const statuses = { issue: '문제', review: '확인 필요', ignored: '예외' }
type Plan = Awaited<ReturnType<typeof documents.plan>>
type Draft = { item: Finding; ops: Operation[]; plan: Plan }
export function AuditPanel({
  doc,
  page,
  revision,
  blocked,
  execute,
  jump,
}: {
  doc: Doc
  page: string
  revision: string
  blocked: boolean
  execute: (ops: Operation[]) => unknown
  jump: (item: Finding) => void
}) {
  const [scope, setScope] = useState('')
  const [filter, select] = useState('')
  const [query, search] = useState('')
  const [reason, setReason] = useState('')
  const [except, explain] = useState<Finding>()
  const [draft, preview] = useState<Draft>()
  const [pending, wait] = useState(false)
  const [message, say] = useState('')
  const [error, fail] = useState('')
  const [round, recheck] = useState(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const findings = useMemo(() => audit(doc, scope || undefined), [doc, scope, round])
  const matched = findings
    .filter(
      (row) =>
        (filter ? row.status === filter : row.status !== 'ignored') &&
        [row.id, row.name, rules[row.rule], row.related]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.status === 'issue') - Number(a.status === 'issue'))
  const [limit, more] = useState(50)
  const pages = new Map(doc.pages.map((p) => [p.id, p.name]))
  async function plan(item: Finding, ops: Operation[], prior?: Plan) {
    if (pending || blocked) return
    wait(true)
    fail('')
    say('')
    try {
      const check = await documents.plan(ops, revision)
      if (!mounted.current) return
      if (!prior) {
        preview({ item, ops, plan: check })
        explain(undefined)
        return
      }
      if (prior.planId !== check.planId || prior.baseRevision !== revision)
        throw Error('시안이 변경되었습니다. 다시 검사하세요.')
      if (!execute(ops)) throw Error('수정안을 적용하지 못했습니다.')
      preview(undefined)
      say('수정 후 다시 검사했습니다.')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const notice = (
    <>
      {error && <p role="alert">{error}</p>}
      {blocked && <p>저장이 끝나면 수정할 수 있습니다.</p>}
    </>
  )
  if (draft) {
    const { item, ops, plan: result } = draft
    return (
      <>
        <h3>수정안 확인</h3>
        <p>
          {item.name} ({item.id}) / {rules[item.rule]}
        </p>
        <div className="audit-list">
          {result.changes.map(({ id, before, after }) => {
            const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
            return (
              <div className="audit-item" key={id}>
                <strong>
                  {after?.name ?? before?.name} ({id})
                </strong>
                {keys.map((key) => {
                  const a = before?.[key as keyof typeof before],
                    b = after?.[key as keyof typeof after]
                  if (JSON.stringify(a) === JSON.stringify(b)) return null
                  return (
                    <div key={key}>
                      {labels[key] ?? key}　{display(a)} → {display(b)}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
        <p>
          변경 레이어 {result.changes.length}개, 추가 경고 {result.warnings.length}개
        </p>
        {result.warnings.map((w) => (
          <p key={w.id}>
            {w.id} / {w.code === 'overflow' ? '넘침' : '문구 잘림'}
          </p>
        ))}
        {notice}
        <div className="audit-actions">
          <Button
            disabled={pending}
            onClick={() => {
              preview(undefined)
              fail('')
            }}
          >
            취소
          </Button>
          <Button
            variant="primary"
            disabled={pending || blocked || !result.changes.length || !!error}
            onClick={() => plan(item, ops, result)}
          >
            수정 적용
          </Button>
        </div>
      </>
    )
  }
  if (except)
    return (
      <>
        <h3>겹침 예외</h3>
        <p>{except.name} 레이어가 아래 형제와 겹치는 이유를 기록합니다.</p>
        <Input
          autoFocus
          aria-label="예외 사유"
          placeholder="예: 상품 모서리에 붙인 배지"
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
        />
        {notice}
        <div className="audit-actions">
          <Button
            disabled={pending}
            onClick={() => {
              explain(undefined)
              fail('')
            }}
          >
            취소
          </Button>
          <Button
            disabled={pending || blocked || !reason.trim()}
            onClick={() =>
              plan(except, [{ op: 'set', id: except.id, props: { overlapReason: reason.trim() } }])
            }
          >
            수정안 보기
          </Button>
        </div>
      </>
    )
  return (
    <>
      <div className="audit-actions">
        <Select aria-label="검사 범위" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">전체 문서</option>
          <option value={page}>현재 페이지</option>
        </Select>
        <Input
          aria-label="검사 결과 검색"
          placeholder="규칙, 이름, ID 검색"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <Button
          onClick={() => {
            recheck((n) => n + 1)
            fail('')
            say('다시 검사했습니다.')
          }}
        >
          다시 검사
        </Button>
      </div>
      <div className="audit-counts">
        {Object.entries(statuses).map(([key, label]) => (
          <Button
            key={key}
            aria-pressed={filter === key}
            onClick={() => select(key === filter ? '' : key)}
          >
            {label} {findings.filter((f) => f.status === key).length}개
          </Button>
        ))}
      </div>
      {notice}
      {message && <small role="status">{message}</small>}
      <div className="audit-list" key={scope + filter + query}>
        {matched.length === 0 && (
          <p>
            {query || filter ? '일치하는 결과가 없습니다.' : '검사한 규칙에서 발견한 문제가 없습니다.'}
          </p>
        )}
        {matched.slice(0, limit).map((item) => (
          <div
            className="audit-item"
            key={[item.rule, item.id, item.related].join('/')}
            data-rule={item.rule}
            data-layer-id={item.id}
          >
            <div>
              <strong>{rules[item.rule]}</strong> <small>{statuses[item.status]}</small>
            </div>
            <Button className="audit-target" title="레이어로 이동" onClick={() => jump(item)}>
              {pages.get(item.page)} / {item.name} ({item.id})
            </Button>
            <div>
              {item.measured}　{item.expected}
            </div>
            {item.reason && <p>사유 {item.reason}</p>}
            {item.locked ? (
              <small>잠김</small>
            ) : item.fix ? (
              <Button disabled={pending || blocked} onClick={() => plan(item, item.fix!)}>
                수정안 보기
              </Button>
            ) : item.rule === 'overlap' ? (
              <Button
                disabled={pending || blocked}
                onClick={() =>
                  item.reason
                    ? plan(item, [{ op: 'set', id: item.id, props: { overlapReason: '' } }])
                    : (explain(item), setReason(''))
                }
              >
                {item.reason ? '예외 해제' : '예외 사유'}
              </Button>
            ) : null}
          </div>
        ))}
        {matched.length > limit && <Button onClick={() => more((n) => n + 50)}>더 보기</Button>}
      </div>
    </>
  )
}
