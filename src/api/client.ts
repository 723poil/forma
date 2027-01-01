import { withoutUnusedImages } from '../sharedImages.ts'
import type { Operation } from '../ops.ts'
import type { report } from '../../application/plan.ts'
import type { Versions, HistoryAction, Difference, ConflictPair } from './history.ts'
import type {
  ProjectRow,
  ProjectAction,
  BundleInfo,
  Catalog,
  Organize,
  FileRequest,
  FileResult,
  FileLocation,
} from './projects.ts'
import type { SyncAction, SyncStatus, SyncPlan } from './sync.ts'
import type { Doc } from '../model.ts'
import type { Access } from './commands.ts'

import type { SharedFonts } from '../../application/sharedFonts.ts'

export type FontAction =
  | { action: 'status' | 'retry' | 'open' }
  | { action: 'allow'; enabled: boolean; folderId: string }
  | { action: 'share'; folderId: string; fonts: { name: string; id: string }[]; revision: string }

export function folderFonts(input: FontAction) {
  return request('fonts/shared', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forma-Fonts': '1' },
    body: JSON.stringify(input),
  }).then(json<SharedFonts>)
}

export type State = {
  fontNotice?: string
  doc: Doc
  revision: string
  filename: string
  figmaManifest?: string
  location?: FileLocation
  project: string
  start?: boolean
  hasWorkspace?: boolean
  copy?: string
}
function endpoint(action: string) {
  const params = new URLSearchParams(location.search)
  const scope = new URLSearchParams()
  for (const key of ['project', 'copy']) for (const value of params.getAll(key)) scope.append(key, value)
  return '/api/' + action + (scope.size ? '?' + scope : '')
}
function request(action: string, init?: RequestInit) {
  return fetch(endpoint(action), init)
}
export class SaveConflict extends Error {
  pair: ConflictPair
  constructor(message: string, pair: ConflictPair) {
    super(message)
    this.pair = pair
  }
}
async function json<T>(response: Response): Promise<T> {
  if (response.status === 413)
    throw Error(
      response.url.includes('/projects/')
        ? '이동용 파일은 144MiB까지 열 수 있습니다.'
        : '문서 크기는 최대 128MiB입니다.',
    )
  const body = await response.json()
  if (response.status === 409 && body.pair) throw new SaveConflict(body.error, body.pair)
  if (!response.ok) throw Error(body.error)
  return body
}
function put<T>(action: string, body: unknown) {
  return request(action, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(json<T>)
}
function postProject(action: string, body: string, revision?: string, folder?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (revision) headers.set('If-Match', revision)
  if (folder) headers.set('X-Forma-Folder', folder)
  return request('projects' + action, { method: 'POST', headers, body })
}
export const projectFiles = {
  external: (input: FileRequest) =>
    postProject('/external', JSON.stringify(input)).then(json<FileResult>),
  importDesign: (raw: string, folder: string) =>
    postProject('/import', raw, undefined, folder).then(json<{ id: string }>),
  catalog: () => request('projects/catalog').then(json<Catalog>),
  organize: (input: Organize) =>
    postProject('/catalog', JSON.stringify(input)).then(json<Catalog & { id: string }>),
  list: () => request('projects').then(json<ProjectRow[]>),
  create: (input: ProjectAction) => postProject('', JSON.stringify(input)).then(json<{ id: string }>),
  async pack(revision: string) {
    const response = await postProject('/pack', '{}', revision)
    if (!response.ok) throw Error((await response.json()).error)
    return response.blob()
  },
  check: (raw: string) => postProject('/check', raw).then(json<BundleInfo>),
  open: (raw: string, folder?: string) =>
    postProject('/open', raw, undefined, folder).then(json<{ id: string }>),
}
function postHistory<T>(body: HistoryAction) {
  return request('history', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(json<T>)
}
export const historyFiles = {
  list: () => request('history').then(json<Versions>),
  save: (label: string, revision: string) =>
    postHistory<{ id: string }>({ action: 'save', label, revision }),
  compare: (from: string, to: string, revision: string) =>
    postHistory<Difference>({ action: 'compare', from, to, revision }),
  restore: (id: string, revision: string) =>
    postHistory<{ revision: string; prior: string }>({ action: 'restore', id, revision }),
}
export const documents = {
  open: () => request('document'),
  plan: (ops: Operation[], revision: string) =>
    request('plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ops, revision }),
    }).then(json<ReturnType<typeof report>>),
  subscribe(onChange: () => void) {
    const events = new EventSource(endpoint('changes'))
    events.onmessage = onChange
    return events
  },
  async refresh(revision: string) {
    const response = await request('document', { headers: { 'If-None-Match': revision } })
    if (response.status !== 304) return json<State>(response)
  },
  save: (doc: Doc, revision: string) =>
    put<{ revision: string; fontWarning?: string }>('document', {
      doc: withoutUnusedImages(doc),
      revision,
    }),
  async import(bytes: ArrayBuffer, revision?: string) {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (revision) headers.set('If-Match', revision)
    return json<{ copy?: string }>(
      await request(revision ? 'restore' : 'import', { method: 'POST', headers, body: bytes }),
    )
  },
}
export const cliAccess = {
  load: () => request('cli-access').then(json<Access & { executable?: string | null }>),
  save: (input: Access) => put<Access>('cli-access', input),
}
export const librarySync = {
  status: () => request('library/sync').then(json<SyncStatus>),
  run: (input: SyncAction) =>
    request('library/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }).then(json<SyncPlan>),
}
