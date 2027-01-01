import { copyDoc } from './sharedImages.ts'
import { useEffect, useRef, useState } from 'react'
import { type Doc, prepare } from './model.ts'
import { apply, type Operation } from './ops.ts'
import { rememberPages } from './previewDisk.ts'
import { previewPage } from './previewPage.ts'
import { documents, SaveConflict, type State } from './api/client.ts'
type Selection = { page: string; ids: string[] }
type Snapshot = { doc: Doc; selection: Selection }
export function useStorage(
  initial: State,
  onExternal: (d: Doc) => void,
  notify: (s: string) => void,
  selection: Selection,
) {
  const [doc, show] = useState(initial.doc)
  const [error, fail] = useState('')
  const [conflict, setConflict] = useState<{ snapshot: Doc; pair: SaveConflict['pair'] }>()
  const [saving, setSaving] = useState(false)
  const current = useRef(doc),
    saved = useRef(doc),
    revision = useRef(initial.revision)
  const busy = useRef(false),
    editing = useRef(false)
  const paused = useRef(false)
  const [disconnected, setDisconnected] = useState(false)
  const past = useRef<Snapshot[]>([]),
    future = useRef<Snapshot[]>([])
  const external = useRef(onExternal)
  external.current = onExternal
  async function flush() {
    if (busy.current || error || paused.current) return
    busy.current = true
    setSaving(true)
    let snapshot = current.current
    setConflict(undefined)
    try {
      while (current.current !== saved.current) {
        snapshot = current.current
        const body = await documents.save(snapshot, revision.current)
        if (body.fontWarning) notify(body.fontWarning)
        revision.current = body.revision
        saved.current = snapshot
        rememberPages(snapshot.pages, body.revision)
      }
    } catch (e) {
      if (e instanceof SaveConflict) setConflict({ snapshot, pair: e.pair })
      fail((e as Error).message)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  // A drag always starts from the last committed document, never the previous preview.
  function preview(pageId: string, operation?: Operation) {
    const base = current.current
    if (!operation) return show(base)
    try {
      const page = previewPage(
        base.pages.find((p) => p.id === pageId)!,
        operation,
      )
      show({ ...base, pages: base.pages.map((p) => (p.id === pageId ? page : p)) })
    } catch {
      // The final operation reports invalid input once, on release.
      return show(base)
    }
  }
  function execute(ops: Operation[]) {
    try {
      const result = apply(current.current, ops)
      record(result.doc, true)
      return result
    } catch (e) {
      show(current.current)
      notify((e as Error).message)
    }
  }
  function commit(next: Doc, remember = true) {
    try {
      if (next.library) next = copyDoc(next)
      prepare(next)
    } catch (e) {
      notify((e as Error).message)
      show(current.current)
      return
    }
    record(next, remember)
  }
  function record(next: Doc, remember: boolean) {
    if (remember) {
      past.current.push({ doc: current.current, selection })
      if (past.current.length > 70) past.current.shift()
      future.current = []
    }
    current.current = next
    show(next)
    void flush()
  }
  function undo(redo = false) {
    const stack = redo ? future : past,
      other = redo ? past : future
    if (stack.current.length) {
      other.current.push({ doc: current.current, selection })
      const entry = stack.current.pop()!
      record(entry.doc, false)
      return entry
    }
  }
  const refresh = useRef(async () => {})
  useEffect(() => {
    let loading = false
    const idle = () =>
      !editing.current &&
      !document.querySelector(
        '.board:active,input:focus,textarea:focus,select:focus,[data-library-draft]',
      )
    async function sync(explicit = false) {
      if (paused.current || (loading && !explicit) || !idle() || current.current !== saved.current)
        return
      loading = true
      const rev = revision.current
      try {
        const data = await documents.refresh(rev)
        if (!data) return
        if (
          idle() &&
          current.current === saved.current &&
          rev === revision.current &&
          data.revision !== rev
        ) {
          if (initial.location) {
            paused.current = true
            fail('파일이 다른 곳에서 변경됐습니다. 현재 편집 내용은 그대로 남아 있습니다.')
            return
          }
          current.current = saved.current = data.doc
          revision.current = data.revision
          past.current = []
          future.current = []
          rememberPages(data.doc.pages, data.revision)
          show(data.doc)
          external.current(data.doc)
          notify('로컬 파일의 변경 사항을 반영했습니다.')
        }
      } catch (e) {
        if (initial.location && rev === revision.current && !busy.current) {
          paused.current = true
          setDisconnected(true)
          fail((e as Error).message || '파일에 연결할 수 없어 자동 저장을 멈췄습니다.')
        } else notify('로컬 파일과 연결할 수 없습니다.')
      } finally {
        loading = false
      }
    }
    refresh.current = () => sync(true)
    const timer = setInterval(sync, 1300)
    const subscription = documents.subscribe(() => void sync())
    const guard = (e: BeforeUnloadEvent) => {
      if (current.current !== saved.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    return () => {
      clearInterval(timer)
      subscription.close()
      window.removeEventListener('beforeunload', guard)
    }
  }, [])
  useEffect(() => {
    if (!error && saved.current !== current.current) void flush()
  }, [error])
  return {
    doc,
    committedDoc: current.current,
    // changeLibrary and mergeLibrary already prepare their own independent copy.
    commitLibrary: (next: Doc) => record(next, true),
    commit,
    preview,
    execute,
    undo,
    editing,
    error:
      !initial.location && conflict && conflict.snapshot !== doc
        ? '초안을 더 편집했습니다. 다시 저장해 최신 초안을 보관하세요.'
        : error,
    pair: conflict?.snapshot === doc ? conflict.pair : undefined,
    disconnected,
    hasDraft: saved.current !== current.current,
    allowLeave: () => {
      saved.current = current.current
    },
    afterRestore: () => {
      saved.current = current.current
      location.reload()
    },
    saving,
    retry: () => fail(''),
    refresh: () => refresh.current(),
    revision: revision.current,
    canUndo: !!past.current.length,
    canRedo: !!future.current.length,
  }
}
