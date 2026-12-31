import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Input, Select } from '../packages/design-system/index.ts'
import { fontName, isLocalFont, type LocalFont } from './fontNames.ts'
import {
  fontFiles,
  fontImpact,
  registerFiles,
  registeredFonts,
  removeFont,
  snapshotFonts,
} from './localFonts.ts'

export function FontSelect({
  value,
  references,
  disabled,
  onChange,
  children,
  title,
  inline = false,
}: {
  value: string
  references: LocalFont[]
  disabled?: boolean
  onChange: (font: string) => void
  children: ReactNode
  title?: string
  inline?: boolean
}) {
  const file = useRef<HTMLInputElement>(null)
  const [fonts, setFonts] = useState(registeredFonts)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const refresh = () => setFonts(registeredFonts())
    window.addEventListener('forma-fonts', refresh)
    return () => window.removeEventListener('forma-fonts', refresh)
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 4000)
    return () => clearTimeout(timer)
  }, [message])
  const missing = references.filter((name) => !fonts.includes(name))
  const notice =
    message ||
    (missing.length ? missing.map(fontName).join(', ') + ' 대신 Pretendard로 표시합니다.' : '')
  async function choose(next: string) {
    setMessage('')
    if (next === 'register') return file.current?.click()
    if (next.startsWith('remove:')) {
      const name = next.slice(7)
      if (!isLocalFont(name)) return
      const info = snapshotFonts().get(name)?.info
      if (!info) return
      try {
        const { projects, unchecked } = await fontImpact(name)
        const details = [
          fontName(name) + ' 등록을 해제할까요?',
          projects.length ? '사용 중인 문서: ' + projects.map((p) => p.name).join(', ') : '',
          unchecked.length ? '확인하지 못한 문서 ' + unchecked.length + '개' : '',
          '이 컴퓨터의 모든 프로젝트에서 이 글꼴을 Pretendard로 표시합니다.',
        ]
        if (window.confirm(details.filter(Boolean).join('\n'))) await removeFont(info)
      } catch {
        setMessage('사용 문서와 글꼴 등록을 다시 확인하세요.')
      }
      return
    }
    onChange(next)
  }
  const select = (
    <Select
      aria-label="서체"
      title={title ?? fontName(value)}
      disabled={disabled}
      value={value}
      onChange={(e) => choose(e.target.value)}
    >
      {children}
      {missing.map((name) => (
        <option key={name} value={name} disabled>
          {fontName(name)} (없음)
        </option>
      ))}
      <optgroup label="로컬 글꼴">
        {fonts.map((name) => (
          <option value={name} key={name}>
            {fontName(name)}
          </option>
        ))}
        <option value="register">글꼴 등록…</option>
      </optgroup>
      {!!fonts.length && (
        <optgroup label="등록 해제">
          {fonts.map((name) => (
            <option key={name} value={'remove:' + name}>
              {fontName(name)} 해제…
            </option>
          ))}
        </optgroup>
      )}
    </Select>
  )
  return (
    <>
      {inline ? (
        <label className="style-font">
          <span aria-hidden="true">Aa</span>
          {select}
        </label>
      ) : (
        select
      )}
      <Input
        type="file"
        aria-label="로컬 글꼴 파일"
        hidden
        tabIndex={-1}
        ref={file}
        multiple
        accept={fontFiles}
        onChange={async (e) => {
          const files = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          const { added, errors } = await registerFiles(files)
          setMessage(
            [added.length ? added.join(', ') + ' 등록 완료. 서체 목록에서 선택하세요.' : '', ...errors]
              .filter(Boolean)
              .join(' '),
          )
        }}
      />
      {notice && (
        <span role="status" className={inline ? 'font-notice' : 'tips'}>
          {notice}
        </span>
      )}
    </>
  )
}
