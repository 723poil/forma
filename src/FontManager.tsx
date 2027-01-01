import { useEffect, useMemo, useRef, useState } from 'react'
import { FontSharing } from './FontSharing.tsx'
import { Plus } from 'lucide-react'
import { Button, Input, SegmentedControl } from '../packages/design-system/index.ts'
import type { Doc } from './model.ts'
import {
  fontName,
  fontStack,
  fontUsage,
  isLocalFont,
  type LocalFont,
  type RegisteredFont,
  type FontImpact,
} from './fontNames.ts'
import {
  fontFiles,
  fontImpact,
  refreshFonts,
  registerFiles,
  removeFont,
  snapshotFonts,
} from './localFonts.ts'

const sample = '바람이 머무는 곳  Forma 123'
function weight(face: RegisteredFont) {
  return face.range?.join('–') ?? String(face.weight)
}

type Props = {
  doc: Doc
  current: string
  folder?: string
  filename: string
  revision: string
  saving: boolean
}
export function FontManager({ doc, current, folder, filename, revision, saving }: Props) {
  const [sharing, share] = useState(false)
  const shareButton = useRef<HTMLButtonElement>(null)
  const [fonts, setFonts] = useState(snapshotFonts)
  const used = useMemo(() => [...fontUsage(doc).keys()].filter(isLocalFont), [doc])
  const missing = used.filter((name) => !fonts.has(name))
  const [tab, select] = useState(0)
  const [query, search] = useState('')
  const [preview, change] = useState(sample)
  const [busy, wait] = useState('')
  const [message, report] = useState('')
  const [errors, warn] = useState<string[]>([])
  const [removal, confirm] = useState<{ face: RegisteredFont; impact: FontImpact }>()
  const upload = useRef<HTMLInputElement>(null)
  const reconnect = useRef<LocalFont>(undefined)
  const previous = useRef<LocalFont>(undefined)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const update = () => setFonts(snapshotFonts())
    window.addEventListener('forma-fonts', update)
    refreshFonts().then(update, () => warn(['글꼴 목록을 불러올 수 없습니다.']))
    return () => window.removeEventListener('forma-fonts', update)
  }, [])

  function pick(name?: LocalFont) {
    reconnect.current = name
    upload.current!.multiple = !name
    upload.current!.click()
  }

  async function add(files: File[]) {
    if (!files.length) return
    list.current?.scrollTo(0, 0)
    wait('글꼴 등록 중…')
    warn([])
    report('')
    const { added, errors } = await registerFiles(files, reconnect.current)
    wait('')
    warn(errors)
    if (added.length) {
      report(added.length + '개 등록 완료\n' + added.join(', '))
      search('')
      select(reconnect.current ? 1 : 0)
      list.current?.scrollTo(0, 0)
    }
  }

  async function inspect(face: RegisteredFont) {
    previous.current = face.name
    warn([])
    report('')
    wait('사용 중인 문서 확인 중…')
    try {
      const impact = await fontImpact(face.name)
      impact.projects = impact.projects.filter((p) => p.id !== current)
      impact.unchecked = impact.unchecked.filter((id) => id !== current)
      if (used.includes(face.name)) impact.projects.unshift({ id: current, name: doc.name })
      confirm({ face, impact })
    } catch {
      warn(['사용 중인 문서를 확인하지 못했습니다. 등록을 유지합니다.'])
    } finally {
      wait('')
    }
  }

  function cancel() {
    confirm(undefined)
  }
  async function remove(face: RegisteredFont) {
    wait('등록 해제 중…')
    try {
      await removeFont(face)
      report(fontName(face.name) + ' 등록을 해제했습니다.')
    } catch {
      warn(['등록을 해제하지 못했습니다. 글꼴 목록을 다시 확인하세요.'])
      await refreshFonts().catch(() => undefined)
    } finally {
      wait('')
      previous.current = undefined
      confirm(undefined)
      requestAnimationFrame(() => list.current?.focus())
    }
  }
  if (removal) {
    const { face, impact } = removal
    return (
      <div
        className="font-impact"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            if (!busy) cancel()
          }
        }}
      >
        <h3>{fontName(face.name)} 등록을 해제할까요?</h3>
        <p>이 작업 공간에서 사용하는 문서 {impact.projects.length}개</p>
        {!!impact.projects.length && (
          <ul>
            {impact.projects.map(({ id, name }) => (
              <li key={id}>
                {name}
                {id === current && ' (현재 문서)'}
              </li>
            ))}
          </ul>
        )}
        {!!impact.unchecked.length && <p role="alert">확인하지 못한 문서 {impact.unchecked.length}개</p>}
        <p>이 컴퓨터의 모든 프로젝트에 적용됩니다. 원본 파일과 문서는 유지됩니다.</p>
        <div className="font-actions">
          <Button variant="quiet" autoFocus disabled={!!busy} onClick={cancel}>
            취소
          </Button>
          <Button variant="accent" disabled={!!busy} onClick={() => remove(face)}>
            등록 해제
          </Button>
        </div>
      </div>
    )
  }

  if (sharing && folder)
    return (
      <FontSharing
        folder={folder}
        filename={filename}
        used={used}
        fonts={fonts}
        revision={revision}
        saving={saving}
        close={() => {
          share(false)
          requestAnimationFrame(() => shareButton.current?.focus())
        }}
      />
    )

  const term = query.trim().normalize('NFC').toLowerCase()
  const matches = (text: string) => text.toLowerCase().includes(term)
  const groups = new Map<string, RegisteredFont[]>()
  if (tab !== 2) {
    for (const { info } of fonts.values()) {
      if (tab === 1 && !used.includes(info.name)) continue
      if (!matches([info.family, fontName(info.name), info.style, weight(info)].join(' '))) continue
      if (!groups.has(info.family)) groups.set(info.family, [])
      groups.get(info.family)!.push(info)
    }
  }
  const absent = tab === 0 ? [] : missing.filter((name) => matches(fontName(name)))
  const empty = !fonts.size && !used.length
  return (
    <>
      <div className="font-tools">
        {!empty && (
          <SegmentedControl label="글꼴 범위">
            {['등록 ' + fonts.size, '이 문서 ' + used.length, '누락 ' + missing.length].map(
              (label, i) => (
                <Button
                  key={i}
                  variant="segment"
                  aria-pressed={tab === i}
                  onClick={() => {
                    select(i)
                    search('')
                    list.current?.scrollTo(0, 0)
                  }}
                >
                  {label}
                </Button>
              ),
            )}
          </SegmentedControl>
        )}
        {folder && (
          <Button ref={shareButton} variant="quiet" disabled={!!busy} onClick={() => share(true)}>
            글꼴 공유
          </Button>
        )}
        <Button variant="accent" disabled={!!busy} onClick={() => pick()}>
          <Plus />
          글꼴 등록
        </Button>
        <Input
          type="file"
          hidden
          ref={upload}
          multiple
          accept={fontFiles}
          aria-label="등록할 글꼴 파일"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            add(files)
          }}
        />
      </div>
      {!empty && (
        <div className="font-inputs">
          <Input
            aria-label="글꼴 검색"
            type="search"
            placeholder="패밀리, 이름, 굵기 검색"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              list.current?.scrollTo(0, 0)
            }}
          />
          {tab !== 2 && (
            <Input
              aria-label="미리보기 문구"
              placeholder={sample}
              value={preview}
              onChange={(e) => change(e.target.value)}
              maxLength={100}
            />
          )}
        </div>
      )}
      <div className="font-list" ref={list} tabIndex={0} aria-label="로컬 글꼴 목록">
        {(busy || message) && <p role="status">{busy || message}</p>}
        {errors.map((error, i) => (
          <p role="alert" key={i}>
            {error}
          </p>
        ))}
        {absent.map((name) => (
          <div className="font-missing" key={name}>
            <div>
              <strong>{fontName(name)}</strong>
              <p>누락, Pretendard로 표시합니다.</p>
            </div>
            <Button
              variant="quiet"
              disabled={!!busy}
              aria-label={fontName(name) + ' 글꼴 등록'}
              onClick={() => pick(name)}
            >
              글꼴 등록
            </Button>
          </div>
        ))}
        {[...groups]
          .sort(([a], [b]) => a.localeCompare(b, 'ko'))
          .map(([family, faces]) => (
            <div key={family}>
              <h3>{family}</h3>
              {faces
                .sort((a, b) => a.weight - b.weight || a.style.localeCompare(b.style))
                .map((face) => {
                  const name = fontName(face.name)
                  return (
                    <div key={face.name} className="font-face">
                      <div>
                        <strong>
                          {name}
                          {!name.includes(face.style) && ' ' + face.style} / {weight(face)}
                        </strong>
                        {used.includes(face.name) && <span>사용 중</span>}
                        <Button
                          aria-label={name + ' 등록 해제'}
                          disabled={!!busy}
                          ref={(button) => {
                            if (button && previous.current === face.name && !busy) {
                              previous.current = undefined
                              button.focus()
                            }
                          }}
                          onClick={() => inspect(face)}
                        >
                          등록 해제
                        </Button>
                      </div>
                      <div
                        className="font-sample"
                        style={{ fontFamily: fontStack(face.name), fontWeight: face.weight }}
                      >
                        {preview || sample}
                      </div>
                    </div>
                  )
                })}
            </div>
          ))}
        {!groups.size && !absent.length && !busy && (
          <div className="font-empty">
            <strong>
              {term
                ? '검색 결과가 없습니다.'
                : [
                    '등록한 글꼴이 없습니다.',
                    '이 문서에서 사용하는 로컬 글꼴이 없습니다.',
                    '누락된 글꼴이 없습니다.',
                  ][tab]}
            </strong>
            {empty && <p>TTF, OTF, WOFF, WOFF2 파일을 선택하세요. 파일당 최대 64MiB</p>}
          </div>
        )}
      </div>
      {!empty && (
        <p className="font-hint">
          {tab === 2
            ? '문서에 저장한 이름으로 선택한 파일을 등록합니다.'
            : '여러 파일을 선택할 수 있습니다. 파일당 최대 64MiB'}
        </p>
      )}
    </>
  )
}
