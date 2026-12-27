import { randomUUID } from 'node:crypto'
import { base, managedProjects, projectPath, readExisting, write, Conflict } from '../store.ts'
import type { Doc } from '../src/model.ts'
import type { ProjectAction, ProjectRow } from '../src/api/projects.ts'
import { requireCommand } from './access.ts'

export function listProjects(cli = false): ProjectRow[] {
  const files = [{ id: 'workspace', path: base }, ...managedProjects()]
  const rows: ProjectRow[] = []
  for (const { id, path } of files) {
    if (cli) {
      try {
        requireCommand(path, 'get')
      } catch {
        continue
      }
    }
    try {
      const { doc } = readExisting(path)
      rows.push({ id, name: doc.name, pages: doc.pages.length })
    } catch {
      rows.push({
        id,
        name: id === 'workspace' ? '기본 작업' : '열 수 없는 문서',
        pages: 0,
        error: '파일을 확인하세요.',
      })
    }
  }
  return rows
}

export function currentProject(path: string, revision: string) {
  const current = readExisting(path)
  if (!revision || current.revision !== revision)
    throw new Conflict('원본이 변경되었습니다. 다시 열어 확인하세요.')
  return current.doc
}

export function createProject(doc: Doc) {
  const id = randomUUID()
  const { revision } = write(doc, null, projectPath(id, null))
  return { id, name: doc.name, revision }
}

export function startProject(path: string, input: ProjectAction) {
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 200)
    throw Error('문서 이름을 1~200자로 입력하세요.')
  const name = input.name.trim()
  const keys = Object.keys(input)
  if (input.action === 'new' && keys.length === 2)
    return createProject({
      version: 1,
      name,
      pages: [{ id: randomUUID(), name: '페이지 1', children: [] }],
    })
  if (input.action === 'save-as' && keys.length === 3 && typeof input.revision === 'string')
    return createProject({ ...currentProject(path, input.revision), name })
  throw Error('프로젝트 작업과 이름을 확인하세요.')
}
