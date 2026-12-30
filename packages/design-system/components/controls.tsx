import { Tooltip } from './tooltip.tsx'
import { useState, type ComponentProps } from 'react'

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'ghost' | 'segment' | 'accent' | 'quiet'
}
export function Button({ variant = 'ghost', className = '', ...props }: ButtonProps) {
  return <button type="button" className={variant + ' ' + className} {...props} />
}
export function IconButton({ label, ...props }: ButtonProps & { label: string }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  return (
    <>
      <Button
        title={label}
        aria-label={label}
        onFocus={(e) => setAnchor(e.currentTarget)}
        onBlur={() => setAnchor(null)}
        onPointerEnter={(e) => setAnchor(e.currentTarget)}
        onPointerLeave={() => setAnchor(null)}
        onPointerDown={() => setAnchor(null)}
        {...props}
      />
      {anchor && !props.disabled && <Tooltip label={label} anchor={anchor} />}
    </>
  )
}
export function Toggle({
  label,
  detail,
  ...props
}: ComponentProps<'input'> & { label: string; detail: string }) {
  return (
    <label className="ds-toggle">
      <span>
        {label}
        <small>{detail}</small>
      </span>
      <input {...props} type="checkbox" role="switch" aria-label={label} />
    </label>
  )
}
