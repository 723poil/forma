import { snapshotFonts } from './localFonts.ts'
import type { Doc } from './model.ts'

export function convertFig(task: { doc: Doc }): Promise<Uint8Array<ArrayBuffer>>
export function convertFig(task: { bytes: ArrayBuffer; filename: string }): Promise<Doc>
export function convertFig(task: { doc: Doc } | { bytes: ArrayBuffer; filename: string }) {
  const worker = new Worker('/figWorker.js')
  let timer: number
  return new Promise<Doc | Uint8Array<ArrayBuffer>>((resolve, reject) => {
    timer = window.setTimeout(
      () => reject(Error('변환 시간이 초과됐습니다. 더 작은 파일로 다시 시도하세요.')),
      90000,
    )
    worker.onerror = () => reject(Error('Figma 파일 변환기를 실행하지 못했습니다.'))
    worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.result))
    const faces = new Map([...snapshotFonts()].map(([name, { info }]) => [name, info]))
    worker.postMessage({ ...task, faces })
  }).finally(() => {
    clearTimeout(timer)
    worker.terminate()
  })
}
