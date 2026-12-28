import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { access, configure } from '../application/access.ts'
import { make } from '../src/model.ts'
import { changeLibrary } from '../src/library.ts'
import { write, readExisting } from '../store.ts'

const dir = mkdtempSync(join(tmpdir(), 'forma-tokens-'))
const editor = join(dir, 'editor.json')
const file = join(dir, 'cli.json')
const env = {
  ...process.env,
  PORT: '4434',
  FORMA_FILE: editor,
  FORMA_DESIGN_FILE: join(dir, 'forma.json'),
}
delete env.FORMA_PROJECT
delete env.FORMA_COPY
copyFileSync('projects/forma.json', env.FORMA_DESIGN_FILE)
function buttonFrame(id, text) {
  return make('frame', {
    id,
    name: text,
    w: 180,
    h: 40,
    radius: 10,
    fill: '#ffffff',
    children: [
      make('text', {
        id: id + '-label',
        name: '버튼 문구',
        x: 10,
        y: 10,
        w: 160,
        h: 20,
        fontSize: 14,
        align: 'center',
        text,
        fill: '#ffffff',
      }),
    ],
  })
}
const stack = make('frame', {
  id: 'actions',
  name: '주요 동작',
  x: 240,
  w: 180,
  layout: 'vertical',
  heightMode: 'hug',
  children: [buttonFrame('buy', '구매하기'), buttonFrame('save', '저장하기')],
})
const token = (id, token) => ({ op: 'token', id, token })
const bind = (id, token, slot = 'background') => ({ op: 'bind', id, token, slot })
const brand = { type: 'color', name: '대표 색', value: '#714757', dark: '#e2b5c6' }
const gap = { type: 'space', name: '버튼 사이', value: 12 }
const initial = changeLibrary(
  {
    version: 1,
    name: '버튼 모음',
    pages: [{ id: 'home', name: '홈', children: [buttonFrame('cancel', '취소하기'), stack] }],
  },
  [
    { op: 'init' },
    token('brand', brand),
    token('button-color', { type: 'color', name: '버튼 배경', alias: 'brand' }),
    token('button-gap', gap),
    token('button-height', { type: 'size', name: '버튼 높이', value: 40 }),
    token('button-radius', { type: 'radius', name: '버튼 반경', value: 10 }),
    ...['buy', 'save', 'cancel'].flatMap((id) => [
      bind(id, 'button-height', 'height'),
      bind(id, 'button-radius', 'radius'),
    ]),
    bind('buy', 'button-color'),
    bind('save', 'button-color'),
    bind('actions', 'button-gap', 'gap'),
  ],
)
write(initial, null, editor)
copyFileSync(editor, file)
const policy = access(file)
configure(file, { ...policy, allowed: [...policy.allowed, 'library'] })
const cli = (args, ops) =>
  JSON.parse(
    execFileSync(process.execPath, ['cli.ts', ...args], {
      env: { ...env, FORMA_FILE: file },
      input: JSON.stringify(ops),
      encoding: 'utf8',
      stdio: 'pipe',
    }),
  )
const change = (revision, ops) => cli(['library-apply', '-', '--revision', revision], ops)
const server = spawn(process.execPath, ['server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve)
    server.once('exit', () => reject(Error('server stopped')))
  })
  browser = await chromium.launch({ channel: 'chrome' })
  console.log(dir, browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const origin = 'http://127.0.0.1:' + env.PORT
  const api = origin + '/api/library?project=workspace'
  const get = async () => (await page.request.get(api)).json()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const pick = (name) => page.locator('.library-results').getByText(name, { exact: true }).click()
  const raw = () => readFileSync(editor, 'utf8')
  const refs = async (id) => {
    const actual = await page.locator('.library-refs button').allTextContents()
    const result = cli(['tokens', id])
    assert.deepEqual(actual, result.uses)
    assert.equal(result.revision, revision)
    return actual
  }
  let revision = readExisting(editor).revision
  const original = revision
  async function compare(op, label = '변경 적용') {
    const pending = page.waitForResponse(
      (r) => r.url().includes('/api/document') && r.request().method() === 'PUT',
    )
    await button(label).click()
    const response = await pending
    assert.equal(response.status(), 200)
    await page.locator('.saved').getByText('로컬 저장됨').waitFor()
    const result = change(revision, [op])
    const current = await get()
    const tokens = cli(['tokens'])
    assert.notEqual(current.revision, revision)
    assert.equal(current.revision, result.revision)
    assert.equal(current.revision, tokens.revision)
    assert.equal(current.revision, (await response.json()).revision)
    assert.deepEqual(current.tokens, tokens.tokens)
    assert.deepEqual(current.uses, tokens.uses)
    assert.equal(raw(), readFileSync(file, 'utf8'))
    revision = current.revision
    console.log(op.id, label, revision.slice(0, 12))
  }
  await page.goto(origin)
  await button('라이브러리').click()
  await pick('버튼 배경')
  assert.equal(cli(['tokens']).revision, original)
  await field('선택 속성').selectOption('background')
  await compare(bind('cancel', 'button-color'), '선택에 연결')
  const two = ['layer:buy.background', 'layer:save.background']
  assert.deepEqual(await refs('button-color'), ['layer:cancel.background', ...two])
  await compare(bind('cancel', null), '연결 해제')
  assert.deepEqual(await refs('button-color'), two)
  await pick('대표 색')
  const renamed = { ...brand, name: '결제 색' }
  await field('정의 이름').fill(renamed.name)
  await compare(token('brand', renamed))
  assert.deepEqual(await refs('brand'), ['alias:button-color'])
  const updated = { ...renamed, value: '#245580' }
  await field('라이트 색상').fill(updated.value)
  await compare(token('brand', updated))
  await pick('버튼 배경')
  assert.deepEqual(await refs('button-color'), two)
  assert.equal(cli(['tokens', 'button-color']).value, updated.value)
  assert(await button('정의 삭제').isDisabled())
  for (const id of ['buy', 'save', 'cancel']) {
    const color = id === 'cancel' ? brand.value : updated.value
    assert.equal(cli(['get', id]).fill, color)
    assert.equal(
      await page
        .locator('[data-layer="' + id + '"] > rect')
        .first()
        .getAttribute('fill'),
      color,
    )
  }
  await page.locator('.library-refs').scrollIntoViewIfNeeded()
  await page.mouse.move(10, 10)
  await page.screenshot({ path: join(dir, 'token-uses.png'), animations: 'disabled' })
  await pick('버튼 사이')
  const height = cli(['get', 'actions']).h
  await field('토큰 값').fill('28')
  await compare(token('button-gap', { ...gap, value: 28 }))
  assert.equal(cli(['get', 'actions']).h, height + 16)
  assert.deepEqual(await refs('button-gap'), ['layer:actions.gap'])
  console.log('height', height, height + 16)
  for (const [slot, type, name, value] of [
    ['radius', 'radius', '버튼 반경', 16],
    ['height', 'size', '버튼 높이', 48],
  ]) {
    await pick(name)
    await field('토큰 값').fill(String(value))
    const id = 'button-' + slot
    await compare(token(id, { type, name, value }))
    assert.deepEqual(
      await refs(id),
      ['cancel', 'buy', 'save'].map((key) => 'layer:' + key + '.' + slot),
    )
    for (const key of ['cancel', 'buy', 'save']) {
      const rect = page.locator('[data-layer="' + key + '"] > rect').first()
      assert.equal(await rect.getAttribute(slot === 'radius' ? 'rx' : 'height'), String(value))
    }
  }
  assert.equal(cli(['get', 'actions']).h, 124)
  const before = raw()
  await pick('결제 색')
  await field('별칭 대상').selectOption('button-color')
  await button('변경 적용').click()
  await page.getByRole('alert').filter({ hasText: '순환' }).waitFor()
  assert.equal(raw(), before)
  const valid = token('button-gap', gap)
  for (const [invalid, reason] of [
    [token('brand', { type: 'color', alias: 'button-color' }), /순환/],
    [token('brand', { type: 'color', alias: 'button-gap' }), /타입/],
    [{ op: 'deleteToken', id: 'button-color' }, /토큰|속성|연결/],
  ]) {
    assert.throws(() => change(revision, [valid, invalid]), reason)
    const response = await page.request.post(api, {
      headers: { Origin: origin },
      data: { revision, ops: [valid, invalid] },
    })
    assert.equal(response.status(), 400)
    assert.equal(raw(), before)
    assert.equal(readFileSync(file, 'utf8'), before)
  }
  assert.throws(() => change(original, [valid]))
  assert.equal(
    (
      await page.request.post(api, {
        headers: { Origin: origin },
        data: { revision: original, ops: [valid] },
      })
    ).status(),
    409,
  )
  assert.equal((await get()).revision, revision)
  assert.equal(cli(['tokens']).revision, revision)
  assert.equal(raw(), before)
  assert.equal(readFileSync(file, 'utf8'), before)
  await page.reload()
  await page.locator('g[data-layer="actions"]').waitFor()
  await button('라이브러리').click()
  await pick('버튼 배경')
  assert.deepEqual(await refs('button-color'), two)
  assert.equal((await get()).revision, revision)
  assert.deepEqual(errors, [])
  console.log('F21 passed')
} finally {
  await browser?.close()
  server.kill()
}
