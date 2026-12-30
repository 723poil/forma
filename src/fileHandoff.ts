import type { FileResult } from './api/projects.ts'
import type { State } from './api/client.ts'
import { pageKey, type PageView } from './navigation.ts'
import { registeredFonts } from './localFonts.ts'
import { entries } from './model.ts'
import { replaceTab } from './DocumentBar.tsx'
import { forgetRecent, projectURL } from './ProjectDialog.tsx'

type Handoff = { id: string; page?: string; ids?: string[]; notice?: string }
const key = 'forma.fileHandoff'
export function resumeFile(state: State) {
  if (!state.location) return
  try {
    const info: Handoff = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (info?.id !== state.project) return
    sessionStorage.removeItem(key)
    const page = state.doc.pages.find((p) => p.id === info.page)
    const valid = new Set(page && entries(page).map((e) => e.layer.id))
    return { ...info, page: page?.id, ids: info.ids?.filter((id) => valid.has(id)) }
  } catch {
    return
  }
}

export function switchFile(
  result: FileResult,
  replace?: string,
  selection?: { page: string; ids: string[]; snapshot: PageView },
) {
  const { id, name, location, notice, systemFonts } = result
  if (!id || !location || !name) return
  if (replace) {
    replaceTab(replace, { id, name })
    forgetRecent(replace)
  }
  const installed = registeredFonts().map((name) => name.slice(6))
  const fonts = systemFonts?.filter((name) => !installed.includes(name))
  const info: Handoff = {
    id,
    page: selection?.page,
    ids: selection?.ids,
    notice: [
      notice,
      fonts?.length ? '이 Mac에 없으면 대체되는 글꼴은 ' + fonts.join(', ') + '입니다.' : '',
    ]
      .filter(Boolean)
      .join(' '),
  }
  try {
    sessionStorage.setItem(key, JSON.stringify(info))
    if (selection)
      localStorage.setItem(
        pageKey({ project: id, filename: location.filename }, selection.page),
        JSON.stringify(selection.snapshot),
      )
  } catch {}
  window.location.replace(projectURL(id))
}
