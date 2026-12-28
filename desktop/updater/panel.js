// Published releases predate section headings. Keep the signed-off feed intact.
const summaries = new Map([
  ['0.3.0', `## 새로운 기능
앱을 열면 새 버전을 알려 줍니다.
Homebrew로 설치했다면 앱에서 바로 업데이트할 수 있습니다.
## 개선 사항
인터넷에 연결하지 않아도 업데이트 내역을 볼 수 있습니다.`],
  ['0.2.0', `## 새로운 기능
⌘O로 프로젝트를 만들고 파일을 검색하거나 복원할 수 있습니다.
화면 연결을 켜면 화살표로 다른 화면을 열 수 있습니다.
## 개선 사항
속성 패널을 접어 작업 공간을 넓힐 수 있습니다.
32MiB가 넘는 문서는 0.1.0에서 열 수 없습니다. 원본을 백업해 두세요.
## 오류 수정
단축키 창이 잘리던 문제를 고쳤습니다.`],
  ['0.1.0', `## 새로운 기능
앱과 터미널에서 같은 시안을 편집할 수 있습니다.
⌘O로 최근 프로젝트를 열거나 파일을 가져올 수 있습니다.`],
])

const categories = new Map([
  ['새로운 기능', 'feature'],
  ['개선 사항', 'improvement'],
  ['오류 수정', 'fix'],
])

function renderNotes(entry) {
  const notes = document.createElement('div')
  notes.className = 'notes'
  const headings = /^\s*#{1,6}\s/m
  const source = headings.test(entry.notes) ? entry.notes : summaries.get(entry.version) ?? entry.notes
  const groups = new Map()
  let title = headings.test(source) ? '' : '개선 사항'
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (/^#{1,6}\s/.test(line)) {
      title = line.replace(/^#+\s+/, '')
      continue
    }
    const text = line.replace(/^[-*]\s+/, '').replaceAll('`', '').trim()
    if (!text || !categories.has(title)) continue
    if (!groups.has(title)) groups.set(title, [])
    groups.get(title).push(text)
  }
  for (const [name, style] of categories) {
    const items = groups.get(name)
    if (!items) continue
    const heading = document.createElement('h3')
    heading.className = style
    heading.textContent = name
    const list = document.createElement('ul')
    for (const text of items) {
      const item = document.createElement('li')
      item.textContent = text
      list.append(item)
    }
    notes.append(heading, list)
  }
  return notes
}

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
  const key = JSON.stringify([state.version, state.entries, target])
  if (key === rendered) return
  rendered = key
  find('main').replaceChildren(
    ...state.entries.map((entry) => {
      const card = document.createElement('details'),
        row = document.createElement('summary'),
        date = document.createElement('time'),
        notes = renderNotes(entry)
      if (!notes.childElementCount) return null
      row.textContent = entry.version
      if (entry.version === state.version || entry.version === target) {
        const badge = document.createElement('span')
        badge.textContent = entry.version === target ? '업데이트 가능' : '현재 버전'
        row.append(badge)
      }
      date.textContent = entry.date
      row.append(date)
      card.open = entry.version === (target || state.version)
      card.append(row, notes)
      return card
    }).filter(Boolean),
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
