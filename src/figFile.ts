import { shareImages } from './sharedImages.ts'
import { fileFamily, figFace, type Faces } from './figFonts.ts'
import { isLocalFont } from './fontNames.ts'
import { deflateSync } from 'fflate'
import { figArchiveMetaJSON, materializeFigArchive, writeFigArchive } from '@open-pencil/fig'
import {
  FigBlobTable,
  figImageEntries,
  makeCanvasNodeChange,
  makeDocumentNodeChange,
  nameImagesForFigma,
  sceneNodeToKiwi,
} from '@open-pencil/fig/node-change'
import { initCodec, encodeMessage, getSchemaBytes, type NodeChange } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type SceneNode, type Fill } from '@open-pencil/scene-graph'
import { figImages } from './figImages.ts'
import { fractionalPosition } from '@open-pencil/scene-graph/order-keys'
import { parseVectorPathData } from '@open-pencil/scene-graph/parse-path'
import { vectorNetworkToSVGPaths } from '@open-pencil/scene-graph/vector-network'
import { fonts, make, prepare, uid, type Doc, type Layer, type Kind } from './model.ts'
import { checkSize, serialize } from './format.ts'
import { linearGradientTransform } from '@open-pencil/scene-graph/gradient'
import { icons } from '../packages/design-system/catalog.ts'
import {
  canAlignStroke,
  glyphStrokeWidth,
  hasCorners,
  textStrokeJoin,
  type Paint,
} from './appearance.ts'
import { fitKoreanText } from './figText.ts'
import { parsePath } from './vectorPath.ts'

function solid(hex: string): Fill[] {
  if (hex === 'none') return []
  const rgb = parseInt(hex.slice(1), 16)
  return [
    {
      type: 'SOLID',
      visible: true,
      opacity: 1,
      color: { r: (rgb >> 16) / 255, g: ((rgb >> 8) & 255) / 255, b: (rgb & 255) / 255, a: 1 },
    },
  ]
}
const types = {
  frame: 'FRAME',
  group: 'GROUP',
  text: 'TEXT',
  ellipse: 'ELLIPSE',
  rect: 'RECTANGLE',
  line: 'LINE',
  image: 'RECTANGLE',
  path: 'VECTOR',
} as const
function base64(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
}
function fillPaint(p: Paint, l: Layer): Fill {
  const base = { opacity: p.opacity ?? 1, visible: p.visible !== false }
  if (p.type === 'solid') return { ...solid(p.color)[0], ...base }
  const angle = (p.angle * Math.PI) / 180
  const x = Math.cos(angle),
    y = Math.sin(angle)
  const half = (l.w * Math.abs(x) + l.h * Math.abs(y)) / 2
  const dx = (x * half) / l.w,
    dy = (y * half) / l.h
  return {
    ...solid(p.stops[0].color)[0],
    ...base,
    type: 'GRADIENT_LINEAR',
    gradientTransform: linearGradientTransform(
      { x: 0.5 - dx, y: 0.5 - dy },
      { x: 0.5 + dx, y: 0.5 + dy },
      l.w,
      l.h,
    ),
    gradientStops: p.stops.map((s) => ({
      position: s.offset,
      color: { ...solid(s.color)[0].color, a: s.opacity ?? 1 },
    })),
  }
}
function add(graph: SceneGraph, parent: string, l: Layer, faces: Faces, hashes: Map<Layer, string>) {
  const fills = l.type === 'image' ? [] : (l.fills?.map((p) => fillPaint(p, l)) ?? solid(l.fill))
  if (l.type === 'image' && l.src) {
    const imageHash = hashes.get(l)!
    fills.push({
      ...solid('#FFFFFF')[0],
      type: 'IMAGE',
      imageHash,
      imageScaleMode: l.imageFit === 'contain' ? 'FIT' : 'FILL',
    })
  }
  const props: Partial<SceneNode> = {
    name: l.name,
    x: l.x,
    y: l.y,
    width: l.w,
    height: l.h,
    opacity: l.opacity,
    visible: !l.hidden,
    locked: l.locked,
    rotation: -(l.rotation ?? 0),
    flipX: !!l.flipX,
    flipY: !!l.flipY,
    cornerRadius: l.radius,
    clipsContent: l.type === 'frame',
    fills,
    strokes: solid(l.stroke).map((p) => ({
      ...p,
      opacity: l.strokeOpacity ?? 1,
      align: l.strokeAlign === 'inside' ? 'INSIDE' : l.strokeAlign === 'outside' ? 'OUTSIDE' : 'CENTER',
      weight: l.strokeWidth,
      dashPattern: l.dash,
    })),
  }
  if (l.corners) {
    props.independentCorners = true
    ;[props.topLeftRadius, props.topRightRadius, props.bottomRightRadius, props.bottomLeftRadius] =
      l.corners
  }
  if (l.type === 'text') {
    if (l.stroke !== 'none')
      props.strokeJoin = textStrokeJoin(l).toUpperCase() as SceneNode['strokeJoin']
    props.text = l.text ?? ''
    const base = figFace(l.font!, l.weight!, faces)
    Object.assign(props, base)
    props.fontSize = l.fontSize!
    if (l.textStyles)
      props.styleRuns = l.textStyles.map((run) => ({
        start: run.start,
        length: run.end - run.start,
        style: {
          ...figFace(run.font ?? l.font!, run.weight ?? l.weight!, faces),
          ...(run.color ? { fills: solid(run.color) } : {}),
          ...(run.underline ? { textDecoration: 'UNDERLINE' as const } : {}),
        },
      }))
    props.textAlignHorizontal = l.align === 'right' ? 'RIGHT' : l.align === 'center' ? 'CENTER' : 'LEFT'
    props.lineHeight = { unit: 'PIXELS', value: l.fontSize! * l.leading! }
    props.letterSpacing = { unit: 'PIXELS', value: l.tracking! }
    if (l.font === 'local:Pretendard' && !faces.has(l.font)) {
      props.fontFamily = 'Noto Sans KR'
      Object.assign(props, fitKoreanText(l))
    }
  }
  const v = l.glyph ? { w: 24, h: 24, d: icons[l.glyph], rule: 'nonzero' } : l.vector
  if (v) {
    if (l.glyph) {
      props.fills = []
      props.strokes = fills.map((p) => ({
        ...p,
        weight: (Math.min(l.w, l.h) * glyphStrokeWidth(l)) / 24,
        align: 'CENTER',
        cap: 'ROUND',
        join: 'ROUND',
      }))
    }
    const d = parsePath(v.d)
      .path.scale(l.w / v.w, l.h / v.h)
      .encode()
    const result = parseVectorPathData(d, v.rule === 'evenodd' ? 'EVENODD' : 'NONZERO')
    if (!result.ok) throw Error(l.name + ' 경로를 변환할 수 없습니다.')
    props.vectorNetwork = result.network
  }
  const n = graph.createNode(l.glyph ? 'VECTOR' : types[l.type], parent, props)
  for (const child of l.children ?? []) add(graph, n.id, child, faces, hashes)
}
export async function writeFig(doc: Doc, knot?: Uint8Array, faces: Faces = new Map()) {
  await initCodec()
  const graph = new SceneGraph()
  const hashes = await figImages(doc, graph.images, knot)
  const root = { sessionID: 0, localID: 0 }
  const changes: NodeChange[] = [makeDocumentNodeChange(root, 'srgb')]
  const blobs = new FigBlobTable()
  const counter = { value: doc.pages.length + 2 }
  const backgroundColor = { r: 0.95, g: 0.95, b: 0.95, a: 1 }
  for (const [index, p] of doc.pages.entries()) {
    const page = index ? graph.addPage(p.name) : graph.getPages()[0]
    const guid = { sessionID: 0, localID: index + 1 }
    changes.push(
      makeCanvasNodeChange(guid, root, fractionalPosition(index), p.name, {
        backgroundColor,
        backgroundEnabled: true,
        backgroundOpacity: 1,
      }),
    )
    for (const layer of p.children) add(graph, page.id, layer, faces, hashes)
    for (const [i, node] of graph.getChildren(page.id).entries()) {
      for (const record of sceneNodeToKiwi(node, guid, i, counter, graph, blobs)) changes.push(record)
    }
  }
  const images = figImageEntries(graph.images, nameImagesForFigma(changes, graph.images))
  const kiwiData = encodeMessage({
    type: 'NODE_CHANGES',
    sessionID: 0,
    ackID: 0,
    nodeChanges: changes,
    blobs: blobs.blobs.map((bytes) => ({ bytes })),
  })
  const size = { width: 1, height: 1 }
  const file = writeFigArchive({
    schemaDeflated: deflateSync(getSchemaBytes()),
    kiwiData,
    images,
    thumbnailPNG: base64(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    ),
    metaJSON: figArchiveMetaJSON({
      fileName: doc.name,
      backgroundColor,
      thumbnailSize: size,
      renderCoordinates: { x: 0, y: 0, ...size },
      exportedAt: new Date(),
    }),
  })
  checkSize(file.length)
  return file
}
function hex(p?: Pick<Fill, 'color'>) {
  if (!p) return 'none'
  return (
    '#' +
    [p.color.r, p.color.g, p.color.b]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v * 255)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  )
}
function name(s: string) {
  return s.trim().slice(0, 200) || '이름 없음'
}
type ImportedImages = Map<Uint8Array, string>
function layer(graph: SceneGraph, n: SceneNode, faces: Faces, images: ImportedImages): Layer {
  const children = graph.getChildren(n.id)
  const paint = n.fills.find((p) => p.visible && p.type === 'IMAGE') ?? n.fills.find((p) => p.visible)
  const stroke = n.strokes.find((p) => p.visible)
  const image = paint?.imageHash && graph.images.get(paint.imageHash)
  const container =
    children.length || ['FRAME', 'GROUP', 'COMPONENT', 'INSTANCE', 'SECTION'].includes(n.type)
  const type: Kind = container
    ? n.type === 'GROUP'
      ? 'group'
      : 'frame'
    : image
      ? 'image'
      : n.type === 'TEXT'
        ? 'text'
        : n.type === 'ELLIPSE'
          ? 'ellipse'
          : n.type === 'LINE'
            ? 'line'
            : n.vectorNetwork
              ? 'path'
              : 'rect'
  const l = make(type, {
    name: name(n.name),
    x: n.x,
    y: n.y,
    w: Math.max(1, n.width),
    h: Math.max(1, n.height),
    rotation: -n.rotation,
    hidden: !n.visible,
    locked: n.locked,
    opacity: n.opacity,
    radius: n.cornerRadius,
    fill: hex(paint),
    stroke: hex(stroke),
    strokeWidth: stroke?.weight ?? 1,
  })
  if (n.independentCorners && hasCorners(l))
    l.corners = [n.topLeftRadius, n.topRightRadius, n.bottomRightRadius, n.bottomLeftRadius]
  if (stroke && type !== 'image' && stroke.opacity < 1) l.strokeOpacity = stroke.opacity
  if (stroke && canAlignStroke(l))
    l.strokeAlign =
      stroke.align === 'INSIDE' ? 'inside' : stroke.align === 'OUTSIDE' ? 'outside' : 'center'
  if (
    type !== 'image' &&
    type !== 'line' &&
    n.fills.length <= 16 &&
    n.fills.some((p) => p.type === 'GRADIENT_LINEAR' || p.opacity < 1 || n.fills.length > 1)
  ) {
    l.fills = n.fills.map((p): Paint => {
      const base = { visible: p.visible, opacity: p.opacity }
      const stops = p.gradientStops,
        t = p.gradientTransform
      if (p.type === 'GRADIENT_LINEAR' && stops && stops.length >= 2 && stops.length <= 32 && t) {
        return {
          ...base,
          type: 'linear',
          angle: (Math.atan2(t.m01 / l.h, t.m00 / l.w) * 180) / Math.PI,
          stops: stops.map((s) => ({ offset: s.position, color: hex(s), opacity: s.color.a })),
        }
      }
      return { ...base, type: 'solid', color: hex(p) }
    })
  }
  if (n.flipX) l.flipX = true
  if (n.flipY) l.flipY = true
  if (container) l.children = children.map((c) => layer(graph, c, faces, images))
  if (type === 'text') {
    if (stroke) l.strokeJoin = n.strokeJoin.toLowerCase() as Layer['strokeJoin']
    l.text = n.text
    l.fontSize = Math.max(1, Math.min(n.fontSize, 2000))
    function local(family: string, style?: string | null) {
      const matches = [...faces.values()].filter((f) => f.range || f.style === style)
      return (matches.find((f) => f.family === family) ?? matches.find((f) => fileFamily(f) === family))
        ?.name
    }
    l.font = local(n.fontFamily, n.fontStyle) ?? (fonts.includes(n.fontFamily) ? n.fontFamily : 'Inter')
    const runs = n.styleRuns.flatMap(({ start, length, style }) => {
      const font = style.fontFamily && local(style.fontFamily, style.fontStyle)
      if (!isLocalFont(font)) return []
      return [
        {
          start,
          end: start + length,
          font,
          weight: Math.max(100, Math.min(900, style.fontWeight ?? n.fontWeight)),
        },
      ]
    })
    if (runs.length) l.textStyles = runs
    l.weight = Math.max(100, Math.min(n.fontWeight, 900))
    l.align =
      n.textAlignHorizontal === 'CENTER'
        ? 'center'
        : n.textAlignHorizontal === 'RIGHT'
          ? 'right'
          : 'left'
    if (n.lineHeight)
      l.leading = Math.max(
        0.1,
        Math.min(10, n.lineHeight.value / (n.lineHeight.unit === 'PIXELS' ? l.fontSize : 100)),
      )
    l.tracking = n.letterSpacing.value * (n.letterSpacing.unit === 'PIXELS' ? 1 : l.fontSize / 100)
  }
  if (type === 'image' && image) {
    let item = images.get(image)
    if (!item) {
      const mime =
        image[0] === 137
          ? 'png'
          : image[0] === 255
            ? 'jpeg'
            : image[0] === 71
              ? 'gif'
              : image[0] === 82
                ? 'webp'
                : null
      if (!mime) throw Error(l.name + ' 이미지 형식을 확인하세요.')
      let raw = ''
      for (let i = 0; i < image.length; i += 16384)
        raw += String.fromCharCode(...image.subarray(i, i + 16384))
      item = 'data:image/' + mime + ';base64,' + btoa(raw)
      images.set(image, item)
    }
    l.src = item
    l.imageFit = paint?.imageScaleMode === 'FIT' ? 'contain' : 'cover'
  }
  if (type === 'path' && n.vectorNetwork)
    l.vector = {
      d: vectorNetworkToSVGPaths(n.vectorNetwork).join(' '),
      w: l.w,
      h: l.h,
      rule: n.vectorNetwork.regions[0]?.windingRule === 'EVENODD' ? 'evenodd' : 'nonzero',
      cap: 'butt',
      join: 'miter',
    }
  return l
}
export async function readFig(bytes: ArrayBuffer, filename: string, faces: Faces = new Map()) {
  checkSize(bytes.byteLength)
  await initCodec()
  const { graph } = materializeFigArchive(bytes)
  const images: ImportedImages = new Map()
  const pages = graph
    .getPages()
    .filter((p) => !p.internalOnly)
    .map((p) => ({
      id: uid(),
      name: name(p.name),
      children: graph.getChildren(p.id).map((n) => layer(graph, n, faces, images)),
    }))
  if (!pages.length) throw Error('가져올 페이지가 없습니다.')
  const doc: Doc = { version: 1, name: name(filename.replace(/\.fig$/i, '')), pages }
  if (images.size) shareImages(doc)
  prepare(doc)
  serialize(doc)
  return doc
}
