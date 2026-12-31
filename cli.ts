#!/usr/bin/env node
import { inspectLayers } from './src/inspection.ts'
import { audit } from './src/audit.ts'
import { connections } from './src/prototype.ts'
import { layerTheme } from './src/library.ts'
import { historyAction, listHistory } from './application/history.ts'
import { createProject, currentProject, listProjects, startProject } from './application/projects.ts'
import { pack, readBundle } from './application/bundle.ts'
import { readNodes } from './src/pathNodes.ts'
import { importSVG, svgLimit } from './src/svgImport.ts'
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { syncStatus, syncLibrary, pollLibrary } from './application/sync.ts'
import { summary } from './src/format.ts'
import { FileIssue, types } from './src/model.ts'
import { catalog, organize, filePath, inFolder } from './application/catalog.ts'
import { file as defaultFile, read, Conflict } from './store.ts'
import { design } from './application/design.ts'
import { access, requireCommand, requireOperations, protectLibrary } from './application/access.ts'
import { commands } from './src/api/commands.ts'
import { type Operation } from './src/ops.ts'
import { type Kind } from './src/model.ts'
import { spacingKeys, limitKeys, containerKeys, sizingKeys } from './src/layout.ts'
const help = `Forma CLI

문서 조회
node cli.ts tools                         현재 문서에서 허용한 명령
node cli.ts list [--page ID] [--parent ID] [--type rect] [--name 이름]
node cli.ts get [ID]                      문서 전체 또는 레이어 하나
node cli.ts get 경로ID --nodes true        경로 점과 조절점 조회
node cli.ts validate [파일.json]          저장 없이 문서 검사

문서 선택
  FORMA_FILE에 문서 경로를 지정하세요. --revision에는 list 결과의 revision을 넣으세요.
  FORMA_PROJECT=프로젝트ID node cli.ts list
  FORMA_PROJECT=forma node cli.ts list
  FORMA_COPY=사본ID node cli.ts list

페이지와 레이어 편집
node cli.ts page '모바일' --id mobile
node cli.ts add frame --page mobile --id phone --w 390 --h 844
node cli.ts add text --parent phone --id heading --text '안녕하세요' --x 24 --y 48
node cli.ts set heading --text '새 제목' --fill '#3355FF'
node cli.ts set heading --font 'local:Studio Sans'
node cli.ts set heading --paragraph-align '["center"]'
node cli.ts set heading --text-styles '[{"start":0,"end":1,"weight":700,"underline":true,"color":"#9345bc"}]'
node cli.ts set heading --text-wrap word --height-mode hug
node cli.ts add svg --src icon.svg --parent phone --id icon --x 24 --y 24
node cli.ts remove 레이어ID
  자동 줄 바꿈은 word, 수동 줄 바꿈은 manual입니다.

배치와 크기
node cli.ts layout phone --direction vertical --gap 12 --padding 24 --align-items center
node cli.ts layout phone --direction horizontal --wrap true --row-gap 16
node cli.ts layout phone --direction grid --columns 3 --column-gap 12 --row-gap 8
node cli.ts layout phone --direction vertical --column-wrap true --row-gap 8 --column-gap 12
node cli.ts layout phone --direction none
node cli.ts set phone --layout horizontal --justify space-between --height-mode hug
node cli.ts set 레이어ID --width-mode fill --height-mode fixed
node cli.ts set 레이어ID --min-w 60 --max-w 100 --min-h 24 --max-h 48
node cli.ts set 레이어ID --max-w none
node cli.ts set 레이어ID --pin-x end --pin-y center
  크기 제한을 해제하려면 CLI에서는 none, 작업 배열에서는 null을 쓰세요.
  고정점은 start, end, both, center, scale 중에서 고르세요. none으로 해제합니다.

이미지와 스타일
node cli.ts set avatar --imageFit crop --imageFocus top-right --imageZoom 200
node cli.ts set photo --imageTint '[0.1,0.2,0.3,0.4]'
node cli.ts set title --textRendering geometricPrecision
  --imageTint와 --textRendering은 none으로 해제하세요.
node cli.ts add path --id curve --nodes '[{"closed":false,"points":[{"x":10,"y":60,"out":{"x":40,"y":0}},{"x":90,"y":60}]}]'
node cli.ts set card --rotation 90 --pivot-x 50 --pivot-y 50 --flip-x true --flip-y false
node cli.ts set card --corners '[20,8,20,8]' --strokeAlign inside --dash '[6,3]'
node cli.ts set title --stroke '#FFFFFF' --strokeWidth 3 --strokeAlign outside --strokeOpacity 0.8 --strokeJoin miter
  --fills와 --effects에는 JSON 배열을 넣으세요.

로컬 글꼴
node cli.ts font-check                    문서와 컴포넌트의 사용처, 누락 조회
node cli.ts font-list                     이 컴퓨터에 등록한 글꼴 조회
node cli.ts font-add 파일.ttf [--name 'local:기존 이름']
node cli.ts font-remove 'local:기존 이름'
  목록, 등록, 해제는 로컬 글꼴 관리 권한이 필요합니다. 해제는 모든 문서에 적용됩니다.
  TTF, OTF, WOFF, WOFF2 파일은 최대 64MiB입니다. CLI 등록과 PNG, PDF 출력에는 Chrome이 필요합니다.

미리보기와 내보내기
node cli.ts audit [--page ID]            디자인 검사와 수정안
node cli.ts links                         시작 화면과 클릭 연결 검사
node cli.ts inspect 레이어ID [...]         개발 명세 조회
node cli.ts preview phone --w 430 [--h 800] [--mode light|dark]
node cli.ts export-batch 폴더 --ids phone,home [--formats png,svg,pdf] [--scales 1,2,3]
  [--suffix _final] [--extent crop|effects] [--mode light|dark] [--fallback true]
node cli.ts export dark.svg --id phone --mode dark
node cli.ts preview 프레임ID --events '[{"id":"button-1","on":"click"}]'
node cli.ts export trial.svg --id phone --w 430
node cli.ts export preview.svg [--id desktop | --page home] [--extent crop|effects]

변경 계획과 일괄 편집
node cli.ts plan ops.json [--revision 기준값]                저장 없이 변경 내용과 계획 ID 확인
node cli.ts apply ops.json --revision 기준값 --plan 계획ID   확인한 계획대로 저장
node cli.ts apply ops.json                                   즉시 저장
  plan, apply, library-apply는 파일명 대신 -를 쓰면 표준 입력을 읽습니다.
  페이지와 레이어 편집   page, add, set, remove
  이동, 복제, 순서 변경   move(id, dx, dy), duplicate(id, newId 선택), reorder(id, delta ±1)
  여러 레이어를 편집할 때는 set, move, duplicate, reorder, remove에 id 대신 ids 배열을 넣으세요.
  여러 레이어를 복제할 때는 newIds로 새 ID를 지정할 수 있습니다.
  도형 연산 boolean(ids, mode, newId 선택)에서 mode는 union, difference, intersection입니다.
  차집합은 레이어 목록에서 먼저 나오는 도형에서 나머지 도형을 뺍니다.
  그룹 만들기 group(ids, newId와 maskId 선택), 그룹 해제 ungroup(id)
  부모 변경 reparent(id 또는 ids, parent, index)
  페이지 복사 copyToPage(id 또는 ids, targetPage, index 선택)
  이동할 레이어를 제외한 뒤 첫 위치를 0으로 세세요.

버전 비교와 복원
node cli.ts history list
node cli.ts history save 버전명 --revision 기준값
node cli.ts history compare 기준ID [비교ID] [--revision 기준값]
node cli.ts history restore 버전ID --revision 기준값
  버전 기록과 문서 조회 권한이 필요합니다.

백업 가져오기와 복구
node cli.ts import backup.json --out new.json [--source-revision 원본값]
node cli.ts restore backup.json                              복구 대상, 백업 경로와 리비전 확인
node cli.ts restore backup.json --revision 대상값 --source-revision 원본값

프로젝트 관리
node cli.ts projects
node cli.ts files [--project 프로젝트명]
node cli.ts get [레이어ID] --file 파일명 [--project 프로젝트명]
node cli.ts project create 프로젝트명
node cli.ts project move 파일ID --to 프로젝트ID
node cli.ts project list
node cli.ts project new 문서명
node cli.ts project save-as 문서명 --revision 기준값
node cli.ts project pack 결과.forma.json [--revision 기준값]
node cli.ts project check 입력.forma.json [--replace '{"image-1":"사진.png"}']
node cli.ts project open 입력.forma.json [--replace '{"image-1":"사진.png"}']
  프로젝트 목록을 보려면 프로젝트 관리와 문서 조회 권한이 필요합니다.

토큰과 컴포넌트
node cli.ts tokens --layer ID             모드, 원본 연결과 색상 비교
node cli.ts tokens [ID]                   토큰 값, 별칭과 사용처
node cli.ts components [ID]               컴포넌트, 변형, 상위 정의와 인스턴스
node cli.ts library-apply 작업.json --revision 기준값
  초기화와 정의 변경   init, token, component, register, unlinkSource, icon
  연결과 삽입          bind, attach, detach, insert
  변형과 모드          variant, mode, frameMode
  공유 스타일          style, useStyle, deleteStyle
  삭제                 deleteToken, deleteComponent

라이브러리 병합과 동기화
node cli.ts library-merge 원본.json [--component ID] [--revision 대상값 --source-revision 원본값]
node cli.ts library-sync status
node cli.ts library-sync watch
node cli.ts library-sync plan 원본.json [--component ID]
node cli.ts library-sync link 원본.json [--component ID] --revision 대상값 --source-revision 원본값
node cli.ts library-sync pull --connection 연결ID --revision 대상값
node cli.ts library-sync unlink --connection 연결ID --revision 대상값`

function instructions(text: string) {
  return process.versions.electron
    ? text
        .replaceAll('node cli.ts', 'forma')
        .replace(
          'FORMA_FILE에 문서 경로를 지정하세요.',
          'forma current로 열린 문서의 선택 값을 확인하세요. Forma → AI 도구 연결에서 스킬을 연결할 수 있습니다.',
        )
    : text
}

function usage(cmd: string) {
  const examples = help
    .split('\n')
    .filter((line) => line.startsWith('node cli.ts ') && line.split(' ')[2] === cmd)
  return Error([cmd + ' 명령의 인자와 옵션을 확인하세요.', ...examples.map(instructions)].join('\n'))
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2)
  if (!cmd || ['-h', '--help', 'help'].includes(cmd)) {
    console.log(instructions(help))
    return
  }
  let file = defaultFile
  if (cmd === 'tools' && !args.length) {
    const { allowed } = access(file)
    return { allowed, commands: commands(allowed) }
  }
  const pos: string[] = [],
    opts: Record<string, string> = Object.create(null)
  const flags: Record<string, string> = Object.create(null)
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--')) pos.push(args[i])
    else {
      const key = args[i].slice(2).replace(/-([a-z])/g, (_, s) => s.toUpperCase())
      if (!key) throw Error('-- 뒤에 옵션 이름을 입력하세요.')
      if (Object.hasOwn(opts, key)) throw Error(args[i] + ' 옵션은 한 번만 지정하세요.')
      flags[key] = args[i]
      if (args[i + 1] === undefined || args[i + 1].startsWith('--'))
        throw Error(args[i] + ' 뒤에 값을 입력하세요.')
      opts[key] = args[++i]
    }
  }
  if (cmd === 'projects' || cmd === 'files') {
    requireCommand(file, 'project')
    requireCommand(file, 'get')
    if (pos.length || Object.keys(opts).some((k) => k !== 'project' || cmd === 'projects'))
      throw usage(cmd)
    const data = catalog(true)
    return cmd === 'projects' ? data.folders : inFolder(data, opts.project)
  }
  if (opts.file !== undefined) {
    if (
      ![
        'get',
        'list',
        'tokens',
        'components',
        'links',
        'inspect',
        'audit',
        'preview',
        'export',
        'validate',
      ].includes(cmd)
    )
      throw usage(cmd)
    const matches = inFolder(catalog(true), opts.project).filter(
      (row) => row.id === opts.file || row.name === opts.file,
    )
    if (matches.length !== 1)
      throw Error(
        matches.length
          ? '같은 이름이 여러 개입니다. 파일 ID를 지정하세요.'
          : '읽을 수 있는 파일을 찾을 수 없습니다.',
      )
    file = filePath(matches[0].id)
    delete opts.file
    delete opts.project
  }
  requireCommand(file, cmd)
  const api = design(file, (before, after, library) => protectLibrary(file, before, after, library))
  if (cmd.startsWith('font-')) {
    const { listFonts, checkFonts, addFile, unregister } = await import('./application/fonts.ts')
    const keys = Object.keys(opts)
    if (cmd === 'font-list' && !pos.length && !keys.length) return { fonts: listFonts() }
    if (cmd === 'font-check' && !pos.length && !keys.length) {
      const { doc, revision } = api.read()
      return { revision, ...checkFonts(doc) }
    }
    if (cmd === 'font-add' && pos.length === 1 && keys.every((k) => k === 'name'))
      return addFile(pos[0], opts.name)
    if (cmd === 'font-remove' && pos.length === 1 && !keys.length) return unregister(pos[0])
    throw usage(cmd)
  }
  if (cmd === 'export-batch') {
    if (pos.length !== 1) throw usage(cmd)
    const { doc, revision } = api.read()
    const { exportBatch } = await import('./application/batchExport.ts')
    const result = await exportBatch(doc, pos[0], opts)
    if (result.retry.length) process.exitCode = 1
    return { revision, directory: pos[0], ...result }
  }
  if (cmd === 'audit') {
    if (pos.length || Object.keys(opts).some((k) => k !== 'page')) throw usage(cmd)
    const { doc, revision } = api.read()
    return { revision, findings: audit(doc, opts.page) }
  }
  if (cmd === 'inspect') {
    if (!pos.length || Object.keys(opts).length) throw usage(cmd)
    const { doc, revision } = api.read()
    return { revision, ...inspectLayers(doc, pos) }
  }
  if (cmd === 'links') {
    if (pos.length || Object.keys(opts).length) throw usage(cmd)
    const { doc, revision } = api.read()
    const { start, brokenStart, links } = connections(doc)
    return { revision, start, brokenStart, links }
  }
  if (cmd === 'history') {
    requireCommand(file, 'get')
    const [action, value, to] = pos
    const keys = Object.keys(opts)
    if (action === 'list' && pos.length === 1 && !keys.length) return listHistory(file)
    if (keys.some((k) => k !== 'revision')) throw usage(cmd)
    const revision = opts.revision
    if (action === 'compare' && (pos.length === 2 || pos.length === 3))
      return historyAction(
        file,
        { action, from: value, to: to ?? 'current', revision: revision ?? api.revision() },
        true,
      )
    if (pos.length !== 2 || !revision) throw usage(cmd)
    if (action === 'save') return historyAction(file, { action, label: value, revision }, true)
    if (action === 'restore') return historyAction(file, { action, id: value, revision }, true)
    throw usage(cmd)
  }
  if (cmd === 'project') {
    const [action, value] = pos
    const keys = Object.keys(opts)
    if (action === 'create' && pos.length === 2 && !keys.length)
      return organize({ action: 'folder', name: value }, true)
    if (action === 'move' && pos.length === 2 && keys.length === 1 && opts.to)
      return organize({ action: 'move', id: value, folder: opts.to }, true)
    if (action === 'list' && pos.length === 1 && !keys.length) {
      requireCommand(file, 'get')
      return listProjects(true)
    }
    if (pos.length !== 2) throw usage(cmd)
    if (action === 'new' && !keys.length) {
      requireCommand(file, 'import')
      return startProject(file, { action, name: value })
    }
    if (action === 'save-as' && keys.length === 1 && opts.revision) {
      requireCommand(file, 'get')
      requireCommand(file, 'import')
      return startProject(file, { action, name: value, revision: opts.revision })
    }
    if (action === 'pack' && keys.every((k) => k === 'revision')) {
      requireCommand(file, 'get')
      requireCommand(file, 'export')
      const revision = opts.revision ?? api.revision()
      const data = pack(currentProject(file, revision))
      writeFileSync(value, data, { flag: 'wx', mode: 0o600 })
      return { output: value, revision, bytes: data.length }
    }
    if ((action === 'open' || action === 'check') && keys.every((k) => k === 'replace')) {
      requireCommand(file, action === 'open' ? 'import' : 'get')
      requireCommand(resolve(value), 'get')
      const { doc, info } = readBundle(value, opts.replace)
      if (action === 'check') return info
      if (!doc) throw Error('빠진 이미지를 모두 연결하세요.')
      return { ...info, ...createProject(doc) }
    }
    throw usage(cmd)
  }
  if (cmd === 'tokens' && opts.layer !== undefined && !pos.length && Object.keys(opts).length === 1) {
    const { doc, revision } = api.read()
    return { revision, ...layerTheme(doc, opts.layer) }
  }
  if (cmd === 'tokens' || cmd === 'components') {
    if (pos.length > 1 || Object.keys(opts).length) throw usage(cmd)
    const library = api.read().library(cmd === 'components' ? pos[0] : undefined)
    const refs = cmd === 'tokens' ? 'uses' : 'instances'
    const id = pos[0]
    const meta = {
      revision: library.revision,
      initialized: library.initialized,
      scope: library.scope,
      ...(cmd === 'components'
        ? { sources: library.sources }
        : !id
          ? { styles: library.styles, styleUses: library.styleUses }
          : {}),
      mode: library.mode,
    }
    if (!id)
      return {
        ...meta,
        [cmd]: library[cmd],
        [refs]: library[refs],
        ...(cmd === 'components' ? { parents: library.parents } : {}),
      }
    if (!Object.hasOwn(library[cmd], id)) throw Error('라이브러리 ID를 확인하세요.')
    return {
      ...meta,
      id,
      ...library[cmd][id],
      [refs]: library[refs][id],
      ...(cmd === 'components' ? { parents: library.parents[id], impact: library.impact } : {}),
    }
  }
  if (cmd === 'library-sync') {
    const [action, source] = pos
    const keys = Object.keys(opts)
    if ((action === 'status' || action === 'watch') && pos.length === 1 && !keys.length) {
      const status = syncStatus(file, true)
      if (action === 'status') return status
      if (!status.connection) throw Error('먼저 원본 프로젝트를 연결하세요.')
      let last = ''
      const timer = setInterval(() => {
        try {
          const update = pollLibrary(file, true)
          if (update) console.log(JSON.stringify(update))
          last = ''
        } catch (e) {
          const error = (e as Error).message
          if (error !== last) console.error(error)
          last = error
        }
        if (!existsSync(file + '.library-sync')) clearInterval(timer)
      }, 750)
      return status
    }
    if (
      (action === 'plan' || action === 'link') &&
      pos.length === 2 &&
      keys.every(
        (k) => k === 'component' || (action === 'link' && ['revision', 'sourceRevision'].includes(k)),
      )
    ) {
      const from = { source, components: opts.component === undefined ? undefined : [opts.component] }
      return syncLibrary(
        file,
        action === 'plan'
          ? { action, ...from }
          : { action, ...from, revision: opts.revision, sourceRevision: opts.sourceRevision },
        true,
      )
    }
    if (
      (action === 'pull' || action === 'unlink') &&
      pos.length === 1 &&
      keys.every((k) => ['connection', 'revision'].includes(k))
    )
      return syncLibrary(file, { action, connection: opts.connection, revision: opts.revision }, true)
    throw usage(cmd)
  }
  if (cmd === 'library-merge') {
    if (
      pos.length !== 1 ||
      Object.keys(opts).some((k) => !['revision', 'sourceRevision', 'component'].includes(k))
    )
      throw usage(cmd)
    const source = resolve(pos[0])
    if (source === file) throw Error('현재 문서와 다른 파일을 원본으로 지정하세요.')
    requireCommand(source, 'get')
    requireCommand(file, 'get')
    const original = design(source).read()
    const apply = opts.revision !== undefined || opts.sourceRevision !== undefined
    if (apply && (!opts.revision || !opts.sourceRevision))
      throw Error('대상 리비전은 --revision에, 원본 리비전은 --source-revision에 입력하세요.')
    if (apply && original.revision !== opts.sourceRevision)
      throw new Conflict('원본이 변경되었습니다. 다시 검사하세요.')
    return {
      sourceRevision: original.revision,
      ...api.merge(
        original.doc,
        opts.revision ?? api.revision(),
        opts.component ? [opts.component] : undefined,
        apply,
      ),
    }
  }
  if (cmd === 'library-apply') {
    if (pos.length !== 1 || !opts.revision || Object.keys(opts).length !== 1) throw usage(cmd)
    const ops = JSON.parse(readFileSync(pos[0] === '-' ? 0 : pos[0], 'utf8'))
    if (!Array.isArray(ops)) throw Error('작업 배열이 필요합니다.')
    requireCommand(file, cmd)
    for (const item of ops) {
      if (item?.op === 'register') requireCommand(file, 'get')
      if (item?.op === 'insert') requireCommand(file, 'add')
      if (['attach', 'detach', 'variant', 'bind', 'icon', 'frameMode', 'useStyle'].includes(item?.op))
        requireCommand(file, 'set')
      if (['deleteComponent', 'deleteToken', 'deleteStyle'].includes(item?.op))
        requireCommand(file, 'remove')
    }
    return api.changes.library(ops, opts.revision)
  }
  if (cmd === 'validate') {
    if (pos.length > 1 || Object.keys(opts).length) throw usage(cmd)
    const path = resolve(pos[0] ?? file)
    requireCommand(path, 'validate')
    const result = design(path).read()
    return { valid: true, file: path, revision: result.revision, ...summary(result.doc) }
  }
  if (cmd === 'import' || cmd === 'restore') {
    const allowed = cmd === 'import' ? ['out', 'sourceRevision'] : ['revision', 'sourceRevision']
    if (pos.length !== 1 || Object.keys(opts).some((key) => !allowed.includes(key))) throw usage(cmd)
    const source = resolve(pos[0])
    requireCommand(source, 'get')
    const { doc, revision: sourceRevision } = design(source).read()
    if (opts.sourceRevision !== undefined && opts.sourceRevision !== sourceRevision)
      throw new Conflict('원본이 변경되었습니다. 다시 검사하세요.')
    const target = resolve(opts.out ?? file)
    if (source === target) throw Error('원본과 다른 파일을 지정하세요.')
    const info = { source, sourceRevision, file: target, ...summary(doc) }
    if (cmd === 'import') {
      requireCommand(target, 'import')
      const result = design(target).create(doc)
      return { ...info, revision: result.revision }
    }
    if (!Object.keys(opts).length) return { ...info, ...api.replacement(), applied: false }
    if (!opts.revision || !opts.sourceRevision)
      throw Error('대상 리비전은 --revision에, 원본 리비전은 --source-revision에 입력하세요.')
    if (doc.library || api.inspect().doc?.library) requireCommand(file, 'library-apply')
    const result = api.restore(doc, opts.revision)
    return { ...info, revision: result.revision, backup: result.backup, applied: true }
  }
  const trial =
    cmd === 'preview' ||
    (cmd === 'export' && (opts.w !== undefined || opts.h !== undefined || opts.mode !== undefined))
  const { id, page, parent, revision: expected, ...values } = opts
  const layout = [...containerKeys, ...sizingKeys]
  const fields = [
    ...layout,
    'name',
    'x',
    'y',
    'w',
    'h',
    'fill',
    'stroke',
    'nodes',
    'vector',
    'fills',
    'corners',
    'strokeAlign',
    'strokeJoin',
    'strokeOpacity',
    'dash',
    'effects',
    'strokeWidth',
    'radius',
    'opacity',
    'rotation',
    'pivotX',
    'pivotY',
    'flipX',
    'flipY',
    'hidden',
    'locked',
    'text',
    'textWrap',
    'textRendering',
    'textStyles',
    'paragraphAlign',
    'fontSize',
    'font',
    'weight',
    'leading',
    'tracking',
    'align',
    'src',
    'imageFit',
    'imageTint',
    'imageFocus',
    'imageZoom',
    'labelFit',
    'component',
    'variant',
    'part',
    'glyph',
    'iconSlot',
    'sourceNode',
    'interaction',
    'flowStart',
    'overlapReason',
  ]
  const options: Record<string, string[]> = {
    list: ['page', 'parent', 'name', 'type'],
    get: ['nodes'],
    preview: ['id', 'w', 'h', 'events', 'mode'],
    export: ['id', 'page', 'w', 'h', 'extent', 'mode'],
    page: ['id', 'revision'],
    remove: ['page', 'revision'],
    set: ['page', 'revision', ...fields],
    add: ['id', 'parent', 'page', 'revision', ...fields],
    layout: ['page', 'revision', 'direction', ...layout],
    plan: ['revision'],
    apply: ['revision', 'plan'],
  }
  for (const key of Object.keys(opts)) {
    if (!options[cmd]?.includes(key))
      throw Error(cmd + ' 명령은 ' + flags[key] + ' 옵션을 지원하지 않습니다.')
  }
  if (
    ['list', 'get'].includes(cmd)
      ? pos.length > (cmd === 'list' ? 0 : 1)
      : cmd === 'preview'
        ? pos.length + Number(id !== undefined) !== 1
        : pos.length !== 1
  )
    throw usage(cmd)
  if (['page', 'parent', 'id', 'revision', 'plan'].some((k) => opts[k] !== undefined && !opts[k].trim()))
    throw Error('ID와 기준값을 확인하세요.')
  if (cmd === 'list' && opts.type !== undefined && !types.includes(opts.type as Kind))
    throw Error('레이어 유형을 확인하세요.')
  if (cmd === 'export' && id && page) throw Error('페이지와 레이어 중 하나만 지정하세요.')
  if (cmd === 'layout' && opts.direction !== undefined && opts.layout !== undefined)
    throw Error('--direction과 --layout 중 하나만 지정하세요.')
  if (cmd === 'plan' || cmd === 'apply') {
    if (opts.plan !== undefined) {
      if (!expected) throw Error('계획을 적용하려면 --revision 기준값이 필요합니다.')
      requireCommand(file, 'plan')
    }
    const ops = JSON.parse(readFileSync(pos[0] === '-' ? 0 : pos[0], 'utf8'))
    requireOperations(file, ops)
    if (cmd === 'plan') return api.plan(ops, expected)
    if (!expected && !existsSync(file)) read()
    return api.changes.apply(ops, expected ?? api.revision(), opts.plan)
  }
  if (cmd === 'add' && pos[0] === 'svg') {
    const { src, x = '0', y = '0', name } = values
    if (!src || Object.keys(values).some((k) => !['src', 'x', 'y', 'name'].includes(k)))
      throw Error('SVG 파일을 --src로 지정하세요. 위치와 이름만 변경할 수 있습니다.')
    const info = statSync(src)
    if (!info.isFile() || info.size > svgLimit) throw Error('1MiB 이하의 SVG 파일을 선택하세요.')
    const { type, id: generated, ...props } = importSVG(readFileSync(src), name ?? basename(src))
    props.x = Number(x)
    props.y = Number(y)
    if (![props.x, props.y].every((v) => Math.abs(v) <= 1e6)) throw Error('SVG 위치를 확인하세요.')
    const ops = [{ op: 'add', id: id ?? generated, page, parent, type, props }]
    requireOperations(file, ops)
    if (!expected && !existsSync(file)) read()
    return api.changes.apply(ops, expected ?? api.revision())
  }
  if (trial && !existsSync(file)) throw Error('미리볼 문서가 없습니다.')
  if (!expected && !(cmd === 'list' && Object.keys(opts).length) && !existsSync(file)) read()
  if (['list', 'get', 'preview', 'export'].includes(cmd)) {
    const query = api.read()
    const { doc, revision, get: layer } = query
    function preview(key?: string) {
      if (
        !key ||
        (values.w === undefined &&
          values.h === undefined &&
          values.events === undefined &&
          values.mode === undefined) ||
        Object.keys(values).some(
          (k) => k !== 'w' && k !== 'h' && k !== 'mode' && !(cmd === 'preview' && k === 'events'),
        )
      )
        throw Error('미리볼 프레임 ID와 --w, --h, --events, --mode 중 하나 이상을 지정하세요.')
      return query.preview(
        key,
        values.w === undefined ? undefined : Number(values.w),
        values.h === undefined ? undefined : Number(values.h),
        values.events === undefined ? undefined : JSON.parse(values.events),
        values.mode,
      )
    }
    if (cmd === 'preview') return { revision, frame: preview(pos[0] ?? id) }
    if (cmd === 'list') return { file, ...query.list(opts) }
    if (cmd === 'get' && opts.nodes !== undefined) {
      if (!pos[0] || opts.nodes !== 'true') throw usage(cmd)
      const path = layer(pos[0])
      if (path.type !== 'path') throw Error('경로 레이어를 지정하세요.')
      return readNodes(path)
    }
    if (cmd === 'get') return pos[0] ? layer(pos[0]) : doc
    if (cmd === 'export') {
      if (!pos[0]?.endsWith('.svg')) throw Error('출력 경로에 .svg 확장자를 붙이세요.')
      if (trial && !id) throw Error('크기나 모드를 바꿔 내보내려면 --id로 프레임을 지정하세요.')
      const data = query.exportSVG({
        extent: values.extent,
        mode: values.mode,
        id,
        page,
        w: values.w === undefined ? undefined : Number(values.w),
        h: values.h === undefined ? undefined : Number(values.h),
      })
      writeFileSync(pos[0], data)
      return {
        output: pos[0],
        warning: data.includes('font-family="FormaLocal_')
          ? 'SVG에서 로컬 글꼴을 Pretendard로 대체했습니다.'
          : undefined,
      }
    }
  }
  const props = Object.fromEntries(
    Object.entries(values).map(([k, v]) => {
      if ((k === 'textRendering' || k === 'imageTint') && v === 'none') return [k, null]
      if (
        [
          'interaction',
          'flowStart',
          'textStyles',
          'paragraphAlign',
          'imageTint',
          'nodes',
          'vector',
          'fills',
          'corners',
          'dash',
          'effects',
        ].includes(k)
      )
        return [k, JSON.parse(v)]
      if (k === 'pinX' || k === 'pinY') return [k, v === 'none' ? null : v]
      if (limitKeys.some((key) => key === k)) return [k, v === 'none' ? null : Number(v)]
      if (
        [
          'x',
          'y',
          'w',
          'h',
          'weight',
          'fontSize',
          'opacity',
          'rotation',
          'pivotX',
          'pivotY',
          'tracking',
          'leading',
          'radius',
          'strokeWidth',
          'strokeOpacity',
          'imageZoom',
          'columns',
          ...spacingKeys,
        ].includes(k)
      )
        return [k, Number(v)]
      if (
        ['flipX', 'flipY', 'hidden', 'locked', 'absolute', 'wrap', 'columnWrap', 'labelFit'].includes(k)
      )
        return [k, JSON.parse(v)]
      return [cmd === 'layout' && k === 'direction' ? 'layout' : k, v]
    }),
  )
  const ops: Operation[] = [
    cmd === 'page'
      ? { op: 'page', id, name: pos[0] }
      : cmd === 'add'
        ? { op: 'add', id, page, parent, type: pos[0] as Kind, props }
        : cmd === 'remove'
          ? { op: 'remove', id: pos[0], page }
          : { op: 'set', id: pos[0], page, props },
  ]
  requireOperations(file, ops)
  return api.changes.apply(ops, expected ?? api.revision())
}
try {
  const result = await main()
  if (result) console.log(JSON.stringify(result, null, 2))
} catch (e) {
  if (['validate', 'import', 'restore', 'plan', 'apply', 'history'].includes(process.argv[2])) {
    const code = e instanceof FileIssue ? e.code : e instanceof Conflict ? 'conflict' : 'error'
    const { operation, action, target } = e as { operation?: number; action?: string; target?: string }
    console.error(
      JSON.stringify({ valid: false, code, operation, action, target, error: (e as Error).message }),
    )
  } else console.error((e as Error).message)
  process.exitCode = 1
}
