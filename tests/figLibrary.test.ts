import test from 'node:test'
import assert from 'node:assert/strict'
import { SceneGraph } from '@open-pencil/scene-graph'
import { fromFigGraph, readFig, writeFig } from '../src/figFile.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { changeLibrary, describeLibrary, layerTheme } from '../src/library.ts'
import { portion, appendDesign } from '../src/figmaScope.ts'
import { prepare, make } from '../src/model.ts'

function fixture() {
  const g = new SceneGraph()
  const page = g.getPages()[0].id
  const c = g.createCollection('Palette')
  const base = g.createVariable('Base', 'COLOR', c.id, { r: 1, g: 0, b: 0, a: 1 })
  const alias = g.createVariable('Label', 'COLOR', c.id, { aliasId: base.id })
  const space = g.createVariable('Indent', 'FLOAT', c.id, 8)
  const type = g.createNode('TEXT', page, {
    sharedStyleType: 'TEXT',
    name: 'Body',
    fontSize: 17,
    fontFamily: 'Inter',
    fontWeight: 700,
  })
  const f = g.createNode('FRAME', page, {
    layoutMode: 'VERTICAL',
    paddingLeft: 4,
    boundVariables: { paddingLeft: space.id },
    variableBindingScales: { paddingLeft: 0.5 },
  })
  g.createNode('TEXT', f.id, {
    name: 'Hello',
    text: 'Hello',
    fontSize: 17,
    fontWeight: 700,
    fontFamily: 'Inter',
    textStyleId: type.id,
    boundVariables: { 'fills/0/color': alias.id },
    fills: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }],
  })
  return fromFigGraph(g, 'tokens.fig')
}

test('컴포넌트 없는 .fig의 별칭, 글자 스타일, 배율과 여백을 편집하고 다시 연다', () => {
  const d = fixture()
  const { styles, tokens, uses } = describeLibrary(d)
  assert.equal(Object.keys(tokens).length, 3)
  const frame = d.pages[0].children.at(-1)!
  const text = frame.children![0]
  assert.equal(styles[text.sharedStyle!].name, 'Body')
  const key = text.bindings!.foreground!
  const base = tokens[key].alias!
  const indent = frame.variableRefs!.paddingLeft.token
  assert.ok(uses[indent].some((x) => x.includes(frame.id)))
  const edited = changeLibrary(d, [
    { op: 'token', id: base, token: { type: 'color', value: '#112233' } },
    { op: 'token', id: indent, token: { type: tokens[indent].type, value: 16 } },
    {
      op: 'style',
      id: text.sharedStyle!,
      style: {
        ...styles[text.sharedStyle!],
        typography: { ...styles[text.sharedStyle!].typography!, fontSize: 21 },
      },
    },
  ])
  const copy = parseDocument(Buffer.from(serialize(edited)))
  const result = copy.pages[0].children.at(-1)!
  assert.equal(result.paddingLeft, 8)
  assert.equal(layerTheme(copy, result.id).resolved.paddingLeft, 8)
  assert.equal(result.children![0].fontSize, 21)
  assert.equal(result.children![0].fill, '#112233')
  const sub = portion(d, d.pages, new Set([frame.id]))
  const merged = appendDesign(copy, sub).doc
  assert.equal(merged.pages.at(-1)!.children[0].paddingLeft, 4)
  assert.equal(merged.pages.at(-1)!.children[0].children![0].fill, '#FF0000')
  assert.equal(merged.pages.at(-1)!.children[0].children![0].fontSize, 17)
  frame.variableRefs!.paddingLeft.token = 'missing'
  assert.throws(() => prepare(d))
})

test('인스턴스에서 풀어 둔 색상은 원본 토큰과 값이 같아도 따라가지 않는다', () => {
  const g = new SceneGraph(),
    page = g.getPages()[0].id
  const c = g.createCollection('예제')
  const color = g.createVariable('흰색', 'COLOR', c.id, { r: 1, g: 1, b: 1, a: 1 })
  const main = g.createNode('COMPONENT', page, { name: '버튼' })
  const instance = g.createNode('INSTANCE', page, { componentId: main.id })
  for (const parent of [main, instance]) {
    g.createNode('TEXT', parent.id, {
      name: '본문',
      text: '본문',
      fills: [{ type: 'SOLID', visible: true, opacity: 1, color: { r: 1, g: 1, b: 1, a: 1 } }],
      boundVariables: parent === main ? { 'fills/0/color': color.id } : {},
    })
  }
  const d = fromFigGraph(g, 'sample.fig')
  const [a, b] = changeLibrary(d, [
    { op: 'token', id: Object.keys(d.library!.tokens)[0], token: { type: 'color', value: '#0000FF' } },
  ]).pages[0].children
  assert.equal(a.children![0].fill, '#0000FF')
  assert.equal(b.children![0].fill, '#FFFFFF')
})

test('문자 범위의 토큰과 그림자 변수는 스타일, 배율과 함께 저장된다', async () => {
  const g = new SceneGraph(),
    p = g.getPages()[0].id
  const c = g.createCollection('Shared')
  const shade = g.createVariable('Shade', 'COLOR', c.id, { r: 0, g: 0, b: 0, a: 0.25 })
  const ink = g.createVariable('Ink', 'COLOR', c.id, { r: 1, g: 1, b: 1, a: 1 })
  const blur = g.createVariable('Blur', 'FLOAT', c.id, 4)
  const shadow = {
    type: 'DROP_SHADOW' as const,
    color: { r: 0, g: 0, b: 0, a: 0.25 },
    offset: { x: 0, y: 4 },
    radius: 4,
    spread: 0,
    visible: true,
  }
  const style = g.createNode('RECTANGLE', p, {
    name: '음영',
    sharedStyleType: 'EFFECT',
    effects: [shadow],
    boundVariables: { 'effects/0/color': shade.id, 'effects/0/radius': blur.id },
  })
  const font = g.createNode('TEXT', p, {
    name: '본문',
    sharedStyleType: 'TEXT',
    fontSize: 16,
    fontWeight: 400,
  })
  g.createNode('TEXT', p, {
    text: 'AB',
    fontSize: 16,
    fontWeight: 400,
    textStyleId: font.id,
    effectStyleId: style.id,
    effects: [{ ...shadow, offset: { x: 0, y: 2 }, radius: 2 }],
    styleRuns: [
      {
        start: 0,
        length: 1,
        style: {
          fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }],
          boundVariables: { 'fills/0/color': ink.id },
        },
      },
    ],
  })
  const original = fromFigGraph(g, 'style.fig')
  const doc = await readFig(Uint8Array.from(await writeFig(original)).buffer, 'round.fig')
  assert.equal(doc.pages[0].children.at(-1)!.effectScale, 0.5)
  const selected = doc.pages[0].children.at(-1)!
  const sub = portion(doc, doc.pages, new Set([selected.id]))
  const { styles, tokens } = describeLibrary(sub)
  assert.equal(Object.keys(styles).length, 2)
  assert.equal(Object.keys(tokens).length, 3)
  const blurId = styles[selected.additionalStyles![0]].variableRefs!['effects/0/radius'].token
  const inkId = selected.textStyles![0].colorToken!
  const edited = changeLibrary(sub, [
    { op: 'token', id: inkId, token: { type: 'color', value: '#123456' } },
    { op: 'token', id: blurId, token: { type: 'number', value: 12 } },
  ])
  const layer = parseDocument(Buffer.from(serialize(edited))).pages[0].children[0]
  assert.equal(layer.textStyles![0].color, '#123456')
  assert.equal(layer.effects![0].opacity, 0.25)
  assert.equal(layer.effects![0].blur, 3)
  assert.throws(() => changeLibrary(sub, [{ op: 'deleteToken', id: inkId }]))
  assert.throws(() => changeLibrary(sub, [{ op: 'deleteToken', id: blurId }]))
})

test('전체 가져오기는 사용 전인 토큰과 삭제 표시를 보존하고 부분 선택은 참조만 가져온다', () => {
  const g = new SceneGraph()
  const page = g.getPages()[0].id
  const c = g.createCollection('종류')
  const n = g.createVariable('대기', 'FLOAT', c.id, -1)
  g.createVariable('문구', 'STRING', c.id, '시작')
  g.createVariable('표시', 'BOOLEAN', c.id, true)
  g.createNode('RECTANGLE', page)
  g.createNode('RECTANGLE', page)
  const d = fromFigGraph(g, 'document.fig', new Map(), new Set([n.id]))
  const all = portion(d, d.pages)
  assert.equal(Object.keys(all.library!.tokens).length, 3)
  assert.ok(
    Object.values(all.library!.tokens).some((t) => t.name === '[삭제됨] 종류/대기' && t.value === -1),
  )
  assert.equal(portion(d, d.pages, new Set([d.pages[0].children[0].id])).library, undefined)
})

test('전체 .fig와 선택 범위를 내보내도 글자 스타일, 색상 별칭과 여백 배율이 남는다', async () => {
  const doc = fixture()
  for (const source of [doc, portion(doc, doc.pages, new Set([doc.pages[0].children.at(-1)!.id]))]) {
    const bytes = await writeFig(source)
    const copy = await readFig(Uint8Array.from(bytes).buffer, 'copy.fig')
    const { tokens, styles } = describeLibrary(copy)
    assert.equal(Object.keys(tokens).length, 3)
    const frame = copy.pages[0].children.at(-1)!
    const text = frame.children![0]
    assert.equal(styles[text.sharedStyle!].name, 'Body')
    assert.equal(frame.variableRefs!.paddingLeft.scale, 0.5)
    const base = tokens[text.bindings!.foreground!].alias!
    assert.equal(tokens[base].name, 'Palette/Base')
    const next = changeLibrary(copy, [
      { op: 'token', id: base, token: { type: 'color', value: '#112233' } },
    ])
    assert.equal(next.pages[0].children.at(-1)!.children![0].fill, '#112233')
  }
})

test('내보낸 .fig의 표준 레코드에 컬렉션과 별칭, 다크 모드, 공유 채우기와 문자별 토큰을 쓴다', async () => {
  const doc = prepare({
    version: 1,
    name: '모드',
    pages: [
      {
        id: 'p',
        name: '화면',
        children: [
          make('frame', {
            sharedStyle: 'card',
            frameMode: 'dark',
            children: [
              make('text', {
                text: 'abcd',
                textStyles: [
                  { start: 0, end: 1, color: '#AAAAAA', colorToken: 'a' },
                  { start: 2, end: 3, color: '#AAAAAA', colorToken: 'b' },
                ],
              }),
            ],
          }),
        ],
      },
    ],
    library: {
      scope: 'project',
      version: 1,
      components: {},
      tokens: {
        bg: { name: '표면/배경', type: 'color', value: '#FFFFFF', dark: '#111111' },
        ink: { name: '표면/글자', type: 'color', value: '#000000', dark: '#EEEEEE' },
        a: { name: '표면/가', type: 'color', value: '#AAAAAA' },
        b: { name: '표면/나', type: 'color', alias: 'a' },
        old: { name: '[삭제됨] 표면/옛값', type: 'number', value: -1 },
        flag: { name: '표면/표시', type: 'boolean', value: 'true' },
        msg: { name: '표면/문구', type: 'string', value: '문구' },
      },
      styles: { card: { name: '카드', props: { background: 'bg', foreground: 'ink' } } },
    },
  })
  const prev = serialize(doc)
  const data = Uint8Array.from(await writeFig(doc)).buffer
  assert.equal(serialize(doc), prev)
  const { parseFigBuffer } = await import('@open-pencil/fig')
  const { nodeChanges: ns } = parseFigBuffer(data)
  const vars = ns.filter((n) => n.type === 'VARIABLE')
  const a = vars.find((n) => n.name === '가')!
  assert.equal(vars.length, 7)
  assert.equal(ns.find((n) => n.type === 'VARIABLE_SET')?.variableSetModes?.length, 2)
  assert.deepEqual(
    vars.find((n) => n.name === '나')?.variableDataValues?.entries?.[0].variableData.value?.alias?.guid,
    a.guid,
  )
  const style = ns.find((n) => n.styleType === 'FILL')!
  assert.deepEqual(
    style.fillPaints?.[0].colorVar?.value?.alias?.guid,
    vars.find((n) => n.name === '배경')!.guid,
  )
  assert.deepEqual(ns.find((n) => n.type === 'FRAME')?.styleIdForFill?.guid, style.guid)
  const copy = await readFig(data, 'modes.fig')
  const { tokens, styles } = describeLibrary(copy)
  assert.equal(Object.keys(tokens).length, 7)
  assert(Object.values(tokens).some((t) => t.name === '[삭제됨] 표면/옛값'))
  const frame = copy.pages[0].children[0]
  assert.equal(frame.frameMode, 'dark')
  assert.equal(frame.fill, '#111111')
  assert.equal(styles[frame.sharedStyle!].name, '카드')
  const text = frame.children![0]
  assert.equal(text.fill, '#EEEEEE')
  assert.equal(tokens[text.bindings!.foreground!].name, '표면/글자')
  assert.deepEqual(
    text.textStyles!.map((r) => tokens[r.colorToken!].name),
    ['표면/가', '표면/나'],
  )
})

test('외부 자산, 모드 이름, 변수 적용 범위와 그림자 표시를 저장하고 다시 내보낸다', async () => {
  const { parseFigBuffer } = await import('@open-pencil/fig')
  const d = fixture()
  const asset = (key: string) => ({
    key: key.repeat(40),
    version: '4:2',
    sourceLibraryKey: 'lk-' + 'a'.repeat(128),
    publishID: { sessionID: 4, localID: 10 },
    userFacingVersion: '4:2',
  })
  const frame = d.pages[0].children.at(-1)!
  const key = frame.variableRefs!.paddingLeft.token
  const token = d.library!.tokens[key]
  token.name = 'Space/Indent'
  token.fig = {
    asset: asset('a'),
    scopes: ['WIDTH_HEIGHT', 'GAP'],
    publishable: false,
    collection: {
      name: 'Space',
      light: 'Baseline',
      lightID: { sessionID: 4, localID: 3 },
      asset: asset('b'),
      publishable: false,
    },
  }
  const style = {
    name: 'Depth',
    props: {},
    fig: { asset: asset('c'), publishable: false },
    effects: [
      { type: 'shadow' as const, x: 0, y: 2, blur: 4, color: '#000000', showShadowBehindNode: false },
    ],
  }
  d.library!.styles!.depth = style
  frame.sharedStyle = 'depth'
  prepare(d)
  const data = Uint8Array.from(await writeFig(parseDocument(Buffer.from(serialize(d))))).buffer
  const ns = parseFigBuffer(data).nodeChanges
  const v = ns.find((n) => n.name === 'Indent')!
  assert.deepEqual(v.variableScopes, ['WIDTH_HEIGHT', 'GAP'])
  assert.equal(v.variableSetID?.assetRef?.key, asset('b').key)
  assert.equal(ns.find((n) => n.styleIdForEffect)?.styleIdForEffect?.assetRef?.key, asset('c').key)
  assert.equal(ns.find((n) => n.styleIdForEffect)?.effects?.[0].showShadowBehindNode, false)
  const copy = await readFig(data, 'copy.fig')
  const target = copy.pages[0].children.at(-1)!
  assert.deepEqual(copy.library!.tokens[target.variableRefs!.paddingLeft.token].fig, token.fig)
  assert.deepEqual(copy.library!.styles![target.sharedStyle!].fig, style.fig)
  const again = parseFigBuffer(Uint8Array.from(await writeFig(copy)).buffer).nodeChanges
  assert.equal(again.find((n) => n.styleType === 'EFFECT')?.effects?.[0].showShadowBehindNode, false)
  assert.equal(again.find((n) => n.name === 'Space')?.variableSetModes?.[0].name, 'Baseline')
  const edited = changeLibrary(copy, [
    {
      op: 'token',
      id: target.variableRefs!.paddingLeft.token,
      token: {
        name: token.name,
        type: copy.library!.tokens[target.variableRefs!.paddingLeft.token].type,
        value: 12,
      },
    },
  ])
  assert.deepEqual(edited.library!.tokens[target.variableRefs!.paddingLeft.token].fig, token.fig)
  token.fig.asset!.key = ''
  assert.throws(() => prepare(d))
})
