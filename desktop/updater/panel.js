const find = (s) => document.querySelector(s)
let target = null,
  rendered = ''
function show(state) {
  target = state.target
  find('#version').textContent =
    '현재 버전 ' + state.version + (state.managed ? '  /  Homebrew' : '  /  직접 설치')
  find('#auto').checked = state.auto
  find('#log').hidden = !state.log
  find('#check').disabled = state.busy || state.checking
  find('#status').textContent =
    state.error ||
    (state.checking
      ? '새 버전 확인 중…'
      : state.busy
        ? '업데이트 준비 중…'
        : target
          ? '새 버전을 설치할 수 있습니다.'
          : state.checked
            ? '최신 버전입니다.'
            : '설치 시점의 내역입니다.')
  if (state.previous) find('#status').textContent += ' ' + state.previous
  find('footer').hidden = !target
  find('footer strong').textContent = state.version + ' → ' + target
  find('#install').disabled = state.busy
  find('#install').textContent = state.managed
    ? 'Homebrew로 업데이트'
    : state.busy
      ? '다운로드 중…'
      : '설치 파일 받기'
  const key = JSON.stringify([state.entries, target])
  if (key === rendered) return
  rendered = key
  find('main').replaceChildren(
    ...state.entries.map((entry) => {
      const card = document.createElement('details'),
        row = document.createElement('summary'),
        date = document.createElement('time'),
        notes = document.createElement('div')
      row.textContent = entry.version
      if (entry.version === state.version || entry.version === target) {
        const badge = document.createElement('span')
        badge.textContent = entry.version === target ? '업데이트 가능' : '현재 버전'
        row.append(badge)
      }
      date.textContent = entry.date
      row.append(date)
      notes.textContent = entry.notes.replaceAll('`', '')
      card.open = entry.version === (target || state.version)
      card.append(row, notes)
      return card
    }),
  )
}
async function request(action, value) {
  try {
    show(await window.updates.request(action, value))
  } catch {
    find('#status').textContent = '업데이트 창을 다시 여세요.'
  }
}
window.updates.listen(show)
find('#check').onclick = () => request('check')
find('#auto').onchange = (e) => request('auto', e.target.checked)
find('#install').onclick = () => request('install', target)
find('#log').onclick = () => request('log')
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.close()
})
request('info')
