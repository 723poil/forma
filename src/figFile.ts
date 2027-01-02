import { importFigLayout, exportFigLayout, finishFigLayout } from './figLayout.ts'
import { importFigStyle, exportFigStyle, nativeShape, finishFigStyle } from './figAppearance.ts'
import { componentPlan } from './figComponents.ts'
import { importFigFlow, exportFigFlow } from './figFlow.ts'
import { preferParameterBindings } from './figBindings.ts'
import { exportLibrary } from './figExportLibrary.ts'
import { hex, importLibrary } from './figLibrary.ts'
import { geometryPath, glyphs } from './figGeometry.ts'
import { layoutKey } from './layout.ts'
import { capture } from './componentTree.ts'
import { shareImages } from './sharedImages.ts'
import { fileFamily, figFace, type Faces } from './figFonts.ts'
import { isLocalFont } from './fontNames.ts'
import { deflateSync } from 'fflate'
import {
  figArchiveMetaJSON,
  parseFigBuffer,
  materializeDocument,
  writeFigArchive,
} from '@open-pencil/fig'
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
import { instanceLayerId } from '@open-pencil/scene-graph/instances'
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
function add(
  graph: SceneGraph,
  parent: string,
  l: Layer,
  faces: Faces,
  hashes: Map<Layer, string>,
  layers: Map<string, Layer>,
  parentLayer?: Layer,
) {
  const fills = l.type === 'image' ? [] : (l.fills?.map((p) => fillPaint(p, l)) ?? solid(l.fill))
  if (l.src) {
    const imageHash = hashes.get(l)!
    const [m00, m01, m02, m10, m11, m12] = l.imageMatrix ?? []
    fills.splice(l.imageIndex ?? fills.length, 0, {
      ...solid('#FFFFFF')[0],
      type: 'IMAGE',
      imageHash,
      opacity: l.imageOpacity ?? 1,
      imageScaleMode: l.imageMatrix ? 'CROP' : l.imageFit === 'contain' ? 'FIT' : 'FILL',
      ...(l.imageMatrix
        ? { imageTransform: { m00: m00!, m01: m01!, m02: m02!, m10: m10!, m11: m11!, m12: m12! } }
        : {}),
    })
  }
  const props: Partial<SceneNode> = {
    name: l.name,
    x: l.x,
    y: l.y,
    width: l.w,
    height: l.type === 'line' ? Math.max(0, l.h - 1) : l.h,
    ...(l.union ? { booleanOperation: 'UNION' as const } : {}),
    opacity: l.opacity,
    visible: !l.hidden,
    locked: l.locked,
    rotation: -(l.rotation ?? 0),
    flipX: !!l.flipX,
    flipY: !!l.flipY,
    cornerRadius: l.radius,
    clipsContent: l.type === 'frame' && l.clipContent !== false,
    isMask: !!l.maskStart,
    maskType: 'ALPHA',
    effects:
      l.effects?.map((e) => ({
        type: e.type === 'blur' ? 'LAYER_BLUR' : e.inner ? 'INNER_SHADOW' : 'DROP_SHADOW',
        visible: e.visible !== false,
        color: { ...solid(e.type === 'blur' ? '#000000' : e.color)[0].color, a: e.opacity ?? 1 },
        offset: e.type === 'shadow' ? { x: e.x, y: e.y } : { x: 0, y: 0 },
        radius: e.blur * 2,
        showShadowBehindNode: e.type === 'shadow' ? e.showShadowBehindNode : undefined,
        spread: e.type === 'shadow' ? (e.spread ?? 0) : 0,
      })) ?? [],
    fills,
    strokes: solid(l.stroke).map((p) => ({
      ...p,
      opacity: l.strokeOpacity ?? 1,
      align:
        l.strokeAlign === 'inside'
          ? 'INSIDE'
          : l.strokeAlign === 'outside'
            ? 'OUTSIDE'
            : (l.figStyle?.strokeAlign ?? 'CENTER'),
      weight: l.strokeWidth,
      dashPattern: l.dash ?? l.figStyle?.dash,
    })),
  }
  if (l.layout === 'horizontal' || l.layout === 'vertical') {
    const row = l.layout === 'horizontal'
    props.layoutMode = row ? 'HORIZONTAL' : 'VERTICAL'
    props.itemSpacing = l.stackOverlap ? -l.stackOverlap : (l.gap ?? 0)
    for (const key of ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom'] as const)
      props[key] = l[key] ?? l.padding ?? 0
    const align = (a?: string) => (a === 'end' ? 'MAX' : a === 'center' ? 'CENTER' : 'MIN')
    props.primaryAxisAlign = l.justify === 'space-between' ? 'SPACE_BETWEEN' : align(l.justify)
    props.counterAxisAlign = align(l.alignItems)
    props.primaryAxisSizing = (row ? l.widthMode : l.heightMode) === 'hug' ? 'HUG' : 'FIXED'
    props.counterAxisSizing = (row ? l.heightMode : l.widthMode) === 'hug' ? 'HUG' : 'FIXED'
  }
  if (parentLayer?.layout && parentLayer.layout !== 'none') {
    const row = parentLayer.layout === 'horizontal'
    if (l.absolute) props.layoutPositioning = 'ABSOLUTE'
    else {
      if ((row ? l.widthMode : l.heightMode) === 'fill') props.layoutGrow = 1
      if ((row ? l.heightMode : l.widthMode) === 'fill') props.layoutAlignSelf = 'STRETCH'
    }
  }
  exportFigLayout(props, l, parentLayer)
  if (l.corners) {
    props.independentCorners = true
    ;[props.topLeftRadius, props.topRightRadius, props.bottomRightRadius, props.bottomLeftRadius] =
      l.corners
  }
  if (l.type === 'text') {
    if (l.stroke !== 'none')
      props.strokeJoin = textStrokeJoin(l).toUpperCase() as SceneNode['strokeJoin']
    props.textAlignVertical =
      l.verticalAlign === 'center' ? 'CENTER' : l.verticalAlign === 'bottom' ? 'BOTTOM' : 'TOP'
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
          ...(run.fontSize ? { fontSize: run.fontSize } : {}),
          ...(run.lineHeight ? { lineHeight: { unit: 'PIXELS' as const, value: run.lineHeight } } : {}),
          ...(run.hyperlink ? { hyperlink: { type: 'URL' as const, value: run.hyperlink } } : {}),
          ...(run.color ? { fills: solid(run.color) } : {}),
          // Keep equal colours with different aliases in distinct character overrides.
          ...(run.colorToken ? { boundVariables: { 'fills/0/color': run.colorToken } } : {}),
          ...(run.underline ? { textDecoration: 'UNDERLINE' as const } : {}),
        },
      }))
    props.textAlignHorizontal = l.align === 'right' ? 'RIGHT' : l.align === 'center' ? 'CENTER' : 'LEFT'
    props.lineHeight =
      l.figLayout?.autoLineHeightAt === l.leading
        ? null
        : { unit: 'PIXELS', value: l.fontSize! * l.leading! }
    props.letterSpacing = { unit: 'PIXELS', value: l.tracking! }
    if (l.font === 'local:Pretendard' && !faces.has(l.font) && l.figStyle?.face?.font !== l.font) {
      props.fontFamily = 'Noto Sans KR'
      Object.assign(props, fitKoreanText(l))
    }
  }
  exportFigStyle(props, l)
  const shape = nativeShape(l)
  const v = l.glyph ? { w: 24, h: 24, d: icons[l.glyph], rule: 'nonzero' } : l.vector
  if (v && !shape) {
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
  const n = graph.createNode(
    l.figSection
      ? 'SECTION'
      : l.union
        ? 'BOOLEAN_OPERATION'
        : (shape ?? (l.glyph || l.vector ? 'VECTOR' : types[l.type])),
    parent,
    props,
  )
  layers.set(n.id, l)
  for (const child of l.children ?? []) add(graph, n.id, child, faces, hashes, layers, l)
  return n
}
export async function writeFig(doc: Doc, knot?: Uint8Array, faces: Faces = new Map()) {
  await initCodec()
  const graph = new SceneGraph()
  const plan = componentPlan(doc)
  const pages = [...doc.pages]
  if (plan.hidden.length)
    pages.push({ id: 'internal', name: 'Internal Only Canvas', children: plan.hidden })
  const all = { ...doc, pages }
  const hashes = await figImages(all, graph.images, knot)
  const root = { sessionID: 0, localID: 0 }
  const changes: NodeChange[] = [makeDocumentNodeChange(root, 'srgb')]
  const blobs = new FigBlobTable()
  const counter = { value: doc.pages.length + 2 }
  const layers = new Map<string, Layer>()
  const nodeIdToGuid = new Map<string, NonNullable<NodeChange['guid']>>()
  const bind = exportLibrary(all, changes, (l) => {
    const samples = new SceneGraph()
    const n = add(samples, samples.getPages()[0].id, l, faces, hashes, new Map())
    return sceneNodeToKiwi(n, root, 0, counter, samples, blobs)[0]
  })
  const backgroundColor = { r: 0.95, g: 0.95, b: 0.95, a: 1 }
  for (const [index, p] of pages.entries()) {
    const page = index ? graph.addPage(p.name) : graph.getPages()[0]
    const internal = index === doc.pages.length
    const canvas = internal ? changes.find((c) => c.internalOnly) : undefined
    const guid = canvas?.guid ?? { sessionID: 0, localID: index + 1 }
    if (!canvas)
      changes.push(
        makeCanvasNodeChange(guid, root, fractionalPosition(index), p.name, {
          backgroundColor,
          backgroundEnabled: true,
          backgroundOpacity: 1,
        }),
      )
    if (internal && !canvas) Object.assign(changes.at(-1)!, { internalOnly: true, visible: false })
    const offset = canvas ? changes.length : 0
    for (const layer of p.children) add(graph, page.id, layer, faces, hashes, layers)
    for (const [i, node] of graph.getChildren(page.id).entries()) {
      const records = sceneNodeToKiwi(node, guid, offset + i, counter, graph, blobs, { nodeIdToGuid })
      const byId = new Map(records.map((n) => [n.guid!.localID, n]))
      for (const [id, g] of nodeIdToGuid) {
        const record = byId.get(g.localID)!,
          layer = layers.get(id)!
        finishFigLayout(record, layer)
        finishFigStyle(record, layer)
        bind?.(record, layer, id === node.id && !internal)
        plan.records.set(layer, record)
      }
      nodeIdToGuid.clear()
      for (const record of records) changes.push(record)
    }
  }
  const nodeChanges = plan.link(changes)
  exportFigFlow(doc, plan.records, nodeChanges)
  const images = figImageEntries(graph.images, nameImagesForFigma(nodeChanges, graph.images))
  const kiwiData = encodeMessage({
    type: 'NODE_CHANGES',
    sessionID: 0,
    ackID: 0,
    nodeChanges,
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
function name(s: string) {
  return s.trim().slice(0, 200) || '이름 없음'
}
type ImportContext = { images: Map<Uint8Array, string>; layers: Map<SceneNode, Layer> }
function layer(graph: SceneGraph, n: SceneNode, faces: Faces, context: ImportContext): Layer {
  const { images, layers } = context
  const children = graph.getChildren(n.id)
  const paint = n.fills.find((p) => p.visible && p.type === 'IMAGE') ?? n.fills.find((p) => p.visible)
  const stroke = n.strokes.find((p) => p.visible)
  const image = paint?.imageHash && graph.images.get(paint.imageHash)
  const colors = n.fills.filter((p) => p.type !== 'IMAGE')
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
            : (n.vectorNetwork && n.type !== 'ROUNDED_RECTANGLE') || n.type === 'POLYGON'
              ? 'path'
              : 'rect'
  const l = make(type, {
    name: n.name.trim() ? n.name.slice(0, 512) : '이름 없음',
    x: n.x,
    y: n.y,
    w: Math.max(1, n.width),
    h: type === 'line' ? Math.min(50000, 1 + n.height) : Math.max(1, n.height),
    rotation: -n.rotation,
    hidden: !n.visible,
    locked: n.locked,
    opacity: n.opacity,
    radius: n.cornerRadius,
    fill: hex(colors.find((p) => p.visible)),
    stroke: hex(stroke),
    strokeWidth: stroke?.weight ?? 1,
  })
  if (
    n.type === 'BOOLEAN_OPERATION' &&
    n.booleanOperation === 'UNION' &&
    children.every((c) => ['ROUNDED_RECTANGLE', 'RECTANGLE', 'ELLIPSE', 'VECTOR'].includes(c.type))
  )
    l.union = true
  if (type === 'frame' && !n.clipsContent) l.clipContent = false
  if (n.type === 'SECTION') l.figSection = true
  if (n.isMask) l.maskStart = true
  const effects = n.effects
    .filter((e) => ['INNER_SHADOW', 'DROP_SHADOW', 'LAYER_BLUR'].includes(e.type))
    .slice(0, 8)
  if (effects.length)
    l.effects = effects.map((e) =>
      e.type === 'LAYER_BLUR'
        ? { type: 'blur', blur: e.radius / 2, visible: e.visible }
        : {
            type: 'shadow',
            x: e.offset.x,
            y: e.offset.y,
            blur: e.radius / 2,
            color: hex(e),
            opacity: e.color.a,
            visible: e.visible,
            ...(e.showShadowBehindNode !== undefined
              ? { showShadowBehindNode: e.showShadowBehindNode }
              : {}),
            ...(e.spread ? { spread: e.spread } : {}),
            ...(e.type === 'INNER_SHADOW' ? { inner: true } : {}),
          },
    )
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
    colors.some((p) => !p.visible || p.type === 'GRADIENT_LINEAR' || p.opacity < 1 || n.fills.length > 1)
  ) {
    l.fills = colors.map((p): Paint => {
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
  importFigLayout(l, n, n.parentId ? graph.getNode(n.parentId) : undefined)
  layers.set(n, l)
  if (container) l.children = children.map((c) => layer(graph, c, faces, context))
  if (container && (n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL')) {
    const horizontal = n.layoutMode === 'HORIZONTAL'
    l.layout = horizontal ? 'horizontal' : 'vertical'
    if (n.itemSpacing < 0) l.stackOverlap = -n.itemSpacing
    else l.gap = n.itemSpacing
    for (const k of ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom'] as const)
      l[k] = Math.max(0, n[k])
    const align = (s: string) => (s === 'MAX' ? 'end' : s === 'CENTER' ? 'center' : 'start')
    l.justify = n.primaryAxisAlign === 'SPACE_BETWEEN' ? 'space-between' : align(n.primaryAxisAlign)
    l.alignItems = align(n.counterAxisAlign)
    const main = horizontal ? 'widthMode' : 'heightMode',
      cross = horizontal ? 'heightMode' : 'widthMode'
    if (n.primaryAxisSizing === 'HUG') l[main] = 'hug'
    if (n.counterAxisSizing === 'HUG') l[cross] = 'hug'
    children.forEach((child, i) => {
      const c = l.children![i]
      if (child.layoutPositioning === 'ABSOLUTE') c.absolute = true
      else {
        if (child.layoutGrow) c[main] = 'fill'
        if (child.layoutAlignSelf === 'STRETCH') c[cross] = 'fill'
      }
      if (c.layout) c.layoutSeed = layoutKey(c)
    })
    l.layoutSeed = layoutKey(l)
  }
  if (type === 'text') {
    if (stroke) l.strokeJoin = n.strokeJoin.toLowerCase() as Layer['strokeJoin']
    if (n.textAlignVertical !== 'TOP')
      l.verticalAlign = n.textAlignVertical === 'CENTER' ? 'center' : 'bottom'
    l.text = n.text
    l.fontSize = Math.max(1, Math.min(n.fontSize, 2000))
    function local(family: string, style?: string | null) {
      const matches = [...faces.values()].filter((f) => f.range || f.style === style)
      return (
        matches.find((f) => f.family === family) ??
        matches.find((f) => fileFamily(f) === family) ??
        matches.find((f) => f.family === family.replace(/\s*(?:OTF|TTF)$/i, ''))
      )?.name
    }
    const ref = 'local:' + n.fontFamily
    l.font =
      local(n.fontFamily, n.fontStyle) ??
      (fonts.includes(n.fontFamily) ? n.fontFamily : isLocalFont(ref) ? ref : 'Inter')
    const runs = n.styleRuns.flatMap(({ start, length, style }) => {
      const font = style.fontFamily && local(style.fontFamily, style.fontStyle)
      const color = style.fills?.find((p) => p.type === 'SOLID' && p.visible)
      const attrs = {
        ...(isLocalFont(font) ? { font } : {}),
        ...(style.fontWeight || font
          ? { weight: Math.max(100, Math.min(900, style.fontWeight ?? n.fontWeight)) }
          : {}),
        ...(style.fontSize ? { fontSize: style.fontSize } : {}),
        ...(color ? { color: hex(color) } : {}),
        ...(style.textDecoration === 'UNDERLINE' ? { underline: true as const } : {}),
        ...(style.hyperlink?.type === 'URL' &&
        /^https?:\/\/[^\s]+$/iu.test(style.hyperlink.value) &&
        style.hyperlink.value.length <= 4096
          ? { hyperlink: style.hyperlink.value }
          : {}),
        ...(style.lineHeight?.value
          ? {
              lineHeight:
                style.lineHeight.value *
                (style.lineHeight.unit === 'PIXELS' ? 1 : (style.fontSize ?? n.fontSize) / 100),
            }
          : {}),
      }
      return Object.keys(attrs).length ? [{ start, end: start + length, ...attrs }] : []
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
  importFigStyle(l, n)
  if (type === 'text') {
    const shape = glyphs(n, l)
    if (shape) l.figText = shape
  }
  if ((type === 'image' || type === 'frame') && image && paint) {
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
    if (type === 'frame') l.imageIndex = n.fills.indexOf(paint)
    if (paint.opacity !== 1) l.imageOpacity = paint.opacity
    if (paint.imageScaleMode === 'CROP' && paint.imageTransform) {
      const { m00, m01, m02, m10, m11, m12 } = paint.imageTransform
      l.imageMatrix = [m00, m01, m02, m10, m11, m12]
    }
    l.imageFit = paint?.imageScaleMode === 'FIT' ? 'contain' : 'cover'
  }
  if (
    (type === 'path' || type === 'image') &&
    n.vectorNetwork &&
    !l.figStyle?.polygon &&
    !l.figStyle?.rounded
  ) {
    // Keep control points at full precision when they fit the v1 path limit.
    const path = vectorNetworkToSVGPaths(n.vectorNetwork, null).join(' ')
    l.vector = {
      d: path.length <= 65536 ? path : vectorNetworkToSVGPaths(n.vectorNetwork).join(' '),
      w: l.w,
      h: l.h,
      rule: n.vectorNetwork.regions[0]?.windingRule === 'EVENODD' ? 'evenodd' : 'nonzero',
      cap: 'butt',
      join: 'miter',
    }
  }
  if (type === 'path' && !l.vector && n.fillGeometry?.length) {
    l.vector = {
      d: n.fillGeometry.map((p) => geometryPath(p.commandsBlob)).join(' '),
      w: l.w,
      h: l.h,
      cap: 'butt',
      join: 'miter',
      rule: n.fillGeometry[0].windingRule === 'EVENODD' ? 'evenodd' : 'nonzero',
    }
  }
  return l
}
// The reader recomputes instance dimensions using a float32 scale. Preserve
// the saved dimension only within rounding error, never a stale layout cache.
function restoreInstanceSizes(graph: SceneGraph, records: NodeChange[]) {
  type Guid = NonNullable<NodeChange['guid']>
  type Derived = { guidPath?: { guids?: Guid[] }; size?: { x: number; y: number } }
  const id = (guid: Guid) => guid.sessionID + ':' + guid.localID
  const dimension = (value: number, saved: number) =>
    Math.abs(value - saved) <= Math.min(0.0001, value * 2 ** -23) ? saved : value
  for (const n of records) {
    if (n.type !== 'INSTANCE' || !n.guid || !n.derivedSymbolData) continue
    const owner = id(n.guid)
    if (graph.getNode(owner)?.componentScale === 1) continue
    for (const { guidPath, size } of n.derivedSymbolData as Derived[]) {
      if (!size || !guidPath?.guids?.length) continue
      const child = graph.getNode(instanceLayerId(owner, guidPath.guids.map(id)))
      if (!child) continue
      child.width = dimension(child.width, size.x)
      child.height = dimension(child.height, size.y)
    }
  }
}

export async function readFig(bytes: ArrayBuffer, filename: string, faces: Faces = new Map()) {
  checkSize(bytes.byteLength)
  await initCodec()
  const { nodeChanges, blobs, images } = parseFigBuffer(bytes)
  preferParameterBindings(nodeChanges)
  const deleted = new Set<string>()
  for (const n of nodeChanges) {
    if (n.isSoftDeleted && n.guid && (n.styleType || n.type === 'VARIABLE')) {
      deleted.add(n.guid.sessionID + ':' + n.guid.localID)
      // Read archived style definitions, never resurrect deleted page layers.
      if (n.styleType) n.isSoftDeleted = false
    }
  }
  // The scene reader substitutes the master effects. Keep the per-instance
  // radius so importLibrary can recover its scale relative to the master.
  const radii = new Map<string, number>()
  for (const n of nodeChanges) {
    const radius = n.effects?.[0]?.radius
    if (n.guid && n.styleIdForEffect && radius && radius > 0)
      radii.set(n.guid.sessionID + ':' + n.guid.localID, radius)
  }
  const { graph } = materializeDocument(nodeChanges, blobs, { images: new Map(images) })
  restoreInstanceSizes(graph, nodeChanges)
  for (const [id, radius] of radii) {
    const node = graph.getNode(id)
    if (node?.effectStyleId && node.effects[0] && node.effects[0].radius !== radius)
      node.effects = [{ ...node.effects[0], radius }, ...node.effects.slice(1)]
  }
  // A FONT_STYLE record may wrap a numeric font weight reference. The graph
  // reader materializes its value but omits that nested binding on text nodes.
  const assets = new Map([...graph.variables.values()].filter((v) => v.key).map((v) => [v.key, v.id]))
  for (const n of nodeChanges) {
    if (!n.guid) continue
    const node = graph.getNode(n.guid.sessionID + ':' + n.guid.localID)
    if (!node || node.type !== 'TEXT') continue
    for (const item of n.parameterConsumptionMap?.entries ?? n.variableConsumptionMap?.entries ?? []) {
      if (item.variableField !== 'FONT_STYLE') continue
      const alias = item.variableData?.value?.fontStyleValue?.asFloat?.value?.alias
      const id = alias?.guid
        ? alias.guid.sessionID + ':' + alias.guid.localID
        : alias?.assetRef && assets.get(alias.assetRef.key)
      if (id && graph.variables.has(id)) node.boundVariables = { ...node.boundVariables, fontWeight: id }
    }
  }
  return fromFigGraph(graph, filename, faces, deleted, nodeChanges)
}
export function fromFigGraph(
  graph: SceneGraph,
  filename: string,
  faces: Faces = new Map(),
  deleted = new Set<string>(),
  records: NodeChange[] = [],
) {
  const context: ImportContext = { images: new Map(), layers: new Map() }
  const visiblePages = graph.getPages().filter((p) => !p.internalOnly)
  const pages = visiblePages.map((p) => ({
    id: uid(),
    name: name(p.name),
    children: graph.getChildren(p.id).map((n) => layer(graph, n, faces, context)),
  }))
  if (!pages.length) throw Error('가져올 페이지가 없습니다.')
  const doc: Doc = { version: 1, name: name(filename.replace(/\.fig$/i, '')), pages }
  linkComponents(doc, graph, faces, context, deleted, records, visiblePages)
  if (context.images.size && !doc.library) shareImages(doc)
  prepare(doc)
  serialize(doc)
  return doc
}

// Instances on public pages can reference masters on Figma's internal page.
// Import only the definitions reachable from visible pages and their instances.
function linkComponents(
  doc: Doc,
  graph: SceneGraph,
  faces: Faces,
  context: ImportContext,
  deleted: Set<string>,
  records: NodeChange[],
  visiblePages: SceneNode[],
) {
  const { layers } = context
  const visible = new Set(layers.keys())
  const keys = new Map<SceneNode, string>()
  const definitions = new Map<string, Layer>()
  const instances: Array<[Layer, Layer]> = []
  function key(n: SceneNode) {
    if (!keys.has(n)) keys.set(n, 'fig-' + (keys.size + 1))
    return keys.get(n)!
  }
  for (const [n, l] of layers) {
    if ((n.type === 'COMPONENT' || n.type === 'COMPONENT_SET') && l.type === 'frame')
      definitions.set(key(n), l)
    if (n.type !== 'INSTANCE' || !n.componentId) continue
    const source = graph.getNode(n.componentId)
    if (!source || source.type !== 'COMPONENT') continue
    const master = layers.get(source) ?? layer(graph, source, faces, context)
    l.component = key(source)
    instances.push([l, master])
  }
  const byNodeId = new Map([...layers].map(([n, l]) => [n.id, l]))
  for (const record of records) {
    if (!record.guid || !record.rotationOrigin) continue
    const l = byNodeId.get(record.guid.sessionID + ':' + record.guid.localID)
    if (l) {
      const { x, y } = record.rotationOrigin as { x: number; y: number }
      ;(l.figStyle ??= {}).rotationOrigin = { x, y }
    }
  }
  importFigFlow(doc, visiblePages, layers, records)
  const lib: NonNullable<Doc['library']> = {
    scope: 'project',
    version: 1,
    components: {},
    sources: {},
    tokens: {},
  }
  importLibrary(graph, lib, layers, deleted, records, (n) =>
    layer(graph, n, faces, { images: new Map(), layers: new Map() }),
  )
  if (!definitions.size && !lib.styles && !Object.keys(lib.tokens).length) return
  doc.library = lib
  for (const [id, tree] of definitions)
    lib.components[id] = { name: tree.name.trim().slice(0, 80), props: {}, tree }
  for (const [n, id] of keys) if (visible.has(n)) lib.sources![id] = layers.get(n)!.id
  // Assign source IDs before capturing the master. Local overrides remain on the live tree.
  function bind(instance: Layer, source: Layer) {
    if (instance.type !== source.type) return
    // A nested instance uses its slot in the outer master for sibling order.
    // Its component key still points to the inner master for edits.
    instance.sourceNode ??= source.id
    instance.children?.forEach((c, i) => {
      const child = source.children?.[i]
      if (!child) return
      if (!c.component) bind(c, child)
      else if (child.component === c.component) c.sourceNode = child.id
    })
  }
  for (const [instance, master] of instances) bind(instance, master)
  shareImages(doc)
  for (const c of Object.values(lib.components)) c.tree = capture(c.tree!)
}
