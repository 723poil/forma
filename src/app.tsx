import { projectURL, projectId } from './ProjectDialog.tsx'
import { resumeFile, switchFile } from './fileHandoff.ts'
import type { DesignFile, FileAction } from './api/projects.ts'
import { AuditPanel } from './AuditPanel.tsx'
import { appendDesign } from './figmaScope.ts'
import { FigmaTransfer, FigmaMark } from './FigmaExport.tsx'
import { BatchExport } from './BatchExport.tsx'
import { connections } from './prototype.ts'
import { Inspection } from './InspectionPanel.tsx'
import { Connections } from './Connections.tsx'
import { removedCopies } from './componentImpact.ts'
import { ThemeFields } from './ThemeFields.tsx'
import { startOverview } from './Overview.tsx'
import { rememberPages, prefetchPreview } from './previewDisk.ts'
import { FontManager } from './FontManager.tsx'
import { refreshFonts, restoreFonts } from './localFonts.ts'
import { forExport, delta, identity } from './transform.ts'
import { importSVG, svgLimit } from './svgImport.ts'
import {
  Button,
  ListRow,
  IconButton,
  Input,
  Select,
  Sidebar,
  Toolbar,
  Dialog,
  Menu,
  Notice,
} from '../packages/design-system/index.ts'
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Sun,
  Moon,
  Boxes,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Check,
  Copy,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  File,
  PanelsTopLeft,
  Pencil,
  FilePlus,
  History,
  FileSearch,
  Figma,
  Layers,
  FileInput,
  FolderOpen,
  House,
  Type,
  SlidersHorizontal,
  Hand,
  Image,
  Lock,
  MousePointer2,
  PenTool,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Redo2,
  Search,
  SquareTerminal,
  Trash2,
  Undo2,
} from 'lucide-react'
import { exportBounds, type Extent } from './paint.ts'
import { absolute, entries, make, type Doc, type Layer, type Page } from './model.ts'
import { textLayout } from './text.ts'
import { Preview } from './Preview.tsx'
import { HistoryDialog } from './HistoryDialog.tsx'
import { DocumentBar, openingTab, PageDivider, PanelGrip } from './DocumentBar.tsx'
import { ProjectDialog, rememberProject } from './ProjectDialog.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import { arrange } from './guides.ts'
import { LayerList, type LayerRow } from './LayerList.tsx'
import { useTreeDrag } from './treeDrag.ts'
import { useStorage } from './storage.ts'
import { documents, folderFonts, projectFiles, type State } from './api/client.ts'
import { CliSettings } from './CliSettings.tsx'
import { icons, Inspector } from './Inspector.tsx'
import { InlineText } from './InlineText.tsx'
import { Canvas, type Tool } from './Canvas.tsx'
import { frameView, selectionView } from './navigation.ts'
import { useViewport } from './useViewport.ts'
import {
  Panel,
  focusCanvas,
  focusPanel,
  narrow,
  CommandSearch,
  cycleFocus,
  rowKeys,
  type Command,
  type Side,
} from './NavigationControls.tsx'
import { dataURL, exportImage, json } from './files.ts'
import { active, clearPins, enableLayout } from './layout.ts'
import { apply, wrapSelection, copyForPage, previewFrame, type Operation } from './ops.ts'
import './style.css'
import { LibraryPanel } from './LibraryPanel.tsx'
import { changeLibrary, describeLibrary, themeCSS } from './library.ts'

const tools = {
  select: [MousePointer2, '선택', 'V'],
  hand: [Hand, '이동', 'H'],
  frame: [icons.frame, '프레임', 'F'],
  rect: [icons.rect, '사각형', 'R'],
  ellipse: [icons.ellipse, '타원', 'O'],
  line: [icons.line, '선', 'L'],
  path: [PenTool, '펜', 'P'],
  text: [icons.text, '텍스트', 'T'],
} as const
const keys = Object.keys(tools) as Tool[]
type Modal =
  | 'commands'
  | 'history'
  | 'projects'
  | 'import'
  | 'figmaImport'
  | 'audit'
  | 'fonts'
  | 'preferences'
  | 'cli'
  | 'library'
  | 'help'
  | 'export'
  | 'figma'
  | 'batch'
  | 'preview'
  | 'text'
  | 'name'
  | 'layer'
  | 'page'
  | 'sourceRemoval'
  | 'sharedConflict'
  | 'deletePage'
  | ''
function ExportField({ label, ...props }: React.ComponentProps<typeof Select> & { label: string }) {
  return (
    <label>
      {label}
      <span className="selectWrap">
        <Select {...props} aria-label={label} />
        <ChevronDown aria-hidden="true" />
      </span>
    </label>
  )
}

type Controls = { name: string; disabled: boolean; home: () => void; create: () => void }
function Editor({ initial, publish }: { initial: State; publish: (value: Controls) => void }) {
  const [handoff] = useState(() => resumeFile(initial))
  const [pid, setPage] = useState(handoff?.page ?? initial.doc.pages[0].id)
  const [working, setWorking] = useState(false)
  const [dismissed, dismiss] = useState(false)
  const [id, selectOne] = useState(initial.doc.pages[0].children[0]?.id || '')
  const [extra, setExtra] = useState<string[]>([])
  function select(key: string) {
    setNodeId('')
    selectOne(key)
    setExtra([])
  }
  const [nodeId, setNodeId] = useState('')
  function choose(next: Tool) {
    setNodeId('')
    setTool(next)
  }
  function editPath(key: string) {
    select(key)
    setTool('select')
    setNodeId(key)
    if (drawer) closeDrawer(true)
    focusCanvas()
  }
  const [tool, setTool] = useState<Tool>('select'),
    [hand, setHand] = useState(false)
  const [rulers, setRulers] = useState(false)
  const [drawer, setDrawer] = useState<Side | ''>('')
  const previousFocus = useRef<HTMLElement | null>(null)
  const drawerFocus = useRef<HTMLElement | null>(null)
  const afterClose = useRef<(() => void) | null>(null)
  const [toast, say] = useState(''),
    timer = useRef<number>(0)
  function notify(msg: string) {
    say(msg)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), handoff?.notice === msg ? 7000 : 2600)
  }
  const {
    doc,
    committedDoc,
    commitLibrary,
    revision,
    preview: previewEdit,
    execute,
    commit,
    undo: restore,
    editing,
    error,
    saving,
    retry,
    pair,
    allowLeave,
    hasDraft,
    disconnected,
    afterRestore,
    canUndo,
    canRedo,
    refresh,
  } = useStorage(
    initial,
    (next) => {
      const p = next.pages.find((p) => p.id === pid) || next.pages[0]
      if (p.id !== pid || p.children.length !== page.children.length) fit(p)
      setPage(p.id)
      setExtra([])
      if (!entries(p).some((e) => e.layer.id === id)) select(p.children[0]?.id || '')
    },
    notify,
    { page: pid, ids: id ? [id, ...extra] : [] },
  )
  const page = doc.pages.find((p) => p.id === pid) || doc.pages[0]
  const [pageEntries] = useState(() => {
    const cache = new WeakMap<Page, ReturnType<typeof entries>>()
    return (target: Page) => {
      const saved = cache.get(target)
      if (saved) return saved
      const list = entries(target)
      cache.set(target, list)
      return list
    }
  })
  const all = pageEntries(page)
  const pageIndex = useMemo(() => new Map(all.map((e) => [e.layer.id, e])), [all])
  const sel = pageIndex.get(id)
  const l = sel?.layer
  const members = new Set(extra)
  const selected = !sel
    ? []
    : !members.size
      ? [sel]
      : all.filter((e) => e === sel || (members.has(e.layer.id) && e.parent === sel.parent))
  const others = selected.filter((e) => e !== sel)
  const ids = selected.map((e) => e.layer.id)
  const multi = others.length > 0
  function selectMany(keys: string[]) {
    if (keys.length !== 1 || keys[0] !== nodeId) setNodeId('')
    selectOne(keys[0] ?? '')
    setExtra(keys.slice(1))
  }
  function undo(redo = false) {
    const snapshot = restore(redo)
    if (snapshot) {
      say('')
      const { selection, doc } = snapshot
      if (selection.page !== page.id) go(doc.pages.find((p) => p.id === selection.page)!)
      selectMany(selection.ids)
    }
  }
  const [collapsed, collapse] = useState<Set<string>>(
    () =>
      new Set(
        all
          .filter((e) => e.depth > 0 && e.layer.children && e.layer.id !== 'hero')
          .map((e) => e.layer.id),
      ),
  )
  const [modal, setModal] = useState<Modal>(
      initial.start || new URLSearchParams(location.search).has('start') ? 'projects' : '',
    ),
    [value, setValue] = useState('')
  const entered = useRef(false)
  useEffect(() => {
    if (!modal && !entered.current) {
      entered.current = true
      rememberProject(initial)
      if (initial.start || new URLSearchParams(location.search).has('start')) {
        const url = new URL(location.href)
        url.searchParams.delete('start')
        url.searchParams.set(initial.copy ? 'copy' : 'project', initial.copy ?? initial.project)
        history.replaceState(null, '', url)
      }
    }
  }, [initial, modal])
  const [pdfOnly, setPdfOnly] = useState(false)
  const [exportMode, setExportMode] = useState('')
  const [extent, setExtent] = useState<Extent>('crop')
  const [format, setFormat] = useState('PNG'),
    [scale, setScale] = useState(1)
  const [menu, setMenu] = useState(''),
    [query, search] = useState(''),
    [left, showLeft] = useState(true)
  const [compactRight, setCompactRight] = useState(() => narrow('right').matches)
  useEffect(() => {
    const media = narrow('right')
    const resize = () => setCompactRight(media.matches)
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const menuAnchor = useRef<HTMLElement | null>(null)
  const main = useRef<HTMLElement>(null),
    upload = useRef<HTMLInputElement>(null),
    replacing = useRef(false)
  const copied = useRef<Layer | null>(null)
  const visible = useMemo(() => page.children.filter((a) => !a.hidden), [page])
  const flow = useMemo(() => (modal === 'preview' ? connections(doc) : undefined), [doc, modal])
  const first = visible.find((a) => a.type === 'frame')
  let ancestor = sel
  while (ancestor && ancestor.layer.type !== 'frame') {
    const parent = ancestor.parent
    ancestor = all.find((e) => e.layer === parent)
  }
  const preview = ancestor && !ancestor.hidden ? ancestor.layer : first
  const viewport = useViewport(main, initial, page, id, (key, p) => {
    select(key)
    reveal(key, pageEntries(p))
  })
  const { setView, fit, visit, latest } = viewport
  useEffect(() => {
    if (handoff?.notice) notify(handoff.notice)
    else if (initial.fontNotice) notify(initial.fontNotice)
    if (handoff?.ids?.length) selectMany(handoff.ids)
  }, [handoff])
  useEffect(() => {
    if (!error) dismiss(false)
    else if (initial.location && !modal && !dismissed) {
      dismiss(true)
      open('sharedConflict')
    }
  }, [error, modal, dismissed, initial.location])
  const displayed = useRef(committedDoc)
  displayed.current = committedDoc
  async function external(action: FileAction, file?: DesignFile) {
    if (!initial.figmaManifest || working || saving || drag.source.current.length)
      throw Error('편집과 저장을 마친 뒤 다시 시도하세요.')
    if (
      error &&
      !['draft', 'reveal', 'resume'].includes(action) &&
      !(action === 'reconnect' && !hasDraft)
    )
      throw Error('현재 변경을 먼저 사본으로 저장하세요.')
    const here = projectId(initial)
    const active = !file || file.id === here
    setMenu('')
    setWorking(true)
    try {
      const result = await projectFiles.external({
        action,
        id: file?.id ?? (action === 'reconnect' ? here : undefined),
        revision: active ? revision : file?.revision,
        ...(action === 'draft' ? { doc: committedDoc } : {}),
      })
      if (!result.id) return
      if (result.id === here && action === 'reconnect' && !hasDraft) {
        afterRestore()
        return
      }
      if (result.id === here && !error) {
        setModal('')
        return
      }
      if (displayed.current !== committedDoc)
        throw Error('편집 내용이 변경되어 창을 유지합니다. 최근 작업에서 저장한 파일을 확인하세요.')
      const replace = action === 'move' || action === 'reconnect' ? (file?.id ?? here) : undefined
      const selection =
        active && ['move', 'save', 'draft', 'reconnect'].includes(action) && main.current
          ? {
              page: page.id,
              ids,
              snapshot: {
                id,
                view: viewport.store.read(),
                w: main.current.clientWidth,
                h: main.current.clientHeight,
              },
            }
          : undefined
      if (action === 'draft') allowLeave()
      switchFile(result, replace, selection)
    } finally {
      setWorking(false)
    }
  }
  function fileAction(action: FileAction) {
    void external(action).catch((e) => {
      if (modal) window.alert(e.message)
      else notify(e.message)
    })
  }
  async function reopenShared() {
    if (!window.confirm('저장하지 않은 변경을 버리고 파일을 다시 열까요?')) return
    try {
      await projectFiles.external({ action: 'resume' })
      if (displayed.current === committedDoc) afterRestore()
    } catch (e) {
      window.alert((e as Error).message)
    }
  }
  useEffect(() => {
    document.querySelector('.page-scroll .current')?.scrollIntoView({ block: 'nearest' })
  }, [page.id, left, drawer])
  const popup = !!menu && menu !== 'search'
  const zoomSelection = () => {
    const el = main.current!
    const next = selectionView(selected, el.clientWidth, el.clientHeight)
    if (next) setView(next)
    else notify('표시된 레이어를 선택하세요.')
  }
  function panel(side: Side) {
    if (side === 'left') showLeft(true)
    if (narrow(side).matches) {
      drawerFocus.current = document.activeElement as HTMLElement
      setDrawer(side)
    } else {
      requestAnimationFrame(() => focusPanel(side))
    }
  }
  function closeDrawer(canvas = false) {
    setMenu('')
    setDrawer('')
    afterClose.current = canvas ? focusCanvas : () => restoreFocus(drawerFocus.current)
  }
  function restoreFocus(target: HTMLElement | null) {
    if (
      target?.isConnected &&
      target !== document.body &&
      target.getClientRects().length &&
      !target.matches(':disabled') &&
      !target.closest('[inert]')
    )
      target.focus()
    else if (drawer) focusPanel(drawer)
    else focusCanvas()
  }
  useLayoutEffect(() => {
    if (!drawer) return
    focusPanel(drawer)
    const media = narrow(drawer)
    const resize = () => {
      if (!media.matches) {
        setDrawer('')
        setMenu('')
        if (!document.querySelector('.dialog')) afterClose.current = () => focusPanel(drawer)
      }
    }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [drawer])
  const lastSurface = useRef({ modal, menu })
  useLayoutEffect(() => {
    const previous = lastSurface.current
    lastSurface.current = { modal, menu }
    if (previous.menu === 'copyPage' && menu === 'layer')
      document.querySelector<HTMLButtonElement>('.menu [data-copy]')?.focus()
    if (modal || menu) return
    const callback = afterClose.current
    afterClose.current = null
    if (callback) callback()
    else if (previous.modal) restoreFocus(previousFocus.current)
    else if (previous.menu && previous.menu !== 'search') restoreFocus(menuAnchor.current)
  }, [modal, menu, drawer])
  function open(m: Modal, v = '') {
    if (m === 'text' && drawer) closeDrawer(true)
    if (m === 'export') setExportMode('')
    if (m === 'export' && sel?.hidden) {
      notify('레이어를 표시한 뒤 내보내세요.')
      return
    }
    if (!modal)
      previousFocus.current = popup ? menuAnchor.current : (document.activeElement as HTMLElement)
    setMenu('')
    setValue(v)
    setModal(m)
  }
  function change(p: Page) {
    commit({ ...doc, pages: doc.pages.map((a) => (a.id === page.id ? p : a)) })
  }
  function edit(operation: Operation) {
    return execute([{ ...operation, page: page.id }])
  }
  function update(patch: Partial<Layer>, key = id) {
    if (edit({ op: 'set', id: key, props: patch }) && multi && (patch.locked || patch.hidden))
      select(key)
  }
  function editInspector(patch: Partial<Layer>) {
    if (multi) {
      edit({ op: 'set', ids, props: patch })
      return
    }
    if (patch.w !== undefined && l?.widthMode) patch.widthMode = 'fixed'
    if (patch.h !== undefined && l?.heightMode) patch.heightMode = 'fixed'
    update(patch)
  }
  function autoLayout() {
    if (!l || sel?.locked) return
    if (!others.length && l.children) {
      if (!active(l)) update(enableLayout(l))
    } else {
      try {
        const result = wrapSelection(page, [id, ...extra])
        change(result.page)
        select(result.id)
      } catch (e) {
        notify((e as Error).message)
        return
      }
    }
    choose('select')
    setMenu('')
  }
  function group(ungroup = false, maskId?: string) {
    setMenu('')
    if (ungroup ? l?.type !== 'group' || multi : !multi) return
    const result = edit(
      ungroup ? { op: 'ungroup', id } : { op: 'group', ids, ...(maskId ? { maskId } : {}) },
    )
    if (!result) return
    if (!ungroup) select(result.changed[0])
    else {
      const p = result.doc.pages.find((p) => p.id === page.id)!
      const restored = new Set(result.changed)
      selectMany(
        entries(p)
          .filter((e) => restored.has(e.layer.id) && !e.hidden && !e.locked)
          .map((e) => e.layer.id),
      )
    }
  }
  const [removal, setRemoval] = useState<{
    doc: Doc
    operation: Operation
    rows: ReturnType<typeof removedCopies>
  }>()
  useEffect(() => {
    if (modal !== 'sourceRemoval') setRemoval(undefined)
  }, [modal])
  function remove() {
    if (!sel || sel.locked) return
    const operation: Operation = multi ? { op: 'remove', ids } : { op: 'remove', id }
    if (doc.library?.sources) {
      try {
        const rows = removedCopies(doc, apply(doc, [{ ...operation, page: page.id }]).doc)
        if (rows.length) {
          setRemoval({ doc, operation, rows })
          open('sourceRemoval')
          return
        }
      } catch (error) {
        notify((error as Error).message)
        return
      }
    }
    if (edit(operation)) select('')
    setMenu('')
  }
  function reorder(delta: number) {
    if (!sel || sel.locked) return
    edit({ op: 'reorder', ...(multi ? { ids } : { id }), delta })
    setMenu('')
  }
  function toggle(key: string, expand = false) {
    collapse((prev) => {
      const next = new Set(prev)
      if (next.has(key) || expand) next.delete(key)
      else next.add(key)
      return next
    })
  }
  function pick(key: string, shift = false) {
    const clicked = all.find((e) => e.layer.id === key)
    if (shift && sel && clicked) {
      if (
        sel.parent !== clicked.parent ||
        sel.locked ||
        clicked.locked ||
        sel.hidden ||
        clicked.hidden
      ) {
        notify('같은 부모 안에서 숨기거나 잠그지 않은 레이어를 선택하세요.')
        return
      }
      if (id === key && extra.length) {
        selectOne(extra[0])
        setExtra(extra.slice(1))
      } else if (id !== key)
        setExtra(extra.includes(key) ? extra.filter((v) => v !== key) : [...extra, key])
      return
    }
    select(key)
    reveal(key, all)
  }
  function reveal(key: string, list: typeof all) {
    let e = list.find((q) => q.layer.id === key)
    while (e && e.depth > 0) {
      const parent = e.parent
      toggle(parent.id, true)
      e = list.find((a) => a.layer === parent)
    }
  }
  function finish(result: ReturnType<typeof edit>, fitFrame: boolean) {
    if (!result) return
    const p = result.doc.pages.find((p) => p.id === page.id)!
    const entry = entries(p).find((e) => e.layer.id === result.changed[0])
    if (!entry) return
    if (entry.depth) toggle(entry.parent.id, true)
    choose('select')
    select(entry.layer.id)
    if (entry.layer.type === 'text') open('text')
    if (fitFrame && entry.layer.type === 'frame') fit(p)
  }
  function insert(a: Layer, parent?: string, fitFrame = true) {
    const { id, type, ...props } = a
    finish(edit({ op: 'add', type, id, parent, props }), fitFrame)
  }
  function frame(w: number, h: number) {
    const x = visible.length ? Math.max(...visible.map((a) => a.x + a.w)) + 96 : 0
    insert(
      make('frame', { w, h, x, name: (w < 600 ? 'Mobile' : 'Desktop') + ' — ' + (visible.length + 1) }),
    )
  }
  function duplicate() {
    if (!l) return
    setMenu('')
    if (multi) {
      const result = edit({ op: 'duplicate', ids })
      if (result) selectMany(result.changed)
    } else finish(edit({ op: 'duplicate', id }), true)
  }
  function paste(source: Layer) {
    const copy = copyForPage(source, page)
    const owner = all.find((e) => e.layer.id === source.id)?.parent
    const parent = owner && 'type' in owner ? owner : undefined
    if (!parent || (active(parent) && !copy.absolute)) clearPins(copy)
    insert(copy, parent?.id)
  }
  const pageStatus = useRef<HTMLDivElement>(null)
  const cancelSwitch = useRef<() => void>(() => {})
  useLayoutEffect(() => () => cancelSwitch.current(), [doc, page, modal])
  function switchPage(target: Page) {
    cancelSwitch.current()
    if (target === page) return go(target)
    // Give the compositor a frame to start the delayed indicator before synchronous layout.
    const status = pageStatus.current!
    status.hidden = false
    let task = 0
    const frame = requestAnimationFrame(() => {
      task = window.setTimeout(() => go(target), 0)
    })
    cancelSwitch.current = () => {
      cancelAnimationFrame(frame)
      clearTimeout(task)
      status.hidden = true
    }
  }
  function go(p: Page) {
    setPage(p.id)
    visit(p)
    choose('select')
    setMenu('')
    search('')
  }
  function locate(target: Page, key: string) {
    const list = entries(target)
    const found = list.find((e) => e.layer.id === key)
    if (!found) return
    if (target.id !== page.id) setPage(target.id)
    setModal('')
    setMenu('')
    search('')
    choose('select')
    select(key)
    reveal(key, list)
    const el = main.current!
    if (!found.hidden)
      setView(
        frameView(
          absolute(found),
          el.clientWidth,
          el.clientHeight,
          Math.max(1.5, viewport.store.read().z),
        ),
      )
    document.querySelector('.right')?.scrollTo(0, 0)
    if (drawer) closeDrawer(true)
    requestAnimationFrame(() => {
      document.querySelector('.layers .selected')?.scrollIntoView({ block: 'nearest' })
      focusCanvas()
    })
  }
  function transfer(operation: Operation) {
    setMenu('')
    const result = edit(operation)
    if (!result) return
    if (operation.targetPage) {
      const target = result.doc.pages.find((p) => p.id === operation.targetPage)!
      go(target)
      notify(target.name + '에 복사했습니다.')
    } else {
      if (operation.parent !== page.id) toggle(operation.parent!, true)
      search('')
      choose('select')
    }
    selectMany(result.changed)
    requestAnimationFrame(() =>
      document.querySelector('.layers .selected')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  const drag = useTreeDrag(page, all, ids, editing, transfer, notify)
  function addPage() {
    const result = execute([{ op: 'page', name: '페이지 ' + (doc.pages.length + 1) }])
    if (result) go(result.doc.pages.at(-1)!)
  }
  function applyText(
    text: string,
    textStyles: NonNullable<Layer['textStyles']>,
    paragraphAlign: NonNullable<Layer['paragraphAlign']>,
  ) {
    if (!l) return
    const changed = text !== l.text
    if (
      changed ||
      JSON.stringify(paragraphAlign) !== JSON.stringify(l.paragraphAlign ?? []) ||
      JSON.stringify(textStyles) !== JSON.stringify(l.textStyles ?? [])
    ) {
      const props: Partial<Layer> = { text }
      if (paragraphAlign.length || l.paragraphAlign) props.paragraphAlign = paragraphAlign
      if (textStyles.length || l.textStyles) props.textStyles = textStyles
      if (changed && !l.heightMode && l.textWrap !== 'word')
        props.h = textLayout({ ...l, ...props }).height
      if (!edit({ op: 'set', id, props })) return
    }
    setModal('')
  }
  function confirm() {
    if (modal === 'name') commit({ ...doc, name: value.trim() })
    if (modal === 'layer') update({ name: value.trim() })
    if (modal === 'page') change({ ...page, name: value.trim() })
    if (modal === 'deletePage') {
      const pages = doc.pages.filter((a) => a !== page)
      commit({ ...doc, pages })
      go(pages[0])
    }
    setModal('')
  }
  async function loadImage(file: File) {
    const replace = replacing.current
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
      if (replace) return notify('SVG는 이미지 추가로 가져오세요.')
      if (file.size > svgLimit) return notify('1MiB 이하의 SVG 파일을 선택하세요.')
      try {
        const frame = importSVG(new Uint8Array(await file.arrayBuffer()), file.name)
        if (latest.current !== page) return notify('작업이 바뀌었습니다. SVG를 다시 선택하세요.')
        const dest = l?.type === 'frame' ? l : undefined
        frame.x = dest
          ? (dest.w - frame.w) / 2
          : visible.length
            ? Math.max(...visible.map((a) => a.x + a.w)) + 96
            : 0
        frame.y = dest ? (dest.h - frame.h) / 2 : 0
        insert(frame, dest?.id)
      } catch (error) {
        notify((error as Error).message)
      }
      return
    }
    if (
      !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      notify('10MB 이하의 PNG, JPEG, GIF, WebP를 선택하세요.')
      return
    }
    try {
      const originalPage = page
      const src = await dataURL(file),
        img = new window.Image()
      img.src = src
      await img.decode()
      if (latest.current !== originalPage) {
        notify('작업이 바뀌었습니다. 이미지를 다시 선택하세요.')
        return
      }
      if (replace && l?.type === 'image') {
        update({ src })
        return
      }
      const dest = l?.type === 'frame' ? l : first
      const r = Math.min(1, ((dest?.w || 900) * 0.7) / img.width, ((dest?.h || 700) * 0.7) / img.height)
      const w = Math.max(1, Math.round(img.width * r)),
        h = Math.max(1, Math.round(img.height * r))
      insert(
        make('image', {
          name: file.name,
          src,
          w,
          h,
          x: dest ? Math.round((dest.w - w) / 2) : 0,
          y: dest ? Math.round((dest.h - h) / 2) : 0,
        }),
        dest?.id,
      )
    } catch {
      notify('이미지를 불러올 수 없습니다.')
    }
  }
  const image = (replace = false) => {
    replacing.current = replace
    if (upload.current) {
      upload.current.accept =
        'image/png,image/jpeg,image/webp,image/gif' + (replace ? '' : ',image/svg+xml,.svg')
      upload.current.click()
    }
  }
  const commands: Command[] = [
    { name: 'SVG 가져오기', run: () => image() },
    { name: '선택 확대', key: 'Shift + 2', run: zoomSelection, disabled: !sel || sel.hidden },
    { name: '화면에 맞추기', key: 'Shift + 1', run: () => fit() },
    { name: '레이어 패널 열기', run: () => panel('left') },
    { name: '속성 패널 열기', run: () => panel('right') },
    { name: '눈금자와 가이드 전환', key: 'Shift + R', run: () => setRulers(!rulers) },
    { name: '키보드 단축키', key: '?', run: () => open('help') },
    { name: '실행 취소', key: '⌘ / Ctrl + Z', disabled: !canUndo, run: () => undo() },
    { name: '다시 실행', key: '⌘ / Ctrl + Shift + Z', disabled: !canRedo, run: () => undo(true) },
    { name: '미리보기', disabled: !visible.length, run: () => open('preview') },
    { name: '디자인 검사', run: () => open('audit') },
    { name: '내보내기', disabled: !visible.length || sel?.hidden, run: () => open('export') },
    ...keys.map((t) => ({ name: tools[t][1] + ' 도구', key: tools[t][2], run: () => choose(t) })),
  ]
  function runCommand(cmd: Command) {
    setModal('')
    afterClose.current = () => {
      focusCanvas()
      cmd.run()
    }
  }
  useEffect(() => {
    editing.current =
      tool === 'path' ||
      (nodeId === id && l?.type === 'path' && !sel?.hidden && !sel?.locked && !multi) ||
      !!drag.source.current.length ||
      (!!modal && modal !== 'cli' && modal !== 'help' && modal !== 'library')
    function key(e: KeyboardEvent) {
      if (working) return
      if (e.defaultPrevented || drag.source.current.length || e.isComposing || e.keyCode === 229) return
      const k = e.key.toLowerCase(),
        mod = e.ctrlKey || e.metaKey
      const root = document.querySelector<HTMLElement>(
        modal === 'text' ? '.inline-text' : modal ? '.dialog' : popup ? '.menu' : '.drawer',
      )
      if (root && (k === 'tab' || (popup && ['arrowup', 'arrowdown', 'home', 'end'].includes(k)))) {
        cycleFocus(e, root)
        return
      }
      if (modal === 'history' || modal === 'import' || modal === 'figmaImport' || modal === 'projects')
        return
      const target = e.target as HTMLElement
      if (k === 'escape') {
        if (e.repeat) return
        if (modal) setModal('')
        else if (menu === 'copyPage') setMenu('layer')
        else if (menu) {
          if (menu === 'search') {
            search('')
            menuAnchor.current?.focus()
          }
          setMenu('')
        } else if (drawer) closeDrawer()
        else if (extra.length) setExtra([])
        else choose('select')
        return
      }
      if (modal || popup) return
      if (k === 'f6') {
        e.preventDefault()
        if (drawer) closeDrawer(true)
        else if (menu) {
          afterClose.current = focusCanvas
          setMenu('')
        } else focusCanvas()
        return
      }
      if (drawer || target.matches('input,textarea,select,[contenteditable=true]')) return
      if (target.closest('button,[role=button]') && (k === 'enter' || k === ' ')) return
      if (mod && e.code === 'KeyK' && !document.querySelector('.board:active')) {
        e.preventDefault()
        if (!e.repeat) open('commands')
        return
      }
      if (mod && k === 's') {
        e.preventDefault()
        notify(error || '변경 사항은 자동으로 저장됩니다.')
        return
      }
      if (document.querySelector('.board:active')) return
      if (!mod && e.shiftKey && e.code === 'KeyR') {
        e.preventDefault()
        if (!e.repeat) setRulers((prev) => !prev)
        return
      }
      if (!mod && e.shiftKey && e.code === 'KeyA') {
        e.preventDefault()
        if (!e.repeat) autoLayout()
        return
      }
      if (mod && k === 'g') {
        e.preventDefault()
        if (!e.repeat) group(e.shiftKey)
        return
      }
      if (mod && k === 'z') {
        e.preventDefault()
        undo(e.shiftKey)
        return
      }
      if (mod && k === 'd') {
        e.preventDefault()
        duplicate()
        return
      }
      if (multi && mod) return
      if (mod && k === 'c' && l && !sel?.locked) {
        copied.current = structuredClone(l)
        return
      }
      if (mod && k === 'v' && copied.current) {
        paste(copied.current)
        return
      }
      if (mod) return
      if (e.code === 'Space') {
        e.preventDefault()
        setHand(true)
        return
      }
      if (e.code === 'Digit2' && e.shiftKey) {
        e.preventDefault()
        zoomSelection()
        return
      }
      if (e.code === 'Digit1' && e.shiftKey) {
        fit()
        return
      }
      if (k === '?') {
        open('help')
        return
      }
      if (k === 'delete' || k === 'backspace') {
        e.preventDefault()
        remove()
        return
      }
      if (!multi && k === 'enter' && l?.type === 'text' && !sel?.hidden && !sel?.locked) {
        e.preventDefault()
        open('text')
        return
      }
      if (k.startsWith('arrow') && l && !sel?.locked) {
        e.preventDefault()
        if (sel && active(sel.parent) && selected.every((e) => !e.layer.absolute)) {
          const horizontal = sel.parent.layout !== 'vertical'
          if (horizontal === (k === 'arrowright' || k === 'arrowleft'))
            reorder(k === 'arrowright' || k === 'arrowdown' ? 1 : -1)
          return
        }
        const step = e.shiftKey ? 10 : 1
        const shift = delta(
          sel?.container ?? identity,
          step * (+(k === 'arrowright') - +(k === 'arrowleft')),
          step * (+(k === 'arrowdown') - +(k === 'arrowup')),
        )
        edit({
          op: 'move',
          ...(multi ? { ids } : { id }),
          dx: shift.x,
          dy: shift.y,
        })
        return
      }
      const t = keys.find((a) => tools[a][2].toLowerCase() === k)
      if (t) choose(t)
    }
    const projects = () => {
      if (!modal && !saving && !error && !drag.source.current.length) open('projects')
    }
    const fileEvent = (event: Event) => {
      const action = (event as CustomEvent<FileAction>).detail
      if (modal && modal !== 'projects') return
      if (modal === 'projects' && action !== 'open') return
      fileAction(action)
    }
    window.addEventListener('forma:file', fileEvent)
    window.addEventListener('forma:projects', projects)
    const up = () => setHand(false)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('forma:file', fileEvent)
      window.removeEventListener('forma:projects', projects)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  })
  const [matchIndex, setMatch] = useState(0)
  const rows = useMemo(() => {
    const result: LayerRow[] = []
    const filter = query.trim().toLowerCase()
    function tree(children: Layer[], depth = 0) {
      for (const layer of children) {
        if (!filter || [layer.name, layer.id, layer.text].some((v) => v?.toLowerCase().includes(filter)))
          result.push({ layer, depth })
        if (layer.children && (!collapsed.has(layer.id) || filter)) tree(layer.children, depth + 1)
      }
    }
    tree(page.children)
    return result
  }, [page, query, collapsed])
  const match = query.trim() ? rows[matchIndex % rows.length]?.layer : undefined
  useLayoutEffect(() => {
    if (match) document.querySelector('.layers .search-match')?.scrollIntoView({ block: 'nearest' })
  }, [match])
  function renderRow({ layer: a, depth }: LayerRow) {
    const Icon = icons[a.type],
      fold = collapsed.has(a.id)
    return (
      <ListRow
        key={a.id}
        {...drag.events(a)}
        className={
          (id === a.id || members.has(a.id) ? 'selected ' : '') +
          (match === a ? 'search-match ' : '') +
          (a.hidden ? 'muted ' : '') +
          (a.type === 'frame' ? 'bold' : '')
        }
        style={{ paddingLeft: `calc(${depth} * var(--tree-indent) + var(--space-4))` }}
        onClick={(e) => {
          pick(a.id, e.shiftKey)
          choose('select')
        }}
        onDoubleClick={() => open('layer', a.name)}
        onContextMenu={(e) => {
          e.preventDefault()
          if (!ids.includes(a.id)) select(a.id)
          menuAnchor.current = e.currentTarget.querySelector('[role=button]')
          setMenu('layer')
        }}
      >
        {a.children ? (
          <Button
            title="하위 레이어"
            onClick={(e) => {
              e.stopPropagation()
              toggle(a.id)
            }}
          >
            {fold ? <ChevronRight /> : <ChevronDown />}
          </Button>
        ) : (
          <i />
        )}
        <Icon />
        <span
          tabIndex={0}
          role="button"
          aria-label={'레이어 선택 ' + a.name}
          aria-pressed={ids.includes(a.id)}
          onKeyDown={(e) =>
            rowKeys(e, () => {
              pick(a.id, e.shiftKey)
              choose('select')
            })
          }
        >
          {a.name}
        </span>
        <Button
          title={a.locked ? '잠금 해제' : '잠금'}
          className={a.locked ? '' : 'sub'}
          onClick={(e) => {
            e.stopPropagation()
            update({ locked: !a.locked }, a.id)
          }}
        >
          <Lock />
        </Button>
        <Button
          title={a.hidden ? '표시' : '숨기기'}
          className={a.hidden ? '' : 'sub'}
          onClick={(e) => {
            e.stopPropagation()
            update({ hidden: !a.hidden }, a.id)
          }}
        >
          {a.hidden ? <EyeOff /> : <Eye />}
        </Button>
      </ListRow>
    )
  }
  const copyId = initial.project === 'copy' && initial.copy
  const titles = {
    commands: '명령 검색',
    import: 'JSON 가져오기',
    figmaImport: 'Figma에서 가져오기',
    audit: '디자인 검사',
    fonts: '글꼴 관리',
    preferences: '환경 설정',
    cli: 'CLI 공개 설정',
    library: '라이브러리',
    help: '키보드 단축키',
    export: '내보내기',
    figma: 'Figma로 내보내기',
    batch: '일괄 내보내기',
    preview: '미리보기',
    name: '문서 이름 변경',
    layer: '레이어 이름 변경',
    page: '페이지 이름 변경',
    sourceRemoval: '원본 자식 삭제',
    sharedConflict: '자동 저장을 멈췄습니다',
    deletePage: '페이지 삭제',
    '': '',
  }
  const theme = useMemo(
    () =>
      initial.project === 'forma' && doc.library && !doc.library.scope && !safeTheme
        ? themeCSS(doc)
        : '',
    [doc, initial.project],
  )
  // Selection and drag previews don't change the committed library references.
  const projectIndex = useMemo(
    () => (committedDoc.library ? describeLibrary(committedDoc) : undefined),
    [committedDoc],
  )
  const linkedFrame = l?.component
    ? l
    : sel && 'component' in sel.parent && sel.parent.component
      ? sel.parent
      : undefined
  const canThemeExport = !multi && sel && !sel.hidden && sel.layer.type === 'frame' && !!doc.library
  const output =
    modal !== 'export'
      ? []
      : multi
        ? selected.map(forExport)
        : sel && !sel.hidden
          ? [forExport(sel)]
          : visible
  const outputBox = modal === 'export' ? exportBounds(output, extent) : undefined
  const outputSize =
    outputBox &&
    [outputBox.w, outputBox.h]
      .map((n) => (format === 'PNG' ? Math.round(n) * scale : +n.toFixed(2)))
      .join(' × ')
  const commandSearch = (
    <Button title="명령 검색" aria-keyshortcuts="Control+k Meta+k" onClick={() => open('commands')}>
      <Search />
    </Button>
  )
  const outputName = multi
    ? '레이어 ' + ids.length + '개'
    : sel?.hidden
      ? page.name
      : l?.name || page.name
  const disabled = !!modal || popup || !!drawer || saving || !!error || working
  useLayoutEffect(() => {
    publish({
      name: doc.name,
      disabled,
      home: () => open('projects'),
      create: () => open('projects', 'new'),
    })
  }, [doc.name, disabled, publish])
  return (
    <div
      style={{ display: 'contents' }}
      inert={working}
      onKeyDownCapture={(e) => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
          // A composing Enter must not also insert a newline or submit a form.
          if (e.key === 'Enter') e.preventDefault()
          e.stopPropagation()
        }
      }}
      onPointerDown={(e) => {
        if (menu === 'search' && !(e.target as Element).closest('.search,.trigger')) setMenu('')
      }}
    >
      {theme && <style>{theme}</style>}
      {popup && <div className="menu-shield" onClick={() => setMenu('')} />}
      <header className={left ? 'split-header' : undefined} inert={!!modal || popup || !!drawer}>
        <div className="brand">
          <svg viewBox="192 202 646 646" width="30" height="30" fill="currentColor">
            <path d="M3 3h27l-5 8H3zm0 11h20l-5 8H3zm0 11h12l-12 7z" />
          </svg>
          Forma
        </div>
        <div className="project">
          <Button
            className="trigger"
            aria-expanded={menu === 'file'}
            onClick={(e) => {
              menuAnchor.current = e.currentTarget
              setMenu(menu === 'file' ? '' : 'file')
            }}
          >
            <span
              className="project-caption"
              title={
                initial.location
                  ? initial.location.folder + '/' + initial.filename
                  : copyId
                    ? initial.filename
                    : doc.name
              }
            >
              <span>
                {copyId && '[사본] '}
                {doc.name}
              </span>
              {initial.location ? (
                <small>{initial.location.folder}</small>
              ) : (
                !['workspace', 'copy', 'forma'].includes(initial.project) && (
                  <small>프로젝트 ID {initial.project.slice(0, 8)}</small>
                )
              )}
            </span>
            <ChevronDown />
          </Button>
          <span
            title={
              error ||
              (initial.location
                ? '이 Mac에 저장됨. Finder에서 동기화를 확인하세요.'
                : '이 컴퓨터에 자동 저장됩니다.')
            }
            className={error ? 'error' : 'saved'}
          >
            {error ? (
              initial.location ? (
                '저장 중지'
              ) : (
                '저장 실패'
              )
            ) : saving ? (
              '저장 중'
            ) : (
              <>
                <Check /> {initial.location ? '이 Mac에 저장됨' : '로컬 저장됨'}
              </>
            )}
          </span>
          {menu === 'file' && (
            <Menu anchor={menuAnchor.current} className="document-menu">
              {initial.location && (
                <Button
                  title={initial.location.folder + '/' + initial.filename}
                  onClick={() => fileAction('reveal')}
                >
                  <FolderOpen />
                  <span className="file-location">
                    {initial.filename}
                    <small>{initial.location.folder}</small>
                  </span>
                </Button>
              )}
              {initial.figmaManifest && (
                <>
                  <Button disabled={saving || !!error} onClick={() => fileAction('open')}>
                    <FolderOpen />
                    파일 열기…
                  </Button>
                  {initial.project !== 'forma' && (
                    <>
                      <Button disabled={saving || !!error} onClick={() => fileAction('save')}>
                        <Copy />
                        파일로 저장…
                      </Button>
                      <Button disabled={saving || !!error} onClick={() => fileAction('move')}>
                        <FileInput />
                        공유 폴더로 이동…
                      </Button>
                    </>
                  )}
                  {initial.location && (
                    <Button onClick={() => fileAction('reveal')}>
                      <FolderOpen />
                      Finder에서 보기
                    </Button>
                  )}
                </>
              )}
              <Button onClick={() => open('name', doc.name)}>
                <Pencil />
                문서 이름 변경
              </Button>
              <Button onClick={addPage}>
                <FilePlus />새 페이지
              </Button>
              <Button disabled={saving || (!!error && !pair)} onClick={() => open('history')}>
                <History />
                버전 기록
              </Button>
              <Button onClick={() => open('audit')}>
                <FileSearch />
                디자인 검사
              </Button>
              <div className="menu-label">가져오기 및 백업</div>
              <Button disabled={saving || !!error} onClick={() => open('figmaImport')}>
                <Figma />
                Figma에서 가져오기
              </Button>
              <Button disabled={saving || !!error} onClick={() => open('import')}>
                <FileInput />
                JSON 가져오기
              </Button>
              <Button
                onClick={() => {
                  json(doc)
                  setMenu('')
                }}
              >
                <Download />
                JSON 백업 다운로드
              </Button>
              <div className="menu-label">다른 문서 열기</div>
              <Button disabled={saving || !!error} onClick={() => open('projects')}>
                <FolderOpen />
                프로젝트 열기{initial.figmaManifest && <kbd aria-hidden="true">⌘O</kbd>}
              </Button>
              {initial.project !== 'workspace' && initial.hasWorkspace !== false && (
                <Button
                  disabled={saving || !!error}
                  onClick={() => location.assign('?project=workspace')}
                >
                  <House />
                  기본 작업 열기
                </Button>
              )}
              {initial.project !== 'forma' && (
                <Button disabled={saving || !!error} onClick={() => location.assign('?project=forma')}>
                  <PanelsTopLeft />
                  Forma 디자인 열기
                </Button>
              )}
              <hr />
              <Button onClick={() => open('fonts')}>
                <Type />
                글꼴 관리
              </Button>
              <Button onClick={() => open('preferences')}>
                <SlidersHorizontal />
                환경 설정
              </Button>
            </Menu>
          )}
        </div>
        <div className="header-start">
          <b />
          <Button
            title="레이어 패널"
            onClick={() => (narrow('left').matches || !left ? panel('left') : showLeft(false))}
          >
            <PanelLeft />
          </Button>
          {compactRight && (
            <Button title="속성 패널" aria-expanded={drawer === 'right'} onClick={() => panel('right')}>
              <PanelRight />
            </Button>
          )}
          {!left && commandSearch}
        </div>
        <div className="header-end">
          <Button
            className="library-trigger"
            disabled={saving || !!error}
            title="라이브러리"
            aria-label="라이브러리"
            onClick={() => open('library')}
          >
            <Boxes />
            <span>라이브러리</span>
          </Button>
          <Button className="cli" title="CLI 공개 설정" onClick={() => open('cli')}>
            <SquareTerminal />
            CLI
          </Button>
          <b />
          <IconButton label="미리보기" disabled={!visible.length} onClick={() => open('preview')}>
            <Play />
          </IconButton>
          <Button
            aria-label="내보내기"
            variant="primary"
            disabled={!visible.length}
            onClick={() => open('export')}
          >
            <Download />
            내보내기
          </Button>
        </div>
      </header>
      <div className="workspace" inert={!!modal || popup}>
        {drawer && <div className="drawer-shade" onClick={() => closeDrawer()} />}
        <Panel side="left" drawer={drawer} close={() => closeDrawer()}>
          {left && (
            <Sidebar className="left">
              <div className="pages">
                <h3>
                  페이지
                  <span className="spacer" />
                  {commandSearch}
                  <Button title="페이지 추가" onClick={addPage}>
                    <Plus />
                  </Button>
                </h3>
                <div className="page-scroll">
                  {doc.pages.map((p) => (
                    <ListRow
                      key={p.id}
                      {...drag.events(p)}
                      className={page === p ? 'current' : ''}
                      onClick={() => switchPage(p)}
                      onDoubleClick={() => {
                        cancelSwitch.current()
                        if (page !== p) go(p)
                        open('page', p.name)
                      }}
                    >
                      <File />
                      <span
                        tabIndex={0}
                        role="button"
                        aria-label={'페이지 열기 ' + p.name}
                        aria-current={page === p ? 'page' : undefined}
                        onKeyDown={(e) => rowKeys(e, () => switchPage(p))}
                      >
                        {p.name}
                      </span>
                      {page === p && (
                        <Button
                          className="trigger"
                          title="페이지 메뉴"
                          onClick={(e) => {
                            e.stopPropagation()
                            menuAnchor.current = e.currentTarget
                            setMenu(menu === 'page' ? '' : 'page')
                          }}
                        >
                          <Ellipsis />
                        </Button>
                      )}
                    </ListRow>
                  ))}
                </div>
                {menu === 'page' && (
                  <Menu anchor={menuAnchor.current}>
                    <Button onClick={() => open('page', page.name)}>페이지 이름 변경</Button>
                    <Button disabled={doc.pages.length === 1} onClick={() => open('deletePage')}>
                      페이지 삭제
                    </Button>
                  </Menu>
                )}
              </div>
              <PageDivider />
              <div className="layers">
                <h3>
                  레이어
                  <span className="spacer" />
                  <Button
                    title="레이어 검색"
                    className="trigger"
                    onClick={(e) => {
                      menuAnchor.current = e.currentTarget
                      search('')
                      setMenu(menu === 'search' ? '' : 'search')
                    }}
                  >
                    <Search />
                  </Button>
                  <Button
                    title="레이어 메뉴"
                    className="trigger"
                    disabled={!l}
                    onClick={(e) => {
                      menuAnchor.current = e.currentTarget
                      setMenu(menu === 'layer' ? '' : 'layer')
                    }}
                  >
                    <Ellipsis />
                  </Button>
                </h3>
                {(menu === 'search' || query) && (
                  <Input
                    className="search"
                    placeholder="레이어 검색"
                    autoFocus
                    value={query}
                    aria-label="레이어 검색"
                    onChange={(e) => {
                      search(e.target.value)
                      setMatch(0)
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return
                      if (match && ['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
                        e.stopPropagation()
                        e.preventDefault()
                        if (e.key === 'Enter') locate(page, match.id)
                        else
                          setMatch(
                            (matchIndex + rows.length + (e.key === 'ArrowDown' ? 1 : -1)) % rows.length,
                          )
                        return
                      }
                      if (e.key === 'Escape') {
                        search('')
                        setMenu('')
                        e.stopPropagation()
                        menuAnchor.current?.focus()
                      }
                    }}
                  />
                )}
                {match && (
                  <div className="search-status" role="status">
                    {(matchIndex % rows.length) + 1} / {rows.length}　↑ ↓ 선택　Enter 이동
                    <br />
                    {match.id}
                  </div>
                )}
                {menu === 'layer' && l && (
                  <Menu anchor={menuAnchor.current}>
                    {!multi && <Button onClick={() => open('layer', l.name)}>이름 변경</Button>}
                    {multi && <Button onClick={() => group()}>그룹으로 묶기</Button>}
                    {!multi && l.type === 'group' && (
                      <Button disabled={sel?.locked} onClick={() => group(true)}>
                        {l.maskId ? '마스크 해제' : '그룹 해제'}
                      </Button>
                    )}
                    <Button disabled={sel?.locked} onClick={duplicate}>
                      <Copy />
                      복제
                    </Button>
                    {doc.pages.length > 1 && (
                      <Button
                        disabled={sel?.locked || sel?.hidden}
                        data-copy=""
                        onClick={() => setMenu('copyPage')}
                      >
                        <File />
                        다른 페이지로 복사
                        <ChevronRight />
                      </Button>
                    )}
                    <Button disabled={sel?.locked} onClick={() => reorder(1)}>
                      <ArrowUp />
                      앞으로
                    </Button>
                    <Button disabled={sel?.locked} onClick={() => reorder(-1)}>
                      <ArrowDown />
                      뒤로
                    </Button>
                    <Button disabled={sel?.locked} onClick={remove}>
                      <Trash2 />
                      삭제
                    </Button>
                  </Menu>
                )}
                {menu === 'copyPage' && l && (
                  <Menu anchor={menuAnchor.current}>
                    {doc.pages
                      .filter((p) => p !== page)
                      .map((p) => (
                        <Button
                          key={p.id}
                          title={p.name}
                          onClick={() => transfer({ op: 'copyToPage', ids, targetPage: p.id })}
                        >
                          <File />
                          <span className="wide">{p.name}</span>
                        </Button>
                      ))}
                  </Menu>
                )}
                <div className="layer-scroll">
                  {rows.length > 120 ? (
                    <LayerList rows={rows} selected={match?.id ?? id} renderRow={renderRow} />
                  ) : rows.length ? (
                    rows.map(renderRow)
                  ) : (
                    <p className="empty">
                      {query ? '검색 결과 없음' : '도구를 선택하고 캔버스에 그려보세요.'}
                    </p>
                  )}
                </div>
              </div>
              <Button className="local" onClick={() => open('cli')}>
                <span />
                로컬 전용
                <ChevronRight />
              </Button>
            </Sidebar>
          )}
        </Panel>
        {left && !drawer && <PanelGrip />}
        <main
          inert={!!drawer}
          ref={main}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            replacing.current = false
            if (e.dataTransfer.files[0]) loadImage(e.dataTransfer.files[0])
          }}
        >
          <Canvas
            images={doc.images}
            pagesToWarm={committedDoc.pages}
            revision={revision}
            pageEntries={pageEntries}
            pageIndex={pageIndex}
            inline={modal === 'text'}
            all={all}
            page={page}
            nodeId={nodeId}
            editPath={editPath}
            stopPath={() => choose('select')}
            commitPath={(op) => {
              const result = edit(op)
              if (result && op.op === 'add') finish(result, false)
              return !!result
            }}
            sel={modal === 'text' ? undefined : sel}
            select={pick}
            selectMany={(keys) => {
              if (keys.length) pick(keys[0])
              selectMany(keys)
            }}
            others={others}
            viewport={viewport}
            tool={tool}
            hand={hand}
            fit={() => fit()}
            edit={edit}
            preview={(op) => previewEdit(page.id, op)}
            insert={(layer, parent) => insert(layer, parent, false)}
            designMode={
              projectIndex && (
                <>
                  <Button
                    className="floating design-mode trigger"
                    title="시안 모드"
                    aria-label="시안 모드"
                    aria-expanded={menu === 'designMode'}
                    disabled={saving || !!error}
                    onClick={(e) => {
                      menuAnchor.current = e.currentTarget
                      setMenu('designMode')
                    }}
                  >
                    {projectIndex.mode === 'dark' ? <Moon /> : <Sun />}
                    <span>{projectIndex.mode === 'dark' ? '다크' : '라이트'}</span>
                    <ChevronDown />
                  </Button>
                  {menu === 'designMode' && (
                    <Menu anchor={menuAnchor.current} className="mode-menu">
                      {(['light', 'dark'] as const).map((mode) => (
                        <Button
                          key={mode}
                          aria-pressed={projectIndex.mode === mode}
                          onClick={() => {
                            setMenu('')
                            if (mode === projectIndex.mode) return
                            try {
                              commitLibrary(changeLibrary(doc, [{ op: 'mode', id: mode }]))
                            } catch (err) {
                              notify(String(err))
                            }
                          }}
                        >
                          {mode === 'dark' ? <Moon /> : <Sun />}
                          {mode === 'dark' ? '다크' : '라이트'}
                          {projectIndex.mode === mode && <Check />}
                        </Button>
                      ))}
                    </Menu>
                  )}
                </>
              )
            }
            guideMenu={menu === 'guides'}
            toggleMenu={() => {
              menuAnchor.current = document.activeElement as HTMLElement
              setMenu(menu === 'guides' ? '' : 'guides')
            }}
            rulers={rulers}
            toggleRulers={() => setRulers(!rulers)}
            help={() => open('help')}
            editText={(key) => {
              select(key)
              open('text')
            }}
          />
          <Toolbar label="그리기" className="floating toolbar">
            {keys.map((key) => {
              const [Icon, name, shortcut] = tools[key]
              return (
                <Button
                  key={key}
                  className={(hand ? 'hand' : tool) === key ? 'chosen' : ''}
                  title={name + ' (' + shortcut + ')'}
                  onClick={() => choose(key)}
                >
                  <Icon fill={key === 'select' ? 'currentColor' : 'none'} />
                </Button>
              )
            })}
            <Button title="이미지 추가" aria-label="이미지 추가, SVG 가져오기" onClick={() => image()}>
              <Image />
            </Button>
            <Button
              className="history-action"
              title="실행 취소"
              disabled={!canUndo}
              onClick={() => undo()}
            >
              <Undo2 />
            </Button>
            <Button
              className="history-action"
              title="다시 실행"
              disabled={!canRedo}
              onClick={() => undo(true)}
            >
              <Redo2 />
            </Button>
            <Input
              ref={upload}
              hidden
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) loadImage(file)
                e.target.value = ''
              }}
            />
          </Toolbar>
          <div ref={pageStatus} hidden className="page-pending" role="status">
            페이지 여는 중…
          </div>
          {toast && (
            <Notice>
              {toast}
              {initial.location && handoff?.notice === toast && (
                <Button onClick={() => fileAction('reveal')}>Finder에서 보기</Button>
              )}
            </Notice>
          )}
          {error && initial.location && modal !== 'sharedConflict' && (
            <Notice warning>
              자동 저장 중지
              <Button onClick={() => open('sharedConflict')}>저장 옵션</Button>
            </Notice>
          )}
          {error && !initial.location && (
            <Notice warning>
              {error}
              <Button onClick={() => json(doc)}>현재 작업 백업</Button>
              {pair ? (
                <Button onClick={() => open('history')}>충돌 비교</Button>
              ) : (
                <Button onClick={retry}>다시 저장</Button>
              )}
              <Button onClick={() => location.reload()}>파일 다시 열기</Button>
            </Notice>
          )}
        </main>
        <Panel side="right" drawer={drawer} close={() => closeDrawer()}>
          <Inspector
            inspection={
              <>
                <section className="audit-open">
                  <Button onClick={() => open('audit')}>디자인 검사</Button>
                </section>
                <Inspection key={ids.join()} doc={doc} selected={selected.map((e) => e.layer)} />
              </>
            }
            connections={<Connections doc={doc} entry={multi ? undefined : sel} execute={execute} />}
            themeFields={
              l &&
              projectIndex &&
              (projectIndex.scope === 'project' || l.type === 'frame') && (
                <ThemeFields
                  pageIndex={pageIndex}
                  library={projectIndex}
                  key={'theme-' + l.id}
                  layer={l}
                  doc={committedDoc}
                  save={commitLibrary}
                />
              )
            }
            entry={sel}
            kind={tool}
            editPath={() => editPath(id)}
            edit={editInspector}
            enableLayout={autoLayout}
            selected={selected.map((e) => e.layer)}
            arrange={(axis, placement) => {
              try {
                const ops = arrange(page, ids, axis, placement)
                if (ops.length) execute(ops)
              } catch (error) {
                notify((error as Error).message)
              }
            }}
            group={group}
            combine={(mode) => {
              const result = edit({ op: 'boolean', mode, ids })
              if (result) select(result.changed[0])
            }}
            duplicate={duplicate}
            remove={remove}
            addFrame={frame}
            componentName={linkedFrame?.component && doc.library?.components[linkedFrame.component].name}
            openLibrary={() => {
              if (linkedFrame) select(linkedFrame.id)
              open('library')
            }}
            openExport={() => open('export')}
            openText={() => !sel?.hidden && !sel?.locked && open('text')}
            replace={() => image(true)}
          />
        </Panel>
      </div>
      {modal === 'text' ? (
        sel &&
        main.current && (
          <InlineText
            entry={sel}
            canvas={main.current}
            store={viewport.store}
            apply={applyText}
            cancel={() => setModal('')}
          />
        )
      ) : modal === 'history' ? (
        <HistoryDialog
          revision={revision}
          pair={pair}
          close={() => setModal('')}
          restored={afterRestore}
        />
      ) : modal === 'projects' ? (
        <ProjectDialog
          create={value === 'new'}
          current={{ ...initial, doc, revision }}
          onFile={external}
          close={() => setModal('')}
        />
      ) : modal === 'figmaImport' ? (
        <ImportDialog
          figma
          insert={(source, current) => {
            const result = appendDesign(doc, source, current ? page.id : undefined)
            commit(result.doc)
            setModal('')
            go(result.page)
            fit(result.page)
            selectMany(result.ids)
          }}
          manifest={initial.figmaManifest}
          close={() => setModal('')}
        />
      ) : modal === 'import' ? (
        <ImportDialog filename={initial.filename} revision={revision} close={() => setModal('')} />
      ) : (
        modal && (
          <Dialog
            title={
              modal === 'preview' && !flow?.start && !flow?.links.length
                ? preview?.name || page.name
                : titles[modal]
            }
            back={
              modal === 'figma' ? (
                <IconButton label="다른 형식 선택" onClick={() => setModal('export')}>
                  <FigmaMark />
                </IconButton>
              ) : undefined
            }
            label={titles[modal]}
            className={modal}
            close={() => setModal('')}
          >
            {modal === 'sharedConflict' ? (
              <>
                <p role="alert">{error}</p>
                <p>
                  현재 변경을 유지하려면 사본을 저장하세요. 다시 열면 저장하지 않은 변경이 사라집니다.
                </p>
                <div className="shared-buttons">
                  <Button variant="quiet" onClick={() => setModal('')}>
                    취소
                  </Button>
                  <span className="spacer" />
                  {disconnected && !hasDraft ? (
                    <Button variant="quiet" onClick={() => fileAction('reconnect')}>
                      다시 찾기…
                    </Button>
                  ) : (
                    <Button variant="quiet" onClick={() => void reopenShared()}>
                      다시 열기
                    </Button>
                  )}
                  <Button variant="accent" autoFocus onClick={() => fileAction('draft')}>
                    사본 저장…
                  </Button>
                </div>
              </>
            ) : modal === 'commands' ? (
              <CommandSearch commands={commands} execute={runCommand} />
            ) : modal === 'preview' ? (
              <Preview
                flow={flow!}
                doc={doc}
                frame={preview}
                visible={visible}
                apply={(next) => {
                  commit(next)
                  setModal('')
                }}
              />
            ) : modal === 'library' ? (
              <LibraryPanel
                index={projectIndex}
                revision={revision}
                refresh={refresh}
                doc={doc}
                pageId={page.id}
                layer={l}
                busy={saving}
                error={error}
                goTo={(key) => {
                  const target = doc.pages.find((p) => entries(p).some((e) => e.layer.id === key))!
                  go(target)
                  for (const entry of entries(target))
                    if (entry.layer.children) toggle(entry.layer.id, true)
                  select(key)
                  setModal('')
                }}
                save={(next, inserted) => {
                  commitLibrary(next)
                  if (inserted) {
                    const current = next.pages.find((p) => p.id === page.id)!
                    select(inserted)
                    fit(current)
                    setModal('')
                  }
                }}
              />
            ) : modal === 'sourceRemoval' && removal ? (
              <>
                <div className="component-impact">
                  {removal.rows.map((row) => (
                    <p key={row.id}>
                      {row.page} / {row.name} ({row.id}){' '}
                      <strong>{row.kept ? '수정한 값 유지' : '삭제'}</strong>
                      <br />
                      {row.values.join(', ')}
                    </p>
                  ))}
                </div>
                {removal.doc !== doc && <p>문서가 변경되었습니다. 다시 선택하세요.</p>}
                <Button onClick={() => setModal('')}>취소</Button>
                <Button
                  disabled={removal.doc !== doc}
                  onClick={() => {
                    if (edit(removal.operation)) select('')
                    setModal('')
                  }}
                >
                  삭제
                </Button>
              </>
            ) : modal === 'audit' ? (
              <AuditPanel
                doc={committedDoc}
                page={page.id}
                execute={execute}
                revision={revision}
                blocked={saving || !!error}
                jump={(item) =>
                  locate(
                    doc.pages.find((p) => p.id === item.page)!,
                    item.id,
                  )
                }
              />
            ) : modal === 'fonts' ? (
              <FontManager
                doc={doc}
                current={projectId(initial)}
                folder={initial.location?.folder}
                filename={initial.filename}
                revision={revision}
                saving={saving || !!error}
              />
            ) : modal === 'preferences' ? (
              <Preferences />
            ) : modal === 'cli' ? (
              <CliSettings initial={initial} layer={l} preview={preview} />
            ) : modal === 'help' ? (
              <>
                {[
                  ...keys.map((k) => [tools[k][1], tools[k][2]]),
                  ['오토 레이아웃', 'Shift + A'],
                  ['같은 부모의 레이어 선택', 'Shift + 클릭'],
                  ['영역 선택', '빈 곳 드래그'],
                  ['눈금자와 가이드', 'Shift + R'],
                  ['거리 측정', 'Alt / Option + 가리키기'],
                  ['스냅 임시 해제', 'Alt / Option + 드래그'],
                  ['그룹으로 묶기', '⌘ / Ctrl + G'],
                  ['그룹 해제', '⌘ / Ctrl + Shift + G'],
                  ['복제', '⌘ / Ctrl + D'],
                  ['실행 취소', '⌘ / Ctrl + Z'],
                  ['다시 실행', '⌘ / Ctrl + Shift + Z'],
                  ['명령 검색', '⌘ / Ctrl + K'],
                  ['캔버스로 돌아가기', 'F6'],
                  ['선택 확대', 'Shift + 2'],
                  ['화면에 맞추기', 'Shift + 1'],
                  ['캔버스 이동', 'Space + 드래그'],
                  ['확대와 축소', '⌘ / Ctrl + 휠'],
                  ['텍스트 편집', 'Enter'],
                ].map(([label, key]) => (
                  <div className="shortcut" key={label}>
                    {label}
                    <kbd>{key}</kbd>
                  </div>
                ))}
              </>
            ) : modal === 'figma' ? (
              <FigmaTransfer doc={doc} page={page} ids={ids} manifest={initial.figmaManifest} />
            ) : modal === 'batch' ? (
              <BatchExport
                doc={doc}
                initial={{
                  ids: selected
                    .filter((e) => !e.hidden && e.layer.type === 'frame')
                    .map((e) => e.layer.id)
                    .concat(
                      !selected.some((e) => e.layer.type === 'frame') && preview ? [preview.id] : [],
                    ),
                  formats: [pdfOnly ? 'pdf' : format === 'SVG' ? 'svg' : 'png'],
                  scales: [scale],
                  extent,
                  mode: (exportMode || undefined) as 'light' | 'dark' | undefined,
                  suffix: '',
                  fallback: false,
                }}
                back={() => setModal('export')}
              />
            ) : modal === 'export' ? (
              <>
                <p className="export-target" role="status">
                  <strong>
                    {format === 'JSON' ? '문서 전체' : selected.length ? '선택 항목' : '현재 페이지'}
                  </strong>
                  <span>{format === 'JSON' ? doc.name : outputName}</span>
                  <span>{format === 'JSON' ? `페이지 ${doc.pages.length}개` : outputSize + ' px'}</span>
                </p>
                <div className="grid export-options">
                  <ExportField
                    label="파일 형식"
                    value={format}
                    onChange={(e) => {
                      if (e.target.value === 'Figma') setModal('figma')
                      else if (e.target.value === 'PDF') {
                        setPdfOnly(true)
                        setModal('batch')
                      } else setFormat(e.target.value)
                    }}
                  >
                    {['PNG', 'SVG', 'JSON', 'PDF', 'Figma'].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </ExportField>
                  {format === 'PNG' && (
                    <ExportField
                      label="출력 배율"
                      value={scale}
                      onChange={(e) => setScale(+e.target.value)}
                    >
                      {[1, 2, 3].map((s) => (
                        <option key={s} value={s}>
                          {s}x
                        </option>
                      ))}
                    </ExportField>
                  )}
                  {format !== 'JSON' && (
                    <ExportField
                      label="출력 범위"
                      value={extent}
                      onChange={(e) => setExtent(e.target.value as Extent)}
                    >
                      <option value="crop">선택 크기로 자르기</option>
                      <option value="effects">효과 포함</option>
                    </ExportField>
                  )}
                  {canThemeExport && format !== 'JSON' && (
                    <ExportField
                      label="출력 모드"
                      value={exportMode}
                      onChange={(e) => setExportMode(e.target.value)}
                    >
                      <option value="">시안 모드</option>
                      <option value="light">라이트</option>
                      <option value="dark">다크</option>
                    </ExportField>
                  )}
                </div>
                <Button
                  variant="primary"
                  onClick={async () => {
                    try {
                      if (format === 'JSON') json(doc)
                      else {
                        let layers = output
                        if (canThemeExport && exportMode) {
                          const trial = previewFrame(doc, sel.layer.id, undefined, undefined, exportMode)
                          layers = [
                            forExport(
                              trial.doc.pages.flatMap(entries).find((e) => e.layer.id === sel.layer.id)!,
                            ),
                          ]
                        }
                        const warning = await exportImage(
                          layers,
                          outputName,
                          format,
                          scale,
                          extent,
                          doc.images,
                        )
                        if (warning) notify(warning)
                      }
                      setModal('')
                    } catch (e) {
                      alert((e as Error).message)
                    }
                  }}
                >
                  {format} 내보내기
                </Button>
                <div className="export-links">
                  <Button
                    aria-label="Figma로 내보내기"
                    aria-description="문서, 페이지, 선택 항목"
                    onClick={() => setModal('figma')}
                  >
                    <span>
                      <Figma />
                      Figma로 내보내기
                    </span>
                    <small>범위 선택</small>
                  </Button>
                  <Button
                    aria-label="일괄 내보내기"
                    aria-description="프레임 선택"
                    onClick={() => {
                      setPdfOnly(false)
                      setModal('batch')
                    }}
                  >
                    <span>
                      <Layers />
                      일괄 내보내기
                    </span>
                    <small>프레임 선택</small>
                  </Button>
                </div>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  confirm()
                }}
              >
                {modal === 'deletePage' ? (
                  <p>‘{page.name}’의 레이어를 모두 삭제합니다.</p>
                ) : (
                  <Input
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    value={value}
                    maxLength={200}
                    onChange={(e) => setValue(e.target.value)}
                  />
                )}
                <Button
                  type="submit"
                  variant="primary"
                  disabled={modal !== 'deletePage' && !value.trim()}
                >
                  {modal === 'deletePage' ? '삭제' : '적용'}
                </Button>
              </form>
            )}
          </Dialog>
        )
      )}
    </div>
  )
}
const themeKey = 'forma.appTheme'
function readTheme(): string {
  try {
    const theme = localStorage.getItem(themeKey)
    if (theme === 'light' || theme === 'dark') return theme
  } catch {
    // Storage may be unavailable in a restricted browser.
  }
  return 'system'
}
function applyTheme(theme: string) {
  document.documentElement.style.colorScheme = theme === 'system' ? '' : theme
}
function Preferences() {
  const [appTheme, setAppTheme] = useState(readTheme)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const sync = () => setAppTheme(readTheme())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return (
    <>
      <label className="app-theme">
        앱 테마
        <Select
          aria-label="앱 테마"
          value={appTheme}
          onChange={(e) => {
            const theme = e.target.value
            try {
              localStorage.setItem(themeKey, theme)
              applyTheme(theme)
              setAppTheme(theme)
              setFailed(false)
            } catch {
              setFailed(true)
            }
          }}
        >
          <option value="system">시스템 설정 따르기</option>
          <option value="light">라이트</option>
          <option value="dark">다크</option>
        </Select>
      </label>

      {failed && <p role="alert">앱 테마를 저장할 수 없습니다.</p>}
    </>
  )
}
applyTheme(readTheme())
window.addEventListener('storage', (event) => {
  if (event.key === themeKey || event.key === null) applyTheme(readTheme())
})
const safeTheme = new URLSearchParams(location.search).get('theme') === 'default'
if (!safeTheme) {
  const sheet = document.createElement('link')
  sheet.rel = 'stylesheet'
  sheet.href = '/api/theme.css'
  document.head.append(sheet)
}
const editorOpening = !new URLSearchParams(location.search).has('start')
const root = createRoot(document.getElementById('root')!)
function OpeningEditor() {
  return (
    <div className="opening editor-opening" role="status">
      <div className="opening-layers" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="opening-center">
        <div className="brand" aria-hidden="true">
          <svg viewBox="192 202 646 646" height="30" fill="currentColor">
            <path d="M3 3h27l-5 8H3zm0 11h20l-5 8H3zm0 11h12l-12 7z" />
          </svg>
          Forma
        </div>
        <div className="opening-track" aria-hidden="true" />
        <span>문서 여는 중…</span>
      </div>
      <div className="opening-fields" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  )
}

const fontsReady = restoreFonts().catch(() => undefined)
async function loadDocument(startup: boolean): Promise<State | undefined> {
  const response = await documents.open()
  const revision = response.headers.get('X-Forma-Revision')
  if (revision && (!startup || editorOpening)) prefetchPreview(revision)
  const data = await response.json()
  if (!response.ok) {
    if (!startup) throw Error(data.error || '문서를 열 수 없습니다.')
    root.render(
      <ImportDialog
        projects={() => root.render(<ProjectDialog close={() => location.reload()} />)}
        failure={data.error}
        filename={data.filename}
        revision={data.revision}
      />,
    )
    return
  }
  rememberPages(data.doc.pages, data.revision)
  await fontsReady
  // Only an intentional open may register fonts. Polling, previews and catalog reads are passive.
  if (data.location) {
    try {
      const result = await folderFonts({ action: 'open' })
      if (result.allowed) await refreshFonts()
      if (result.issues.length) data.fontNotice = '글꼴 관리에서 공유 상태를 확인하세요.'
      else if (result.registered.length)
        data.fontNotice = '공유 글꼴 ' + result.registered.length + '개를 등록했습니다.'
    } catch {
      data.fontNotice = '공유 글꼴을 확인하지 못했습니다. 글꼴 관리에서 다시 시도하세요.'
    }
  }
  return data
}

function App({ initial }: { initial?: State }) {
  const [file, setFile] = useState(initial)
  const [target, setTarget] = useState<ReturnType<typeof openingTab>>()
  const [controls, publish] = useState<Controls>()
  const [failure, fail] = useState('')
  const tab = target ?? firstTab
  useEffect(() => {
    if (file) return
    // The previous editor has unsubscribed before the request scope changes.
    if (target) history.replaceState(null, '', projectURL(target.id))
    loadDocument(!target)
      .then(setFile)
      .catch((e) => fail(e.message))
  }, [file, target])
  function navigate(next: typeof tab) {
    publish(undefined)
    fail('')
    setFile(undefined)
    setTarget(next)
  }
  return (
    <div className="app">
      <DocumentBar
        id={file ? (file.copy ? 'copy:' + file.copy : file.project) : tab.id}
        name={controls?.name ?? file?.doc.name ?? tab.name}
        disabled={controls?.disabled ?? !failure}
        home={controls?.home}
        create={controls?.create}
        navigate={navigate}
      />
      {file ? (
        <Editor initial={file} publish={publish} />
      ) : failure ? (
        <div role="alert">
          {failure} <Button onClick={() => location.reload()}>파일 다시 열기</Button>
        </div>
      ) : (
        <OpeningEditor />
      )}
    </div>
  )
}

const firstTab = openingTab()
if (editorOpening) {
  startOverview()
  root.render(<App />)
} else {
  loadDocument(true)
    .then((initial) => {
      if (initial) root.render(<App initial={initial} />)
    })
    .catch((e) => root.render(<p>로컬 디자인 문서를 열 수 없습니다. {e.message}</p>))
}
