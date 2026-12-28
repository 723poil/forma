import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tileGrid, tileSize, tileRow } from '../src/tiles.ts'

test('F12 타일이 음수 좌표와 소수 배율의 화면 전체를 덮고 보관 한도를 지킨다', () => {
  for (const ratio of [0.03, 0.09, 0.18, 0.36, 0.54]) {
    for (const w of [350, 1450, 10728, 54000]) {
      const area = { x: -5678.25, y: 412.5, w, h: 13055.4 }
      const grid = tileGrid(area, ratio)
      assert(grid.x <= area.x * grid.scale && grid.y <= area.y * grid.scale)
      assert(grid.x + grid.width >= (area.x + area.w) * grid.scale)
      assert(grid.y + grid.height >= (area.y + area.h) * grid.scale)
      assert(grid.width * grid.height * 6 <= 25_000_000)
      assert.equal(grid.width * grid.height, grid.tiles.length * tileSize ** 2)
      assert.equal(new Set(grid.tiles.map((t) => t.x + ',' + t.y)).size, grid.tiles.length)
    }
  }
})
test('F12 한 칸 이동하면 타일 한 열만 교체한다', () => {
  const area = { x: -640, y: 0, w: 12000, h: 12000 }
  const a = tileGrid(area, 0.09)
  const b = tileGrid({ ...area, x: area.x + tileSize / a.scale }, 0.09)
  const fresh = b.tiles.filter((t) => !a.tiles.some((old) => old.x === t.x && old.y === t.y))
  assert.equal(fresh.length, b.height / tileSize)
  assert(fresh.every((t) => t.x === a.x + a.width))
})

test('F12 이미 그린 칸을 피해 가운데 칸과 이어진 행만 묶는다', () => {
  const tiles = [2, 0, 3, 4].map((i) => ({ x: i * tileSize, y: 0, scale: 1 }))
  assert.deepEqual(tileRow(tiles), [tiles[0], tiles[2], tiles[3]])
})
