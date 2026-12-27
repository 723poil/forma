import { SaxesParser } from 'saxes'
import { bounds, make, type Layer, validate } from './model.ts'
import { parsePath, type VectorPath } from './vectorPath.ts'

export const svgLimit = 1024 * 1024
const fields: Record<string, string[]> = {
  svg: ['xmlns', 'viewBox', 'width', 'height'],
  g: [],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polygon: ['points'],
  polyline: ['points'],
  path: ['d'],
}
const presentation = ['fill', 'stroke', 'stroke-width', 'fill-rule', 'stroke-linecap', 'stroke-linejoin']
type Attrs = Record<string, string>
type Node = { tag: string; attrs: Attrs; children: Node[] }
function reject(reason: string): never {
  throw Error('SVG 가져오기 실패 (' + reason + ')')
}

function readXML(xml: string) {
  const parser = new SaxesParser({ xmlns: false })
  const stack: Node[] = []
  let root: Node | undefined,
    count = 0
  parser.on('error', () => reject('XML 형식을 확인하세요.'))
  parser.on('doctype', () => reject('문서 형식 선언을 사용할 수 없습니다.'))
  parser.on('processinginstruction', () => reject('처리 명령을 사용할 수 없습니다.'))
  parser.on('cdata', () => reject('CDATA를 사용할 수 없습니다.'))
  parser.on('xmldecl', (d) => {
    if (d.encoding && d.encoding.toLowerCase() !== 'utf-8') reject('UTF-8로 저장하세요.')
  })
  parser.on('text', (text) => {
    if (text.trim()) reject('문자 내용은 지원하지 않습니다.')
  })
  parser.on('opentag', ({ name: tag, attributes: attrs }) => {
    if (++count > 2000 || stack.length >= 24) reject('요소 수나 중첩 깊이를 줄이세요.')
    const parent = stack.at(-1)
    if (
      !Object.hasOwn(fields, tag) ||
      (parent ? tag === 'svg' || !['svg', 'g'].includes(parent.tag) : tag !== 'svg')
    )
      reject('지원하지 않는 요소 ' + tag.slice(0, 50))
    for (const key of Object.keys(attrs)) {
      if (!fields[tag].includes(key) && !presentation.includes(key) && !['id', 'opacity'].includes(key))
        reject('지원하지 않는 속성 ' + key.slice(0, 50))
    }
    if (attrs.xmlns !== undefined && attrs.xmlns !== 'http://www.w3.org/2000/svg')
      reject('SVG 네임스페이스를 확인하세요.')
    const node = { tag, attrs, children: [] }
    if (parent) parent.children.push(node)
    else root = node
    stack.push(node)
  })
  parser.on('closetag', () => {
    stack.pop()
  })
  parser.write(xml).close()
  return root ?? reject('svg 요소가 필요합니다.')
}

function number(value: string | undefined, fallback?: number) {
  if (value === undefined && fallback !== undefined) return fallback
  if (
    !value ||
    value.length > 64 ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()) ||
    Math.abs(Number(value)) > 1e6
  )
    reject('숫자를 확인하세요.')
  return Number(value)
}
function list(value: string) {
  if (value.length > 65536) reject('좌표 목록이 너무 깁니다.')
  return value
    .trim()
    .split(/\s*,\s*|\s+/)
    .map((v) => number(v))
}
function color(value: string) {
  if (value === 'none' || /^#[\da-f]{6}$/i.test(value)) return value
  if (/^#[\da-f]{3}$/i.test(value))
    return (
      '#' +
      value
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('')
    )
  if (value === 'black') return '#000000'
  if (value === 'white') return '#ffffff'
  return reject('단색이나 none만 사용할 수 있습니다.')
}
type Style = Pick<Layer, 'fill' | 'stroke' | 'strokeWidth'> & Pick<VectorPath, 'cap' | 'join' | 'rule'>
function style(a: Attrs, parent: Style): Style {
  const rule = a['fill-rule'] ?? parent.rule,
    cap = a['stroke-linecap'] ?? parent.cap,
    join = a['stroke-linejoin'] ?? parent.join
  if (
    (rule !== 'evenodd' && rule !== 'nonzero') ||
    (cap !== 'round' && cap !== 'butt' && cap !== 'square') ||
    (join !== 'miter' && join !== 'round' && join !== 'bevel')
  )
    reject('선이나 채우기 속성을 확인하세요.')
  const strokeWidth = number(a['stroke-width'], parent.strokeWidth)
  if (strokeWidth < 0) reject('선 두께를 확인하세요.')
  return {
    fill: color(a.fill ?? parent.fill),
    stroke: color(a.stroke ?? parent.stroke),
    strokeWidth,
    rule,
    cap,
    join,
  }
}

function pathData(tag: string, a: Attrs) {
  if (tag === 'line')
    return `M${number(a.x1, 0)} ${number(a.y1, 0)}L${number(a.x2, 0)} ${number(a.y2, 0)}`
  if (tag === 'path') return a.d
  const points = list(a.points ?? '')
  if (points.length < 4 || points.length % 2) reject('꼭짓점을 확인하세요.')
  return 'M' + points.join(' ') + (tag === 'polygon' ? 'Z' : '')
}

export function importSVG(bytes: Uint8Array, name: string): Layer {
  if (bytes.length > svgLimit) reject('1MiB 이하의 파일을 선택하세요.')
  let xml: string
  try {
    xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    reject('UTF-8로 저장하세요.')
  }
  const root = readXML(xml)
  const a = root.attrs
  const view = a.viewBox === undefined ? undefined : list(a.viewBox)
  if (view && (view.length !== 4 || view[2] <= 0 || view[3] <= 0)) reject('viewBox를 확인하세요.')
  const w = number(a.width?.replace(/px$/, ''), view?.[2]),
    h = number(a.height?.replace(/px$/, ''), view?.[3])
  if (w < 1 || h < 1 || w > 50000 || h > 50000) reject('너비와 높이를 확인하세요.')
  const [vx, vy, vw, vh] = view ?? [0, 0, w, h]
  const scale = Math.min(w / vw, h / vh)
  if (!Number.isFinite(scale) || scale <= 0) reject('viewBox 배율을 확인하세요.')
  const dx = (w - vw * scale) / 2 - vx * scale,
    dy = (h - vh * scale) / 2 - vy * scale

  function convert(node: Node, parent: Style): Layer {
    const { tag, attrs: a } = node
    const inherited = style(a, parent)
    const { rule, join, cap, strokeWidth, fill, stroke } = inherited
    const common = { opacity: number(a.opacity, 1), ...(a.id !== undefined ? { name: a.id } : {}) }
    if (tag === 'svg' || tag === 'g') {
      if (!node.children.length) reject('빈 그룹은 가져올 수 없습니다.')
      const children = node.children.map((child) => convert(child, inherited))
      if (tag === 'svg') return make('frame', { ...common, name, w, h, fill: 'none', children })
      const box = bounds(children)
      for (const child of children) {
        child.x -= box.x
        child.y -= box.y
      }
      return make('group', { ...common, ...box, children })
    }
    const paint = { ...common, fill, stroke, strokeWidth: strokeWidth * scale }
    if (tag === 'rect') {
      const radius = number(a.rx ?? a.ry, 0)
      if (number(a.ry, radius) !== radius || (join !== 'miter' && stroke !== 'none'))
        reject('사각형 모서리를 확인하세요.')
      return make('rect', {
        ...paint,
        x: dx + number(a.x, 0) * scale,
        y: dy + number(a.y, 0) * scale,
        w: number(a.width) * scale,
        h: number(a.height) * scale,
        radius: radius * scale,
      })
    }
    if (tag === 'circle' || tag === 'ellipse') {
      const rx = number(a.r ?? a.rx) * scale,
        ry = number(a.r ?? a.ry) * scale
      return make('ellipse', {
        ...paint,
        x: dx + number(a.cx, 0) * scale - rx,
        y: dy + number(a.cy, 0) * scale - ry,
        w: 2 * rx,
        h: 2 * ry,
      })
    }
    try {
      const { path, box } = parsePath(pathData(tag, a))
      const w = Math.max(1, (box.maxX - box.minX) * scale),
        h = Math.max(1, (box.maxY - box.minY) * scale)
      const d = path.translate(-box.minX, -box.minY).scale(scale).encode()
      return make('path', {
        ...paint,
        x: dx + box.minX * scale,
        y: dy + box.minY * scale,
        w,
        h,
        vector: { d, w, h, rule, cap, join },
      })
    } catch {
      reject('경로와 꼭짓점을 확인하세요.')
    }
  }
  const frame = convert(root, {
    fill: '#000000',
    stroke: 'none',
    strokeWidth: 1,
    rule: 'nonzero',
    join: 'miter',
    cap: 'butt',
  })
  validate({ version: 1, name: 'SVG', pages: [{ id: 'svg', name: 'SVG', children: [frame] }] })
  return frame
}
