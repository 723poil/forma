import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import { unzipSync } from 'fflate'
import { spawn, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare } from '../src/model.ts'
import { write } from '../store.ts'
const dir = mkdtempSync(join(tmpdir(), 'forma-batch-'))
const env = {
  ...process.env,
  PORT: '4492',
  FORMA_FILE: join(dir, 'work.json'),
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
function card(id, x, w, h, label, color) {
  return make('frame', {
    id,
    x,
    w,
    h,
    name: '화면/01',
    fill: color,
    children: [
      make('text', {
        name: '제목',
        x: 30,
        y: 32,
        w: w - 60,
        h: 64,
        text: label,
        fontSize: 34,
        weight: 700,
        fill: '#ffffff',
        textWrap: 'word',
      }),
      make('group', {
        name: '마스크',
        maskId: id + '-cut',
        x: 30,
        y: 126,
        w: 164,
        h: 164,
        children: [
          make('ellipse', { id: id + '-cut', w: 164, h: 164 }),
          make('rect', { w: 164, h: 164, fill: '#ffd799' }),
          make('ellipse', { x: 66, y: 24, w: 132, h: 132, fill: '#ff9667' }),
        ],
      }),
      make('rect', {
        x: 30,
        y: h - 94,
        w: w - 60,
        h: 52,
        radius: 16,
        fill: '#ffffff',
        effects: [{ type: 'shadow', x: 0, y: 6, blur: 8, color: '#140554', opacity: 0.5 }],
      }),
    ],
  })
}
const doc = prepare({
  version: 1,
  name: '출력 비교',
  pages: [
    {
      id: 'p',
      name: '프로젝트',
      children: [
        card('phone', 0, 390, 844, '모바일 화면', '#5242a9'),
        card('wide', 430, 800, 440, '데스크톱 화면', '#13675e'),
        make('frame', {
          id: 'missing',
          x: 1280,
          w: 220,
          h: 240,
          name: '소개',
          children: [make('text', { font: 'local:Sample', text: '소개' })],
        }),
        make('frame', { id: 'huge', name: '큰 화면', w: 5000, h: 5000, hidden: true }),
      ],
    },
  ],
})
doc.pages.push({
  id: 'second',
  name: '추가',
  children: [{ ...doc.pages[0].children.pop(), hidden: false }],
})
write(doc, null, env.FORMA_FILE)
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
const before = raw()
const sizes = async (bytes) =>
  (await PDFDocument.load(bytes)).getPages().map((p) => [p.getWidth(), p.getHeight()])
const pixels = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
console.log(dir)
const cli = spawnSync(
  process.execPath,
  [
    'cli.ts',
    'export-batch',
    join(dir, 'cli'),
    '--ids',
    'phone,wide,huge,missing',
    '--formats',
    'png,pdf',
    '--scales',
    '2',
  ],
  { env, encoding: 'utf8' },
)
assert.equal(cli.status, 1, cli.stderr)
const result = JSON.parse(cli.stdout)
assert.deepEqual(result.retry, ['huge', 'missing'], cli.stdout)
assert.deepEqual(await sizes(readFileSync(join(dir, 'cli', '출력 비교.pdf'))), [
  [390, 844],
  [800, 440],
])
assert.deepEqual(pixels(readFileSync(join(dir, 'cli', '화면_01@2x.png'))), [780, 1688])
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((ok, fail) => {
    server.stdout.once('data', ok)
    server.once('exit', () => fail(Error('server exit')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(8000)
  console.log(browser.version())
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  const front = async (l) =>
    assert(
      await l.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    )
  const download = async () => {
    const event = page.waitForEvent('download', { timeout: 25000 })
    await button('내보내기 시작').click()
    const item = await event
    await item.saveAs(join(dir, item.suggestedFilename()))
    return readFileSync(join(dir, item.suggestedFilename()))
  }
  await page.goto('http://127.0.0.1:' + env.PORT)
  await button('내보내기').click()
  await button('일괄 내보내기').click()
  await field('화면/01 (wide)').check()
  await button('wide 위로').click()
  await field('소개 (missing)').check()
  await field('2x').check()
  await field('SVG').check()
  await field('PDF').check()
  await field('접미사').fill('_시안')
  await front(button('내보내기 시작'))
  await snap('choices')
  const files = unzipSync(await download())
  assert.equal(Object.keys(files).length, 9)
  const pdf = files['출력 비교_시안.pdf']
  assert.deepEqual(await sizes(pdf), [
    [800, 440],
    [390, 844],
  ])
  writeFileSync(join(dir, 'reversed.pdf'), pdf)
  assert.deepEqual(pixels(Buffer.from(files['화면_01_시안@2x-2.png'])), [780, 1688])
  assert.match(Buffer.from(files['화면_01_시안@2x.svg']).toString(), /width="1600" height="880"/)
  await page
    .getByText(/글꼴 누락/)
    .first()
    .waitFor()
  await page.locator('.batch-list').hover()
  await page.mouse.wheel(0, 1000)
  await page.waitForFunction(() => document.querySelector('.batch-list').scrollTop > 0)
  await snap('results')
  await button('실패 항목 선택').click()
  assert(await field('소개 (missing)').isChecked())
  assert(!(await field('화면/01 (wide)').isChecked()))
  await field('누락된 글꼴 대체').check()
  await field('SVG').uncheck()
  await field('PNG').uncheck()
  await page.setViewportSize({ width: 390, height: 760 })
  await front(button('내보내기 시작'))
  await snap('mobile')
  assert.deepEqual(await sizes(await download()), [[220, 240]])
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })
  await button('내보내기').click()
  await field('파일 형식').selectOption('PDF')
  assert(await field('PDF').isChecked())
  assert(!(await field('PNG').isChecked()))
  assert.deepEqual(await sizes(await download()), [[390, 844]])
  await page.keyboard.press('Escape')
  assert.equal(raw(), before)
  assert.deepEqual(errors, [])
  console.log('F28 passed')
} finally {
  await browser?.close()
  server.kill()
}
