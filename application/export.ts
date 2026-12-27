import { readFileSync } from 'node:fs'
import type { Extent } from '../src/paint.ts'
import type { Layer } from '../src/model.ts'
import { svg, needsPretendard, pretendardCSS } from '../src/render.ts'

export function renderSVG(layers: Layer[], extent?: Extent) {
  const asset = (path: string) => readFileSync(new URL('../' + path, import.meta.url)).toString('base64')
  let css = ['Inter', 'Space Grotesk']
    .map(
      (font) =>
        `@font-face{font-display:swap;font-family:${font};font-weight:100 900;src:url(data:font/woff2;base64,${asset('./node_modules/@fontsource-variable/' + font.toLowerCase().replace(' ', '-') + '/files/' + font.toLowerCase().replace(' ', '-') + '-latin-wght-normal.woff2')})}`,
    )
    .join('')
  if (needsPretendard(layers))
    css += pretendardCSS(
      'data:font/woff2;base64,' + asset('./assets/pretendard.woff2'),
      readFileSync(new URL('../assets/pretendard-LICENSE.txt', import.meta.url), 'utf8'),
    )
  return svg(layers, 'data:image/png;base64,' + asset('./examples/knot.png'), css, extent)
}
