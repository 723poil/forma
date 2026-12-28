import { zipSync } from 'fflate'
import { build } from 'esbuild'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'

await build({
  entryPoints: ['figma/main.js'],
  bundle: true,
  target: 'es2017',
  outfile: 'dist/figma/main.js',
})
const ui = await build({
  entryPoints: ['figma/ui.js'],
  bundle: true,
  write: false,
  target: 'es2022',
  define: {
    KNOT: JSON.stringify('data:image/png;base64,' + readFileSync('examples/knot.png', 'base64')),
  },
})
writeFileSync(
  'dist/figma/ui.html',
  readFileSync('figma/ui.html', 'utf8').replace('</html>', '') +
    '<script>' +
    ui.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
    '</script></html>',
)
copyFileSync('figma/manifest.json', 'dist/figma/manifest.json')
const files = ['manifest.json', 'main.js', 'ui.html']
writeFileSync(
  'dist/forma-figma.zip',
  zipSync(Object.fromEntries(files.map((name) => [name, readFileSync('dist/figma/' + name)]))),
)
