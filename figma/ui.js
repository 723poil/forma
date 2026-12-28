import { prepare } from '../src/model.ts'
import { compare, documentFrom, frames } from './document.js'
const el = (id) => document.getElementById(id)
let doc,
  selected,
  output,
  origin,
  original,
  exported,
  waiting = false,
  limits = []
const log = (s) => {
  el('log').textContent = s
  el('log').scrollTop = 0
}
function state(busy, confirm = '') {
  waiting = busy
  for (const id of ['file', 'inspect', 'export', 'copy', 'check', 'list', 'reset']) el(id).inert = busy
  el('confirm').hidden = !confirm
  el('confirm').textContent = confirm
  el('cancel').hidden = !busy && !confirm
}
function clear() {
  state(false)
  output = null
  log('')
}
function error(e) {
  clear()
  log('검사 불가, ' + e.message)
}
function send(action, roots) {
  state(true)
  log('처리 중…')
  parent.postMessage({ pluginMessage: { action, roots } }, '*')
}
el('reset').onclick = () => {
  clear()
  original = null
  limits = []
  el('base').textContent = '새 원본을 가져오거나 내보내세요.'
}
function baseline(direction, roots, warnings = []) {
  limits = warnings
  origin = direction
  original = roots
  el('base').textContent = origin + ' 원본 ' + roots.length + '개 기록됨'
}
el('file').onchange = async (e) => {
  clear()
  doc = null
  el('list').replaceChildren()
  try {
    state(true)
    el('cancel').hidden = true
    doc = prepare(JSON.parse(await e.target.files[0].text()))
    for (const p of doc.pages)
      for (const l of p.children.filter((l) => l.type === 'frame')) {
        const label = document.createElement('label'),
          box = document.createElement('input')
        box.type = 'checkbox'
        box.value = l.id
        box.onchange = clear
        label.append(box, p.name + ' / ' + l.name + ' (' + l.id + ')')
        el('list').append(label)
      }
    state(false)
    if (!el('list').children.length) log('최상위 프레임이 없습니다.')
  } catch (e) {
    error(e)
  }
}
el('inspect').onclick = () => {
  const ids = Array.from(document.querySelectorAll(':checked'), (b) => b.value)
  if (!ids.length) return error(Error('가져올 프레임을 선택하세요.'))
  selected = frames(doc, ids)
  send('inspect', selected)
}
el('export').onclick = () => send('export')
el('check').onclick = () =>
  original && origin.startsWith('Figma') ? send('check') : error(Error('Figma 원본을 먼저 내보내세요.'))
el('cancel').onclick = () => {
  if (waiting) parent.postMessage({ pluginMessage: { action: 'cancel' } }, '*')
  else {
    clear()
    log('취소했습니다.')
  }
}
el('confirm').onclick = () => {
  if (!output) return send('insert')
  if (!original) baseline('Figma → Forma → Figma', exported.children, exported.warnings)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' }))
  a.download = 'figma.forma.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  clear()
  log('파일 저장을 요청했습니다.')
}
const show = (v) =>
  v === undefined
    ? '없음'
    : typeof v === 'string' && v.startsWith('data:image/')
      ? v.slice(0, 24) + '… (' + v.length + '자)'
      : JSON.stringify(v)
function check(roots, warnings = []) {
  const changes = compare(original, roots, origin)
  const skipped = changes.filter((c) => c.kind.startsWith('검사 불가')).length
  log(
    [
      origin +
        ' 차이 ' +
        (changes.length - skipped) +
        '건' +
        (skipped ? ' / 검사 불가 ' + skipped + '건' : ''),
      ...changes.map((c) => [c.kind, c.path, c.key, show(c.before) + ' → ' + show(c.after)].join(' ')),
      ...Array.from(new Set([...limits, ...warnings])).map((w) => '검사 제한, ' + w),
    ].join('\n'),
  )
}
el('copy').onchange = async (e) => {
  clear()
  try {
    if (!original || !origin.startsWith('Forma')) throw Error('Forma 원본을 먼저 가져오세요.')
    const d = prepare(JSON.parse(await e.target.files[0].text()))
    check(
      frames(
        d,
        d.pages.flatMap((p) => p.children.map((l) => l.id)),
      ),
    )
  } catch (e) {
    error(e)
  } finally {
    e.target.value = ''
  }
}
window.onmessage = (e) => {
  if (e.source !== parent) return
  const m = e.data.pluginMessage
  if (!m) return
  clear()
  try {
    if (m.action === 'error') throw Error(m.message)
    if (m.action === 'done') {
      if (!original) baseline('Forma → Figma → Forma', selected)
      return log(m.count + '개 가져왔습니다.')
    }
    if (m.action === 'check') return check(m.data.children, m.data.warnings)
    if (m.action === 'export') {
      output = documentFrom(m.data)
      exported = m.data
    }
    const warnings = m.warnings || m.data.warnings
    log(warnings.join('\n') || '변환 경고가 없습니다.')
    state(false, output ? 'JSON 저장' : '가져오기')
  } catch (e) {
    error(e)
  }
}
