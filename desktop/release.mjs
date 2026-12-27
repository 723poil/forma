import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const read = (file) => readFileSync(file, 'utf8')
const { version } = JSON.parse(read('package.json'))
const [tap] = process.argv.slice(2)
if (!tap || !/^\d+\.\d+\.\d+$/.test(version)) throw Error('탭 경로와 버전을 확인하세요.')
const feed = join(tap, 'updates/forma.json')
const previous = existsSync(feed) ? JSON.parse(read(feed)) : undefined
if (previous && previous.version.localeCompare(version, 'en', { numeric: true }) >= 0)
  throw Error('버전을 올리세요.')
const history = previous
  ? [
      { version: previous.version, date: previous.date, notes: previous.notes },
      ...previous.history,
    ].slice(0, 20)
  : []
const notes = read('notes.md').trim()
const bundled = read('dist/mac-arm64/Forma.app/Contents/Resources/runtime/updates.json')
const { date } = JSON.parse(bundled)
if (bundled !== JSON.stringify({ version, date, notes, history }, null, 2) + '\n')
  throw Error('설치 이력과 배포 내역이 다릅니다. previous.json과 notes.md를 확인한 뒤 다시 빌드하세요.')
const dmg = 'Forma-' + version + '-arm64.dmg'
const source = 'Forma-' + version + '-sources.zip'
const hash = (file) =>
  createHash('sha256')
    .update(readFileSync('dist/' + file))
    .digest('hex')
execFileSync('codesign', ['--verify', '--deep', '--strict', 'dist/mac-arm64/Forma.app'])
execFileSync('unzip', ['-tq', 'dist/' + source])
writeFileSync('dist/forma.json', JSON.stringify({ version, date, notes, history }, null, 2) + '\n')
writeFileSync(
  'dist/forma.rb',
  `cask "forma" do
  version "${version}"
  sha256 "${hash(dmg)}"

  url "https://github.com/723poil/homebrew-tap/releases/download/forma-v#{version}/Forma-#{version}-arm64.dmg"
  name "Forma"
  desc "Local design editor with a shared command-line interface"
  homepage "https://github.com/723poil/forma"

  depends_on arch: :arm64
  depends_on macos: :ventura

  app "Forma.app"
  binary "#{appdir}/Forma.app/Contents/Resources/runtime/forma"
end
`,
)
writeFileSync(
  'dist/release.md',
  notes +
    '\n\nmacOS 13 이상에서 사용하세요. Apple 공증을 받지 않아 실행이 차단될 수 있습니다.\n\n설치 명령은 `brew install --cask 723poil/tap/forma`입니다.\n\n' +
    [dmg, source].map((f) => '- `' + hash(f) + '` ' + f).join('\n') +
    '\n',
)
