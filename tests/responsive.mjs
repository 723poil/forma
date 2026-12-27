import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'forma-responsive-'))
console.log(dir)
const env = { ...process.env, PORT: '4401', FORMA_FILE: join(dir, 'screen.json') }
const cli = (...args) =>
  JSON.parse(execFileSync(process.execPath, ['cli.ts', ...args], { env, encoding: 'utf8' }))
const raw = () => readFileSync(env.FORMA_FILE, 'utf8')
cli('apply', 'examples/responsive.json')
cli('set', 'nav-close', '--pin-x', 'none')
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(6500)
  const errors = []
  let writes = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'PUT') writes++
  })
  const screen = 'signup-screen'
  const layer = (id) => page.locator('g[data-layer="' + id + '"]')
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const snap = (name) => page.screenshot({ path: join(dir, name + '.png') })
  const select = (name) => page.locator('.row').getByText(name, { exact: true }).click()
  const front = async (el) => {
    await el.hover()
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      }),
    )
  }
  const save = async (action) => {
    const [r] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'PUT'),
      action(),
    ])
    assert.equal(r.status(), 200)
    await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  }
  const open = () => page.getByTitle('미리보기', { exact: true }).click()
  const apply = button('크기 적용')
  const modal = page.locator('.dialog.preview')
  const pw = field('미리보기 너비'),
    ph = field('미리보기 높이')
  const setSize = async (w, h) => {
    await pw.fill(String(w))
    await ph.fill(String(h))
  }
  const trial = async (w, h, x, bar, title, progress, btnY, cardW, words) => {
    assert.equal(await modal.locator('svg[viewBox]').last().getAttribute('viewBox'), `0 0 ${w} ${h}`)
    const data = await modal.evaluate((el) => {
      const root = el.querySelector('#preview-clip-signup-screen').closest('g')
      const children = Array.from(root.querySelectorAll(':scope > g > g'))
      const xy = (g) => [g.transform.baseVal[0].matrix.e, g.transform.baseVal[0].matrix.f]
      const width = (g) => g.querySelector(':scope > rect').width.baseVal.value
      const card = children[5]
      const texts = card.querySelectorAll('text')
      return {
        start: xy(children[0])[0],
        title: xy(children[1])[0],
        end: xy(children[2])[0],
        bar: width(children[3]),
        progress: [xy(children[4])[0], width(children[4])],
        btn: xy(children[6])[1],
        card: width(card),
        cardH: card.querySelector(':scope > rect').height.baseVal.value,
        copyX: xy(texts[1].closest('g'))[0],
        copy: [...texts[1].querySelectorAll('tspan')].map((t) => t.textContent),
        dot: xy(card.querySelector('ellipse').closest('g')),
      }
    })
    assert.deepEqual(data, {
      start: 16,
      title,
      end: x,
      bar,
      progress,
      btn: btnY,
      card: cardW,
      cardH: 40 + words.length * 24,
      copyX: cardW === 240 ? 126 : 132,
      copy: words,
      dot: [cardW - 16, 24 * words.length + 24],
    })
    console.log('preview', w, h, data)
  }
  await page.goto('http://127.0.0.1:4401/')
  const showPage = () => page.getByText('반응형 예제', { exact: true }).click()
  await showPage()
  await select('닫기 버튼')
  const pin = field('가로 고정점')
  await front(pin)
  await front(field('세로 고정점'))
  assert.equal(await pin.inputValue(), '')
  await save(() => pin.selectOption('end'))
  assert.deepEqual(cli('get', 'nav-close').pinBaseX, { parent: 390, start: 350, size: 24 })
  await snap('pins')
  await layer('policy-copy').click()
  assert.equal(await pin.count(), 0)
  await layer('policy-dot').click()
  assert.equal(await pin.inputValue(), 'end')
  await save(() => page.getByTitle('절대 위치', { exact: true }).click())
  assert.equal(await pin.count(), 0)
  assert.equal(cli('get', 'policy-dot').pinX, undefined)
  await save(() => page.keyboard.press('Control+z'))
  await select('가입 화면')
  const before = raw(),
    rev = cli('list').revision,
    initialWrites = writes
  await open()
  await front(pw)
  await front(ph)
  await front(button('초기화'))
  await pw.fill('0')
  assert(await apply.isDisabled())
  await modal.getByText('크기는 1~50000px로 입력하세요.').waitFor()
  const original = '이용약관을 확인하고 동의합니다'
  await setSize(430, 400)
  await front(apply)
  await trial(430, 400, 390, 390, 165, [43, 86], 340, 390, [original])
  await page.evaluate(() => document.fonts.ready)
  await snap('wide')
  await setSize(300, 360)
  await trial(300, 360, 260, 260, 100, [30, 60], 300, 260, original.split(' '))
  await snap('narrow')
  await setSize(250, 360)
  await trial(250, 360, 210, 210, 75, [25, 50], 300, 240, original.split(' '))
  assert.equal(await layer('nav-close').getAttribute('transform'), 'translate(350 20)')
  await page.setViewportSize({ width: 802, height: 720 })
  await front(apply)
  await front(pw)
  assert.equal(await modal.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await button('초기화').click()
  assert(await apply.isDisabled())
  assert.equal(await pw.inputValue(), '390')
  await setSize(430, 400)
  await trial(430, 400, 390, 390, 165, [43, 86], 340, 390, [original])
  await page.keyboard.press('Escape')
  assert.equal(await modal.count(), 0)
  assert.equal(writes, initialWrites)
  assert.equal(raw(), before)
  assert.equal(cli('preview', screen, '--w', '300').revision, rev)
  assert.equal(raw(), before)
  await page.setViewportSize({ width: 1280, height: 800 })
  await open()
  await setSize(430, 400)
  const expected = cli('preview', screen, '--w', '430', '--h', '400').frame
  await save(() => apply.click())
  assert.deepEqual(cli('get', screen), expected)
  assert.equal(writes, initialWrites + 1)
  await save(() => page.keyboard.press('Control+z'))
  assert.equal(raw(), before)
  await save(() => page.keyboard.press('Control+Shift+z'))
  await page.reload()
  await showPage()
  assert.equal(await layer('nav-close').getAttribute('transform'), 'translate(390 20)')
  await select('가입 화면')
  const download = async (format) => {
    await button('내보내기').click()
    await page.locator('.dialog.export select').first().selectOption(format)
    const pending = page.waitForEvent('download')
    await button(format + ' 내보내기').click()
    const path = join(dir, 'screen.' + format.toLowerCase())
    await (await pending).saveAs(path)
    return path
  }
  const png = readFileSync(await download('PNG'))
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [430, 400])
  const browserSvg = await download('SVG'),
    cliSvg = join(dir, 'cli.svg')
  cli('export', cliSvg, '--id', screen)
  for (const path of [browserSvg, cliSvg]) {
    const svg = readFileSync(path, 'utf8')
    assert.match(svg, /translate\(390 20\)/)
    assert.match(svg, /translate\(20 340\)/)
    assert(svg.includes(original))
  }
  await layer('nav-close').click()
  await save(() => page.keyboard.press('ArrowLeft'))
  await page.locator('.saved').filter({ hasText: '로컬 저장됨' }).waitFor()
  assert.equal(cli('get', 'nav-close').pinBaseX.start, 389)
  const rect = await layer('nav-close').locator(':scope > rect').boundingBox()
  await page.mouse.move(rect.x + 12, rect.y + 12)
  await page.mouse.down()
  await page.mouse.move(rect.x + 2, rect.y + 12, { steps: 5 })
  assert.equal(cli('get', 'nav-close').x, 389)
  await save(() => page.mouse.up())
  assert.equal(cli('get', 'nav-close').pinBaseX.start, 379)
  assert.equal(cli('preview', screen, '--w', '390').frame.children[2].x, 339)
  await select('가입 화면')
  const resize = async (w) =>
    save(async () => {
      const input = field('너비')
      await input.fill(String(w))
      await input.press('Enter')
    })
  const baseline = cli('get', screen)
  for (let i = 0; i < 10; i++) {
    await resize(303.75)
    await resize(430)
  }
  assert.deepEqual(cli('get', screen), baseline)
  await select('닫기 버튼')
  await page.locator('.right').hover()
  await page.mouse.wheel(0, 240)
  await page.waitForFunction(() => document.querySelector('.right').scrollTop > 0)
  await front(pin)
  await select('가입 화면')
  const lockButton = (name) => page.locator('.right').getByTitle(name, { exact: true })
  await save(() => lockButton('잠금').click())
  const locked = raw()
  await open()
  await setSize(390, 360)
  assert(await apply.isDisabled())
  assert.match(await modal.locator('output').innerText(), /잠김/)
  await page.keyboard.press('Escape')
  assert.equal(raw(), locked)
  await save(() => lockButton('잠금 해제').click())
  await open()
  await setSize(390, 360)
  cli('set', screen, '--w', '412')
  const conflict = page.waitForResponse((r) => r.status() === 409)
  await apply.click()
  await conflict
  await page.locator('.warning').waitFor()
  assert.equal(cli('get', screen).w, 412)
  assert.deepEqual(errors, [])
  console.log('F03 preview isolation, apply, undo/redo, exports, drag, 10 round trips and 409 passed')
} finally {
  await browser?.close()
  server.kill()
}
