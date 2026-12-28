import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { make, prepare } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { renderSVG } from '../application/export.ts'
import { serialize } from '../src/format.ts'
import { digest } from '../application/versions.ts'

const children = Array.from({ length: 3000 }, (_, i) =>
  make('rect', { id: 'tile' + i, x: (i % 60) * 100, y: Math.floor(i / 60) * 100, w: 90, h: 90 }),
)
const doc = prepare({ version: 1, name: '반복 작업', pages: [{ id: 'tiles', name: '타일', children }] })
const ids = children.filter((_, i) => i % 3 === 0).map((l) => l.id)
const initial = serialize(doc)
const results = {}
function measure(key, fn, signature) {
  const samples = []
  let hash = ''
  for (let i = 0; i < 6; i++) {
    const start = performance.now()
    const value = fn()
    const elapsed = performance.now() - start
    const next = digest(signature(value))
    if (i) {
      samples.push(elapsed)
      assert.equal(next, hash)
    }
    hash = next
  }
  results[key] = { medianMs: +samples.sort((a, b) => a - b)[2].toFixed(3), hash }
}
measure('set', () => apply(doc, [{ op: 'set', ids, props: { fill: '#114477' } }]).doc, serialize)
measure('remove', () => apply(doc, [{ op: 'remove', ids }]).doc, serialize)
measure(
  'export',
  () => renderSVG(children),
  (svg) => svg,
)
assert.equal(serialize(doc), initial)
console.log(JSON.stringify(results, null, 2))
