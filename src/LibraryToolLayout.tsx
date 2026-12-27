import type { ReactNode } from 'react'

export function LibraryToolLayout({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <>
      <div className="library-detail library-tools">{children}</div>
      <footer className="library-actions library-tool-footer">{actions}</footer>
    </>
  )
}
