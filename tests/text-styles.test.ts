import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { make, prepare, type Doc } from '../src/model.ts'
import { draw } from '../src/render.ts'
import { textLayout } from '../src/text.ts'
import { editStyles, styleReader, textareaStyles, toggleBold, validStyles } from '../src/textStyles.ts'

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
  assert.throws(() => cli('set', 'brand', '--text-styles', JSON.stringify([run(2, 3)])))
  assert.throws(() => cli('set', 'brand', '--text', '짧게', '--text-styles', styles))
  assert.deepEqual(readFileSync(file), before)
  const svg = join(dir, 'title.svg')
  cli('export', svg, '--id', 'brand')
  assert.match(readFileSync(svg, 'utf8'), /한2<tspan font-weight="700">👩‍💻<\/tspan>끝/)
  cli('set', 'brand', '--text-styles', '[]')
  assert.equal(cli('get', 'brand').textStyles, undefined)
  cli('set', 'brand', '--text-styles', styles)
  cli('set', 'brand', '--text', '새 글')
  assert.equal(cli('get', 'brand').textStyles, undefined)
})
