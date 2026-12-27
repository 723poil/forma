import { build } from 'esbuild'
import { copyFileSync } from 'node:fs'
await build({
  entryPoints: ['src/app.tsx'],
  outdir: 'dist',
  bundle: true,
  external: ['/*.woff2'],
  minify: true,
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const [from, to] of [
  ['assets/pretendard.woff2', 'pretendard.woff2'],
  ['assets/pretendard-LICENSE.txt', 'pretendard-LICENSE.txt'],
  ['src/index.html', 'index.html'],
  ['examples/knot.png', 'knot.png'],
  ...['inter', 'space-grotesk'].map((f) => [
    'node_modules/@fontsource-variable/' + f + '/files/' + f + '-latin-wght-normal.woff2',
    f + '.woff2',
  ]),
])
  copyFileSync(from, 'dist/' + to)
