import { useLayoutEffect, useState, type ReactNode, type ComponentProps } from 'react'

export function Input(props: ComponentProps<'input'>) {
  return <input data-ui="input" {...props} />
}
export function Select(props: ComponentProps<'select'>) {
  return <select data-ui="select" {...props} />
}
export function Textarea(props: ComponentProps<'textarea'>) {
  return <textarea data-ui="textarea" {...props} />
}
export function NumberField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  min = -1e6,
  max = 1e6,
  step = 1,
}: {
  label: string
  value: number | undefined
  onChange: (v: number) => void
  prefix?: ReactNode
  suffix?: string
  min?: number
  max?: number
  step?: number
}) {
  const display = value === undefined ? '' : String(+value.toFixed(2))
  const [v, set] = useState(display)
  useLayoutEffect(() => set(display), [display])
  return (
    <label className="field" data-ui="number-field" title={label}>
      {prefix}
      <Input
        aria-label={label}
        type="number"
        placeholder={value === undefined ? '혼합' : undefined}
        value={v}
        step={step}
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            set(display)
            e.currentTarget.value = display
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          if (e.target.value === '' || e.target.value === display) return set(display)
          const num = Math.min(max, Math.max(min, +e.target.value))
          set(String(num))
          if (num !== value) onChange(num)
        }}
      />
      {suffix}
    </label>
  )
}
export function ColorPicker({
  samples,
  value,
  label,
  onChange,
}: {
  samples?: string[]
  value: string | undefined
  label: string
  onChange: (v: string) => void
}) {
  const colors = value === undefined ? [...new Set(samples)].slice(0, 4) : []
  const gradient = colors
    .map(
      (c, i) =>
        (c === 'none' ? 'var(--panel)' : c) +
        ' ' +
        (100 * i) / colors.length +
        '% ' +
        (100 * (i + 1)) / colors.length +
        '%',
    )
    .join(', ')
  return (
    <label className="field paint" data-ui="color-picker">
      <Input
        type="color"
        className={gradient ? 'mixed-color' : undefined}
        style={gradient ? { background: 'linear-gradient(120deg, ' + gradient + ')' } : undefined}
        aria-label={label + ' 선택'}
        value={value && value !== 'none' ? value : '#000000'}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      <Input
        aria-label={label}
        key={value}
        placeholder={value === undefined ? '혼합' : value === 'none' ? '없음' : undefined}
        defaultValue={value && value !== 'none' ? value.slice(1).toUpperCase() : ''}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const next = '#' + e.target.value.trim().replace('#', '').toUpperCase()
          if (/^#[a-f0-9]{6}$/i.test(next) && next !== value) onChange(next)
          else e.target.value = value && value !== 'none' ? value.slice(1).toUpperCase() : ''
        }}
      />
    </label>
  )
}
