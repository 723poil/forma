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
