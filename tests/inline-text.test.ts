import assert from 'node:assert/strict'
import test from 'node:test'
import { textRange } from '../src/text.ts'

test('F20 커서와 양쪽 선택 경계를 UTF-16 확장 자소 단위로 보정한다', () => {
  for (const cluster of ['👩‍💻', '한', 'e\u0301', '🇰🇷', '👍🏽']) {
    const s = '한2' + cluster + '끝'
    const end = s.length - 1
    for (let i = 3; i < end; i++) {
      assert.deepEqual(textRange(s, i, i), [end, end])
      assert.deepEqual(textRange(s, 1, i), [1, end])
      assert.deepEqual(textRange(s, i, s.length), [2, s.length])
    }
    assert.deepEqual(textRange(s, 2, end), [2, end])
    assert.deepEqual(textRange(s, end, end), [end, end])
  }
  assert.deepEqual(textRange('', 0, 0), [0, 0])
})
