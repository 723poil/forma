import test from 'node:test'
import assert from 'node:assert/strict'
import { make, prepare, type Doc } from '../src/model.ts'
import { textLayout } from '../src/text.ts'
import { draw } from '../src/render.ts'

const original = '이용약관을 확인하고 동의합니다'
function example(text = original) {
  const label = make('text', {
    text,
    fontSize: 16,
    leading: 1.5,
    textWrap: 'word',
    widthMode: 'fill',
    heightMode: 'hug',
  })
  const button = make('rect', { h: 48, widthMode: 'fill' })
  const card = make('frame', {
    layout: 'vertical',
    padding: 24,
    gap: 12,
    heightMode: 'hug',
    children: [label, button],
  })
  const doc: Doc = { version: 1, name: '가입', pages: [{ id: 'test', name: '약관', children: [card] }] }
  return { doc, label, button, card }
}

test('너비 배분 후 줄을 계산하고 원문과 기존 문서의 수동 줄 경계를 유지한다', () => {
  const { doc, label, button, card } = example()
  for (const w of [390, 136, 390]) {
    card.w = w
    prepare(doc)
    const narrow = w === 136
    assert.deepEqual([label.h, button.y, card.h], narrow ? [72, 108, 180] : [24, 60, 132])
    assert.deepEqual(
      textLayout(label).lines.map((line) => line.text),
      narrow ? original.split(' ') : [original],
    )
    assert.equal(label.text, original)
    const json = JSON.stringify(doc)
    assert.equal(JSON.stringify(prepare(JSON.parse(json))), json)
    assert.doesNotMatch(json, /"lines"/)
  }
  card.w = 136
  delete label.textWrap
  prepare(doc)
  assert.equal(label.h, 24)
  assert.doesNotMatch(JSON.stringify(doc), /textWrap/)
  assert.doesNotMatch(draw(label), /Pretendard|textLength|clipPath/)
  label.textWrap = 'manual'
  label.text = '첫 줄\n둘째 줄\n셋째 줄'
  prepare(doc)
  assert.deepEqual([label.h, button.y, card.h], [72, 108, 180])
})

test('빈 줄, 강제 개행, 영문 어절, 숫자, URL, 이모지와 결합 문자를 보존한다', () => {
  const { label } = example('\n가\r\n\n나\n')
  const lines = () => textLayout(label).lines.map((line) => line.text)
  assert.deepEqual(lines(), ['', '가', '', '나', ''])
  label.text = '한글 Forma 2026 🧑‍💻 https://example.com/verylongpath'
  label.w = 88
  assert.deepEqual(lines().slice(0, 2), ['한글 Forma', '2026 🧑‍💻'])
  assert.equal(lines().slice(2).join(''), 'https://example.com/verylongpath')
  assert(textLayout(label).lines.every((line) => line.width! <= 88))
  label.w = 1
  const clusters = ['한', 'a\u0301', '👩🏽‍💻', '🇰🇷', '👨‍👩‍👧‍👦']
  label.text = clusters.join('')
  assert.deepEqual(lines(), clusters)
  label.text = ''
  assert.deepEqual(lines(), [''])
  label.text = 'a  b'
  label.w = 80
  assert.deepEqual(lines(), ['a  b'])
})

test('서체, 자간, 굵기, 정렬 변경은 즉시 다시 측정한다', () => {
  const { label } = example('WWW')
  label.w = 46
  assert.equal(textLayout(label).lines.length, 2)
  label.text = 'iii'
  assert.equal(textLayout(label).lines.length, 1)
  label.text = 'WWW'
  label.weight = 100
  assert.equal(textLayout(label).lines.length, 1)
  label.tracking = 2
  assert.equal(textLayout(label).lines.length, 2)
  label.font = 'Space Grotesk'
  label.tracking = 0
  label.align = 'right'
  assert.equal(textLayout(label).lines[0].x, 46)
  label.align = 'center'
  assert.equal(textLayout(label).lines[0].x, 23)
  label.font = 'Malgun Gothic'
  assert.equal(textLayout(label).font, 'Pretendard')
  assert.match(draw(label), /font-family="Pretendard, sans-serif"/)
})

test('고정 높이에서 잘림, 중첩 가로 채우기에서 높이 전파', () => {
  const { doc, label, button, card } = example()
  card.w = 136
  label.heightMode = 'fixed'
  label.h = 24
  prepare(doc)
  assert.equal(button.y, 60)
  assert.match(draw(label), /clipPath/)
  label.heightMode = 'hug'
  const row = make('frame', {
    layout: 'horizontal',
    widthMode: 'fill',
    heightMode: 'hug',
    children: [label],
  })
  card.children = [row, button]
  prepare(doc)
  assert.deepEqual([row.w, row.h, button.y, card.h], [88, 72, 108, 180])
  assert.doesNotMatch(draw(label), /clipPath/)
})
