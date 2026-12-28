import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare, type Doc } from '../src/model.ts'
import { draw } from '../src/render.ts'
import { textLayout } from '../src/text.ts'
import {
  alignParagraphs,
  editParagraphs,
  paragraphRange,
  validParagraphs,
  editStyles,
  formatRange,
  styleReader,
  textareaStyles,
  toggleBold,
  validStyles,
} from '../src/textStyles.ts'

const run = (start: number, end: number, weight = 700) => ({ start, end, weight })

test('F20 굵기 토글, 범위 분할과 병합, 기본 굵기 복귀', () => {
  const before = [run(0, 6)]
  assert.deepEqual(styleReader(before)(2, 2, 400), [])
  assert.deepEqual(toggleBold(before, 2, 2, 400), before)
  const split = toggleBold(before, 2, 4, 400)
  assert.deepEqual(split, [run(0, 2), run(4, 6)])
  assert.deepEqual(toggleBold(split, 1, 5, 400), before)
  assert.deepEqual(toggleBold(before, 0, 6, 400), [])
  assert.deepEqual(toggleBold([], 0, 1, 800), [run(0, 1, 400)])
  assert.deepEqual(toggleBold([run(0, 1, 400)], 0, 1, 800), [])
  assert.deepEqual(before, [run(0, 6)])
})

test('F20 입력한 위치에 따라 굵은 구간을 옮기고 결합 문자를 한 단위로 유지한다', () => {
  const styles = [run(1, 3)]
  assert.deepEqual(editStyles(styles, '한가나끝', '한가2나끝', 2), [run(1, 4)])
  assert.deepEqual(editStyles(styles, '한가나끝', '한👩‍💻끝', 1), [run(1, 6)])
  assert.deepEqual(editStyles(styles, '한가나끝', '한끝', 1), [])
  assert.deepEqual(editStyles([run(1, 2)], 'AAA', 'AAAA', 0), [run(2, 3)])
  assert.deepEqual(editStyles([run(1, 2)], 'AAA', 'AA', 1), [])
  assert.deepEqual(editStyles([run(0, 1)], 'e2', 'e\u03012', 1), [run(0, 2)])
  const crlf = '가\r\n\r\n끝'
  assert.deepEqual(textareaStyles(crlf, [run(5, 6)]), [run(3, 4)])
  assert.deepEqual(textareaStyles(crlf, [run(3, 4)], true), [run(5, 6)])
})

test('F20 확장 자소를 자르거나 겹친 범위, 잘못된 굵기와 다른 레이어 속성 거부', () => {
  const text = '한👩‍💻e\u0301'
  assert(validStyles(text, [run(1, 6), run(6, 8, 400)]))
  for (const styles of [
    [run(1, 2)],
    [run(1, 7)],
    [run(0, 0)],
    [run(-1, 1)],
    [run(0, 9)],
    [run(0, 1.1)],
    [run(0, 6), run(1, 8)],
    [run(6, 8), run(0, 1)],
    [run(1, 6, 99)],
    [run(1, 6, 901)],
    [{ ...run(0, 1), html: 'x' }],
  ]) {
    assert(!validStyles(text, styles))
  }
  const doc: Doc = {
    version: 1,
    name: '검사',
    pages: [{ id: 'page', name: '검사', children: [make('rect', { textStyles: [run(0, 1)] })] }],
  }
  assert.throws(() => prepare(doc), /textStyles/)
})

test('F20 자동 줄 경계의 생략한 공백과 개행 뒤에도 정확한 글자에 굵기를 출력한다', () => {
  const l = make('text', {
    text: '가나  다라\r\n마바',
    w: 34,
    fontSize: 16,
    textWrap: 'word',
    textStyles: [run(1, 5), run(9, 10)],
  })
  const lines = textLayout(l).lines
  assert.deepEqual(
    lines.map((line) => line.text),
    ['가나', '다라', '마바'],
  )
  const bold = (svg: string) =>
    [...svg.matchAll(/<tspan font-weight="700">([^<]*)<\/tspan>/g)].map((m) => m[1])
  assert.deepEqual(bold(draw(l)), ['나', '다', '바'])
  l.text = 'A<한\n글>&'
  l.textStyles = [run(1, 6)]
  l.textWrap = 'manual'
  assert.deepEqual(bold(draw(l)), ['&lt;한', '글&gt;'])
  assert.match(draw(l), /&amp;/)
})

test('F20 굵기만 바뀌어도 줄 수와 내용 맞춤 높이를 다시 계산한다', () => {
  const label = make('text', {
    text: 'iiiiiiii',
    fontSize: 32,
    weight: 400,
    w: 500,
    textWrap: 'word',
    heightMode: 'hug',
  })
  const doc: Doc = { version: 1, name: '검사', pages: [{ id: 'page', name: '검사', children: [label] }] }
  label.w = textLayout(label).lines[0].width! + 0.1
  prepare(doc)
  assert.equal(label.h, 40)
  label.textStyles = [run(0, 4)]
  prepare(doc)
  assert.equal(label.h, 80)
  label.textStyles[0].weight = 400
  prepare(doc)
  assert.equal(label.h, 40)
})

test('F20 CLI 원문과 함께 적용, 잘못된 범위는 원본 보존, 해제와 원문 교체', () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-styles-')),
    file = join(dir, 'work.json')
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        encoding: 'utf8',
        stdio: 'pipe',
        env: { ...process.env, FORMA_FILE: file },
      }),
    )
  const styles = JSON.stringify([run(2, 7)])
  cli('set', 'brand', '--text', '한2👩‍💻끝', '--text-styles', styles)
  assert.deepEqual(cli('get', 'brand').textStyles, [run(2, 7)])
  const before = readFileSync(file)
  assert.throws(() =>
    cli('set', 'brand', '--text-styles', JSON.stringify([{ start: 0, end: 1, font: 'Unknown' }])),
  )
  for (const color of ['red', '#fff', 'url(x)', '#fff000"']) {
    assert.throws(() =>
      cli('set', 'brand', '--text-styles', JSON.stringify([{ start: 0, end: 1, color }])),
    )
  }
  assert.throws(() => cli('set', 'brand', '--text-styles', JSON.stringify([run(2, 3)])))
  assert.throws(() => cli('set', 'brand', '--text', '짧게', '--text-styles', styles))
  assert.deepEqual(readFileSync(file), before)
  const svg = join(dir, 'title.svg')
  cli('export', svg, '--id', 'brand')
  assert.match(readFileSync(svg, 'utf8'), /한2<tspan font-weight="700">👩‍💻<\/tspan>끝/)
  const face = [{ start: 0, end: 4, font: 'Space Grotesk' }]
  cli('set', 'brand', '--text', 'Type 한글', '--text-styles', JSON.stringify(face))
  assert.deepEqual(cli('get', 'brand').textStyles, face)
  cli('export', svg, '--id', 'brand')
  assert.match(readFileSync(svg, 'utf8'), /font-family="Space Grotesk, Pretendard, sans-serif">Type</)
  cli('set', 'brand', '--text-styles', '[]')
  assert.equal(cli('get', 'brand').textStyles, undefined)
  cli('set', 'brand', '--text-styles', styles)
  cli('set', 'brand', '--text', '새 글')
  assert.equal(cli('get', 'brand').textStyles, undefined)
})

test('F20 겹친 선택에 밑줄, 색, 굵기를 독립적으로 적용하고 해제한다', () => {
  const color = '#1256ff'
  const first = formatRange([], 0, 5, { color })
  const second = formatRange(first, 1, 4, { underline: true })
  const third = toggleBold(second, 2, 5, 400)
  assert.deepEqual(third, [
    { start: 0, end: 1, color },
    { start: 1, end: 2, color, underline: true },
    { start: 2, end: 4, color, underline: true, weight: 700 },
    { start: 4, end: 5, color, weight: 700 },
  ])
  assert(validStyles('abcde', third))
  assert.deepEqual(editStyles(third, 'abcde', 'abcXde', 3)[2], { ...third[2], end: 5 })
  assert.deepEqual(toggleBold(third, 2, 5, 400), second)
  assert.deepEqual(formatRange(second, 1, 4, { underline: undefined }), first)
  assert.deepEqual(formatRange(first, 0, 5, { color: undefined }), [])
})

test('F20 범위 서체로 너비와 줄 바꿈을 다시 계산하고 다른 서식을 유지한다', () => {
  const label = make('text', { text: 'WWWiii', textWrap: 'word', font: 'Inter', fontSize: 32, w: 500 })
  const width = (text: string, font: string) => textLayout({ ...label, text, font }).lines[0].width!
  const original = width('WWWiii', 'Inter')
  const mixed = width('WWW', 'Space Grotesk') + width('iii', 'Inter')
  assert.notEqual(original, mixed)
  label.textStyles = [{ start: 0, end: 3, font: 'Space Grotesk' }]
  assert.equal(textLayout(label).lines[0].width, mixed)
  label.w = (original + mixed) / 2
  assert.equal(textLayout(label).lines.length, mixed > original ? 2 : 1)
  label.textStyles = undefined
  assert.equal(textLayout(label).lines.length, mixed > original ? 1 : 2)
  const style = [{ start: 0, end: 6, weight: 700, color: '#9345bc', underline: true as const }]
  const selection = formatRange(style, 1, 5, { font: 'Pretendard' })
  assert.equal(selection.length, 3)
  assert.deepEqual(formatRange(selection, 1, 5, { font: undefined }), style)
})

test('F20 문단 선택 경계, 빈 줄, 나누기와 합치기', () => {
  const text = '첫째\n둘째\n'
  assert.deepEqual(paragraphRange(text, 0, 3), [0, 0])
  assert.deepEqual(paragraphRange(text, 1, 4), [0, 1])
  assert.deepEqual(paragraphRange(text, 6, 6), [2, 2])
  const settings = alignParagraphs([], 1, 2, 'right')
  assert.deepEqual(settings, [null, 'right', 'right'])
  assert.deepEqual(alignParagraphs(settings, 0, 2, null), [])
  assert.deepEqual(editParagraphs(settings, text, '첫째\n둘\n째\n', 4), [
    null,
    'right',
    'right',
    'right',
  ])
  assert.deepEqual(editParagraphs(settings, text, '첫째둘째\n', 2), [null, 'right'])
  assert(validParagraphs('A\r\nB\r', ['left', 'center', 'right']))
  assert(!validParagraphs('A\r\nB', settings))
})

test('F20 자동 줄바꿈과 수동 줄바꿈은 문단마다 같은 기준점을 사용한다', () => {
  const l = make('text', {
    text: '첫\r\n가나 다라\n끝',
    textWrap: 'word',
    w: 34,
    fontSize: 16,
    paragraphAlign: [null, 'right', 'center'],
  })
  assert.deepEqual(
    textLayout(l).lines.map((v) => v.x),
    [0, 34, 34, 17],
  )
  assert.equal(draw(l).match(/text-anchor="end"/g)?.length, 2)
  l.paragraphAlign![1] = 'left'
  assert.deepEqual(
    textLayout(l).lines.map((v) => v.x),
    [0, 0, 0, 17],
  )
  l.textWrap = 'manual'
  assert.deepEqual(
    textLayout(l).lines.map((v) => [v.text, v.x]),
    [
      ['첫', 0],
      ['가나 다라', 0],
      ['끝', 17],
    ],
  )
})

test('F20 CLI 문단 정렬 저장, 잘못된 배열 거부와 문구 교체', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'forma-paragraph-')), 'work.json')
  const cli = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['cli.ts', ...args], {
        encoding: 'utf8',
        stdio: 'pipe',
        env: { ...process.env, FORMA_FILE: file },
      }),
    )
  cli('set', 'brand', '--text', '첫\n둘', '--paragraph-align', '[null,"right"]')
  assert.deepEqual(cli('get', 'brand').paragraphAlign, [null, 'right'])
  const before = readFileSync(file)
  for (const invalid of ['["justify"]', '[null,null,null]', '"left"', 'null']) {
    assert.throws(() => cli('set', 'brand', '--paragraph-align', invalid))
    assert.deepEqual(readFileSync(file), before)
  }
  cli('set', 'brand', '--text', '교체')
  assert.equal(cli('get', 'brand').paragraphAlign, undefined)
})
