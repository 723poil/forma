import { useState, type ReactNode } from 'react'
import { CircleQuestionMark } from 'lucide-react'
import { IconButton } from '../packages/design-system/index.ts'

export function HelpRow({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="help-row">
        <strong>{title}</strong>
        <IconButton label={title + ' 도움말'} aria-expanded={open} onClick={() => setOpen(!open)}>
          <CircleQuestionMark size={16} />
        </IconButton>
        {action}
      </div>
      {open && <div className="help-note">{children}</div>}
    </>
  )
}
