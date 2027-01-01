import type { Images } from '../src/sharedImages.ts'
import { fontAsset, knot } from './assets.ts'
import type { Extent } from '../src/paint.ts'
import type { Layer } from '../src/model.ts'
import { svg, needsKnot, needsPretendard, fontCSS } from '../src/render.ts'

const embedded = new Map<string, string>()
function bundledCSS(font: string) {
  let css = embedded.get(font)
  if (css === undefined) {
    const { data, license } = fontAsset(font)
    css = fontCSS(font, 'data:font/woff2;base64,' + data, license)
    embedded.set(font, css)
  }
  return css
}
export function renderSVG(layers: Layer[], extent?: Extent, rasterFonts = '', images?: Images) {
  const families = ['Inter', 'Space Grotesk']
  if (needsPretendard(layers)) families.push('Pretendard')
  const art = needsKnot(layers) ? 'data:image/png;base64,' + knot() : 'knot.png'
  return svg(layers, art, families.map(bundledCSS).join('') + rasterFonts, extent, images)
}
