import { parseFeed } from './updater/feed.mjs'
import { build } from 'esbuild'
import { cpSync, copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
rmSync('runtime', { recursive: true, force: true })
mkdirSync('build', { recursive: true })
function copy(from, to = from) {
  mkdirSync(dirname('runtime/' + to), { recursive: true })
  copyFileSync(from, 'runtime/' + to)
}
for (const file of ['workspace.mjs', 'forma', 'cli.mjs', 'ai.mjs', 'forma-local/SKILL.md']) copy(file)
copy('../projects/forma.json', 'default.json')
const feed = {
  version: require('./package.json').version,
  date: new Date().toISOString().slice(0, 10),
  notes: readFileSync('notes.md', 'utf8').trim(),
  history: parseFeed(require('./previous.json')).slice(0, 20),
}
parseFeed(feed)
writeFileSync('runtime/updates.json', JSON.stringify(feed, null, 2) + '\n')
for (const file of [
  'figma/manifest.json',
  'figma/main.js',
  'figma/ui.html',
  'forma-figma.zip',
  'index.html',
  'app.js',
  'tileWorker.js',
  'figWorker.js',
  'inter.woff2',
  'space-grotesk.woff2',
  'pretendard.woff2',
  'knot.png',
  'inter-LICENSE.txt',
  'space-grotesk-LICENSE.txt',
  'pretendard-LICENSE.txt',
])
  copy('../dist/' + file, 'dist/' + file)
writeFileSync(
  'runtime/dist/app.css',
  readFileSync('../dist/app.css', 'utf8') + '\n' + readFileSync('header.css', 'utf8'),
)
// Use the same static opening screen before the loopback server is available.
writeFileSync(
  'runtime/dist/launch.html',
  readFileSync('../dist/index.html', 'utf8').replace(/<script[^>]*><\/script>/g, ''),
)
cpSync('../node_modules/playwright-core', 'runtime/playwright-core', { recursive: true })
const notices = [
  ...[
    'pdf-lib/LICENSE.md',
    'fflate/LICENSE',
    '@pdf-lib/upng/LICENSE',
    '@pdf-lib/standard-fonts/LICENSE.md',
    'pako/LICENSE',
    'tslib/LICENSE.txt',
    'playwright-core/LICENSE',
    'playwright-core/NOTICE',
    'playwright-core/ThirdPartyNotices.txt',
  ].map((n) => '../node_modules/' + n),
  '../LICENSE',
  '../THIRD_PARTY_NOTICES.md',
  'licenses/SOURCES.md',
  'licenses/saxes.txt',
  ...['clipper', 'jsbn', 'lucide', 'inter', 'space-grotesk', 'pretendard'].map(
    (n) => '../assets/' + n + '-LICENSE.txt',
  ),
  ...['react', 'react-dom', 'scheduler', 'svg-pathdata', 'xmlchars'].map(
    (n) => '../node_modules/' + n + '/LICENSE',
  ),
]
writeFileSync(
  'runtime/NOTICES.txt',
  notices.map((file) => file + '\n' + readFileSync(file, 'utf8')).join('\n\n'),
)
await build({
  entryPoints: { server: '../server.ts', cli: '../cli.ts', 'design-default': 'design-default.mts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  // electron-builder excludes node_modules from extraResources.
  plugins: [
    {
      name: 'packaged-playwright',
      setup(build) {
        build.onResolve({ filter: /^playwright-core$/ }, () => ({
          path: '../playwright-core/index.mjs',
          external: true,
        }))
      },
    },
  ],
  target: 'node24',
  outdir: 'runtime/application',
  outExtension: { '.js': '.mjs' },
  define: { 'process.versions.electron': JSON.stringify(require('electron/package.json').version) },
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
})
execFileSync(require('electron'), ['icon.cjs'], { stdio: 'inherit' })
execFileSync('iconutil', ['-c', 'icns', 'build/icon.iconset'])
