// Runs in the isolated editor preload. No IPC API is exposed to the document.
const { ipcRenderer } = require('electron')
const notice = document.createElement('div')
notice.setAttribute('role', 'region')
notice.className = 'update-notice'
notice.setAttribute('aria-label', 'Forma 업데이트')
notice.innerHTML = `
  <button class="update-pill" aria-expanded="false">
    <i></i>업데이트 가능
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15L12 8L19 15"/></svg>
  </button>
  <div class="update-card" hidden>
    <div class="update-heading">
      <i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3M6 9L12 3L18 9M4 16V20H20V16"/></svg></i>
      <div><strong>새 버전이 있어요</strong><span></span></div>
      <button aria-label="업데이트 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19"/></svg></button>
    </div>
    <div class="update-actions"><button>변경 내역</button><button></button></div>
  </div>`
const [pill, close, notes, install] = notice.querySelectorAll('button')
const card = notice.querySelector('.update-card')
let target
function expand(open) {
  pill.hidden = open
  card.hidden = !open
  pill.setAttribute('aria-expanded', String(open))
  const focus = open ? close : pill
  focus.focus({ preventScroll: true })
}
pill.onclick = () => expand(true)
close.onclick = () => expand(false)
notice.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !card.hidden) {
    event.stopPropagation()
    expand(false)
  }
})
function request(event, action) {
  if (event.isTrusted && target) void ipcRenderer.invoke('update:action', action, target)
}
notes.onclick = (event) => request(event, 'notes')
install.onclick = (event) => request(event, 'install')

// Project switches may replace the entire editor while the release stays available.
function mount() {
  if (!notice.isConnected) document.querySelector('.workspace > main')?.append(notice)
}
const observer = new MutationObserver(mount)
ipcRenderer.on('update:notice', (_, state) => {
  if (!state) {
    observer.disconnect()
    notice.remove()
    target = null
    return
  }
  if (target !== state.target) {
    target = state.target
    pill.hidden = false
    card.hidden = true
    pill.setAttribute('aria-expanded', 'false')
    notice.querySelector('span').textContent = 'Forma ' + state.version + ' → ' + target
    mount()
    observer.observe(document.body, { childList: true, subtree: true })
  }
  install.textContent = state.managed ? '종료 후 업데이트…' : 'DMG 다운로드'
  install.disabled = notes.disabled = state.busy
})
