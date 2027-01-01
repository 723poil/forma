import { inspect, insert, extract } from './bridge.js'
figma.showUI(__html__, { width: 440, height: 590 })
let pending,
  busy = false,
  cancelled = false
const send = (m) => figma.ui.postMessage(m)
figma.ui.onmessage = async (m) => {
  if (m.action === 'cancel') {
    cancelled = true
    pending = null
    return
  }
  if (busy) return
  busy = true
  cancelled = false
  try {
    if (m.action === 'inspect') {
      pending = null
      const warnings = await inspect(figma, m.roots)
      if (!cancelled) {
        pending = m
        send({ action: 'ready', warnings })
      }
    } else if (m.action === 'insert') {
      if (!pending) throw Error('항목을 다시 확인하세요.')
      const { roots, images } = pending
      pending = null
      const nodes = await insert(figma, roots, () => cancelled, images)
      figma.commitUndo()
      figma.viewport.scrollAndZoomIntoView(nodes)
      send({ action: 'done', count: nodes.length })
    } else {
      const data = await extract(figma)
      if (!cancelled) send({ action: m.action, data })
    }
  } catch (e) {
    send({ action: 'error', message: e.message })
  } finally {
    busy = false
    if (cancelled) send({ action: 'error', message: '취소했습니다.' })
  }
}
