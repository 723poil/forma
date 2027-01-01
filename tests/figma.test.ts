import test from 'node:test'
import assert from 'node:assert/strict'
import { make, prepare } from '../src/model.ts'
import { compare, documentFrom, frames } from '../figma/document.js'
import { extract, inspect, insert } from '../figma/bridge.js'

function sample() {
  const icon = make('rect', { id: 'icon', name: '아이콘', w: 16, h: 16 })
  const text = make('text', { id: 'text', name: '문구', text: '열기', w: 40, h: 20 })
  const button = make('frame', {
    id: 'button',
    name: '버튼',
    layout: 'horizontal',
    gap: 8,
    padding: 12,
    widthMode: 'hug',
    children: [icon, text],
    bindings: { background: 'brand' },
  })
  return prepare({
    name: '예제',
    version: 1,
    library: {
      version: 1,
      scope: 'project',
      tokens: { brand: { type: 'color', value: '#123456' } },
      components: {},
    },
    pages: [
      { id: 'one', name: '첫째', children: [make('frame', { id: 'other' })] },
      { id: 'two', name: '둘째', children: [button] },
    ],
  })
}
function host() {
  const variables = new Map()
  function node(type: string): any {
    const values = new Map()
    return {
      type,
      x: 0,
      y: 0,
      children: type === 'FRAME' || type === 'PAGE' ? [] : undefined,
      appendChild(child: any) {
        this.children.push(child)
        child.parent = this
      },
      setPluginData(k: string, v: string) {
        values.set(k, v)
      },
      getPluginData(k: string) {
        return values.get(k) || ''
      },
      resize(w: number, h: number) {
        this.width = w
        this.height = h
      },
      cornerRadius: 0,
      fontWeight: 500,
      remove() {
        this.removed = true
        if (this.parent) this.parent.children = this.parent.children.filter((c: any) => c !== this)
      },
    }
  }
  const currentPage = node('PAGE')
  currentPage.selection = []
  return {
    currentPage,
    createFrame: () => node('FRAME'),
    createRectangle: () => node('RECTANGLE'),
    createText: () => node('TEXT'),
    loadFontAsync: async () => {},
    variables: {
      createVariableCollection: () => node('collection'),
      createVariable: (name: string) => {
        const v = node('variable')
        v.name = name
        v.setValueForMode = () => {}
        variables.set(name, v)
        return v
      },
      getVariableByIdAsync: async (id: string) => variables.get(id),
      setBoundVariableForPaint: (p: object, k: string, v: any) => ({
        ...p,
        boundVariables: { [k]: { id: v.name } },
      }),
    },
  }
}
test('F38 페이지 선택, 글꼴 대체, 실패 시 선택 복원', async () => {
  const doc = sample(),
    api = host()
  const roots = frames(doc, ['button'])
  assert.equal(roots.length, 1)
  api.loadFontAsync = async (...args: any[]) => {
    if (args[0].style !== 'Regular') throw Error()
  }
  assert.match((await inspect(api, roots)).join(' '), /Inter Regular/)
  const old = api.createFrame()
  api.currentPage.appendChild(old)
  api.currentPage.selection = [old]
  api.createText = () => {
    throw Error('실패')
  }
  await assert.rejects(insert(api, roots), /실패/)
  assert.deepEqual(api.currentPage.children, [old])
  assert.deepEqual(api.currentPage.selection, [old])
  await assert.rejects(
    insert(api, roots, () => true),
    /취소/,
  )
  assert.throws(() => prepare({ ...doc, version: 2 } as any))
})
test('F39 선택한 두 화면, 오토 레이아웃과 색상 변수 왕복', async () => {
  const api = host(),
    doc = sample()
  await assert.rejects(extract(api), /프레임/)
  const roots = frames(doc, ['other', 'button'])
  await inspect(api, roots)
  const nodes = await insert(api, roots)
  api.currentPage.appendChild(api.createFrame())
  assert.equal(nodes[1].children[1].textAutoResize, 'WIDTH_AND_HEIGHT')
  assert.equal(nodes[1].layoutSizingHorizontal, 'HUG')
  const data = await extract(api)
  const result = documentFrom(data)
  assert.deepEqual(
    result.pages[0].children.map((l: any) => l.id),
    ['other', 'button'],
  )
  assert.deepEqual(compare(roots, result.pages[0].children, 'Forma'), [])
  result.library!.tokens.brand.value = '#990000'
  assert.equal(prepare(result as any).pages[0].children[1].fill, '#990000')
})
test('F40 두 방향의 누락, 간격, 같은 색의 연결 해제와 중복 ID', () => {
  for (const way of ['Forma', 'Figma']) {
    const a = frames(sample(), ['button']),
      b = structuredClone(a),
      prior = structuredClone(a)
    assert.deepEqual(compare(a, b, way), [])
    b[0].children.shift()
    b[0].gap = 12
    delete b[0].bindings
    const saved = structuredClone(b)
    assert.deepEqual(
      compare(a, b, way)
        .map((d: any) => d.key)
        .sort(),
      ['bindings', 'gap', '레이어'],
    )
    assert.deepEqual(a, prior)
    assert.deepEqual(b, saved)
    assert.match(compare(a, [...b, ...b], way)[0].kind, /검사 불가/)
  }
})

test('F39 컴포넌트 원본, 인스턴스 문구와 토큰 연결을 분리한다', async () => {
  const api = host(),
    roots = frames(sample(), ['button'])
  await inspect(api, roots)
  const [instance] = await insert(api, roots)
  const master = api.createFrame()
  Object.assign(master, instance, {
    type: 'COMPONENT',
    id: '4:2',
    name: '원본',
    children: [instance.children[0], { ...instance.children[1], characters: '저장' }],
  })
  instance.type = 'INSTANCE'
  instance.getMainComponentAsync = async () => master
  const data = await extract(api)
  const result = documentFrom(data)
  const frame = result.pages[0].children[0]
  assert.equal(frame.children![1].text, '열기')
  assert.equal(result.library!.components[frame.component!].tree!.children![1].text, '저장')
  result.library!.tokens.brand.value = '#224466'
  assert.equal(prepare(result).pages[0].children[0].fill, '#224466')
  const [copy] = frames(result, ['button'])
  assert.equal(copy.definition.children[1].text, '저장')
})
test('F38, F39 이미지, 경로와 공유 스타일을 다시 편집할 수 있다', async () => {
  const api: any = host()
  api.createVector = api.createRectangle
  api.base64Decode = (s: string) => Buffer.from(s, 'base64')
  api.base64Encode = (b: Buffer) => b.toString('base64')
  api.createImage = (bytes: Buffer) => ({ hash: bytes })
  api.getImageByHash = (b: Buffer) => ({ getBytesAsync: async () => b })
  let style: any
  api.createPaintStyle = () => (style = Object.assign(api.createFrame(), { id: 'S:123' }))
  api.getStyleByIdAsync = async () => style
  api.createRectangle = () =>
    Object.assign(host().createFrame(), {
      children: undefined,
      setFillStyleIdAsync(id: string) {
        Object.assign(this, { fillStyleId: id })
      },
    })
  api.createVector = () => Object.assign(api.createRectangle(), { type: 'VECTOR' })
  const rect = api.createRectangle
  api.createRectangle = () => Object.assign(rect(), { type: 'RECTANGLE' })
  const img = make('image', {
    id: 'img',
    src: 'data:image/png;base64,iVBORw0KGgo=',
    imageFit: 'contain',
  })
  const path = make('path', {
    id: 'path',
    vector: {
      w: 160,
      h: 100,
      d: 'M0 0 L160 100 L0 100 Z',
      cap: 'round',
      join: 'bevel',
      rule: 'evenodd',
    },
  })
  const doc = sample()
  doc.library!.styles = { accent: { name: '강조', props: { background: 'brand' } } }
  const surface = make('rect', { id: 'panel', sharedStyle: 'accent' })
  doc.pages[0].children[0].children = [img, path, surface]
  const roots = frames(prepare(doc), ['other'])
  await insert(api, roots)
  const out = documentFrom(await extract(api))
  assert.deepEqual(compare(roots, out.pages[0].children, 'Forma'), [])
  assert.equal(out.library!.styles!.accent.props.background, 'brand')
})

import { portion, appendDesign } from '../src/figmaScope.ts'
test('F38 선택한 하위 레이어와 연결된 라이브러리만 저장', async () => {
  const doc = sample()
  const page = doc.pages[1]
  const partial = portion(doc, [page], new Set(['text']))
  assert.equal(partial.library, undefined)
  assert.equal(partial.pages[0].children[0].id, 'text')
  const api = host()
  const roots = frames(partial, ['text'])
  await inspect(api, roots)
  await insert(api, roots)
  assert.equal((await extract(api)).children[0].type, 'text')
  const chosen = portion(doc, [page])
  assert.deepEqual(chosen.library?.tokens, doc.library?.tokens)
  assert.equal(chosen.pages.length, 1)
})
test('F39 같은 이름의 색상과 레이어를 두 번 추가해도 원본 유지', () => {
  const doc = sample(),
    source = sample()
  source.library!.tokens.brand.value = '#ABCDEF'
  const before = structuredClone(doc)
  const part = portion(source, [source.pages[1]])
  const first = appendDesign(doc, part, 'two')
  const second = appendDesign(first.doc, part, 'two')
  assert.deepEqual(doc, before)
  assert.deepEqual(
    second.page.children.map((l) => l.fill),
    ['#123456', '#ABCDEF', '#ABCDEF'],
  )
  assert.equal(new Set(second.page.children.map((l) => l.id)).size, 3)
  assert.equal(Object.keys(second.doc.library!.tokens).length, 2)
})

test('F38, F39 다른 페이지를 제외하고 스타일 별칭과 마스크, 내부 연결을 유지한다', () => {
  const doc = sample()
  const lib = doc.library!
  lib.tokens.alias = { type: 'color', alias: 'brand' }
  lib.tokens.unused = { type: 'color', value: '#999999' }
  lib.styles = { surface: { name: '표면', props: { background: 'alias' } } }
  const mask = make('rect', { id: 'mask' })
  const group = make('group', {
    id: 'masked',
    maskId: mask.id,
    children: [mask, make('rect', { sharedStyle: 'surface' })],
  })
  const root = doc.pages[0].children[0]
  root.children = [group]
  root.interaction = { trigger: 'click', action: 'navigate', target: 'button' }
  group.interaction = { trigger: 'click', action: 'navigate', target: root.id }
  const part = portion(prepare(doc), [doc.pages[0]])
  assert.deepEqual(Object.keys(part.library!.tokens).sort(), ['alias', 'brand'])
  assert.equal(part.pages[0].children[0].interaction, undefined)
  const next = appendDesign(doc, part)
  const added = next.page.children[0]
  const copy = added.children![0]
  assert.equal(copy.interaction?.target, added.id)
  assert.equal(copy.maskId, copy.children![0].id)
  assert.notEqual(copy.maskId, mask.id)
  assert.equal(copy.children![1].fill, '#123456')
  assert.equal(doc.pages.length, 2)
  assert.equal(next.doc.pages.length, 3)
})
test('F39 선택한 중첩 레이어의 좌표를 캔버스에 맞춘다', async () => {
  const api = host()
  const [button] = await insert(api, frames(sample(), ['button']))
  const child = button.children[0]
  button.id = 'node:1'
  Object.assign(child, {
    id: 'node:2',
    parent: button,
    absoluteTransform: [
      [1, 0, 125],
      [0, 1, 44],
    ],
  })
  api.currentPage.selection = [child]
  const data = await extract(api)
  assert.deepEqual(
    data.children.map((l) => [l.x, l.y]),
    [[125, 44]],
  )
})

test('F38, F39, F40 편집 가능한 텍스트의 바깥선과 선 불투명도 왕복', async () => {
  const api = host()
  const roots = frames(sample(), ['button'])
  Object.assign(roots[0].children[1], {
    stroke: '#000000',
    strokeWidth: 1,
    strokeAlign: 'outside',
    strokeOpacity: 0.8,
    opacity: 0.7,
  })
  assert.doesNotMatch((await inspect(api, roots)).join(' '), /strokeAlign|strokeOpacity/)
  const [button] = await insert(api, roots)
  const label = button.children[1]
  assert.equal(label.strokeAlign, 'OUTSIDE')
  assert.equal(label.strokeJoin, 'ROUND')
  assert.equal(label.strokes[0].opacity, 0.8)
  assert.equal(label.opacity, 0.7)
  const after = async () => documentFrom(await extract(api)).pages[0].children
  assert.deepEqual(compare(roots, await after(), 'Forma'), [])
  label.strokeJoin = 'MITER'
  assert.deepEqual(
    compare(roots, await after(), 'Forma').map((d: any) => d.key),
    ['strokeJoin'],
  )
  label.strokeJoin = 'ROUND'
  label.strokes[0].opacity = 0.5
  assert.deepEqual(
    compare(roots, await after(), 'Forma').map((d: any) => d.key),
    ['strokeOpacity'],
  )
})

test('F38, F39 텍스트 선 연결을 세 가지로 설정해 플러그인에서 왕복한다', async () => {
  for (const strokeJoin of ['miter', 'round', 'bevel']) {
    const api = host()
    const roots = frames(sample(), ['button'])
    Object.assign(roots[0].children[1], {
      stroke: '#FFFFFF',
      strokeWidth: 3,
      strokeAlign: 'outside',
      strokeOpacity: 0.8,
      strokeJoin,
    })
    await inspect(api, roots)
    const [button] = await insert(api, roots)
    assert.equal(button.children[1].strokeJoin, strokeJoin.toUpperCase())
    const result = documentFrom(await extract(api)).pages[0].children
    assert.equal(result[0].children![1].strokeJoin, strokeJoin)
    assert.deepEqual(compare(roots, result, 'Forma'), [])
  }
})

test('F38 공유 원본 하나로 두 이미지 레이어를 만든다', async () => {
  let count = 0
  const api = {
    ...host(),
    base64Decode: (s: string) => Buffer.from(s, 'base64'),
    createImage: (b: Buffer) => {
      assert.equal(b.toString(), 'GIF89a')
      count++
      return { hash: 'image' }
    },
  }
  const roots = [make('image', { src: 'asset:image-1' }), make('image', { src: 'asset:image-1' })]
  const result = await insert(api, roots, () => false, { 'image-1': 'data:image/gif;base64,R0lGODlh' })
  assert.equal(result.length, 2)
  assert.equal(count, 1)
})
