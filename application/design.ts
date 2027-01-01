import { listFonts } from './fonts.ts'
import { componentImpact } from '../src/componentImpact.ts'
import { localReferences, fontName } from '../src/fontNames.ts'
import { forExport } from '../src/transform.ts'
import { batch, report } from './plan.ts'
import { mergeLibrary } from '../src/merge.ts'
import { simulate, type PlaybackEvent } from '../src/transitions.ts'
import { describeLibrary, changeLibrary, type LibraryOp } from '../src/library.ts'
import { renderSVG } from './export.ts'
import { randomUUID } from 'node:crypto'
import { entries, type Layer, type Doc } from '../src/model.ts'
import { layoutOverflow } from '../src/layout.ts'
import { textLayout } from '../src/text.ts'
import { previewFrame, type Operation } from '../src/ops.ts'
import { copyPath, inspect, readExisting, replacement, revision, write, Conflict } from '../store.ts'

function textInfo(layer: Layer, registered: Set<string>) {
  if (layer.type !== 'text') return
  const refs = localReferences(layer)
  if (layer.textWrap !== 'word' && !refs.length) return
  const missing = refs.filter((name) => !registered.has(name))
  const { font, lines, height } = textLayout(layer)
  return {
    ...(missing.length
      ? { fontFallbacks: missing.map((value) => ({ name: fontName(value), displayFont: 'Pretendard' })) }
      : {}),
    displayFont: layer.font && registered.has(layer.font) ? fontName(layer.font) : font,
    lineCount: lines.length,
    textClipped: height > layer.h,
  }
}

type Filter = { page?: string; parent?: string; type?: string; name?: string }
function outline({ doc, revision }: { doc: Doc; revision: string }, filter: Filter = {}) {
  const registered = new Set<string>(listFonts().map((f) => f.name))
  return {
    revision,
    name: doc.name,
    pages: doc.pages
      .filter((p) => filter.page === undefined || p.id === filter.page)
      .map((p) => ({
        id: p.id,
        name: p.name,
        layers: entries(p)
          .filter(
            ({ layer, parent }) =>
              (filter.parent === undefined || parent.id === filter.parent) &&
              (filter.type === undefined || layer.type === filter.type) &&
              (filter.name === undefined || layer.name === filter.name),
          )
          .map(({ layer: l, parent }) => ({
            id: l.id,
            type: l.type,
            name: l.name,
            parent: parent.id,
            x: l.x,
            y: l.y,
            w: l.w,
            h: l.h,
            rotation: l.rotation,
            flipX: l.flipX,
            flipY: l.flipY,
            pivotX: l.pivotX,
            pivotY: l.pivotY,
            hidden: l.hidden,
            locked: l.locked,
            layout: l.layout,
            columns: l.columns,
            columnGap: l.columnGap,
            rowGap: l.rowGap,
            columnWrap: l.columnWrap,
            widthMode: l.widthMode,
            heightMode: l.heightMode,
            absolute: l.absolute,
            pinX: l.pinX,
            pinY: l.pinY,
            minW: l.minW,
            maxW: l.maxW,
            minH: l.minH,
            maxH: l.maxH,
            overflow: layoutOverflow(l),
            textWrap: l.textWrap,
            ...textInfo(l, registered),
          })),
      })),
  }
}

type ExportSelection = {
  mode?: string
  extent?: string
  id?: string
  page?: string
  w?: number
  h?: number
}
export interface DesignQueries {
  library(component?: string): ReturnType<typeof describeLibrary> & {
    revision: string
    impact?: ReturnType<typeof componentImpact>
  }
  exportSVG(selection: ExportSelection): string
  list(filter?: Filter): ReturnType<typeof outline>
  get(id: string): Layer
  preview(id: string, w?: number, h?: number, events?: PlaybackEvent[], mode?: string): Layer
}
type Saved = { revision: string; fontWarning?: string }
export interface DesignCommands {
  library(ops: LibraryOp[], expected: string): Saved & { changed: string[] }
  apply(
    ops: Operation[],
    expected: string,
    planId?: string,
  ): (Saved & { changed: string[] }) | (ReturnType<typeof report> & Saved & { applied: true })
  save(doc: Doc, expected: string): Saved
}

// A request is bound to a resolved file. File paths never come from a request body.
export function design(path: string, guard?: (before: Doc, after: Doc, library?: boolean) => void) {
  function queries(doc: Doc, revision: string): DesignQueries {
    return {
      library: (component?: string) => ({
        revision,
        ...describeLibrary(doc),
        ...(component ? { impact: componentImpact(doc, component) } : {}),
      }),
      list: (filter) => outline({ doc, revision }, filter),
      get(id) {
        const found = doc.pages.flatMap(entries).find((e) => e.layer.id === id)
        if (!found) throw Error('레이어 ID를 확인하세요. ' + id)
        return found.layer
      },
      exportSVG({ id, page, w, h, mode, extent = 'crop' }) {
        if (extent !== 'crop' && extent !== 'effects')
          throw Error('출력 범위는 crop 또는 effects로 지정하세요.')
        if (w !== undefined || h !== undefined || mode !== undefined) {
          if (!id) throw Error('프레임 ID를 확인하세요.')
          const trial = previewFrame(doc, id, w, h, mode)
          return renderSVG(
            [forExport(trial.doc.pages.flatMap(entries).find((e) => e.layer.id === id)!)],
            extent,
            '',
            doc.images,
          )
        }
        if (id) {
          const e = doc.pages.flatMap(entries).find((e) => e.layer.id === id)
          if (!e) throw Error('레이어 ID를 확인하세요. ' + id)
          return renderSVG([forExport(e)], extent, '', doc.images)
        }
        const target = page ? doc.pages.find((p) => p.id === page) : doc.pages[0]
        if (!target) throw Error('페이지를 찾을 수 없습니다.')
        return renderSVG(target.children, extent, '', doc.images)
      },
      preview(id, w, h, events, mode) {
        if (events !== undefined) return previewFrame(simulate(doc, events), id, w, h, mode).frame
        if (w === undefined && h === undefined && mode === undefined)
          throw Error('시험할 너비 또는 높이를 지정하세요.')
        return previewFrame(doc, id, w, h, mode).frame
      },
    }
  }
  function save(doc: Doc, expected: string, restore = false) {
    if (!expected) throw new Conflict('문서 리비전이 필요합니다.')
    const result = write(doc, expected, path, restore)
    return {
      revision: result.revision,
      ...(result.backup && { backup: result.backup }),
      ...(result.fontWarning && { fontWarning: result.fontWarning }),
    }
  }
  function current(expected: string) {
    const state = readExisting(path)
    if (state.revision !== expected) throw new Conflict('파일이 변경되었습니다. 최신 버전을 확인하세요.')
    return state.doc
  }
  const changes: DesignCommands = {
    library(ops, expected) {
      const before = current(expected)
      const next = changeLibrary(before, ops)
      guard?.(before, next, true)
      return {
        changed: ops.map((item) => item.id ?? 'library'),
        ...save(next, expected),
      }
    },
    save: (doc, expected) => save(doc, expected),
    apply(ops, expected, planId) {
      const before = current(expected)
      const result = batch(before, expected, ops, guard)
      if (planId !== undefined) {
        const plan = report(before, expected, ops, result)
        if (plan.planId !== planId)
          throw new Conflict('작업 또는 결과가 달라졌습니다. plan을 다시 실행하세요.')
        return { ...plan, applied: true, ...save(result.doc, expected) }
      }
      return { changed: result.changed, ...save(result.doc, expected) }
    },
  }
  return {
    changes,
    plan(ops: Operation[], expected?: string) {
      const { doc, revision } = readExisting(path)
      if (expected !== undefined && revision !== expected)
        throw new Conflict('파일이 변경되었습니다. 최신 버전을 확인하세요.')
      return {
        ...report(doc, revision, ops, batch(doc, revision, ops, guard)),
        revision,
        applied: false,
      }
    },
    merge(source: Doc, expected: string, selection?: string[], apply = false) {
      const before = current(expected)
      const { doc, rows } = mergeLibrary(before, source, selection)
      if (apply) guard?.(before, doc, true)
      const saved =
        apply && rows.some((row) => !row.reuse) ? save(doc, expected) : { revision: expected }
      return { ...saved, rows, applied: apply }
    },
    revision: () => revision(path),
    inspect: () => inspect(path),
    read() {
      const state = readExisting(path)
      return { ...state, ...queries(state.doc, state.revision) }
    },
    create: (doc: Doc) => write(doc, null, path),
    replacement: () => replacement(path),
    restore: (doc: Doc, expected: string) => save(doc, expected, true),
  }
}

export function importCopy(doc: Doc) {
  const copy = randomUUID()
  design(copyPath(copy)).create(doc)
  return { copy }
}
