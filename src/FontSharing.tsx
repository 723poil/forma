import { useEffect, useRef, useState } from 'react'
import { Button, Input } from '../packages/design-system/index.ts'
import { folderFonts, type FontAction } from './api/client.ts'
import { fontName, type LocalFont } from './fontNames.ts'
import { refreshFonts } from './localFonts.ts'
import type { SharedFonts } from '../application/sharedFonts.ts'

type Props = {
  folder: string
  filename: string
  used: LocalFont[]
  fonts: Awaited<ReturnType<typeof refreshFonts>>
  revision: string
  saving: boolean
  close: () => void
}

export function FontSharing({ folder, filename, used, fonts, revision, saving, close }: Props) {
  const [state, show] = useState<SharedFonts>()
  const [selection, select] = useState(new Map<string, string>())
  const [busy, wait] = useState(true)
  const [error, fail] = useState('')
  const [message, report] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  async function run(input: FontAction) {
    wait(true)
    fail('')
    report('')
    try {
      const next = await folderFonts(input)
      show(next)
      if (input.action === 'status' || input.action === 'share' || !state)
        select(new Map(next.shared.map((f) => [f.name, f.id])))
      if (input.action !== 'status') {
        await refreshFonts()
        if (!next.issues.length) {
          if (next.registered.length) report('글꼴 ' + next.registered.length + '개를 등록했습니다.')
          else if (input.action === 'share')
            report('복사할 글꼴 ' + next.shared.length + '개를 선택했습니다.')
          else if (input.action === 'allow')
            report(input.enabled ? '이 폴더의 자동 등록을 허용했습니다.' : '자동 등록을 해제했습니다.')
          else report('공유 글꼴을 확인했습니다.')
        }
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
      panel.current?.scrollTo(0, 0)
    }
  }
  useEffect(() => {
    void run({ action: 'status' })
  }, [])
  const dirty =
    state &&
    (selection.size !== state.shared.length || state.shared.some((f) => selection.get(f.name) !== f.id))
  const stale = state && (saving || state.revision !== revision)
  const locked = busy || !!stale
  const names = [...new Set([...used, ...selection.keys()])]
  return (
    <>
      <div className="font-list font-sharing" ref={panel} tabIndex={0} autoFocus>
        <h3>글꼴 공유</h3>
        <p>
          {folder} / {filename}
        </p>
        {(busy || message) && <p role="status">{busy ? '공유 글꼴 확인 중…' : message}</p>}
        {error && <p role="alert">{error}</p>}
        {stale && <p role="alert">문서의 저장 상태를 확인하고 다시 시도하세요.</p>}
        {state?.issues.map((s, i) => (
          <p key={i} role="alert">
            {s}
          </p>
        ))}
        {state && (
          <>
            <div className="font-permission">
              <strong>이 폴더에서 자동 등록</strong>
              <Button
                variant="quiet"
                disabled={locked}
                onClick={() =>
                  run({ action: 'allow', enabled: !state.allowed, folderId: state.folderId })
                }
              >
                {state.allowed ? '자동 등록 해제' : '자동 등록 허용'}
              </Button>
            </div>
            <p>신뢰하는 폴더만 허용하세요. 이 폴더의 문서를 열 때 Forma에 글꼴을 등록합니다.</p>
            {!!state.available.length && (
              <p>공유 목록 {state.available.map((f) => fontName(f.name)).join(', ')}</p>
            )}
            <div className="font-permission">
              <strong>이 문서와 함께 복사</strong>
            </div>
            <p>공유가 허용된 글꼴만 선택하세요. 저장할 때 문서 옆 fonts 폴더에 복사합니다.</p>
            {names.length ? (
              <div className="font-choices">
                {names.map((name) => {
                  const local = fonts.get(name as LocalFont)?.info
                  const id = selection.get(name)
                  const available = local && used.includes(local.name)
                  return (
                    <label key={name}>
                      <Input
                        type="checkbox"
                        checked={!!id}
                        disabled={locked || (!available && !id)}
                        onChange={(e) => {
                          const next = new Map(selection)
                          if (e.target.checked && local) next.set(name, local.id)
                          else next.delete(name)
                          select(next)
                          report('')
                        }}
                      />
                      {fontName(name)}
                      {!available ? ' (사용할 수 없음)' : id && local.id !== id ? ' (등록 변경됨)' : ''}
                    </label>
                  )
                })}
              </div>
            ) : (
              <p>이 문서에 로컬 글꼴이 없습니다.</p>
            )}
            <p>선택을 해제해도 이미 복사한 파일과 다른 Mac의 등록은 유지됩니다.</p>
          </>
        )}
      </div>
      <div className="font-actions">
        <Button variant="quiet" onClick={close}>
          목록으로
        </Button>
        <Button variant="quiet" disabled={busy} onClick={() => run({ action: 'retry' })}>
          다시 시도
        </Button>
        <Button
          variant="accent"
          disabled={locked || !dirty}
          onClick={() =>
            state &&
            run({
              action: 'share',
              folderId: state.folderId,
              revision,
              fonts: [...selection].map(([name, id]) => ({ name, id })),
            })
          }
        >
          선택 적용
        </Button>
      </div>
    </>
  )
}
