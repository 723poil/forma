import type { Faces } from './figFonts.ts'
import { readFig, writeFig } from './figFile.ts'
import type { Doc, Layer } from './model.ts'
import { treeLayers } from './componentTree.ts'
type Task = { doc: Doc } | { bytes: ArrayBuffer; filename: string }
self.onmessage = async ({ data }: MessageEvent<Task & { faces: Faces }>) => {
  try {
    if ('doc' in data) {
      const usesKnot = (layer: Layer) => treeLayers(layer).some((l) => l.src === 'knot.png')
      const knot =
        data.doc.pages.some((p) => p.children.some(usesKnot)) ||
        Object.values(data.doc.library?.components ?? {}).some((c) => c.tree && usesKnot(c.tree))
          ? new Uint8Array(await (await fetch('/knot.png')).arrayBuffer())
          : undefined
      const bytes = await writeFig(data.doc, knot, data.faces)
      self.postMessage({ result: bytes }, { transfer: [bytes.buffer] })
    } else self.postMessage({ result: await readFig(data.bytes, data.filename, data.faces) })
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    self.postMessage({
      error: /[가-힣]/.test(message)
        ? message
        : 'Figma 파일을 변환하지 못했습니다. 파일 형식과 내용을 확인하세요.',
    })
  }
}
