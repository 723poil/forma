import { withoutUnusedImages } from './sharedImages.ts'
import { entries, FileIssue, prepare, type Doc } from './model.ts'

export const maxBytes = 128 * 1024 * 1024
export function checkSize(size: number) {
  if (size > maxBytes) throw new FileIssue('too_large', '문서 크기는 최대 128MiB입니다.')
}

export function serialize(doc: Doc) {
  doc = withoutUnusedImages(doc)
  const compact = JSON.stringify(doc)
  const data = (compact.length > 1024 * 1024 ? compact : JSON.stringify(doc, null, 2)) + '\n'
  checkSize(new TextEncoder().encode(data).byteLength)
  return data
}

type Versioned = { version: number }
type Step = (input: Versioned) => Versioned

// Only registered, consecutive steps may change a format. v1 has no predecessors.
export function upgrade(input: Versioned, target: number, steps: ReadonlyMap<number, Step>) {
  if (!Number.isSafeInteger(input?.version) || input.version < 1)
    throw new FileIssue('version', '문서의 version 속성을 확인하세요.')
  if (input.version > target)
    throw new FileIssue(
      'future_version',
      '이 편집기에서 지원하지 않는 새 버전입니다. 문서 버전 ' + input.version,
    )
  if (input.version === target) return input
  let copy = structuredClone(input)
  for (let v = input.version; v < target; v++) {
    const step = steps.get(v)
    if (!step) throw new FileIssue('version', '변환할 수 없는 버전입니다.')
    copy = step(copy)
    if (copy?.version !== v + 1) throw new FileIssue('migration', '문서 버전 변환에 실패했습니다.')
  }
  return copy
}

export function parseDocument(bytes: Uint8Array) {
  return parseForDisplay(bytes).doc
}

export function parseForDisplay(bytes: Uint8Array) {
  checkSize(bytes.byteLength)
  let raw: string
  try {
    raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new FileIssue('encoding', 'UTF-8로 저장한 JSON 파일을 선택하세요.')
  }
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    throw new FileIssue('json', 'JSON이 잘렸거나 형식이 잘못되었습니다.')
  }
  const doc = prepare(upgrade(value, 1, new Map()) as Doc)
  // A compact input must still fit after layout and serialization.
  return { doc, json: serialize(doc) }
}

export function summary(doc: Doc) {
  return {
    version: doc.version,
    name: doc.name,
    pages: doc.pages.length,
    layers: doc.pages.reduce((n, p) => n + entries(p).length, 0),
  }
}

export function backupPath(path: string, revision: string) {
  return path + '.' + revision.slice(0, 12) + '.bak.json'
}
