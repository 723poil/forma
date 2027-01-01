import { validFigLayout, type FigLayout } from './figLayout.ts'
import { validFigFlow, validFigPageFlow, type FigFlow, type FigPageFlow } from './figFlow.ts'
import { textKey, validImportedText, type ImportedText } from './importedText.ts'
import type { Images } from './sharedImages.ts'
import { validInteraction, type Interaction } from './prototype.ts'
import { isLocalFont } from './fontNames.ts'
import { validParagraphs, type ParagraphAlign, validStyles, type TextStyle } from './textStyles.ts'
import { type Transform, type Matrix, compose, local, identity, extentOf } from './transform.ts'
import { validFigStyle, type FigStyle } from './figStyle.ts'
import { validPath, type VectorPath } from './vectorPath.ts'
import { styleKeys, validateAppearance, type Appearance } from './appearance.ts'
import {
  icons,
  type Icon,
  type IconSlots,
  type IconSlot,
  type Bindings,
  type VariableRefs,
  type Library,
} from '../packages/design-system/catalog.ts'
import { resolveComponents, refreshSources } from './library.ts'
import {
  active,
  containerKeys,
  wrapsColumns,
  inFlow,
  sizingKeys,
  pins,
  limitKeys,
  spacingKeys,
  layoutPage,
  type LayoutProps,
} from './layout.ts'
export const types = ['frame', 'group', 'rect', 'ellipse', 'line', 'text', 'image', 'path'] as const
export type Kind = (typeof types)[number]
export const imageFocuses = [
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
] as const
export type Layer = LayoutProps &
  Transform &
  Appearance & {
    id: string
    name: string
    type: Kind
    x: number
    y: number
    w: number
    h: number
    fill: string
    stroke: string
    strokeWidth: number
    radius: number
    opacity: number
    hidden: boolean
    locked: boolean
    component?: string
    sourceNode?: string
    icons?: IconSlots
    glyph?: Icon
    iconSlot?: IconSlot
    part?: string
    variant?: string
    overlapReason?: string
    interaction?: Interaction | null
    flowStart?: boolean
    figSection?: true
    figFlow?: FigFlow
    frameMode?: 'light' | 'dark'
    sharedStyle?: string
    additionalStyles?: string[]
    effectScale?: number
    variableRefs?: VariableRefs
    bindings?: Bindings
    children?: Layer[]
    maskId?: string
    union?: boolean
    maskStart?: boolean
    clipContent?: boolean
    figStyle?: FigStyle
    figText?: ImportedText
    figLayout?: FigLayout
    verticalAlign?: 'center' | 'bottom'
    imageMatrix?: [number, number, number, number, number, number]
    imageOpacity?: number
    imageIndex?: number
    labelFit?: boolean
    text?: string
    textStyles?: TextStyle[]
    paragraphAlign?: ParagraphAlign[]
    textWrap?: 'manual' | 'word'
    textRendering?: 'geometricPrecision'
    fontSize?: number
    font?: string
    weight?: number
    leading?: number
    tracking?: number
    align?: 'left' | 'center' | 'right'
    vector?: VectorPath
    src?: string
    imageFit?: 'contain' | 'cover' | 'crop'
    imageFocus?: (typeof imageFocuses)[number]
    imageZoom?: number
    imageTint?: [number, number, number, number]
  }
export type Page = { id: string; name: string; children: Layer[]; figFlow?: FigPageFlow }
export type Doc = { images?: Images; library?: Library; version: 1; name: string; pages: Page[] }
export type Box = Pick<Layer, 'x' | 'y' | 'w' | 'h'>
export const fonts = [
  'Inter',
  'Space Grotesk',
  'Arial',
  'Georgia',
  'Courier New',
  'Apple SD Gothic Neo',
  'Malgun Gothic',
]
export const names = {
  frame: '프레임',
  group: '그룹',
  rect: '사각형',
  ellipse: '타원',
  text: '텍스트',
  line: '선',
  image: '이미지',
  path: '경로',
}
let allocate = () => 'l' + crypto.randomUUID().slice(0, 8)
export const uid = () => allocate()

// Scope an allocator to one synchronous batch, including component reconciliation.
export function withLayerIds<T>(next: () => string, run: () => T): T {
  const previous = allocate
  allocate = next
  try {
    return run()
  } finally {
    allocate = previous
  }
}
export const isContainer = (type: Kind) => type === 'frame' || type === 'group'
export function make(type: Kind, props: Partial<Layer> = {}): Layer {
  if (!types.includes(type)) throw Error('지원하지 않는 레이어 유형')
  return {
    id: props.id ?? uid(),
    name: names[type],
    x: 0,
    y: 0,
    w: 160,
    h: 100,
    fill: '#D8DCE4',
    stroke: 'none',
    strokeWidth: 1,
    radius: 0,
    opacity: 1,
    hidden: false,
    locked: false,
    ...(isContainer(type)
      ? { children: [], fill: type === 'frame' ? '#FFFFFF' : 'none', w: 390, h: 844 }
      : {}),
    ...(type === 'text'
      ? {
          text: '텍스트',
          fontSize: 32,
          font: 'Inter',
          weight: 500,
          leading: 1.25,
          tracking: 0,
          align: 'left' as const,
          fill: '#191B20',
          w: 240,
          h: 40,
        }
      : {}),
    ...(type === 'line' ? { stroke: '#191B20', fill: 'none', h: 1 } : {}),
    ...(type === 'image' ? { fill: 'none' } : {}),
    ...props,
    type,
  }
}
export type Entry = {
  world: Matrix
  container: Matrix
  layer: Layer
  parent: Page | Layer
  x: number
  y: number
  locked: boolean
  hidden: boolean
  depth: number
}
export function entries(page: Page) {
  const out: Entry[] = []
  function walk(
    parent: Page | Layer,
    x = 0,
    y = 0,
    locked = false,
    hidden = false,
    depth = 0,
    container = identity,
  ) {
    for (const layer of parent.children || []) {
      const e = {
        container,
        world: compose(container, local(layer)),
        layer,
        parent,
        x: x + layer.x,
        y: y + layer.y,
        locked: locked || layer.locked,
        hidden: hidden || layer.hidden,
        depth,
      }
      out.push(e)
      if (layer.children) walk(layer, e.x, e.y, e.locked, e.hidden, depth + 1, e.world)
    }
  }
  walk(page)
  return out
}
export function bounds(boxes: Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, w: 1000, h: 700 }
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  }
}
export const absolute = (e: Entry) => extentOf(e.layer, e.world)
export function maskShape(layer: Layer) {
  return (layer.type === 'rect' && !layer.glyph) || layer.type === 'ellipse'
}
export function cloneLayer(layer: Layer): Layer {
  const result = structuredClone(layer)
  function renew(l: Layer) {
    delete l.flowStart
    l.id = uid()
    const mask = l.maskId && l.children?.find((c) => c.id === l.maskId)
    l.children?.forEach(renew)
    if (mask) l.maskId = mask.id
  }
  renew(result)
  delete result.iconSlot
  if (!result.component) delete result.sourceNode
  delete result.part
  return result
}
export const colorPattern = /^(none|#[\da-f]{6})$/i
export class FileIssue extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}
// make() supplies the same allowed keys for every layer of a given kind.
const defaultKeys = new Map(types.map((type) => [type, make(type, { id: 'defaults' })]))

export function validate(doc: Doc) {
  return validateDocument(doc)
}

const validatedImages = new WeakSet<Images>()
function validateDocument(doc: Doc, images?: Map<Layer, string>) {
  let start = false
  const ids = new Set<string>()
  function check(ok: unknown, field: string, code = 'invalid') {
    if (!ok) throw new FileIssue(code, '잘못된 디자인 속성, ' + field)
  }
  function name(s: string, limit = 200) {
    check(typeof s === 'string' && s.trim() && s.length <= limit, 'name')
  }
  function identity(item: Page | Layer) {
    check(item && typeof item === 'object' && !Array.isArray(item), '항목')
    name(item.name, 'type' in item ? 512 : 200)
    check(typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id), 'id')
    check(!ids.has(item.id), '중복 id ' + item.id, 'duplicate_id')
    ids.add(item.id)
  }
  function numeric(value: unknown, field: string, min = -1e6, max = 1e6) {
    check(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max, field)
  }
  function validateImage(src: string | undefined) {
    check(
      typeof src === 'string' &&
        (src === 'knot.png' || /^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z\d+/]+=*$/.test(src)),
      '로컬 이미지 참조',
      'reference',
    )
    if (src !== 'knot.png') {
      const data = src!.slice(src!.indexOf(',') + 1)
      const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
      check(data.length % 4 === 0 && !data.endsWith('==='), '이미지 데이터', 'reference')
      check(
        (data.length * 3) / 4 - padding <= 10 * 1024 * 1024,
        '이미지는 최대 10MB입니다.',
        'image_size',
      )
    }
  }
  function walk(children: Layer[], depth: number, parent?: Layer) {
    check(depth <= 32, '중첩 깊이는 최대 32입니다.', 'depth')
    check(Array.isArray(children), 'children')
    for (const l of children) {
      identity(l)
      if (l.flowStart) {
        check(!start, '시작 화면은 하나만 지정하세요.')
        start = true
      }
      check(types.includes(l.type), '레이어 유형')
      const defaults = defaultKeys.get(l.type)!
      for (const key of Object.keys(l))
        check(
          Object.hasOwn(defaults, key) ||
            styleKeys.has(key) ||
            ['rotation', 'flipX', 'flipY', 'pivotX', 'pivotY'].includes(key) ||
            (key === 'vector' && (l.type === 'path' || l.type === 'image')) ||
            (key === 'figStyle' && validFigStyle(l)) ||
            (key === 'union' && l.type === 'frame' && typeof l.union === 'boolean') ||
            (key === 'maskStart' && typeof l.maskStart === 'boolean') ||
            (key === 'clipContent' && l.type === 'frame' && typeof l.clipContent === 'boolean') ||
            (key === 'figLayout' && validFigLayout(l)) ||
            (key === 'figSection' && l.type === 'frame' && l.figSection === true) ||
            (key === 'figFlow' && validFigFlow(l.figFlow)) ||
            (key === 'figText' && l.type === 'text' && validImportedText(l.figText!)) ||
            (key === 'verticalAlign' &&
              l.type === 'text' &&
              (l.verticalAlign === 'center' || l.verticalAlign === 'bottom')) ||
            (key === 'imageIndex' &&
              l.type === 'frame' &&
              Number.isInteger(l.imageIndex) &&
              l.imageIndex! >= 0 &&
              l.imageIndex! <= 16) ||
            (key === 'maskId' && l.type === 'group' && typeof l.maskId === 'string') ||
            (key === 'component' &&
              l.type === 'frame' &&
              !!doc.library &&
              typeof l.component === 'string') ||
            (key === 'sourceNode' &&
              !!doc.library &&
              typeof l.sourceNode === 'string' &&
              /^[a-zA-Z0-9_-]{1,80}$/.test(l.sourceNode)) ||
            (key === 'icons' && !!l.component) ||
            (key === 'glyph' &&
              l.type === 'rect' &&
              typeof l.glyph === 'string' &&
              Object.hasOwn(icons, l.glyph)) ||
            (key === 'iconSlot' &&
              !!parent?.component &&
              l.type === 'rect' &&
              (l.iconSlot === 'start' || l.iconSlot === 'end')) ||
            (key === 'flowStart' && l.type === 'frame' && !l.figSection && typeof l.flowStart === 'boolean') ||
            (key === 'overlapReason' &&
              typeof l.overlapReason === 'string' &&
              !!l.overlapReason.trim() &&
              l.overlapReason.length <= 200) ||
            (key === 'interaction' && validInteraction(l.interaction)) ||
            (key === 'frameMode' &&
              !!doc.library &&
              l.type === 'frame' &&
              (l.frameMode === 'light' || l.frameMode === 'dark')) ||
            (key === 'sharedStyle' &&
              doc.library?.scope === 'project' &&
              typeof l.sharedStyle === 'string') ||
            (['variableRefs', 'additionalStyles', 'effectScale'].includes(key) &&
              doc.library?.scope === 'project') ||
            (key === 'bindings' && !!doc.library) ||
            ((key === 'part' || key === 'variant') && !!l.component && typeof l[key] === 'string') ||
            ((l.type === 'image' || l.type === 'frame') &&
              [
                'src',
                'imageMatrix',
                'imageOpacity',
                'imageFit',
                'imageFocus',
                'imageZoom',
                'imageTint',
              ].includes(key)) ||
            (key === 'textRendering' && l.type === 'text' && l.textRendering === 'geometricPrecision') ||
            (key === 'labelFit' && l.type === 'text' && typeof l.labelFit === 'boolean') ||
            ((key === 'textWrap' || key === 'textStyles' || key === 'paragraphAlign') &&
              l.type === 'text') ||
            sizingKeys.has(key) ||
            (isContainer(l.type) && containerKeys.has(key)),
          key,
        )
      for (const [pinKey, baseKey, mode] of [
        ['pinX', 'pinBaseX', 'widthMode'],
        ['pinY', 'pinBaseY', 'heightMode'],
      ] as const) {
        const pin = l[pinKey],
          base = l[baseKey]
        if (pin !== undefined) {
          check(pins.includes(pin), pinKey)
          check(
            parent && (!active(parent) || l.absolute),
            '고정점은 자유 배치나 절대 위치에서만 사용하세요.',
          )
          check(
            l[mode] !== 'hug' || (pin !== 'both' && pin !== 'scale'),
            '양쪽 또는 비율 고정 시 해당 축을 고정 크기로 설정하세요.',
          )
        }
        if (base !== undefined) {
          check(pin && base && typeof base === 'object' && Object.keys(base).length === 3, baseKey)
          numeric(base.parent, baseKey, 1, 50000)
          numeric(base.start, baseKey)
          numeric(base.size, baseKey, 1, 50000)
        }
      }
      for (const key of limitKeys) if (l[key] !== undefined) numeric(l[key], key, 1, 50000)
      check((l.minW ?? 1) <= (l.maxW ?? 50000), '최소 너비가 최대 너비보다 큽니다.')
      check((l.minH ?? 1) <= (l.maxH ?? 50000), '최소 높이가 최대 높이보다 큽니다.')
      if (l.layoutSeed !== undefined) check(typeof l.layoutSeed === 'string', '원본 배치')
      if (l.stackOverlap !== undefined) numeric(l.stackOverlap, '겹침', 0, 50000)
      for (const k of spacingKeys) if (l[k] !== undefined) numeric(l[k], k, 0, 50000)
      if (l.layout !== undefined)
        check(['none', 'horizontal', 'vertical', 'grid'].includes(l.layout), 'layout')
      if (l.justify !== undefined)
        check(['start', 'center', 'end', 'space-between'].includes(l.justify), 'justify')
      if (l.alignItems !== undefined)
        check(['start', 'center', 'end'].includes(l.alignItems), 'alignItems')
      if (l.columns !== undefined)
        check(
          Number.isInteger(l.columns) && l.columns >= 1 && l.columns <= 100,
          '열 수는 1~100 사이의 정수로 입력하세요.',
        )
      if (l.columnWrap !== undefined) check(typeof l.columnWrap === 'boolean', 'columnWrap')
      if (wrapsColumns(l))
        check(
          (l.heightMode ?? 'fixed') === 'fixed' && l.pinY !== 'both' && l.pinY !== 'scale',
          '세로 줄 바꿈을 쓰려면 부모 높이를 고정하세요.',
        )
      if (parent && wrapsColumns(parent) && inFlow(l))
        check(l.heightMode !== 'hug', '세로 줄 바꿈 항목의 높이를 고정 또는 채우기로 바꾸세요.')
      if (l.wrap !== undefined) check(typeof l.wrap === 'boolean', 'wrap')
      if (l.absolute !== undefined) check(typeof l.absolute === 'boolean', 'absolute')
      for (const key of ['widthMode', 'heightMode'] as const) {
        const mode = l[key]
        if (mode !== undefined)
          check(
            mode === 'fixed' ||
              mode === 'fill' ||
              (mode === 'hug' && (active(l) || (key === 'heightMode' && l.type === 'text'))),
            key,
          )
      }
      for (const k of ['x', 'y'] as const) numeric(l[k], k)
      for (const k of ['w', 'h'] as const) numeric(l[k], k, 1, 50000)
      if (l.rotation !== undefined) numeric(l.rotation, 'rotation')
      for (const k of ['pivotX', 'pivotY'] as const) if (l[k] !== undefined) numeric(l[k], k, 0, 100)
      for (const k of ['flipX', 'flipY'] as const)
        if (l[k] !== undefined) check(typeof l[k] === 'boolean', k)
      numeric(l.opacity, 'opacity', 0, 1)
      numeric(l.radius, 'radius', 0)
      if (
        l.fills !== undefined ||
        l.corners !== undefined ||
        l.strokeAlign !== undefined ||
        l.strokeOpacity !== undefined ||
        l.strokeJoin !== undefined ||
        l.dash !== undefined ||
        l.effects !== undefined
      )
        validateAppearance(l, check)
      numeric(l.strokeWidth, 'strokeWidth', 0, 5000)
      for (const c of [l.fill, l.stroke])
        check(typeof c === 'string' && colorPattern.test(c), '색상 #RRGGBB')
      check(typeof l.hidden === 'boolean' && typeof l.locked === 'boolean', 'hidden / locked')
      if (l.type === 'text') {
        check(
          typeof l.text === 'string' &&
            (fonts.includes(l.font!) || isLocalFont(l.font)) &&
            ['left', 'center', 'right'].includes(l.align!),
          'text / font / align',
        )
        if (images && l.figText && l.figText.key !== textKey(l)) delete l.figText
        if (l.paragraphAlign !== undefined)
          check(validParagraphs(l.text!, l.paragraphAlign), 'paragraphAlign')
        if (l.textStyles !== undefined) {
          check(validStyles(l.text!, l.textStyles), 'textStyles')
          for (const run of l.textStyles)
            if (run.colorToken !== undefined)
              check(doc.library?.scope === 'project' && !!run.colorToken, '문자 색상 토큰')
        }
        if (l.textWrap !== undefined) check(l.textWrap === 'manual' || l.textWrap === 'word', 'textWrap')
        numeric(l.fontSize, 'fontSize', 1, 2000)
        numeric(l.weight, 'weight', 100, 900)
        numeric(l.leading, 'leading', 0.1, 10)
        numeric(l.tracking, 'tracking', -1000, 1000)
      }
      if (l.type === 'path' || l.vector !== undefined) check(validPath(l.vector), 'SVG 경로')
      if (l.type === 'image' || l.src !== undefined) {
        if (l.imageOpacity !== undefined) numeric(l.imageOpacity, '이미지 불투명도', 0, 1)
        if (l.imageMatrix !== undefined) {
          const m = l.imageMatrix
          check(Array.isArray(m) && m.length === 6, '이미지 행렬')
          for (const v of m) numeric(v, '이미지 행렬', -1e6, 1e6)
          check(Math.abs(m[0] * m[4] - m[1] * m[3]) > 1e-12, '이미지 자르기 영역')
        }
        if (l.imageTint !== undefined) {
          check(Array.isArray(l.imageTint) && l.imageTint.length === 4, 'imageTint')
          for (const value of l.imageTint) numeric(value, 'imageTint', 0, 1)
        }
        if (l.imageFit !== undefined)
          check(['contain', 'cover', 'crop'].includes(l.imageFit), 'imageFit')
        if (l.imageFocus !== undefined) check(imageFocuses.includes(l.imageFocus), 'imageFocus')
        if (l.imageZoom !== undefined) numeric(l.imageZoom, 'imageZoom', 100, 1000)
        if (!images?.has(l) || images.get(l) !== l.src) {
          if (typeof l.src === 'string' && l.src.startsWith('asset:')) {
            check(doc.images && Object.hasOwn(doc.images, l.src.slice(6)), '이미지 원본', 'reference')
          } else validateImage(l.src)
          images?.set(l, l.src!)
        }
      }
      if (isContainer(l.type)) walk(l.children!, depth + 1, l)
      if (l.maskId !== undefined) {
        check(
          l.children!.length >= 2 && l.children!.some((c) => c.id === l.maskId && maskShape(c)),
          '마스크 도형과 내용이 필요합니다. 먼저 마스크를 해제하세요.',
        )
      }
    }
  }
  check(
    doc &&
      typeof doc === 'object' &&
      Object.keys(doc).every((k) => ['name', 'version', 'pages', 'library', 'images'].includes(k)),
    '문서',
  )
  if (doc.images !== undefined && !validatedImages.has(doc.images)) {
    check(doc.images && typeof doc.images === 'object' && !Array.isArray(doc.images), '이미지 목록')
    for (const [key, value] of Object.entries(doc.images)) {
      check(/^image-[1-9]\d*$/.test(key) && value !== 'knot.png', '이미지 원본', 'reference')
      validateImage(value)
    }
    validatedImages.add(Object.freeze(doc.images))
  }
  name(doc.name)
  check(doc.version === 1 && Array.isArray(doc.pages) && doc.pages.length, 'pages')
  for (const p of doc.pages) {
    identity(p)
    check(
      Object.keys(p).every(
        (k) =>
          ['name', 'id', 'children'].includes(k) || (k === 'figFlow' && validFigPageFlow(p.figFlow)),
      ),
      '페이지',
    )
    walk(p.children, 0)
  }
  return doc
}

// Call only with an owned document. Existing free-positioned layers are preserved.
export function prepare(doc: Doc) {
  // A layout pass changes geometry, not image bytes. Recheck replaced sources.
  const images = new Map<Layer, string>()
  validateDocument(doc, images)
  for (let pass = 0; pass <= 16; pass++) {
    if (doc.library !== undefined) {
      if (!doc.library) throw new FileIssue('invalid', '라이브러리를 확인하세요.')
      resolveComponents(doc)
    }
    for (const page of doc.pages) layoutPage(page)
    validateDocument(doc, images)
    if (!refreshSources(doc)) return doc
  }
  throw new FileIssue('invalid', '원본 레이어 연결이 순환합니다.')
}
