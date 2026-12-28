import type { Box, Layer } from './model.ts'

// Four by four tiles per surface, at most six surfaces under 25M pixels.
export const tileSize = 504
export type Tile = { x: number; y: number; scale: number }
export type TileRequest =
  { id: number; tile: Tile; columns: number; layers?: Layer[] } | { drop: number }

export function tileGrid(area: Box, ratio: number) {
  const limit = tileSize * 3
  const scale = Math.min(ratio, limit / area.w, limit / area.h)
  const cols = Math.min(4, Math.ceil((area.w * scale) / tileSize) + 1)
  const rows = Math.min(4, Math.ceil((area.h * scale) / tileSize) + 1)
  const x = Math.floor((area.x * scale) / tileSize) * tileSize
  const y = Math.floor((area.y * scale) / tileSize) * tileSize
  const tiles: Tile[] = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) tiles.push({ x: x + i * tileSize, y: y + j * tileSize, scale })
  const distance = (t: Tile) =>
    (t.x + tileSize / 2 - (area.x + area.w / 2) * scale) ** 2 +
    (t.y + tileSize / 2 - (area.y + area.h / 2) * scale) ** 2
  tiles.sort((a, b) => distance(a) - distance(b))
  return { x, y, scale, width: cols * tileSize, height: rows * tileSize, tiles }
}

// Neighbouring tiles share traversal, clipping and one bitmap transfer.
// A hole in a row is already painted, so never include it in the batch.
export function tileRow(pending: Tile[]) {
  const center = pending[0]
  const row = pending.filter((t) => t.y === center.y).sort((a, b) => a.x - b.x)
  let first = row.indexOf(center),
    last = first
  while (first > 0 && row[first].x - row[first - 1].x === tileSize) first--
  while (last + 1 < row.length && row[last + 1].x - row[last].x === tileSize) last++
  return row.slice(first, last + 1)
}
