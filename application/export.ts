import { fontAsset, knot } from './assets.ts'
import type { Extent } from '../src/paint.ts'
import type { Layer } from '../src/model.ts'
import { svg, needsPretendard, fontCSS } from '../src/render.ts'

export function renderSVG(layers: Layer[], extent?: Extent) {
  const families = ['Inter', 'Space Grotesk']
  if (needsPretendard(layers)) families.push('Pretendard')
  const css = families
    .map((font) => {
      const { data, license } = fontAsset(font)
      return fontCSS(font, 'data:font/woff2;base64,' + data, license)
    })
    .join('')
  return svg(layers, 'data:image/png;base64,' + knot(), css, extent)
}
