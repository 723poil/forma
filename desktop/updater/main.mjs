import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  appendFileSync,
  mkdtempSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile, spawn, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { compare, history, managed, parseFeed, validVersion } from './feed.mjs'

const run = promisify(execFile)
const root = import.meta.dirname
const repo = '723poil/homebrew-tap'
const env = {
  ...process.env,
  PATH: '/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin',
  GH_HOST: 'github.com',
  GH_PROMPT_DISABLED: '1',
}
const updates = () => join(app.getPath('userData'), 'updates')
export function inProgress() {
  const lock = join(updates(), 'install.lock')
  if (
    !existsSync(lock) ||
    spawnSync('/usr/bin/lockf', ['-ks', '-t', '0', lock, '/usr/bin/true']).status !== 75
  )
    return false
  writeFileSync(join(updates(), 'focus'), '')
  return true
}
function result(dir, current) {
  const path = join(dir, 'result')
  if (!existsSync(path)) return ''
  const [target, stage] = readFileSync(path, 'utf8').trim().split(' ')
  if (!validVersion(target)) return ''
  if (stage === 'launching' && target === current) {
    writeFileSync(path + '.new', target + ' success\n')
    renameSync(path + '.new', path)
    appendFileSync(join(dir, 'update.log'), new Date().toISOString() + ' ' + target + ' success\n')
    return 'Forma ' + target + ' 업데이트 완료'
  }
  if (stage === 'success') return ''
  return 'Forma ' + target + ' 업데이트를 완료하지 못했습니다. 로그를 확인하고 다시 시도하세요.'
}

export function setupUpdates(parent, runtime, origin) {
  const dir = updates()
  const version = app.getVersion()
  const bundle = resolve(process.execPath, '../../..')
  const local = parseFeed(JSON.parse(readFileSync(join(runtime, 'updates.json'), 'utf8')))
  let previous = ''
  const file = join(root, 'index.html')
  let panel,
    checking,
    pending,
    busy = false,
    remote = [],
    error = ''
  const target = () =>
    remote.length && compare(remote[0].version, version) > 0 ? remote[0].version : null
  function snapshot() {
    return {
      version,
      managed: managed(bundle, version),
      entries: history(local, remote),
      target: target(),
      previous,
      log: existsSync(join(dir, 'update.log')),
      error,
      checked: !!remote.length,
      checking: !!checking,
      busy,
    }
  }
  function notify() {
    if (parent.isDestroyed()) return
    const wc = parent.webContents
    if (!wc.getURL().startsWith(origin + '/')) return
    const next = target()
    wc.send(
      'update:notice',
      next
        ? { version, target: next, managed: managed(bundle, version), busy: busy || !!checking }
        : null,
    )
  }
  parent.webContents.on('did-finish-load', notify)
  function send() {
    notify()
    if (panel && !panel.isDestroyed()) panel.webContents.send('update:state', snapshot())
  }
  function check() {
    if (checking) return checking
    if (busy || pending) return
    error = ''
    checking = run(
      'gh',
      [
        'api',
        'repos/' + repo + '/contents/updates/forma.json?ref=main',
        '-H',
        'Accept: application/vnd.github.raw+json',
      ],
      { env, cwd: '/', timeout: 12000, maxBuffer: 512 * 1024 },
    )
      .then(({ stdout }) => {
        remote = parseFeed(JSON.parse(stdout))
      })
      .catch((e) => {
        remote = []
        error =
          e.code === 'ENOENT'
            ? 'GitHub CLI가 필요합니다. 터미널에서 brew install gh 후 gh auth login을 실행하세요.'
            : '업데이트를 확인하지 못했습니다. 인터넷 연결과 gh auth status를 확인하세요.'
      })
      .finally(() => {
        checking = null
        send()
      })
    send()
    return checking
  }
  function open(refresh = false) {
    if (!panel) {
      panel = new BrowserWindow({
        parent,
        width: 530,
        height: 600,
        minWidth: 440,
        minHeight: 420,
        show: false,
        title: 'Forma 정보',
        titleBarStyle: 'hiddenInset',
        backgroundColor: '#faf9f8',
        webPreferences: {
          preload: join(root, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      })
      panel.setMenuBarVisibility(false)
      panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      panel.webContents.on('will-navigate', (e) => e.preventDefault())
      panel.once('closed', () => {
        panel = null
      })
      panel.once('ready-to-show', () => panel?.show())
      void panel.loadFile(file)
    } else panel.show()
    if (refresh) void check()
  }
  async function download(v) {
    const name = 'Forma-' + v + '-arm64.dmg'
    const tag = 'forma-v' + v
    const { stdout } = await run('gh', ['release', 'view', tag, '-R', repo, '--json', 'assets'], {
      env,
      cwd: '/',
      timeout: 15000,
    })
    const digest = JSON.parse(stdout).assets.find((a) => a.name === name)?.digest
    if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw Error()
    const folder = mkdtempSync(join(app.getPath('downloads'), 'Forma-'))
    const path = join(folder, name)
    await run('gh', ['release', 'download', tag, '-R', repo, '-p', name, '-O', path + '.part'], {
      env,
      cwd: '/',
      timeout: 600000,
    })
    const hash = createHash('sha256')
    for await (const bytes of createReadStream(path + '.part')) hash.update(bytes)
    if ('sha256:' + hash.digest('hex') !== digest) throw Error()
    renameSync(path + '.part', path)
    shell.showItemInFolder(path)
  }
  ipcMain.handle('update:action', async (event, action, value) => {
    const frame = event.senderFrame
    if (!frame || frame !== event.sender.mainFrame) throw Error('잘못된 창입니다.')
    const editor =
      !parent.isDestroyed() && event.sender === parent.webContents && frame.url.startsWith(origin + '/')
    if (editor) {
      if (!target() || value !== target() || checking || busy || pending) return
      if (action === 'notes') return open()
      if (action !== 'install') return
    } else if (!panel || event.sender !== panel.webContents || frame.url !== pathToFileURL(file).href) {
      throw Error('잘못된 창입니다.')
    }
    try {
      if (action === 'check') await check()
      if (action === 'log' && (await shell.openPath(join(dir, 'update.log')))) throw Error()
      if (action === 'install' && target() && target() === value && !busy && !pending && !checking) {
        busy = true
        error = ''
        send()
        try {
          if (managed(bundle, version)) {
            const answer = dialog.showMessageBoxSync(editor ? parent : panel, {
              type: 'question',
              message: 'Forma ' + value + ' 버전으로 업데이트할까요?',
              detail:
                '작업을 저장한 뒤 진행하세요. 종료 후 문서를 백업하고 Homebrew 설치가 끝나면 앱을 다시 엽니다.',
              buttons: ['취소', '종료 후 업데이트'],
              defaultId: 0,
              cancelId: 0,
            })
            if (answer === 1) {
              mkdirSync(dir, { recursive: true, mode: 0o700 })
              pending = { script: readFileSync(join(root, 'install.sh'), 'utf8'), target: value }
              app.quit()
            }
          } else {
            if (editor) open()
            await download(value)
          }
        } finally {
          busy = false
          send()
        }
      }
    } catch {
      error = '작업을 완료하지 못했습니다. 권한과 연결을 확인하고 다시 시도하세요.'
      if (editor) {
        open()
        send()
      }
    }
    if (!editor) return snapshot()
  })
  app.once('will-quit', () => {
    if (!pending) return
    const proc = spawn(
      '/bin/sh',
      ['-c', pending.script, 'forma-update', String(process.pid), bundle, pending.target, dir],
      { env, cwd: '/', detached: true, stdio: 'ignore' },
    )
    proc.unref()
  })
  return {
    menu: [
      { label: 'Forma 정보', click: () => open() },
      { label: '업데이트 확인…', click: () => open(true) },
    ],
    cancel() {
      if (!pending) return false
      pending = null
      return true
    },
    async startup() {
      try {
        previous = result(dir, version)
      } catch {
        previous = '설치 결과를 읽지 못했습니다.'
      }
      if (previous && !parent.isDestroyed())
        await dialog.showMessageBox(parent, { message: previous, buttons: ['확인'] })
      if (parent.isDestroyed()) return
      const timer = setInterval(check, 30 * 60 * 1000)
      parent.once('closed', () => clearInterval(timer))
      await check()
    },
  }
}
