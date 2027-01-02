import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parseFigBuffer, writeFigArchive } from '@open-pencil/fig'
import { makeCanvasNodeChange, makeDocumentNodeChange } from '@open-pencil/fig/node-change'
import { initCodec, encodeMessage, getSchemaBytes, type NodeChange } from '@open-pencil/kiwi/fig/codec'
import { deflateSync } from 'fflate'
import { readFig, writeFig } from '../src/figFile.ts'
import { parseDocument, serialize } from '../src/format.ts'
import { appendDesign, portion } from '../src/figmaScope.ts'
import { prepare, make, type Doc } from '../src/model.ts'
import { apply } from '../src/ops.ts'
import { connections } from '../src/prototype.ts'

const id = (localID: number) => ({ sessionID: 17, localID })
const device = {
  type: 'PRESET',
  size: { x: 375, y: 812 },
  presetIdentifier: 'iPhone X',
  rotation: 'CCW_90',
}
async function fixture(
  canvas: Partial<NodeChange> = {},
  first: Partial<NodeChange> = {},
  last: Partial<NodeChange> = {},
) {
  await initCodec()
  const layer = (key: number, parent: number, type: string, name: string): NodeChange => ({
    guid: id(key),
    parentIndex: { guid: id(parent), position: String.fromCharCode(65 + key) },
    type,
    name,
    phase: 'CREATED',
    size: { x: 500, y: 900 },
    visible: true,
  })
  const nodeChanges = [
    makeDocumentNodeChange(id(0)),
    makeCanvasNodeChange(id(1), id(0), 'A', '시안', canvas),
    layer(2, 1, 'SECTION', '바깥'),
    layer(3, 2, 'SECTION', '안쪽'),
    { ...layer(4, 3, 'FRAME', '처음'), ...first },
    { ...layer(5, 3, 'FRAME', '다음'), ...last },
  ]
  const bytes = writeFigArchive({
    schemaDeflated: deflateSync(getSchemaBytes()),
    kiwiData: encodeMessage({ type: 'NODE_CHANGES', sessionID: 0, ackID: 0, nodeChanges }),
    thumbnailPNG: new Uint8Array(),
    metaJSON: '{}',
  })
  const doc = await readFig(bytes.slice().buffer, '중첩.fig')
  return parseDocument(new TextEncoder().encode(serialize(doc)))
}

async function output(doc: Doc) {
  const before = structuredClone(doc)
  const nodes = parseFigBuffer((await writeFig(doc)).slice().buffer).nodeChanges
  assert.deepEqual(doc, before)
  return nodes
}

test('F43 중첩 섹션과 프레임 순서를 유지한다', async () => {
  const doc = await fixture()
  const nodes = await output(doc)
  assert.deepEqual(
    nodes.slice(2).map((n) => [n.type, n.name]),
    [
      ['SECTION', '바깥'],
      ['SECTION', '안쪽'],
      ['FRAME', '처음'],
      ['FRAME', '다음'],
    ],
  )
  assert.deepEqual(
    nodes.slice(3).map((n) => n.parentIndex!.guid),
    [nodes[2].guid, nodes[3].guid, nodes[3].guid],
  )
  assert.equal(nodes[1].prototypeDevice, undefined)
  assert.equal(nodes[1].prototypeStartNodeID, undefined)
  assert.deepEqual(
    connections(doc).frames.map((e) => e.layer.name),
    ['처음', '다음'],
  )
  const section = doc.pages[0].children[0]
  assert.throws(
    () => apply(doc, [{ op: 'set', id: section.id, props: { flowStart: true } }]),
    /flowStart/,
  )
  const marked = await fixture({ prototypeStartNodeID: id(2) })
  assert.equal(connections(marked).start, null)
  const exported = await output(marked)
  assert.deepEqual(exported[1].prototypeStartNodeID, exported[2].guid)
})
test('F43 기기 크기, 식별자와 회전을 유지한다', async () => {
  const preset = { size: { x: 375, y: 812 }, presetIdentifier: 'APPLE_IPHONE_X_SPACE_GREY' }
  for (const prototypeDevice of [device, preset]) {
    const nodes = await output(await fixture({ prototypeDevice }))
    assert.deepEqual(nodes[1].prototypeDevice, prototypeDevice)
  }
})
test('F43 첫 화면과 이름이 있는 시작점을 새 ID에 연결하고 변경과 해제를 반영한다', async () => {
  const point = { name: '시작', description: '가입', position: '!' }
  const doc = await fixture({ prototypeStartNodeID: id(5) }, {}, { prototypeStartingPoint: point })
  const [a, b] = doc.pages[0].children[0].children![0].children!
  const nodes = await output(doc)
  assert.deepEqual(nodes[1].prototypeStartNodeID, nodes[5].guid)
  assert.deepEqual(nodes[5].prototypeStartingPoint, point)
  assert.equal(b.flowStart, true)
  const cleared = apply(doc, [{ op: 'set', id: b.id, props: { flowStart: false } }]).doc
  assert.equal((await output(cleared))[1].prototypeStartNodeID, undefined)
  const moved = await output(apply(cleared, [{ op: 'set', id: a.id, props: { flowStart: true } }]).doc)
  assert.deepEqual(moved[1].prototypeStartNodeID, moved[4].guid)
})
test('F43 끊긴 시작점은 새 레이어와 ID가 겹쳐도 연결되지 않는다', async () => {
  const collision = (await output(await fixture()))[4].guid!
  for (const missing of [collision, id(100)]) {
    const doc = await fixture({ prototypeStartNodeID: missing })
    const nodes = await output(portion(doc, doc.pages))
    const start = nodes[1].prototypeStartNodeID
    assert.ok(start)
    assert(
      !nodes.some((n) => n.guid?.sessionID === start.sessionID && n.guid?.localID === start.localID),
    )
    if (missing !== collision) assert.deepEqual(start, missing)
  }
})

const move = {
  connectionType: 'INTERNAL_NODE',
  navigationType: 'NAVIGATE',
  transitionNodeID: id(5),
  transitionType: 'DISSOLVE',
  transitionDuration: 0.25,
  easingType: 'INOUT_CUBIC',
}
const click = { interactionType: 'ON_CLICK' }
function reactions(n: NodeChange) {
  return n.prototypeInteractions as { event: object; actions: Record<string, unknown>[] }[]
}
test('F43 클릭 이동과 전환을 가져온 뒤 변경, 삭제를 반영한다', async () => {
  const source = await fixture(
    {},
    {
      prototypeInteractions: [{ id: id(11), event: click, actions: [move] }],
    },
    { prototypeInteractions: [{ id: id(12), event: click, actions: [{ connectionType: 'BACK' }] }] },
  )
  const [a, b] = source.pages[0].children[0].children![0].children!
  assert.deepEqual(a.interaction, {
    trigger: 'click',
    action: 'navigate',
    target: b.id,
    transition: 'fade',
    duration: 250,
  })
  assert.deepEqual(b.interaction, { trigger: 'click', action: 'back' })
  const initial = await output(source)
  assert.deepEqual(reactions(initial[4])[0].actions, [{ ...move, transitionNodeID: initial[5].guid }])
  assert.deepEqual(reactions(initial[5])[0].actions, [{ connectionType: 'BACK' }])
  a.interaction = {
    trigger: 'click',
    action: 'overlay',
    position: 'bottom',
    target: a.id,
    transition: 'slide',
    duration: 500,
  }
  b.interaction = { trigger: 'click', action: 'close' }
  const updated = await output(source)
  const action = reactions(updated[4])[0].actions[0]
  assert.equal(action.navigationType, 'OVERLAY')
  assert.deepEqual(action.transitionNodeID, updated[4].guid)
  assert.equal(updated[4].overlayPositionType, 'BOTTOM_CENTER')
  assert.equal(action.transitionType, 'SLIDE_FROM_RIGHT')
  assert.equal(action.transitionDuration, 0.5)
  assert.equal(reactions(updated[5])[0].actions[0].connectionType, 'CLOSE')
  const reopened = await readFig((await writeFig(source)).slice().buffer, '패널.fig')
  const [overlay, close] = reopened.pages[0].children[0].children![0].children!
  assert.deepEqual(overlay.interaction, { ...a.interaction, target: overlay.id })
  assert.deepEqual(close.interaction, b.interaction)
  const cleared = apply(
    source,
    [a, b].map((l) => ({ op: 'set', id: l.id, props: { interaction: null } })),
  ).doc
  const removed = await output(cleared)
  assert.equal(removed[4].prototypeInteractions, undefined)
  assert.equal(removed[5].prototypeInteractions, undefined)
})

test('F43 Forma 재생 예제의 시작점과 클릭 다섯 개를 FIG를 거쳐 다시 연결한다', async () => {
  const source = apply(
    { version: 1, name: '재생', pages: [] },
    JSON.parse(readFileSync('examples/prototype.json', 'utf8')),
  ).doc
  const reopened = await readFig((await writeFig(source)).slice().buffer, '재생.fig')
  const { start, brokenStart, links } = connections(reopened)
  const [welcome, home, detail, comments] = reopened.pages[0].children
  assert.equal(start, welcome.id)
  assert(!brokenStart)
  assert(links.every((l) => !l.broken))
  assert.deepEqual(
    links.map((l) => [l.action, l.target, l.position, l.transition, l.duration]),
    [
      ['navigate', home.id, undefined, 'fade', 180],
      ['back', undefined, undefined, undefined, undefined],
      ['overlay', detail.id, 'right', 'slide', 200],
      ['overlay', comments.id, 'center', 'fade', 200],
      ['close', undefined, undefined, undefined, undefined],
    ],
  )
})

test('F43 ID가 바뀌어도 스위치의 초기 변형과 양방향 전환을 유지한다', async () => {
  const bytes = Uint8Array.from(readFileSync('docs/pdd/evidence/exchange/fig-variant-0052.fig')).buffer
  const doc = parseDocument(Buffer.from(serialize(await readFig(bytes, 'switch.fig'))))
  const [frame, set] = doc.pages[0].children
  const [off, on] = set.children!
  assert.equal(frame.flowStart, true)
  assert.equal(connections(doc).links.length, 0)
  assert.equal(off.interaction, undefined)
  assert.equal(on.interaction, undefined)

  on.figFlow!.reactions![0].actions[0].transitionDuration = 1.2
  doc.pages[0].children.unshift(make('rect', { name: '앞에 추가' }))
  const original = parseFigBuffer(bytes).nodeChanges
  const nodes = await output(prepare(doc))
  const find = (name: string) => nodes.find((n) => n.name === name)!
  assert.deepEqual(nodes[1].prototypeStartNodeID, find('Switch test').guid)
  for (const [instance, source, target, ms] of [
    ['Top', 'State=Off', 'State=On', 250],
    ['Bottom', 'State=On', 'State=Off', 1200],
  ] as const) {
    const master = find(source)
    assert.notDeepEqual(master.guid, original.find((n) => n.name === source)!.guid)
    assert.deepEqual((find(instance).symbolData as { symbolID: unknown }).symbolID, master.guid)
    assert.equal(reactions(master).length, 1)
    const [{ event, actions }] = reactions(master)
    assert.deepEqual(event, click)
    assert.equal(actions.length, 1)
    const [{ transitionDuration, ...action }] = actions
    assert.equal(Math.round(Number(transitionDuration) * 1000), ms)
    assert.deepEqual(action, {
      connectionType: 'INTERNAL_NODE',
      navigationType: 'SWAP_STATE',
      transitionNodeID: find(target).guid,
      transitionType: 'SMART_ANIMATE',
      easingType: 'INOUT_CUBIC',
    })
  }
  const single = await output(portion(doc, doc.pages, new Set([off.id])))
  assert.equal(single.find((n) => n.name === 'State=Off')!.prototypeInteractions, undefined)
})

test('F43 지연과 변형, 외부 링크를 보존하고 부분 범위 밖의 동작만 제외한다', async () => {
  const external = {
    connectionType: 'URL',
    connectionURL: 'https://example.org/path?node-id=17-5#details',
    openUrlInNewTab: true,
  }
  const after = { interactionType: 'AFTER_TIMEOUT', transitionTimeout: 1.5 }
  const swap = { ...move, navigationType: 'SWAP_STATE', transitionType: 'SMART_ANIMATE' }
  const source = await fixture(
    { prototypeDevice: device, prototypeStartNodeID: id(5) },
    {
      prototypeInteractions: [
        { id: id(10), event: click, actions: [external] },
        { id: id(11), event: after, actions: [swap] },
        { id: id(12), event: { interactionType: 'MOUSE_ENTER' }, actions: [move, external] },
      ],
    },
  )
  const before = structuredClone(source)
  const [a, b] = source.pages[0].children[0].children![0].children!
  assert.equal(a.interaction, undefined)
  const picked = await output(portion(source, source.pages, new Set([a.id])))
  assert.equal(picked[1].prototypeStartNodeID, undefined)
  assert.deepEqual(
    reactions(picked[2]).map((r) => r.actions),
    [[external]],
  )
  const target = prepare({
    version: 1,
    name: '삽입',
    pages: [{ id: 'page', name: '기존', children: [make('frame', { flowStart: true })] }],
  })
  const appended = appendDesign(target, source)
  const [copy, dest] = appended.page.children[0].children![0].children!
  assert.notEqual(dest.id, b.id)
  assert.equal(copy.figFlow!.reactions![1].actions[0].transitionNodeID, dest.id)
  const nodes = await output(appended.doc)
  const page = nodes.find((n) => n.name === '시안')!
  const second = nodes.find((n) => n.name === '다음')!
  const all = reactions(nodes.find((n) => n.name === '처음')!)
  assert.deepEqual(page.prototypeDevice, device)
  assert.deepEqual(page.prototypeStartNodeID, second.guid)
  assert.deepEqual(nodes[1].prototypeStartNodeID, nodes[2].guid)
  assert.deepEqual(all[0].actions, [external])
  assert.deepEqual(all[1].event, after)
  assert.deepEqual(all[1].actions, [{ ...swap, transitionNodeID: second.guid }])
  assert.deepEqual(all[2].actions, [{ ...move, transitionNodeID: second.guid }, external])
  const partial = portion(appended.doc, [appended.page], new Set([copy.id]))
  assert.equal(partial.pages[0].figFlow?.start, undefined)
  assert.equal(appended.page.figFlow?.start, dest.id)
  const merged = await output(appendDesign(target, source, 'page').doc)
  assert.equal(merged[1].prototypeDevice, undefined)
  assert.deepEqual(merged[1].prototypeStartNodeID, merged[2].guid)
  assert.deepEqual(source, before)
})

test('F43 이전 문서는 프레임을 유지하고 잘못된 재생 설정을 거부한다', async () => {
  const page = { id: 'page', name: '예전 파일', children: [make('frame', { name: '섹션' })] }
  const doc = prepare({ version: 1, name: '시안', pages: [page] })
  const nodes = await output(doc)
  assert.equal(nodes[2].type, 'FRAME')
  for (const props of [
    { figSection: false },
    {
      figFlow: {
        reactions: [
          { event: click, actions: [{ connectionType: 'URL', connectionURL: 'javascript:alert(1)' }] },
        ],
      },
    },
    { figFlow: { reactions: [{ event: click, actions: [{ ...move, transitionNodeID: '../other' }] }] } },
    { figFlow: { reactions: [{ event: click, actions: [{ ...move, targetVariableID: id(7) }] }] } },
    { figFlow: { overlayPositionType: 'UNKNOWN' } },
  ]) {
    const bad = structuredClone(doc)
    Object.assign(bad.pages[0].children[0], props)
    assert.throws(() => prepare(bad), /fig/)
  }
  for (const props of [
    { prototypeDevice: { ...device, rotation: 'BAD' } },
    { start: { sessionID: -1, localID: 0 } },
  ]) {
    const bad = structuredClone(doc)
    Object.assign(bad.pages[0], { figFlow: props })
    assert.throws(() => prepare(bad), /페이지/)
  }
})

test('F43 다른 페이지의 시작점과 끊긴 이동의 대상을 구별한다', async () => {
  const base = await fixture({ prototypeStartNodeID: id(4) })
  const source = await fixture(
    { prototypeStartNodeID: id(5) },
    {
      prototypeInteractions: [{ event: click, actions: [{ ...move, transitionNodeID: id(100) }] }],
    },
  )
  const doc = appendDesign(base, source).doc
  const reopened = await readFig((await writeFig(doc)).slice().buffer, '두 페이지.fig')
  const nodes = await output(reopened)
  assert.deepEqual(nodes[1].prototypeStartNodeID, nodes[4].guid)
  assert.deepEqual(nodes[6].prototypeStartNodeID, nodes[10].guid)
  assert.deepEqual(reactions(nodes[9])[0].actions[0].transitionNodeID, id(100))
  const second = reopened.pages[1]
  const first = second.children[0].children![0].children![0]
  const picked = await output(portion(reopened, [second], new Set([first.id])))
  assert.equal(picked[1].prototypeStartNodeID, undefined)
  assert.deepEqual(reactions(picked[2])[0].actions[0].transitionNodeID, id(100))
})
test('F43 여러 클릭에서 범위 밖 이동과 지원하지 않는 조건을 빼도 남은 뒤로 동작을 유지한다', async () => {
  const back = { connectionType: 'BACK' }
  const source = await fixture(
    {},
    {
      prototypeInteractions: [
        { event: click, actions: [move] },
        { event: click, actions: [back] },
        { event: click, actions: [{ connectionType: 'CONDITIONAL' }, back] },
        { event: click, actions: [{ connectionType: 'URL', connectionURL: 'javascript:alert(1)' }] },
        { event: click, actions: [back], isDeleted: true },
      ],
    },
  )
  const first = source.pages[0].children[0].children![0].children![0]
  assert.equal(first.interaction, undefined)
  const all = await output(source)
  assert.equal(reactions(all[4]).length, 2)
  const picked = await output(portion(source, source.pages, new Set([first.id])))
  assert.deepEqual(reactions(picked[2])[0].actions, [back])
})
