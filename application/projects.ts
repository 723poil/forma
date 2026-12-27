import { randomUUID } from 'node:crypto'
import { projectPath, readExisting, write, Conflict } from '../store.ts'
import type { Doc } from '../src/model.ts'
import type { ProjectAction, ProjectRow } from '../src/api/projects.ts'
import { assignNew, catalog } from './catalog.ts'

export function listProjects(cli = false): ProjectRow[] {
  return catalog(cli)
    .files.filter((f) => !f.trash)
    .map(({ id, name, pages, error }) => ({ id, name, pages, ...(error ? { error } : {}) }))
}

export function currentProject(path: string, revision: string) {
  const current = readExisting(path)
  if (!revision || current.revision !== revision)
    throw new Conflict('원본이 변경되었습니다. 다시 열어 확인하세요.')
  return current.doc
}

export function createProject(doc: Doc, folder?: string) {
  const id = randomUUID()
  const { revision } = assignNew(id, folder, () => write(doc, null, projectPath(id, null)))
  return { id, name: doc.name, revision }
}

export function startProject(path: string, input: ProjectAction) {
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 200)
    throw Error('문서 이름을 1~200자로 입력하세요.')
  const name = input.name.trim()
  const keys = Object.keys(input).filter((k) => k !== 'folder')
  if (input.action === 'new' && keys.length === 2)
    return createProject(
      {
        version: 1,
        name,
        pages: [{ id: randomUUID(), name: '페이지 1', children: [] }],
      },
      input.folder,
    )
  if (input.action === 'save-as' && keys.length === 3 && typeof input.revision === 'string')
    return createProject({ ...currentProject(path, input.revision), name }, input.folder)
  throw Error('프로젝트 작업과 이름을 확인하세요.')
}
