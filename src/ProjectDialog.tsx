import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Copy, FilePlus2, FileText, Package, PackageOpen } from 'lucide-react'
import { Button, Dialog, Input } from '../packages/design-system/index.ts'
import { projectFiles, type State } from './api/client.ts'
import { maxBundleBytes, type BundleInfo, type ProjectRow } from './api/projects.ts'
import { dataURL, download } from './files.ts'
import { cycleFocus } from './NavigationControls.tsx'

const recentKey = 'forma.recent.v1'
function recentIds(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(recentKey) ?? '[]')
    if (Array.isArray(ids)) return [...new Set(ids.filter((id) => typeof id === 'string'))].slice(0, 8)
  } catch {
    /* The project list still works without browser storage. */
  }
  return []
}
function projectId(state: State) {
  return state.copy ? 'copy:' + state.copy : state.project
}
export function rememberProject(state: State) {
  const id = projectId(state)
  if (id === 'forma') return
  try {
    localStorage.setItem(
      recentKey,
      JSON.stringify([id, ...recentIds().filter((v) => v !== id)].slice(0, 8)),
    )
  } catch {
    /* Private browsing may disable local storage. */
  }
}
function navigate(id: string) {
  location.assign(
    id.startsWith('copy:')
      ? '?copy=' + encodeURIComponent(id.slice(5))
      : '?project=' + encodeURIComponent(id),
  )
}

function ImagePicker({ id, busy, select }: { id: string; busy: boolean; select: (file: File) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <Input
        ref={picker}
        hidden
        type="file"
        aria-label={id + ' 연결'}
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) select(file)
        }}
      />
      <Button disabled={busy} onClick={() => picker.current?.click()}>
        이미지 연결
      </Button>
    </>
  )
}

type Preview = { raw: string; info: BundleInfo }
export function ProjectDialog({ current, close }: { current?: State; close: () => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<ProjectRow[]>([])
  const [recent] = useState(recentIds)
  const [mode, setMode] = useState<'new' | 'save-as' | 'list'>('list')
  const [name, setName] = useState('')
  const [preview, show] = useState<Preview>()
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const id = current && projectId(current)
  useEffect(() => {
    let active = true
    projectFiles
      .list()
      .then((data) => {
        if (active) setRows(data)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  function back() {
    if (busy) return
    if (mode === 'list' && !preview) return close()
    setMode('list')
    show(undefined)
    fail('')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
      if (!current && e.key === 'Tab') cycleFocus(e, document.querySelector('.dialog')!)
      if (e.key === 'Escape' && !e.repeat) back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  async function run(task: () => Promise<void>) {
    if (busy) return
    fail('')
    setBusy(true)
    try {
      await task()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function inspect(file: File, asset?: string) {
    let raw: string
    if (asset && preview) {
      if (file.size > 10 * 1024 * 1024 || !/^image\/(png|jpeg|gif|webp)$/.test(file.type))
        throw Error('10MiB 이하의 PNG, JPEG, GIF, WebP 이미지를 선택하세요.')
      const bundle = JSON.parse(preview.raw)
      bundle.images[asset] = await dataURL(file)
      raw = JSON.stringify(bundle)
    } else {
      if (file.size > maxBundleBytes) throw Error('이동용 파일은 40MiB까지 열 수 있습니다.')
      raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    }
    if (new Blob([raw]).size > maxBundleBytes) throw Error('이동용 파일은 40MiB까지 열 수 있습니다.')
    const info = await projectFiles.check(raw)
    const images = JSON.parse(raw).images
    for (const item of info.images) {
      if (item.missing || (asset && asset !== item.id)) continue
      const image = new Image()
      image.src = images[item.id]
      try {
        await image.decode()
      } catch {
        throw Error(item.name + ' 이미지를 읽을 수 없습니다. 파일을 확인하세요.')
      }
    }
    show({ raw, info })
  }
  const recentRows = recent.flatMap((key) => rows.filter((r) => r.id === key))
  function group(label: string, items: ProjectRow[]) {
    if (!items.length) return null
    return (
      <section aria-label={label}>
        <h3>{label}</h3>
        {items.map((row) => (
          <Button
            key={row.id}
            data-project={row.id}
            title={row.id}
            className="project-row"
            disabled={busy || !!row.error}
            onClick={() => (row.id === id ? close() : navigate(row.id))}
          >
            <FileText />
            <span>
              <strong>{row.name}</strong>
              <small>
                {row.id === 'workspace'
                  ? '기본 작업'
                  : row.id.startsWith('copy:')
                    ? '사본 ' + row.id.slice(5, 13)
                    : row.id.slice(0, 8)}{' '}
                / {row.error ?? '페이지 ' + row.pages + '개'}
              </small>
            </span>
            {row.id === id ? <small>열려 있음</small> : <ChevronRight />}
          </Button>
        ))}
      </section>
    )
  }
  const info = preview?.info
  const missing = info?.images.filter((i) => i.missing).length
  const title = preview
    ? '이동용 파일 열기'
    : mode === 'new'
      ? '새 문서'
      : mode === 'save-as'
        ? '다른 이름으로 저장'
        : '프로젝트'
  return (
    <Dialog key={title} title={title} className="projects" busy={busy} close={back}>
      {!preview && mode === 'list' && error && <p role="alert">{error}</p>}
      {preview && info ? (
        <>
          <strong>{info.name}</strong>
          <p>
            페이지 {info.pages}개, 이미지 {info.images.length}개
          </p>
          {info.fonts.length > 0 && <p>기본 글꼴 {info.fonts.join(', ')}</p>}
          {info.localFonts.length > 0 && (
            <p>파일에 없는 {info.localFonts.join(', ')} 글꼴은 Forma 설치본에서 읽습니다.</p>
          )}
          {info.systemFonts.length > 0 && (
            <p>이 컴퓨터에 {info.systemFonts.join(', ')} 글꼴이 없으면 다른 글꼴로 보일 수 있습니다.</p>
          )}
          {!!missing && <p role="status">이미지 {missing}개를 연결하면 새 프로젝트로 열 수 있습니다.</p>}
          {info.images.map((item) => (
            <div key={item.id} className="asset-row">
              <span>
                {item.name}
                <small>{item.id}</small>
              </span>
              {item.missing ? (
                <ImagePicker
                  id={item.id}
                  busy={busy}
                  select={(file) => void run(() => inspect(file, item.id))}
                />
              ) : (
                <Check aria-label="연결됨" />
              )}
            </div>
          ))}
          <Button
            variant="primary"
            disabled={busy || !!missing}
            onClick={() => run(async () => navigate((await projectFiles.open(preview.raw)).id))}
          >
            새 프로젝트로 열기
          </Button>
        </>
      ) : mode !== 'list' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const action =
              mode === 'new'
                ? { action: mode, name }
                : { action: mode, name, revision: current!.revision }
            void run(async () => navigate((await projectFiles.create(action)).id))
          }}
        >
          <label>
            문서 이름
            <Input
              autoFocus
              value={name}
              maxLength={200}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {mode === 'save-as' && <p>원본을 남겨 두고 새 프로젝트에서 편집을 계속합니다.</p>}
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {mode === 'new' ? '만들기' : '저장'}
          </Button>
        </form>
      ) : (
        <>
          <div className="project-actions">
            <Button
              disabled={busy}
              onClick={() => {
                setMode('new')
                setName('')
                fail('')
              }}
            >
              <FilePlus2 />새 문서
            </Button>
            {current && (
              <Button
                disabled={busy}
                onClick={() => {
                  setMode('save-as')
                  setName(current.doc.name)
                  fail('')
                }}
              >
                <Copy />
                다른 이름으로 저장
              </Button>
            )}
            <Button disabled={busy} onClick={() => picker.current?.click()}>
              <PackageOpen />
              이동용 파일 열기
            </Button>
            {current && (
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () =>
                    download(
                      await projectFiles.pack(current.revision),
                      current.doc.name + '.forma.json',
                    ),
                  )
                }
              >
                <Package />
                이동용 파일 저장
              </Button>
            )}
          </div>
          <Input
            type="file"
            hidden
            ref={picker}
            aria-label="이동용 파일"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void run(() => inspect(file))
            }}
          />
          {group('최근 작업', recentRows)}
          {group(
            recentRows.length ? '다른 문서' : '이 컴퓨터의 문서',
            rows.filter((r) => !recent.includes(r.id)),
          )}
        </>
      )}
      {(preview || mode !== 'list') && error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
