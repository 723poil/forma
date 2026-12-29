import { inProgress, setupUpdates } from './updater/main.mjs'
import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { homedir } from 'node:os'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const runtime = join(process.resourcesPath, 'runtime')
const home = process.env.FORMA_HOME || join(homedir(), 'Library/Application Support/Forma')
mkdirSync(home, { recursive: true, mode: 0o700 })
app.setPath('userData', home)
let win
if (!app.requestSingleInstanceLock() || inProgress()) app.quit()
else {
  app.on('second-instance', () => {
    win?.restore()
    win?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox('Forma를 열 수 없습니다', error.message)
      app.quit()
    })
}

async function start() {
  win = new BrowserWindow({
    width: 1440,
    height: 930,
    minWidth: 760,
    minHeight: 540,
    show: false,
    backgroundColor: '#f7f6f5',
    title: 'Forma',
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 18, y: 10 },
    webPreferences: {
      preload: join(import.meta.dirname, 'updater/notice.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })
  win.once('ready-to-show', () => win.show())
  const opening = win.loadFile(join(runtime, 'dist/launch.html'))
  const load = (file) => import(pathToFileURL(join(runtime, file)).href)
  const { documents, source, sourceError, checkSource, setSource } = await load('workspace.mjs')
  delete process.env.FORMA_COPY
  delete process.env.FORMA_PROJECT
  // Reuse the origin so Chromium retains recent projects between launches.
  const path = join(home, 'port')
  let port = 0
  try {
    port = Number(readFileSync(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  process.env.PORT = String(Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 0)
  const { address, desktopKey } = await load('application/server.mjs')
  writeFileSync(path, address.split(':')[1], { mode: 0o600 })
  const origin = 'http://' + address
  await opening
  if (win.isDestroyed()) return
  const updates = setupUpdates(win, runtime, origin)
  const wc = win.webContents
  const { recordWindow, skillLink } = await load('ai.mjs')
  const track = () => {
    try {
      recordWindow(home, wc.isDestroyed() ? origin : wc.getURL() || origin)
    } catch (error) {
      console.error('현재 문서 기록 실패', error)
    }
  }
  wc.on('destroyed', track)
  wc.on('did-navigate', track)
  wc.on('did-navigate-in-page', track)
  const tools = [
    ['Codex', '.agents'],
    ['Claude Code', '.claude'],
  ].map(([name, folder]) => {
    const link = skillLink(process.env.FORMA_HOME || homedir(), folder)
    return {
      type: 'checkbox',
      label: name,
      checked: link.connected(),
      click(item) {
        try {
          link.toggle()
        } catch (error) {
          dialog.showErrorBox(
            'AI 연결 변경 실패',
            error.code === 'EEXIST'
              ? '같은 이름의 스킬이 있어 그대로 두었습니다. ' + error.path
              : error.message,
          )
        }
        item.checked = link.connected()
      },
    }
  })
  wc.session.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
  wc.session.webRequest.onBeforeSendHeaders((details, done) => {
    if (details.url.startsWith(origin + '/')) {
      details.requestHeaders['X-Forma-Key'] = desktopKey
    } else if (/^https?:/.test(details.url)) return done({ cancel: true })
    done({ requestHeaders: details.requestHeaders })
  })
  wc.setWindowOpenHandler(({ url }) => {
    if (url === origin + '/show-figma-plugin')
      shell.showItemInFolder(join(runtime, 'dist/figma/manifest.json'))
    return { action: 'deny' }
  })
  wc.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault()
  })
  let pendingSource
  wc.on('will-prevent-unload', (event) => {
    if (pendingSource !== undefined) {
      pendingSource = undefined
      dialog.showErrorBox('디자인 전환 취소', '변경을 저장한 뒤 다시 시도하세요.')
      return
    }
    if (updates.cancel()) {
      dialog.showMessageBoxSync(win, {
        message: '업데이트를 취소했습니다. 변경을 저장한 뒤 다시 시도하세요.',
      })
      return
    }
    const answer = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: '저장하지 못한 변경이 있습니다.',
      buttons: ['계속 편집', '변경 버리기'],
      defaultId: 0,
      cancelId: 0,
    })
    if (answer === 1) event.preventDefault()
  })
  win.on('closed', () => {
    if (pendingSource === undefined) return
    try {
      setSource(pendingSource)
      app.relaunch()
    } catch (error) {
      dialog.showErrorBox('디자인 원본 연결 실패', error.message)
    }
  })
  function reconnect(path) {
    if (updates.cancel()) {
      dialog.showErrorBox('업데이트 취소', '디자인 원본을 다시 선택하세요.')
      return
    }
    pendingSource = path
    win.close()
  }
  async function chooseSource() {
    const result = await dialog.showOpenDialog(win, {
      title: '디자인 원본 열기',
      buttonLabel: '연결하고 다시 열기',
      message: '저장소의 forma.json을 선택하세요. 이후 편집한 내용은 이 파일에 저장됩니다.',
      defaultPath: source,
      properties: ['openFile'],
      filters: [{ name: 'Forma 디자인', extensions: ['json'] }],
    })
    if (result.canceled) return
    try {
      const path = result.filePaths[0]
      checkSource(path)
      if (source === path) await win.loadURL(origin + '/?project=forma')
      else reconnect(path)
    } catch (error) {
      dialog.showErrorBox('디자인 원본 열기 실패', error.message)
    }
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Forma',
        submenu: [
          ...updates.menu,
          { label: 'AI 도구 연결', submenu: tools },
          { label: '라이선스 보기', click: () => shell.openPath(join(runtime, 'NOTICES.txt')) },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'quit', label: 'Forma 종료' },
        ],
      },
      {
        label: '파일',
        submenu: [
          {
            label: '프로젝트 열기',
            accelerator: 'Cmd+O',
            click: () => wc.executeJavaScript("window.dispatchEvent(new Event('forma:projects'))"),
          },
          { label: '디자인 원본 열기…', accelerator: 'Cmd+Shift+O', click: chooseSource },
          ...(source
            ? [{ label: '디자인 원본 위치 보기', click: () => shell.showItemInFolder(source) }]
            : []),
          ...(source || sourceError
            ? [{ label: '개인 디자인으로 돌아가기', click: () => reconnect(null) }]
            : []),
          { label: '저장 폴더 열기', click: () => shell.openPath(documents) },
          { role: 'close', label: '창 닫기' },
        ],
      },
      { role: 'editMenu', label: '편집' },
      { label: '창', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }] },
    ]),
  )
  await win.loadURL(origin + (source ? '/?project=forma' : '/?start'))
  if (sourceError)
    dialog.showErrorBox(
      '디자인 원본을 열 수 없어 개인 작업을 열었습니다',
      sourceError + '\n파일 메뉴에서 디자인 원본을 다시 선택하세요.',
    )
  void updates.startup()
}
