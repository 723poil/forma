import { useState, type ReactNode } from 'react'
import {
  Ellipsis,
  History,
  FolderOpen,
  FileJson,
  ChevronUp,
  ChevronDown,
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
import type { Catalog, DesignFile, Organize, FileAction } from './api/projects.ts'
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
  external?: (action: FileAction, file?: DesignFile) => void
  utilities: ReactNode
  children: ReactNode
}
function Cover({ file }: { file: DesignFile }) {
  const [failed, setFailed] = useState(false)
  const query = file.id.startsWith('copy:') ? 'copy=' + file.id.slice(5) : 'project=' + file.id
  return (
    <span className="cover">
      {file.error || failed ? (
        <FileText />
      ) : (
        <img
          alt=""
          loading="lazy"
          src={'/api/cover?' + query + '&revision=' + file.revision}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}
function modified(time: number) {
  if (!time) return '—'
  const minutes = Math.floor((Date.now() - time) / 60000)
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return minutes + '분 전'
  if (minutes < 1440) return Math.floor(minutes / 60) + '시간 전'
  return new Date(time).toLocaleDateString('ko-KR')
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
  external,
  utilities,
  children,
}: Props) {
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<Editor>()
  const [value, setValue] = useState('')
  const folder = data.folders.find((f) => f.id === view)
  const [collapsed, collapse] = useState(false)
  const [sort, order] = useState('최근 수정순')
  const [more, menu] = useState('')
  const [below, setBelow] = useState(false)
  const [selected, setSelected] = useState('')
  const folderName = (f: DesignFile) =>
    f.location?.folder ?? data.folders.find((p) => p.id === f.folder)?.name ?? '미분류'
  const visible = data.files.filter(
    (f) =>
      (view === 'trash'
        ? f.trash
        : !f.trash &&
          (view === 'all' ||
            (view === 'recent' && recent.includes(f.id)) ||
            view === f.folder ||
            (view === 'favorite' && f.favorite) ||
            (view === 'library' && f.library) ||
            (view === 'loose' && !f.folder && !f.location))) &&
      [f.name, folderName(f), f.location?.filename]
        .join(' ')
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  )
  visible.sort((a, b) =>
    sort === '이름순' ? a.name.localeCompare(b.name, 'ko') : b.modified - a.modified,
  )
  if (view === 'recent') visible.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id))
  const active = visible.find((f) => f.id === selected) ?? visible[0]
  const recentFiles =
    view === 'all' && !search ? recent.flatMap((id) => visible.filter((f) => f.id === id)) : []
  function choose(id: string) {
    menu('')
    select(id)
    setEdit(undefined)
    setSearch('')
  }
  function start(action: Editor, name = '') {
    menu('')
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
  function recoverFile(f: DesignFile) {
    if (!external) return null
    return (
      <Button
        variant="quiet"
        disabled={busy}
        onClick={() => external(f.download ? 'resume' : 'reconnect', f)}
      >
        {f.download ? '다시 시도' : '다시 찾기…'}
      </Button>
    )
  }
  function actions(f: DesignFile, key: string) {
    const expanded = more === key
    return (
      <div
        className="file-more"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) menu('')
        }}
        onKeyDown={(e) => {
          if (expanded && e.key === 'Escape') {
            e.stopPropagation()
            menu('')
            e.currentTarget.querySelector('button')?.focus()
          }
        }}
      >
        <Button
          title="더보기"
          aria-expanded={expanded}
          onClick={(e) => {
            setBelow(e.currentTarget.getBoundingClientRect().top < (external ? 285 : 190))
            menu(expanded ? '' : key)
          }}
        >
          <Ellipsis />
        </Button>
        {expanded && (
          <div className={below ? 'file-popup below' : 'file-popup'}>
            {external && (
              <>
                {f.location && (
                  <Button
                    disabled={busy || !!f.error}
                    onClick={() => {
                      menu('')
                      external('reveal', f)
                    }}
                  >
                    <FolderOpen />
                    Finder에서 보기
                  </Button>
                )}
                {f.location && (
                  <Button
                    disabled={busy || current === f.id}
                    onClick={() => {
                      menu('')
                      external('reconnect', f)
                    }}
                  >
                    <FolderInput />
                    다시 찾기…
                  </Button>
                )}
                {!f.location && (
                  <Button
                    disabled={busy || !!f.error}
                    onClick={() => {
                      menu('')
                      external('move', f)
                    }}
                  >
                    <FolderInput />
                    공유 폴더로 이동…
                  </Button>
                )}
                {(recent.includes(f.id) || f.location) && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      menu('')
                      external('forget', f)
                    }}
                  >
                    <X />
                    최근 작업에서 지우기
                  </Button>
                )}
              </>
            )}
            {!f.location && (
              <>
                <Button disabled={busy} onClick={() => start({ mode: 'move', file: f }, f.folder)}>
                  <FolderInput />
                  파일 이동
                </Button>
                <Button
                  disabled={busy || !!f.error}
                  onClick={() => start({ mode: 'rename', file: f }, f.name)}
                >
                  <Pencil />
                  파일 이름 변경
                </Button>
                <Button
                  disabled={busy || !!f.error}
                  onClick={() => start({ mode: 'duplicate', file: f }, f.name + ' 사본')}
                >
                  <Copy />
                  파일 복제
                </Button>
                <Button
                  disabled={busy || (f.id === current && f.id !== 'workspace')}
                  onClick={() => {
                    menu('')
                    change({ action: 'trash', id: f.id, value: true })
                  }}
                >
                  <Trash2 />
                  휴지통으로 이동
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    )
  }
  function recentList() {
    if (!active || !external) return null
    return (
      <section className="shared-recent" aria-label="최근 작업 목록">
        {visible.some((f) => f.download) && (
          <p role="status">Finder에서 다운로드를 마친 뒤 다시 시도하세요.</p>
        )}
        <div className="shared-head">
          <span>문서</span>
          <span>저장 위치</span>
          <span>수정일</span>
        </div>
        {visible.map((f) => (
          <div key={f.id} className="shared-row" data-selected={active.id === f.id}>
            <Button
              className="shared-choice"
              disabled={busy}
              aria-pressed={active.id === f.id}
              onClick={() => setSelected(f.id)}
              onDoubleClick={() => !f.error && open(f.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !f.error) {
                  e.preventDefault()
                  open(f.id)
                }
              }}
            >
              <span>
                {f.location ? <FileJson /> : <FileText />}
                <span>
                  <strong>{f.name}</strong>
                  <small className={f.error ? 'error' : ''}>
                    {f.error || f.location?.filename || '로컬 프로젝트'}
                  </small>
                </span>
              </span>
              <span title={folderName(f)}>
                <Folder />
                {f.location ? '' : '이 Mac / '}
                {folderName(f)}
              </span>
              <small>{modified(f.modified)}</small>
            </Button>
            <div className="shared-command">
              {!f.location && !f.error && (
                <Button
                  variant="quiet"
                  className="move-to-file"
                  disabled={busy}
                  onClick={() => external('move', f)}
                >
                  공유 폴더로 이동…
                </Button>
              )}
              {f.location && f.error && recoverFile(f)}
            </div>
            {actions(f, 'location-' + f.id)}
          </div>
        ))}
        <div className="shared-summary">
          <div>
            <strong>{active.location?.filename || active.name}</strong>
            <small>
              {active.location ? '' : '이 Mac / '}
              {folderName(active)}
            </small>
            {active.location && <small>최근 작업에서 지워도 Finder의 파일은 남습니다.</small>}
          </div>
          {active.location && (
            <Button
              variant="quiet"
              disabled={busy || !!active.error}
              onClick={() => external('reveal', active)}
            >
              Finder에서 보기
            </Button>
          )}
          <Button variant="accent" disabled={busy || !!active.error} onClick={() => open(active.id)}>
            열기
          </Button>
        </div>
      </section>
    )
  }
  function list() {
    if (!visible.length) return null
    return (
      <section aria-label="파일 목록">
        <div className="file-heading">
          <h3>파일 목록</h3>
          <Select aria-label="정렬" value={sort} onChange={(e) => order(e.target.value)}>
            <option>최근 수정순</option>
            <option>이름순</option>
          </Select>
        </div>
        <div className="file-columns">
          <span>파일 이름</span>
          <span>{external ? '저장 위치' : '프로젝트'}</span>
          <span>페이지</span>
          <span>크기</span>
          <span>수정일</span>
        </div>
        {visible.map((f) => (
          <div className="file-line" key={f.id}>
            <Button
              className="project-row"
              data-project={f.id}
              title={f.location ? f.location.folder + '/' + f.location.filename : f.id}
              disabled={busy || !!f.error || f.trash}
              onClick={() => open(f.id)}
            >
              <span className="doc-title">
                <Cover key={f.revision} file={f} />
                <strong>{f.name}</strong>
                {f.id === current && <em>열려 있음</em>}
              </span>
              <small title={folderName(f)}>{folderName(f)}</small>
              <small>{f.error ?? f.pages + '개'}</small>
              <small>
                {f.bytes < 1048576
                  ? Math.ceil(f.bytes / 1024) + ' KiB'
                  : (f.bytes / 1048576).toFixed(1) + ' MiB'}
              </small>
              <small>{modified(f.modified)}</small>
            </Button>
            <div className={f.location && f.error ? 'file-tools broken-link' : 'file-tools'}>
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
                  {external && f.location && f.error ? (
                    recoverFile(f)
                  ) : (
                    <Button
                      title="즐겨찾기"
                      aria-pressed={f.favorite}
                      disabled={busy}
                      onClick={() => change({ action: 'favorite', id: f.id, value: !f.favorite })}
                    >
                      <Star fill={f.favorite ? 'currentColor' : 'none'} />
                    </Button>
                  )}
                  {actions(f, 'row' + f.id)}
                </>
              )}
            </div>
          </div>
        ))}
      </section>
    )
  }
  const heading =
    folder?.name ??
    (
      {
        all: '전체 파일',
        recent: '최근 작업',
        favorite: '즐겨찾기',
        library: '라이브러리',
        loose: '미분류',
        trash: '휴지통',
      } as Record<string, string>
    )[view]
  return (
    <div className="file-home">
      <nav aria-label="작업 공간">
        <div className="home-brand">
          <svg aria-hidden="true" width="30" height="30" viewBox="100 100 824 824">
            <rect x="100" y="100" width="824" height="824" rx="184" fill="var(--accent)" />
            <path fill="#fff8f6" d="M315 287H813L716 433H218Z M387 496H686L387 768Z" />
          </svg>
          Forma
        </div>
        <Button aria-pressed={view === 'all'} onClick={() => choose('all')}>
          <Files />
          전체 파일
        </Button>
        {external && (
          <Button aria-pressed={view === 'recent'} onClick={() => choose('recent')}>
            <History />
            최근 작업
          </Button>
        )}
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
        <strong>프로젝트</strong>
        {data.folders.map((f) => (
          <Button key={f.id} aria-pressed={view === f.id} onClick={() => choose(f.id)}>
            <Folder />
            {f.name}
          </Button>
        ))}
        <Button className="folder-add" onClick={() => start({ mode: 'folder' })}>
          <FolderPlus />새 프로젝트
        </Button>
        <div className="file-utilities">{utilities}</div>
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
            <div className="file-header">
              <h1>{heading}</h1>
              {view === 'recent' && external ? (
                <Button disabled={busy} variant="accent" onClick={() => external('open')}>
                  파일 열기…
                </Button>
              ) : (
                view !== 'trash' && children
              )}
            </div>
            {folder && (
              <div className="folder-head">
                <strong>프로젝트 설정</strong>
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

            <label className="file-search">
              <Search />
              <Input
                type="search"
                placeholder={external ? '파일 이름이나 저장 위치로 검색' : '파일이나 프로젝트 검색'}
                aria-label="파일 검색"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            {recentFiles.length > 0 && (
              <section aria-label="최근 작업">
                <div className="file-heading">
                  <h3>최근 작업</h3>
                  <Button
                    aria-label="최근 작업 펼치기"
                    aria-expanded={!collapsed}
                    onClick={() => collapse(!collapsed)}
                  >
                    {collapsed ? <ChevronDown /> : <ChevronUp />}
                  </Button>
                </div>
                {!collapsed && (
                  <div className="recent-grid">
                    {recentFiles.slice(0, 3).map((f) => (
                      <div key={f.id}>
                        <Button
                          className="recent-card"
                          data-recent={f.id}
                          disabled={busy || !!f.error}
                          onClick={() => open(f.id)}
                        >
                          <Cover key={f.revision} file={f} />
                          <strong>{f.name}</strong>
                          <small>
                            {folderName(f)}　/　{modified(f.modified)}
                          </small>
                        </Button>
                        {actions(f, 'recent' + f.id)}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
            {view === 'recent' ? recentList() : list()}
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
