import { useState, type ReactNode } from 'react'
import {
  Folder,
  FolderPlus,
  Files,
  FileText,
  Star,
  Trash2,
  Search,
  Library,
  RotateCcw,
  Pencil,
  Copy,
  FolderInput,
  X,
} from 'lucide-react'
import { Button, Input, Select } from '../packages/design-system/index.ts'
import type { Catalog, DesignFile, Organize } from './api/projects.ts'
import './workspace.css'

type Editor =
  | { mode: 'folder' | 'rename-folder' | 'remove-folder' }
  | { mode: 'rename' | 'duplicate' | 'move'; file: DesignFile }
type Props = {
  catalogState: 'loading' | 'ready' | 'failed'
  data: Catalog
  current?: string
  recent: string[]
  busy: boolean
  view: string
  select: (id: string) => void
  open: (id: string) => void
  change: (input: Organize, done?: (id: string) => void) => void
  children: ReactNode
}
export function Workspace({
  catalogState,
  data,
  current,
  recent,
  busy,
  view,
  select,
  open,
  change,
  children,
}: Props) {
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<Editor>()
  const [value, setValue] = useState('')
  const folder = data.folders.find((f) => f.id === view)
  const visible = data.files.filter(
    (f) =>
      (view === 'trash'
        ? f.trash
        : !f.trash &&
          (view === 'all' ||
            view === f.folder ||
            (view === 'favorite' && f.favorite) ||
            (view === 'library' && f.library) ||
            (view === 'loose' && !f.folder))) &&
      f.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  )
  const recentFiles =
    view === 'all' && !search ? recent.flatMap((id) => visible.filter((f) => f.id === id)) : []
  function choose(id: string) {
    select(id)
    setEdit(undefined)
    setSearch('')
  }
  function start(action: Editor, name = '') {
    setEdit(action)
    setValue(name)
  }
  function submit() {
    if (!edit) return
    const done = (id: string) => {
      setEdit(undefined)
      if (edit.mode === 'folder') choose(id)
      if (edit.mode === 'remove-folder') choose('all')
    }
    if (edit.mode === 'folder') change({ action: 'folder', name: value }, done)
    else if (edit.mode === 'rename-folder') change({ action: edit.mode, name: value, id: view }, done)
    else if (edit.mode === 'remove-folder') change({ action: edit.mode, id: view }, done)
    else if ('file' in edit) {
      const id = edit.file.id
      if (edit.mode === 'move') change({ action: 'move', id, folder: value }, done)
      else change({ action: edit.mode, id, name: value, revision: edit.file.revision! }, done)
    }
  }
  function group(label: string, rows: DesignFile[]) {
    if (!rows.length) return null
    return (
      <section aria-label={label}>
        <h3>{label}</h3>
        {rows.map((f) => {
          const parent = data.folders.find((folder) => folder.id === f.folder)
          const tag = f.id === 'workspace' ? '기본 작업' : f.id.replace('copy:', '').slice(0, 8)
          return (
            <div className="file-line" key={f.id}>
              <Button
                className="project-row"
                data-project={f.id}
                title={f.id}
                disabled={busy || !!f.error || f.trash}
                onClick={() => open(f.id)}
              >
                <FileText />
                <span>
                  <strong>{f.name}</strong>
                  <small>
                    {parent?.name ?? '미분류'} / {tag} /{' '}
                    {f.error ??
                      '페이지 ' +
                        f.pages +
                        '개 / ' +
                        (f.bytes < 1048576
                          ? Math.ceil(f.bytes / 1024) + ' KiB'
                          : (f.bytes / 1048576).toFixed(1) + ' MiB')}
                  </small>
                </span>
                {f.id === current && <small>열려 있음</small>}
              </Button>
              <div className="file-tools">
                {f.trash ? (
                  <Button
                    title="복원"
                    disabled={busy}
                    onClick={() => change({ action: 'trash', id: f.id, value: false })}
                  >
                    <RotateCcw />
                    복원
                  </Button>
                ) : (
                  <>
                    <Button
                      title="즐겨찾기"
                      aria-pressed={f.favorite}
                      disabled={busy}
                      onClick={() => change({ action: 'favorite', id: f.id, value: !f.favorite })}
                    >
                      <Star fill={f.favorite ? 'currentColor' : 'none'} />
                    </Button>
                    <Button
                      title="파일 이동"
                      disabled={busy}
                      onClick={() => start({ mode: 'move', file: f }, f.folder)}
                    >
                      <FolderInput />
                    </Button>
                    <Button
                      title="파일 이름 변경"
                      disabled={busy || !!f.error}
                      onClick={() => start({ mode: 'rename', file: f }, f.name)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      title="파일 복제"
                      disabled={busy || !!f.error}
                      onClick={() => start({ mode: 'duplicate', file: f }, f.name + ' 사본')}
                    >
                      <Copy />
                    </Button>
                    {f.id !== 'workspace' && (
                      <Button
                        title="휴지통으로 이동"
                        disabled={busy || f.id === current}
                        onClick={() => change({ action: 'trash', id: f.id, value: true })}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </section>
    )
  }
  return (
    <div className="file-home">
      <nav aria-label="작업 공간">
        <Button aria-pressed={view === 'all'} onClick={() => choose('all')}>
          <Files />
          전체 파일
        </Button>
        <Button aria-pressed={view === 'favorite'} onClick={() => choose('favorite')}>
          <Star />
          즐겨찾기
        </Button>
        <Button aria-pressed={view === 'library'} onClick={() => choose('library')}>
          <Library />
          라이브러리
        </Button>
        <Button aria-pressed={view === 'loose'} onClick={() => choose('loose')}>
          <FileText />
          미분류
        </Button>
        <Button aria-pressed={view === 'trash'} onClick={() => choose('trash')}>
          <Trash2 />
          휴지통
        </Button>
        <Button className="folder-add" onClick={() => start({ mode: 'folder' })}>
          <FolderPlus />새 프로젝트
        </Button>
        {data.folders.map((f) => (
          <Button key={f.id} aria-pressed={view === f.id} onClick={() => choose(f.id)}>
            <Folder />
            {f.name}
          </Button>
        ))}
      </nav>
      <div className="file-main">
        {edit ? (
          <form
            className="file-edit"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <label>
              {edit.mode === 'move'
                ? '이동할 프로젝트'
                : edit.mode === 'remove-folder'
                  ? folder?.name + ' 프로젝트를 삭제할까요?'
                  : 'file' in edit
                    ? '파일 이름'
                    : '프로젝트 이름'}
              {edit.mode === 'move' ? (
                <Select autoFocus value={value} onChange={(e) => setValue(e.target.value)}>
                  <option value="">미분류</option>
                  {data.folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              ) : (
                edit.mode !== 'remove-folder' && (
                  <Input
                    autoFocus
                    required
                    maxLength={200}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                )
              )}
            </label>
            <Button type="submit" variant="primary" disabled={busy}>
              {edit.mode === 'remove-folder' ? '삭제' : edit.mode === 'folder' ? '만들기' : '저장'}
            </Button>
            <Button type="button" disabled={busy} onClick={() => setEdit(undefined)}>
              <X />
              취소
            </Button>
          </form>
        ) : (
          <>
            {folder && (
              <div className="folder-head">
                <strong>{folder.name}</strong>
                <Button
                  title="프로젝트 이름 변경"
                  onClick={() => start({ mode: 'rename-folder' }, folder.name)}
                >
                  <Pencil />
                </Button>
                <Button title="빈 프로젝트 삭제" onClick={() => start({ mode: 'remove-folder' })}>
                  <Trash2 />
                </Button>
              </div>
            )}
            {view !== 'trash' && children}
            <label className="file-search">
              <Search />
              <Input
                type="search"
                placeholder="파일 검색"
                aria-label="파일 검색"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            {group('최근 작업', recentFiles)}
            {group(
              recentFiles.length ? '다른 문서' : '파일',
              visible.filter((f) => !recentFiles.includes(f)),
            )}
            {catalogState === 'loading' && (
              <div className="pending-files" role="status">
                파일 목록 불러오는 중…
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} aria-hidden="true">
                    <i />
                    <i />
                  </div>
                ))}
              </div>
            )}
            {catalogState === 'ready' && !visible.length && (
              <p>
                {search
                  ? '검색 결과가 없습니다.'
                  : view === 'trash'
                    ? '휴지통이 비어 있습니다.'
                    : '이곳에 파일이 없습니다.'}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
