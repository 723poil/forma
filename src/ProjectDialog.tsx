import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Figma, Plus, Package, PackageOpen, FolderOpen } from 'lucide-react'
import { Button, Dialog, Input } from '../packages/design-system/index.ts'
import { projectFiles, type State } from './api/client.ts'
import {
  maxBundleBytes,
  type BundleInfo,
  type Catalog,
  type FileAction,
  type DesignFile,
} from './api/projects.ts'
import { Workspace } from './Workspace.tsx'
import { dataURL, download } from './files.ts'
import { cycleFocus } from './NavigationControls.tsx'

import { ImportDialog } from './ImportDialog.tsx'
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
export function projectId(state: State) {
  return state.copy ? 'copy:' + state.copy : state.project
}
export function forgetRecent(id: string) {
  try {
    localStorage.setItem(recentKey, JSON.stringify(recentIds().filter((v) => v !== id)))
  } catch {}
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
export function navigate(id: string) {
  location.assign(projectURL(id))
}
export function projectURL(id: string) {
  return id.startsWith('copy:')
    ? '?copy=' + encodeURIComponent(id.slice(5))
    : '?project=' + encodeURIComponent(id)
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
export function ProjectDialog({
  current,
  onFile,
  close,
  create,
}: {
  onFile?: (action: FileAction, file?: DesignFile) => Promise<void>
  create?: boolean
  current?: State
  close: () => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<Catalog>({ files: [], folders: [] })
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [view, select] = useState('all')
  const folder = data.folders.find((f) => f.id === view)?.id
  const [recent, setRecent] = useState(recentIds)
  const [figma, setFigma] = useState(false)
  const [mode, setMode] = useState<'new' | 'save-as' | 'list'>(create ? 'new' : 'list')
  const [name, setName] = useState('')
  const [preview, show] = useState<Preview>()
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const id = current && projectId(current)
  useEffect(() => {
    let active = true
    projectFiles
      .catalog()
      .then((data) => {
        if (!active) return
        setData(data)
        setCatalogState('ready')
      })
      .catch((e) => {
        if (!active) return
        setCatalogState('failed')
        fail(e.message)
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
      if (figma || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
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
  function external(action: FileAction, file?: DesignFile) {
    void run(async () => {
      if (action === 'forget' && file) {
        if (file.location) await projectFiles.external({ action, id: file.id })
        forgetRecent(file.id)
        setRecent(recentIds())
      } else if (onFile) await onFile(action, file)
      else {
        const result = await projectFiles.external({ action, id: file?.id, revision: file?.revision })
        if (result.id) navigate(result.id)
      }
      if (action === 'forget') setData(await projectFiles.catalog())
    })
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
      if (file.size > maxBundleBytes) throw Error('이동용 파일은 144MiB까지 열 수 있습니다.')
      raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    }
    if (new Blob([raw]).size > maxBundleBytes) throw Error('이동용 파일은 144MiB까지 열 수 있습니다.')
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
  if (figma)
    return (
      <ImportDialog
        figma
        manifest={current?.figmaManifest}
        folders={data.folders}
        folder={folder}
        close={() => setFigma(false)}
      />
    )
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
    <Dialog
      key={title}
      title={title}
      className={!preview && mode === 'list' ? 'projects home' : 'projects'}
      busy={busy}
      close={back}
    >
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
            onClick={() => run(async () => navigate((await projectFiles.open(preview.raw, folder)).id))}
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
            void run(async () => navigate((await projectFiles.create({ ...action, folder })).id))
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
          <Workspace
            data={data}
            external={data.desktop ? external : undefined}
            catalogState={catalogState}
            utilities={
              <>
                {data.desktop && (
                  <Button disabled={busy} onClick={() => external('open')}>
                    <FolderOpen />
                    파일 열기…
                  </Button>
                )}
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
              </>
            }
            recent={recent}
            current={id}
            busy={busy}
            view={view}
            select={select}
            open={(key) => {
              if (key === id) return close()
              const file = data.files.find((f) => f.id === key)
              if (file?.location) external('resume', file)
              else navigate(key)
            }}
            change={(action, done) =>
              void run(async () => {
                const next = await projectFiles.organize(action)
                setData(next)
                setCatalogState('ready')
                done?.(next.id)
              })
            }
          >
            <div className="project-actions">
              <Button disabled={busy} onClick={() => setFigma(true)}>
                <Figma />
                Figma에서 가져오기
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  setMode('new')
                  setName('')
                  fail('')
                }}
              >
                <Plus />새 문서
              </Button>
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
          </Workspace>
        </>
      )}
      {(preview || mode !== 'list') && error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
