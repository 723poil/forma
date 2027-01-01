import { fontName, fontUsage } from '../src/fontNames.ts'
import { bundleBytes, decodeBundle, diskPath, isLinked } from './fileLinks.ts'
import { metadata } from './fontMetadata.ts'
import { fontLoader, listFonts, register } from './fonts.ts'
import {
  type FontRef,
  FontIssue,
  folderId,
  folderPermission,
  manifest,
  mismatch,
  reason,
  refs,
  selection,
  sharedBytes,
  updateFonts,
  verify,
} from './sharedFontFiles.ts'
import { digest } from './versions.ts'

export type SharedFonts = {
  revision: string
  folderId: string
  allowed: boolean
  shared: FontRef[]
  available: FontRef[]
  registered: string[]
  issues: string[]
}

// Status checks are passive. Retain the last browser failure so opening the
// manager after an automatic attempt can explain why a font is still missing.
const failedLoads = new Map<string, Set<string>>()
const loadIssue = 'Chrome에서 글꼴을 읽지 못했습니다. 설치와 파일을 확인하세요.'

function request(value: unknown) {
  const invalid = new FontIssue('글꼴 공유 설정을 확인하세요.')
  if (!value || typeof value !== 'object' || !('action' in value)) throw invalid
  const count = Object.keys(value).length
  const { action } = value
  if (count === 1 && (action === 'status' || action === 'open' || action === 'retry'))
    return { action } as const
  if (!('folderId' in value)) throw invalid
  const folderId = value.folderId
  if (count === 3 && action === 'allow' && 'enabled' in value && typeof value.enabled === 'boolean')
    return { action, folderId, enabled: value.enabled } as const
  if (count === 4 && action === 'share' && 'fonts' in value && 'revision' in value)
    return { action, folderId, fonts: refs(value.fonts), revision: value.revision } as const
  throw invalid
}

// Only the editor opens a shared font. CLI reads, document thumbnails and the
// project catalog must never register files or start Chrome.
export async function sharedFonts(
  target: string,
  input: unknown = { action: 'status' },
  check?: (data: Buffer) => Promise<void>,
): Promise<SharedFonts> {
  const result: SharedFonts = {
    revision: '',
    folderId: '',
    allowed: false,
    shared: [],
    available: [],
    registered: [],
    issues: [],
  }
  const loader = fontLoader()
  const load = check ?? loader.load
  try {
    if (!isLinked(target)) throw new FontIssue('Finder에서 연결한 파일을 선택하세요.')
    const req = request(input)
    const file = diskPath(target)
    const bytes = bundleBytes(file)
    const revision = digest(bytes)
    result.revision = revision
    result.folderId = folderId(file)
    const { doc } = decodeBundle(bytes)
    const used = fontUsage(doc)
    if ('folderId' in req && req.folderId !== result.folderId)
      throw new FontIssue('문서 폴더가 변경됐습니다. 다시 열어 확인하세요.')
    result.allowed = folderPermission(file, req.action === 'allow' ? req.enabled : undefined)
    result.shared = selection(target, file)
    if (req.action === 'share') {
      if (req.revision !== revision) throw new FontIssue('문서가 변경됐습니다. 다시 열어 확인하세요.')
      const local = listFonts()
      for (const ref of req.fonts)
        if (!used.has(ref.name) || !local.some((f) => f.name === ref.name && f.id === ref.id))
          throw new FontIssue('문서에서 사용하는 등록 글꼴을 다시 선택하세요.')
      result.shared = selection(target, file, req.fonts)
    }
    if (req.action === 'share' || req.action === 'retry') {
      const issue = updateFonts(target, file, doc, revision)
      if (issue) result.issues.push(issue)
    }

    const current = manifest(file)
    if (!current) {
      if (result.allowed || result.shared.length)
        throw new FontIssue('글꼴 목록이 없습니다. 동기화 후 다시 시도하세요.')
      return result
    }
    if (current.revision !== revision) throw new FontIssue(mismatch)
    result.available = current.fonts.filter((f) => used.has(f.name))
    const local = listFonts()
    const deadline = Date.now() + 15000
    for (const ref of result.available) {
      if (Date.now() > deadline) {
        result.issues.push('글꼴 확인 시간이 길어지고 있습니다. 나머지 글꼴은 다시 시도하세요.')
        break
      }
      const { name, id } = ref
      try {
        const existing = local.find((f) => f.name === name)
        if (existing?.id === id) continue
        if (existing) throw new FontIssue('같은 이름으로 등록된 다른 글꼴이 있습니다.')
        const alias = local.find((f) => f.id === id)
        if (alias)
          throw new FontIssue('같은 파일이 ' + fontName(alias.name) + ' 이름으로 등록돼 있습니다.')
        if (!result.allowed) continue
        const data = sharedBytes(file, id)
        try {
          metadata(data, name)
        } catch {
          throw new FontIssue('글꼴 형식을 확인하세요. TTF, OTF, WOFF, WOFF2를 지원합니다.')
        }
        if (req.action === 'status' || req.action === 'share') {
          if (failedLoads.get(target)?.has(id)) throw new FontIssue(loadIssue)
          continue
        }
        try {
          await load(data)
          failedLoads.get(target)?.delete(id)
        } catch {
          const failed = failedLoads.get(target) ?? new Set<string>()
          if (failed.size >= 1024) failed.clear()
          if (failedLoads.size >= 64) failedLoads.delete(failedLoads.keys().next().value!)
          failedLoads.set(target, failed.add(id))
          throw new FontIssue(loadIssue)
        }
        // A concurrent save, revocation or second window may have won while Chrome loaded.
        verify(target, file, revision, current.token)
        if (!folderPermission(file)) {
          result.allowed = false
          break
        }
        try {
          local.push(register(data, name))
          result.registered.push(name)
        } catch {
          if (!listFonts().some((f) => f.name === name && f.id === id))
            throw new FontIssue('글꼴 등록소와 중복 이름을 확인하세요.')
        }
      } catch (error) {
        result.issues.push(fontName(name) + ' — ' + reason(error))
      }
    }
  } catch (error) {
    if (!result.issues.includes(reason(error))) result.issues.push(reason(error))
  } finally {
    await loader.close().catch(() => {})
  }
  return result
}
