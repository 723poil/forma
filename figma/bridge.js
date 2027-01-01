import { imageSource } from '../src/sharedImages.ts'
import { canAlignStroke, textStrokeJoin } from '../src/appearance.ts'

const sides = ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom']
const align = { start: 'MIN', center: 'CENTER', end: 'MAX', 'space-between': 'SPACE_BETWEEN' }
const weights = [
  '',
  'Thin',
  'Extra Light',
  'Light',
  'Regular',
  'Medium',
  'Semi Bold',
  'Bold',
  'Extra Bold',
  'Black',
]
const rgb = (s) => ({
  r: parseInt(s.slice(1, 3), 16) / 255,
  g: parseInt(s.slice(3, 5), 16) / 255,
  b: parseInt(s.slice(5), 16) / 255,
})
const solid = (s) => (!s || s === 'none' ? [] : [{ type: 'SOLID', color: rgb(s) }])
const flow = (l) => ['horizontal', 'vertical'].includes(l.layout)
function font(l) {
  return { family: l.font.replace(/^local:/, ''), style: weights[Math.round(l.weight / 100)] }
}
export async function inspect(api, roots) {
  const warnings = [],
    loaded = new Map(),
    components = new Set()
  async function visit(l, path) {
    path += '/' + l.name
    for (const k of l.omitted || []) warnings.push(path + ' 연결 제외 ' + k)
    if (l.imageFit === 'crop') warnings.push(path + ' 자르기 → 채우기')
    if (l.type === 'text' && l.weight % 100)
      warnings.push(path + ' 글자 굵기 → ' + Math.round(l.weight / 100) * 100)
    if (l.type === 'path' && l.vector.d.match(/[Aa]/))
      warnings.push(path + ' 타원 호 변환을 확인하세요.')
    if (l.type === 'text') {
      async function load(face) {
        const key = JSON.stringify(face)
        if (!loaded.has(key))
          loaded.set(
            key,
            api.loadFontAsync(face).then(
              () => true,
              () => false,
            ),
          )
        if (await loaded.get(key)) return face
        warnings.push(path + ' 글꼴 ' + face.family + ' ' + face.style + ' → Inter Regular')
        const fallback = { family: 'Inter', style: 'Regular' }
        await api.loadFontAsync(fallback)
        return fallback
      }
      l.face = await load(font(l))
      l.rangeFaces = []
      for (const run of l.textStyles || []) {
        if (run.font || run.weight) {
          const face = await load(font({ font: run.font || l.font, weight: run.weight || l.weight }))
          l.rangeFaces.push({ start: run.start, end: run.end, face })
        }
        if (run.color || run.underline) warnings.push(path + ' 미지원 문자 색상, 밑줄')
      }
    }
    for (const k of [
      'effects',
      'fills',
      'corners',
      'maskId',
      'flipX',
      'flipY',
      'pivotX',
      'pivotY',
      'interaction',
      'paragraphAlign',
      'glyph',
      'dash',
      'imageFocus',
      'imageZoom',
      'imageTint',
      'textRendering',
      'pinX',
      'pinY',
      'variant',
      'rowGap',
      'columns',
      'frameMode',
      'minW',
      'minH',
      'maxW',
      'maxH',
    ])
      if (l[k] != null) warnings.push(path + ' 미지원 ' + k)
    if (l.layout === 'grid' || l.type === 'group') warnings.push(path + ' → 고정 프레임')
    if (l.definition) await visit(l.definition, path + ' 원본')
    else if (l.component && !components.has(l.component))
      warnings.push(path + ' 첫 인스턴스를 새 컴포넌트 원본으로 사용')
    if (l.component) components.add(l.component)
    for (const c of l.children || []) await visit(c, path)
  }
  for (const l of roots) await visit(l, '')
  return warnings
}

export async function insert(api, roots, cancelled = () => false, images = {}) {
  const hashes = new Map()
  function imageHash(src) {
    if (!hashes.has(src)) {
      const data = imageSource(src, images)
      hashes.set(src, api.createImage(api.base64Decode(data.split(',')[1])).hash)
    }
    return hashes.get(src)
  }
  const page = api.currentPage,
    selection = page.selection,
    created = [],
    variables = new Map(),
    styles = new Map(),
    masters = new Map()
  let collection,
    steps = 0
  function keep(n) {
    created.push(n)
    return n
  }
  function check() {
    if (cancelled() || page.id !== api.currentPage.id) throw Error('가져오기 취소')
  }
  function identify(n, l) {
    n.setPluginData('forma', l.id)
  }
  function applyText(n, l) {
    n.fontName = l.face
    n.characters = l.text
    for (const r of l.rangeFaces || []) n.setRangeFontName(r.start, r.end, r.face)
  }
  async function override(n, l) {
    identify(n, l)
    n.name = l.name
    if (l.type === 'text') applyText(n, l)
    if (n.visible === l.hidden) n.visible = !l.hidden
    if ((n.children || []).length !== (l.children || []).length)
      throw Error(l.name + ' 컴포넌트 구조가 다릅니다.')
    for (let i = 0; i < (l.children || []).length; i++) await override(n.children[i], l.children[i])
  }
  async function add(l, parent, container, master = false) {
    if (++steps % 64 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    check()
    if (l.component && !master) {
      if (!masters.has(l.component)) {
        const m = await add(l.definition || l, page, null, true)
        m.x = Math.min(...roots.map((r) => r.x)) - m.width - 100
        m.y = masters.size ? Math.max(...Array.from(masters.values(), (v) => v.y + v.height)) + 40 : 0
        m.setPluginData('component', l.component)
        masters.set(l.component, m)
      }
      const n = keep(masters.get(l.component).createInstance())
      parent.appendChild(n)
      if (n.width !== l.w || n.height !== l.h) n.resize(l.w, l.h)
      await override(n, l)
      place(n, l, container)
      return n
    }
    const method = {
      frame: 'Frame',
      group: 'Frame',
      rect: 'Rectangle',
      image: 'Rectangle',
      ellipse: 'Ellipse',
      line: 'Line',
      text: 'Text',
      path: 'Vector',
    }
    const n = keep(master ? api.createComponent() : api['create' + method[l.type]]())
    parent.appendChild(n)
    identify(n, l)
    n.name = l.name
    if (l.type === 'path') {
      setPath(n, l)
      n.strokeCap = l.vector.cap === 'butt' ? 'NONE' : l.vector.cap.toUpperCase()
      n.strokeJoin = l.vector.join.toUpperCase()
    }
    if (l.type === 'text') {
      applyText(n, l)
      n.fontSize = l.fontSize
      n.lineHeight = { unit: 'PERCENT', value: l.leading * 100 }
      n.letterSpacing = { unit: 'PIXELS', value: l.tracking }
      n.textAlignHorizontal = l.align.toUpperCase()
      n.textAutoResize = 'NONE'
    }
    n.resize(l.w, l.type === 'line' ? 0 : l.h)
    if (l.type === 'text' && container?.widthMode === 'hug' && l.widthMode !== 'fill')
      n.textAutoResize = 'WIDTH_AND_HEIGHT'
    else if (l.type === 'text' && l.heightMode === 'hug') n.textAutoResize = 'HEIGHT'
    if ('cornerRadius' in n) n.cornerRadius = l.radius
    if ('clipsContent' in n) n.clipsContent = false
    n.opacity = l.opacity
    n.visible = !l.hidden
    n.locked = l.locked
    if (l.rotation) n.rotation = -l.rotation
    n.strokes = solid(l.stroke).map((paint) => ({ ...paint, opacity: l.strokeOpacity ?? 1 }))
    n.strokeWeight = l.strokeWidth
    if (canAlignStroke(l)) n.strokeAlign = (l.strokeAlign ?? 'center').toUpperCase()
    if (l.type === 'text' && l.stroke !== 'none') n.strokeJoin = textStrokeJoin(l).toUpperCase()
    let paints = solid(l.fill)
    if (l.type === 'image')
      paints = [
        {
          type: 'IMAGE',
          imageHash: imageHash(l.src),
          scaleMode: l.imageFit === 'contain' ? 'FIT' : 'FILL',
        },
      ]
    if (l.token && paints[0]?.type === 'SOLID') {
      if (!variables.has(l.token)) {
        if (!collection) collection = keep(api.variables.createVariableCollection('Forma'))
        const v = keep(api.variables.createVariable(l.token, collection, 'COLOR'))
        v.setValueForMode(collection.defaultModeId, rgb(l.fill))
        v.setPluginData('forma', l.token)
        variables.set(l.token, v)
      }
      paints = [api.variables.setBoundVariableForPaint(paints[0], 'color', variables.get(l.token))]
    }
    if (l.type !== 'line') n.fills = paints
    if (l.sharedStyle && !l.skipStyle && paints.length) {
      if (!styles.has(l.sharedStyle)) {
        const style = keep(api.createPaintStyle())
        style.name = l.sharedStyle
        style.paints = paints
        style.setPluginData('forma', l.sharedStyle)
        styles.set(l.sharedStyle, style)
      }
      await n.setFillStyleIdAsync(styles.get(l.sharedStyle).id)
    }
    if (flow(l)) {
      n.layoutMode = l.layout.toUpperCase()
      for (const k of sides) n[k] = l[k] ?? l.padding ?? 0
      n.itemSpacing = l.gap || 0
      n.primaryAxisAlignItems = align[l.justify || 'start']
      n.counterAxisAlignItems = align[l.alignItems || 'start']
      if (l.wrap) n.layoutWrap = 'WRAP'
    }
    for (const c of l.children || []) await add(c, n, l)
    place(n, l, container)
    return n
  }
  function setPath(n, l) {
    n.vectorPaths = [
      { windingRule: l.vector.rule === 'evenodd' ? 'EVENODD' : 'NONZERO', data: l.vector.d },
    ]
  }
  function place(n, l, p) {
    if (p && flow(p) && l.absolute) n.layoutPositioning = 'ABSOLUTE'
    if (!p || !flow(p) || l.absolute) {
      n.x = l.x
      n.y = l.y
    }
    for (const [key, axis] of [
      ['widthMode', 'Horizontal'],
      ['heightMode', 'Vertical'],
    ]) {
      if ((l[key] === 'hug' && flow(l)) || (l[key] === 'fill' && p && flow(p) && !l.absolute))
        n['layoutSizing' + axis] = l[key].toUpperCase()
    }
  }
  try {
    const result = []
    for (const l of roots) result.push(await add(l, page))
    check()
    page.selection = result
    return result
  } catch (e) {
    const failed = []
    for (const n of created.reverse())
      try {
        if (!n.removed) n.remove()
      } catch {
        failed.push(n.id)
      }
    if (page.id === api.currentPage.id) page.selection = selection
    if (failed.length) throw Error(e.message + ' 정리 실패 ' + failed.join(', '))
    throw e
  }
}
const hex = (p) =>
  p?.type === 'SOLID'
    ? '#' +
      ['r', 'g', 'b']
        .map((k) => ('0' + Math.round(p.color[k] * 255).toString(16)).slice(-2))
        .join('')
        .toUpperCase()
    : 'none'
const safe = (id) => 'f' + id.replace(/[^a-zA-Z0-9_-]/g, '-')
const ref = (n) => n.getPluginData('forma') || safe(n.id).toLowerCase().replace(/_/g, '-').slice(0, 38)
const reverse = (value) => Object.keys(align).find((k) => align[k] === value) || 'start'
export async function extract(api) {
  const page = api.currentPage
  const selected = new Set(
    page.selection
      .filter((n) =>
        [
          'FRAME',
          'INSTANCE',
          'COMPONENT',
          'GROUP',
          'RECTANGLE',
          'TEXT',
          'LINE',
          'ELLIPSE',
          'VECTOR',
        ].includes(n.type),
      )
      .map((n) => n.id ?? n),
  )
  if (!selected.size) throw Error('현재 페이지의 프레임이나 레이어를 선택하세요.')
  // Walk only ancestors of selected nodes, in canvas order.
  const parents = new Set()
  for (const n of page.selection)
    for (let a = n.parent; a && a !== page; a = a.parent) parents.add(a.id ?? a)
  const roots = []
  function collect(parent) {
    for (const n of parent.children) {
      if (selected.has(n.id ?? n)) roots.push(n)
      else if (parents.has(n.id ?? n)) collect(n)
    }
  }
  collect(page)
  const warnings = [],
    tokens = {},
    styles = {},
    ids = new Set(),
    definitions = {},
    sources = new Map()
  if (page.selection.length !== roots.length)
    warnings.push('지원하지 않는 선택과 중복된 하위 선택은 제외합니다.')
  async function read(n, path, scope = ids, isSource = false) {
    path += '/' + n.name
    const warn = (k) => warnings.push(path + ' ' + k)
    const id = n.getPluginData('forma') || safe(n.id)
    if (scope.has(id)) throw Error(path + ' 검사 불가, 중복 ID ' + id)
    scope.add(id)
    const p = n.fills?.[0],
      s = n.strokes?.find((paint) => paint.visible !== false)
    const type = {
      FRAME: 'frame',
      INSTANCE: 'frame',
      COMPONENT: 'frame',
      GROUP: 'group',
      RECTANGLE: p?.type === 'IMAGE' ? 'image' : 'rect',
      TEXT: 'text',
      LINE: 'line',
      ELLIPSE: 'ellipse',
      VECTOR: 'path',
    }[n.type]
    if (!type) {
      warn('누락 ' + n.type)
      return null
    }
    const l = {
      id,
      name: n.name,
      type,
      x: n.x,
      y: n.y,
      w: Math.max(1, n.width),
      h: Math.max(1, n.height),
      fill: hex(p),
      stroke: hex(s),
      strokeWidth: typeof n.strokeWeight === 'number' ? n.strokeWeight : 1,
      radius: typeof n.cornerRadius === 'number' ? n.cornerRadius : 0,
      opacity: n.opacity,
      hidden: !n.visible,
      locked: n.locked,
    }
    if (l.stroke !== 'none') {
      if (type !== 'image' && s.opacity < 1) l.strokeOpacity = s.opacity
      if (canAlignStroke(l) && ['INSIDE', 'OUTSIDE', 'CENTER'].includes(n.strokeAlign))
        l.strokeAlign = n.strokeAlign.toLowerCase()
      if (type === 'text' && ['MITER', 'ROUND', 'BEVEL'].includes(n.strokeJoin))
        l.strokeJoin = n.strokeJoin.toLowerCase()
    }
    if (n.rotation) l.rotation = -n.rotation
    if (n.rotation) warn('회전 기준점 차이 확인')
    if (n.boundVariables && Object.keys(n.boundVariables).some((k) => k !== 'fills'))
      warn('채우기 외 변수 연결 누락')
    if (n.textStyleId) warn('텍스트 스타일 연결 누락')
    if (n.strokeStyleId) warn('테두리 스타일 연결 누락')
    if (n.clipsContent) warn('내용 자르기 누락')
    if (n.type === 'GROUP' && n.rotation) warn('회전된 그룹의 좌표 확인')
    if (n.opacity === undefined) l.opacity = 1

    if (n.effects?.length) warn('효과 누락')
    if (n.isMask) warn('마스크 누락')
    if (
      n.fills?.length > 1 ||
      typeof n.fills === 'symbol' ||
      (p && p.type !== 'SOLID' && type !== 'image') ||
      p?.opacity < 1 ||
      p?.visible === false
    )
      warn('채우기 일부 누락')
    if (n.strokes?.length > 1 || (s && s.type !== 'SOLID')) warn('테두리 일부 누락')
    if (typeof n.cornerRadius === 'symbol') warn('개별 모서리 누락')
    if (n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL') {
      l.layout = n.layoutMode.toLowerCase()
      l.gap = Math.max(0, n.itemSpacing)
      if (n.itemSpacing < 0) warn('음수 간격 → 0')
      for (const k of sides) l[k] = n[k]
      l.justify = reverse(n.primaryAxisAlignItems)
      l.alignItems = reverse(n.counterAxisAlignItems)
      if (n.layoutWrap === 'WRAP') l.wrap = true
    } else if (n.layoutMode === 'GRID') warn('그리드 누락')
    if (n.layoutPositioning === 'ABSOLUTE' && n.parent?.layoutMode && n.parent.layoutMode !== 'NONE')
      l.absolute = true
    for (const [key, v] of [
      ['widthMode', n.layoutSizingHorizontal],
      ['heightMode', n.layoutSizingVertical],
    ]) {
      if (v === 'FILL' || (v === 'HUG' && (flow(l) || (type === 'text' && key === 'heightMode'))))
        l[key] = v.toLowerCase()
    }
    if (type === 'image') {
      const b = await api.getImageByHash(p.imageHash).getBytesAsync()
      const mime = { 137: 'png', 255: 'jpeg', 71: 'gif', 82: 'webp' }[b[0]]
      if (!mime) throw Error(path + ' 지원하지 않는 이미지')
      l.src = 'data:image/' + mime + ';base64,' + api.base64Encode(b)
      l.imageFit = p.scaleMode === 'FIT' ? 'contain' : 'cover'
      if (!['FIT', 'FILL'].includes(p.scaleMode)) warn('이미지 배치 → 채우기')
    }
    if (type === 'path') {
      const paths = n.vectorPaths
      if (!paths.length) {
        warn('빈 경로 누락')
        return null
      }
      l.vector = {
        d: paths.map((p) => p.data).join(' '),
        rule: paths[0].windingRule === 'EVENODD' ? 'evenodd' : 'nonzero',
        cap: { SQUARE: 'square', ROUND: 'round' }[n.strokeCap] || 'butt',
        join: { ROUND: 'round', BEVEL: 'bevel' }[n.strokeJoin] || 'miter',
        w: l.w,
        h: l.h,
      }
      if (paths.some((p) => p.windingRule !== paths[0].windingRule)) warn('경로 채우기 규칙 통합')
    }
    if (type === 'text') {
      const f = n.fontName
      if (
        typeof f === 'symbol' ||
        typeof n.fontSize === 'symbol' ||
        typeof n.lineHeight === 'symbol' ||
        typeof n.letterSpacing === 'symbol'
      )
        warn('혼합 문자 스타일 대체')
      if (n.hasMissingFont) warn('글꼴 없음')
      l.text = n.characters
      l.font = f.family || 'Inter'
      l.fontSize = typeof n.fontSize === 'number' ? n.fontSize : 16
      l.weight = typeof n.fontWeight === 'number' ? Math.min(900, Math.max(100, n.fontWeight)) : 400
      const lh = n.lineHeight,
        ls = n.letterSpacing
      l.leading =
        lh.unit === 'PERCENT' ? lh.value / 100 : lh.unit === 'PIXELS' ? lh.value / l.fontSize : 1.25
      l.tracking = ls.unit === 'PERCENT' ? (ls.value * l.fontSize) / 100 : ls.value || 0
      l.align = n.textAlignHorizontal === 'JUSTIFIED' ? 'left' : n.textAlignHorizontal.toLowerCase()
      if (n.textAutoResize === 'WIDTH_AND_HEIGHT') warn('텍스트 너비 → 현재 크기')
    }
    const alias = p?.boundVariables?.color
    if (
      (alias || n.fillStyleId) &&
      l.fill !== 'none' &&
      ['frame', 'rect', 'ellipse', 'text'].includes(type)
    ) {
      const v = alias && (await api.variables.getVariableByIdAsync(alias.id))
      const style =
        typeof n.fillStyleId === 'string' &&
        n.fillStyleId &&
        (await api.getStyleByIdAsync(n.fillStyleId))
      if (alias && !v) warn('변수 연결 누락')
      if (v || style) {
        const slot = type === 'text' ? 'foreground' : 'background'
        const key = v ? ref(v) : ('paint-' + ref(style)).slice(0, 50)
        if (tokens[key] && tokens[key].value !== l.fill) warn('변수 모드 → 첫 색상')
        else tokens[key] = { type: 'color', value: l.fill, name: (v || style).name.slice(0, 80) }
        if (style) {
          l.sharedStyle = style.getPluginData('forma') || ref(style) + '-' + slot
          styles[l.sharedStyle] = { name: style.name.slice(0, 80), props: { [slot]: key } }
        } else l.bindings = { [slot]: key }
      }
    } else if (alias || n.fillStyleId) warn('채우기 연결 누락')
    if (!isSource && (n.type === 'INSTANCE' || n.type === 'COMPONENT')) {
      const m = n.type === 'INSTANCE' ? await n.getMainComponentAsync() : n
      if (m) {
        l.component = m.getPluginData('component') || safe(m.id)
        if (!sources.has(l.component)) sources.set(l.component, m)
        if (m.parent?.type === 'COMPONENT_SET') warn('선택한 변형만 컴포넌트로 저장')
      } else warn('컴포넌트 연결 누락')
    }
    if (n.children) {
      l.children = []
      for (const c of n.children) {
        const child = await read(c, path, scope)
        if (child) {
          if (type === 'group') {
            child.x -= n.x
            child.y -= n.y
          }
          l.children.push(child)
        }
      }
    }
    return l
  }
  const children = []
  for (const n of roots) {
    const l = await read(n, '')
    if (!l) throw Error(n.name + ' 레이어를 변환할 수 없습니다.')
    if (n.parent && n.parent !== page) {
      l.x = n.absoluteTransform[0][2]
      l.y = n.absoluteTransform[1][2]
      delete l.absolute
      if (l.widthMode === 'fill') delete l.widthMode
      if (l.heightMode === 'fill') delete l.heightMode
      warnings.push('/' + n.name + ' 상위 배치에서 분리')
    }
    children.push(l)
  }
  for (const [key, m] of sources) definitions[key] = await read(m, '컴포넌트', new Set(), true)
  return { children, tokens, styles, definitions, warnings }
}
