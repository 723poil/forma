import { sharedFonts } from './application/sharedFonts.ts'
import { listFonts, register, unregister, fontBytes } from './application/fonts.ts'
import { maxFontBytes } from './src/fontNames.ts'
import { diskPath, isLinked, locationOf } from './application/fileLinks.ts'
import {
  sharedActions,
  interruptedMove,
  acknowledgeMove,
  type NativeFiles,
} from './application/sharedFiles.ts'
import { createRefreshReader } from './application/refresh.ts'
import { catalog, fontImpact, organize, workspaceAvailable } from './application/catalog.ts'
import { historyAction, listHistory } from './application/history.ts'
import { listProjects, startProject, createProject, currentProject } from './application/projects.ts'
import { pack, unpack } from './application/bundle.ts'
import { maxBundleBytes } from './src/api/projects.ts'
import { syncLibrary, syncStatus, projects, pollLibrary, linkedCopies } from './application/sync.ts'
import { themeCSS } from './src/library.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { readFileSync, existsSync, watch } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { design, importCopy } from './application/design.ts'
import { access, configure } from './application/access.ts'
import { svg, needsKnot } from './src/render.ts'
import { knot } from './application/assets.ts'
import {
  displayDocument,
  projectPath,
  file,
  base,
  designFile,
  read,
  recoverable,
  Conflict,
} from './store.ts'
import { FileIssue } from './src/model.ts'
import { maxBytes, parseDocument } from './src/format.ts'
if (!process.versions.electron) await import('./scripts/build.mjs')
export const desktopKey = process.versions.electron ? randomUUID() : undefined
let fileActions: ReturnType<typeof sharedActions> | undefined
export function enableNativeFiles(native: NativeFiles) {
  if (!desktopKey) throw Error('macOS 앱에서 파일을 여세요.')
  fileActions = sharedActions(native)
  return interruptedMove()
}
export { acknowledgeMove }
const publicDir = desktopKey ? join(import.meta.dirname, '../dist') : 'dist'
const defaultLaunch =
  file === base && (desktopKey || !process.env.FORMA_FILE) && !process.env.FORMA_PROJECT
if (!defaultLaunch && !existsSync(file)) read()
let port = Number(process.env.PORT || 4173)
export let address = ''
const assets: Record<string, string> = {
  'forma-figma.zip': 'application/zip',
  'index.html': 'text/html',
  'app.js': 'text/javascript',
  'figWorker.js': 'text/javascript',
  'tileWorker.js': 'text/javascript',
  'app.css': 'text/css',
  'knot.png': 'image/png',
  'pretendard.woff2': 'font/woff2',
  'pretendard-LICENSE.txt': 'text/plain',
  'inter-LICENSE.txt': 'text/plain',
  'space-grotesk-LICENSE.txt': 'text/plain',
  'inter.woff2': 'font/woff2',
  'space-grotesk.woff2': 'font/woff2',
}
const refresh = createRefreshReader()
let theme: { revision: string; css: string } | undefined
const watched = new Set([file, base, designFile, ...linkedCopies()])
setInterval(() => {
  for (const target of watched) {
    try {
      pollLibrary(target)
    } catch {
      /* The status endpoint reports source errors and conflicts. Retry after the next edit. */
    }
  }
}, 750).unref()
// Reserve HTTP/1.1 connections for edits and downloads. Additional tabs keep
// the existing conditional refresh, as do filesystems without watch support.
let streams = 0
const server = createServer(async (req, res) => {
  const origin = 'http://' + req.headers.host
  if (
    (desktopKey && req.headers['x-forma-key'] !== desktopKey) ||
    ![address, 'localhost:' + port].includes(req.headers.host || '') ||
    (req.headers.origin && req.headers.origin !== origin)
  ) {
    res.writeHead(403).end()
    return
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; object-src 'none'",
  )
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  try {
    const url = new URL(req.url!, origin)
    const key = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    const copy = url.searchParams.get('copy')
    const project = url.searchParams.get('project')
    if (
      key === 'index.html' &&
      defaultLaunch &&
      project === null &&
      copy === null &&
      !workspaceAvailable()
    ) {
      url.searchParams.set('project', 'forma')
      url.searchParams.set('start', '')
      res.writeHead(302, { Location: '/' + url.search }).end()
      return
    }
    if (key.startsWith('api/') && ['project', 'copy'].some((k) => url.searchParams.getAll(k).length > 1))
      throw Error('프로젝트는 하나만 지정하세요.')
    const target =
      key.startsWith('api/') && (copy !== null || project !== null) ? projectPath(project, copy) : file
    const api = design(target)
    const param = (key: string) => url.searchParams.get(key) ?? undefined
    const size = (axis: string) =>
      url.searchParams.has(axis) ? Number(url.searchParams.get(axis)) : undefined
    const send = (data: unknown) => res.end(JSON.stringify(data))
    if (
      (key.startsWith('api/projects') || key === 'api/history' || key === 'api/changes') &&
      [...url.searchParams.keys()].some((k) => !['project', 'copy'].includes(k))
    )
      throw Error('프로젝트 ID만 지정하세요.')
    if (key === 'api/fonts' && req.headers['x-forma-fonts'] === '1') {
      if (req.method === 'GET') {
        const id = param('id')
        if (param('impact')) send(fontImpact(param('impact')!))
        else if (!id) send(listFonts())
        else {
          res.setHeader('Content-Type', 'application/octet-stream')
          res.end(fontBytes(id))
        }
      } else if (req.headers.origin !== origin) res.writeHead(403).end()
      else if (req.method === 'DELETE' && param('name') && param('id'))
        send(unregister(param('name')!, param('id')))
      else if (req.method === 'POST' && req.headers['content-type'] === 'application/octet-stream') {
        const chunks: Buffer[] = []
        let total = 0
        for await (const chunk of req) {
          total += chunk.length
          if (total > maxFontBytes) throw Error('64MiB 이하의 글꼴 파일을 선택하세요.')
          chunks.push(chunk)
        }
        const legacy = param('legacy')
        send(register(Buffer.concat(chunks), legacy ?? param('name'), legacy !== undefined))
      } else res.writeHead(400).end()
    } else if (req.method === 'GET' && Object.hasOwn(assets, key)) {
      if (key === 'figWorker.js')
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
        )
      res.setHeader('Content-Type', assets[key])
      res.end(readFileSync(join(publicDir, key)))
    } else if (key === 'api/changes' && req.method === 'GET') {
      if (streams >= 3 || !existsSync(target) || req.headers.accept !== 'text/event-stream') {
        res.writeHead(204).end()
        return
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      const watchedFile = diskPath(target)
      const name = basename(watchedFile)
      // Atomic saves replace the inode. Watch the directory, not the old file.
      try {
        const watcher = watch(dirname(watchedFile), (_event, changed) => {
          if (changed !== name) return
          refresh.invalidate(target)
          if (timer) return
          timer = setTimeout(() => {
            timer = undefined
            if (!res.writableNeedDrain) res.write('data: changed\n\n')
          }, 20)
        })
        streams++
        res.on('close', () => {
          streams--
          clearTimeout(timer)
          watcher.close()
        })
        watcher.on('error', () => res.end())
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write(': ready\n\n')
      } catch {
        res.writeHead(204).end()
      }
    } else if (key === 'api/history' && req.method === 'GET') {
      send(listHistory(target))
    } else if (key === 'api/cover' && req.method === 'GET') {
      const state = displayDocument(target)!
      if (state.error) throw state.error
      const { doc } = state
      const first = doc.pages.find((p) => p.children.some((l) => !l.hidden))
      const frame = first?.children.find((l) => !l.hidden && l.type === 'frame')
      const layers = frame ? [frame] : (first?.children ?? [])
      res.setHeader('Content-Type', 'image/svg+xml')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
      )
      res.end(
        layers.length
          ? svg(
              layers,
              needsKnot(layers) ? 'data:image/png;base64,' + knot() : 'knot.png',
              '',
              'crop',
              doc.images,
            )
          : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 70"><rect x="37" y="6" width="46" height="58" rx="4" fill="white" stroke="#d8d0d4"/></svg>',
      )
    } else if (key === 'api/projects/catalog' && req.method === 'GET') {
      send({ ...catalog(), desktop: !!fileActions })
    } else if (key === 'api/projects' && req.method === 'GET') {
      send(listProjects())
    } else if (key === 'api/document' && req.method === 'GET') {
      const state = refresh.read(target, req.headers['if-none-match'])
      if (!state) {
        res.writeHead(304).end()
        return
      }
      if (!state.error) watched.add(target)
      const filename = basename(diskPath(target))
      if (state.error) {
        res.writeHead(400).end(
          JSON.stringify({
            error: state.error.message,
            filename,
            revision: recoverable(state.error) ? state.revision : undefined,
          }),
        )
      } else {
        const metadata = JSON.stringify({
          revision: state.revision,
          filename,
          location: isLinked(target) ? locationOf(diskPath(target)) : undefined,
          hasWorkspace: target === base || workspaceAvailable(),
          figmaManifest: desktopKey ? join(publicDir, 'figma/manifest.json') : undefined,
          project:
            target === designFile
              ? 'forma'
              : target === base
                ? 'workspace'
                : copy
                  ? 'copy'
                  : (project ?? process.env.FORMA_PROJECT ?? 'copy'),
          start:
            !project &&
            !copy &&
            !process.env.FORMA_FILE &&
            !process.env.FORMA_COPY &&
            !process.env.FORMA_PROJECT,
          copy: copy ?? (project === null ? process.env.FORMA_COPY : undefined),
        })
        res.setHeader('X-Forma-Revision', state.revision)
        // The size check already serialized the prepared document.
        res.write(metadata.slice(0, -1) + ',"doc":')
        res.write(state.json)
        res.end('}')
      }
    } else if (key === 'api/cli-access' && req.method === 'GET') {
      const settings = access(target)
      if (!desktopKey) send(settings)
      else {
        const executable = join(import.meta.dirname, '../forma')
        const env = { ...process.env }
        if (copy) env.FORMA_COPY = copy
        else env.FORMA_PROJECT = project ?? 'workspace'
        try {
          const { stdout } = await promisify(execFile)(executable, ['tools'], { env, timeout: 5000 })
          const ready = JSON.stringify(JSON.parse(stdout).allowed) === JSON.stringify(settings.allowed)
          send({ ...settings, executable: ready ? executable : null })
        } catch {
          send({ ...settings, executable: null })
        }
      }
    } else if (key === 'api/library/sync' && req.method === 'GET') {
      const status = syncStatus(target)
      if (status.connection) watched.add(target)
      send({ ...status, projects: status.connection ? [] : projects(target) })
    } else if (key === 'api/library' && req.method === 'GET') {
      send(api.read().library())
    } else if (key === 'api/theme.css' && req.method === 'GET') {
      res.setHeader('Content-Type', 'text/css')
      try {
        const state = refresh.read(designFile, theme?.revision)
        if (state?.error) throw state.error
        if (state) theme = { revision: state.revision, css: themeCSS(state.doc!) }
        res.end(theme?.css ?? '')
      } catch {
        // A damaged project must not disable the editor or recovery.
        res.end('')
      }
    } else if (key === 'api/layers' && req.method === 'GET') {
      send(api.read().list())
    } else if (key === 'api/layer' && req.method === 'GET') {
      const query = api.read()
      send({ revision: query.revision, layer: query.get(url.searchParams.get('id') ?? '') })
    } else if (key === 'api/export.svg' && req.method === 'GET') {
      const data = api.read().exportSVG({
        extent: param('extent'),
        id: param('id'),
        page: param('page'),
        w: size('w'),
        h: size('h'),
      })
      res.setHeader('Content-Type', 'image/svg+xml')
      res.setHeader('Content-Disposition', 'attachment; filename="forma.svg"')
      res.end(data)
    } else if (key === 'api/preview' && req.method === 'GET') {
      const query = api.read()
      send({
        revision: query.revision,
        frame: query.preview(
          url.searchParams.get('id') ?? '',
          size('w'),
          size('h'),
          param('events') === undefined ? undefined : JSON.parse(param('events')!),
        ),
      })
    } else if (
      ((['api/document', 'api/cli-access'].includes(key) && req.method === 'PUT') ||
        ([
          'api/projects',
          'api/projects/catalog',
          'api/projects/external',
          'api/fonts/shared',
          'api/projects/pack',
          'api/projects/check',
          'api/projects/open',
          'api/history',
          'api/import',
          'api/projects/import',
          'api/restore',
          'api/plan',
          'api/operations',
          'api/library',
          'api/library/merge',
          'api/library/sync',
        ].includes(key) &&
          req.method === 'POST')) &&
      req.headers.origin === origin &&
      req.headers['content-type'] === 'application/json'
    ) {
      const bundle = key === 'api/projects/check' || key === 'api/projects/open'
      const chunks: Buffer[] = []
      let total = 0
      for await (const chunk of req) {
        total += chunk.length
        if (key === 'api/fonts/shared' && total > 256 * 1024) throw Error('글꼴 목록이 너무 큽니다.')
        if (total > (bundle ? maxBundleBytes : maxBytes + (key === 'api/document' ? 1024 : 0))) {
          res.writeHead(413).end()
          return
        }
        chunks.push(chunk)
      }
      const raw = Buffer.concat(chunks)
      if (key === 'api/fonts/shared') {
        if (!isLinked(target) || req.headers['x-forma-fonts'] !== '1') {
          res.writeHead(403).end()
          return
        }
        send(await sharedFonts(target, JSON.parse(raw.toString())))
      } else if (key === 'api/projects/external') {
        if (!fileActions) throw Error('macOS 앱에서 파일을 여세요.')
        send(await fileActions(target, JSON.parse(raw.toString())))
      } else if (key === 'api/history') {
        send(historyAction(target, JSON.parse(raw.toString())))
      } else if (key === 'api/projects/catalog') {
        const result = organize(JSON.parse(raw.toString()))
        send({ ...result, ...catalog(), desktop: !!fileActions })
      } else if (key === 'api/projects') {
        send(startProject(target, JSON.parse(raw.toString())))
      } else if (key === 'api/projects/pack') {
        const revision = req.headers['if-match']
        if (!revision || raw.toString() !== '{}') throw Error('프로젝트 리비전을 확인하세요.')
        const data = pack(currentProject(target, revision))
        res.setHeader('Content-Disposition', 'attachment; filename="project.forma.json"')
        res.end(data)
      } else if (bundle) {
        const { info, doc } = unpack(raw)
        if (key === 'api/projects/check') send(info)
        else if (!doc) throw Error('빠진 이미지를 모두 연결하세요.')
        else send(createProject(doc, req.headers['x-forma-folder'] as string | undefined))
      } else if (key === 'api/library/sync') {
        const data = syncLibrary(target, JSON.parse(raw.toString()))
        watched.add(target)
        send(data)
      } else if (key === 'api/library/merge') {
        const body = JSON.parse(raw.toString())
        if (
          !body ||
          typeof body !== 'object' ||
          Object.keys(body).some((k) => !['revision', 'source', 'components', 'apply'].includes(k)) ||
          !body.source ||
          typeof body.source !== 'object' ||
          (body.apply !== undefined && typeof body.apply !== 'boolean')
        )
          throw Error('병합 입력을 확인하세요.')
        send(
          api.merge(
            parseDocument(Buffer.from(JSON.stringify(body.source))),
            body.revision,
            body.components,
            body.apply === true,
          ),
        )
      } else if (key === 'api/projects/import') {
        send(createProject(parseDocument(raw), req.headers['x-forma-folder'] as string | undefined))
      } else if (key === 'api/import') {
        send(importCopy(parseDocument(raw)))
      } else if (key === 'api/cli-access') {
        send(configure(target, JSON.parse(raw.toString())))
      } else if (key === 'api/restore') {
        const expected = req.headers['if-match']
        if (!expected) throw new Conflict('복구 대상 리비전이 필요합니다.')
        const result = api.restore(parseDocument(raw), expected)
        res.end(JSON.stringify({ revision: result.revision, backup: basename(result.backup!) }))
      } else {
        const body = JSON.parse(raw.toString())
        if (
          ['api/library', 'api/operations', 'api/plan'].includes(key) &&
          (Object.keys(body).some((k) => !['revision', 'ops'].includes(k)) ||
            [...url.searchParams.keys()].some((k) => !['copy', 'project'].includes(k)))
        )
          throw Error('작업 배열과 기준 리비전만 지정하세요.')
        if (!body.revision) throw new Conflict('문서 리비전이 필요합니다.')
        send(
          key === 'api/plan'
            ? api.plan(body.ops, body.revision)
            : key === 'api/library'
              ? api.changes.library(body.ops, body.revision)
              : key === 'api/operations'
                ? api.changes.apply(body.ops, body.revision)
                : api.changes.save(body.doc, body.revision),
        )
      }
    } else res.writeHead(404).end()
  } catch (e) {
    res
      .writeHead(
        e instanceof Conflict ? 409 : e instanceof FileIssue && e.code === 'too_large' ? 413 : 400,
      )
      .end(
        JSON.stringify({
          error: (e as NodeJS.ErrnoException).syscall
            ? '파일을 읽거나 저장할 수 없습니다. 권한과 남은 공간을 확인하세요.'
            : (e as Error).message,
          pair: e instanceof Conflict ? e.pair : undefined,
        }),
      )
  }
})
await new Promise<void>((resolve, reject) => {
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (!desktopKey || !port || error.code !== 'EADDRINUSE') return reject(error)
    port = 0
    server.listen(0, '127.0.0.1')
  })
  server.once('listening', () => {
    const socket = server.address()
    if (!socket || typeof socket === 'string') return reject(Error('로컬 주소를 확인하세요.'))
    port = socket.port
    address = '127.0.0.1:' + port
    resolve()
  })
  server.listen(port, '127.0.0.1')
})
if (!desktopKey) console.log('Forma http://' + address + '\n' + file)
