import { build } from 'esbuild'
import { copyFileSync, readFileSync } from 'node:fs'
// Keep the notices with the minified code even when app.js is copied on its own.
const notices = [
  ...[
    ...['fig', 'kiwi', 'scene-graph', 'std'].map((name) => '@open-pencil/' + name + '/LICENSE'),
    '@open-pencil/kiwi/NOTICE',
    '@hpcc-js/wasm-zstd/LICENSE',
    '@hpcc-js/wasm-zstd/THIRD-PARTY-NOTICES.txt',
    '@noble/hashes/LICENSE',
    'bidi-js/LICENSE.txt',
    'culori/LICENSE',
    'es-toolkit/LICENSE',
    'es-toolkit/NOTICE',
    'image-size/LICENSE',
    'js-base64/LICENSE.md',
    'nanoevents/LICENSE',
    'postcss-value-parser/LICENSE',
    'require-from-string/license',
    'svgpath/LICENSE',
    'ufo/LICENSE',
    'valibot/LICENSE.md',
    'pdf-lib/LICENSE.md',
    'fflate/LICENSE',
    '@pdf-lib/upng/LICENSE',
    '@pdf-lib/standard-fonts/LICENSE.md',
    'pako/LICENSE',
    'tslib/LICENSE.txt',
  ].map((n) => readFileSync('node_modules/' + n, 'utf8')),
  readFileSync('assets/clipper-LICENSE.txt', 'utf8'),
  'JSBN in clipper-lib\nCopyright (c) 2005  Tom Wu\nCopyright (c) 2005-2009  Tom Wu',
  readFileSync('assets/jsbn-LICENSE.txt', 'utf8'),
].join('\n')
await build({
  footer: { js: notices.replace(/^/gm, '// ') },
  entryPoints: ['src/app.tsx', 'src/tileWorker.ts', 'src/figWorker.ts'],
  outdir: 'dist',
  bundle: true,
  external: ['/*.woff2'],
  minify: true,
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const [from, to] of [
  ...['inter', 'space-grotesk'].map((f) => ['assets/' + f + '-LICENSE.txt', f + '-LICENSE.txt']),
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

await import('./figma.mjs')
