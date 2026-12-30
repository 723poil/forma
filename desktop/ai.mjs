import {
  mkdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

export function skillLink(root, tool) {
  const path = join(root, tool, 'skills', 'forma-local')
  const target = join(import.meta.dirname, 'forma-local')
  function connected() {
    try {
      return readlinkSync(path) === target
    } catch {
      return false
    }
  }
  return {
    connected,
    toggle() {
      if (connected()) unlinkSync(path)
      else {
        mkdirSync(dirname(path), { recursive: true })
        symlinkSync(target, path)
      }
    },
  }
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
function selection(project, copy) {
  if (
    !copy &&
    (project === 'workspace' ||
      project === 'forma' ||
      uuid.test(project) ||
      (project?.startsWith('shared-') && uuid.test(project.slice(7))))
  )
    return { FORMA_PROJECT: project }
  if (!project && uuid.test(copy)) return { FORMA_COPY: copy }
  return {}
}

export function recordWindow(home, url) {
  const params = new URL(url).searchParams
  const selected = params.has('start') ? {} : selection(params.get('project'), params.get('copy'))
  const path = join(home, 'current.json')
  const tmp = path + '.' + process.pid
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, ...selected }), { mode: 0o600, flag: 'wx' })
  renameSync(tmp, path)
}

export function current(home) {
  try {
    const data = JSON.parse(readFileSync(join(home, 'current.json'), 'utf8'))
    if (!Number.isSafeInteger(data.pid) || data.pid <= 0) return {}
    try {
      process.kill(data.pid, 0)
    } catch (error) {
      // macOS may deny the sandbox permission to signal a live app.
      if (error.code !== 'EPERM') return {}
    }
    return selection(data.FORMA_PROJECT, data.FORMA_COPY)
  } catch {
    return {}
  }
}
