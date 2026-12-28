import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Input, Select } from '../packages/design-system/index.ts'
import { fontName, isLocalFont, type LocalFont } from './fontNames.ts'
import { registerFont, registeredFonts, removeFont } from './localFonts.ts'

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
      if (
        isLocalFont(name) &&
        window.confirm(
          fontName(name) + ' 등록을 해제할까요? 이 글꼴을 쓰는 문서는 Pretendard로 표시됩니다.',
        )
      ) {
        try {
          await removeFont(name)
        } catch {
          setMessage('글꼴 등록을 해제할 수 없습니다.')
        }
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
        accept=".otf,.ttf,.woff,.woff2"
        onChange={async (e) => {
          const chosen = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (!chosen) return
          try {
            const name = await registerFont(chosen)
            setMessage(fontName(name) + ' 등록 완료. 서체 목록에서 선택하세요.')
          } catch (error) {
            setMessage(
              error instanceof DOMException
                ? '글꼴을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.'
                : (error as Error).message,
            )
          }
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
