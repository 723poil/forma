import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import type { SceneNode } from '@open-pencil/scene-graph'
import type { Doc, Layer, Page } from './model.ts'
import type { Interaction } from './prototype.ts'

type Guid = NonNullable<NodeChange['guid']>
// Only unresolved references retain a FIG GUID. Never match them against Forma IDs.
type Target = string | Guid
type Action = {
  connectionType: string
  navigationType?: string
  transitionNodeID?: Target
  transitionType?: string
  transitionDuration?: number
  connectionURL?: string
}
type Reaction = {
  event: { interactionType: string }
  actions: Action[]
  stateManagementVersion?: number
}
type Point = { x: number; y: number }
type Color = { r: number; g: number; b: number; a: number }
export type FigPageFlow = {
  start?: Target
  prototypeDevice?: {
    type?: string
    size?: Point
    presetIdentifier?: string
    rotation?: string
    device?: string
  }
  prototypeBackgroundColor?: Color
}
export type FigFlow = {
  // A missing interaction means deletion only when we exposed this click in Forma.
  editableClick?: true
  prototypeStartingPoint?: { name?: string; description?: string; position?: string }
  overlayPositionType?: string
  overlayRelativePosition?: Point
  overlayBackgroundInteraction?: string
  overlayBackgroundAppearance?: { backgroundType: string; backgroundColor?: Color }
  reactions?: Reaction[]
}

type Check = (v: unknown) => boolean
const oneOf =
  (...values: string[]): Check =>
  (v) =>
    typeof v === 'string' && values.includes(v)
const text: Check = (v) => typeof v === 'string' && v.length <= 4096 && !v.includes('\0')
const bool: Check = (v) => typeof v === 'boolean'
const number: Check = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e6
const nonnegative: Check = (v) => number(v) && Number(v) >= 0
const uint: Check = (v) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 0xffffffff
function fields(checks: Record<string, Check>, ...required: string[]): Check {
  return (v) =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    required.every((k) => Object.hasOwn(v, k)) &&
    Object.entries(v).every(([k, value]) => Object.hasOwn(checks, k) && checks[k](value))
}
const guid = fields({ sessionID: uint, localID: uint }, 'sessionID', 'localID')
const target: Check = (v) => (typeof v === 'string' ? /^[a-zA-Z0-9_-]{1,80}$/.test(v) : guid(v))
const point = fields({ x: number, y: number }, 'x', 'y')
const channel: Check = (v) => nonnegative(v) && Number(v) <= 1
const color = fields({ r: channel, g: channel, b: channel, a: channel }, 'r', 'g', 'b', 'a')
export const validFigPageFlow = fields({
  start: target,
  // Some preset devices contain only an identifier and a size.
  prototypeDevice: fields({
    type: oneOf('PRESET', 'CUSTOM', 'NONE', 'PRESENTATION'),
    size: fields({ x: nonnegative, y: nonnegative }, 'x', 'y'),
    presetIdentifier: text,
    rotation: oneOf('NONE', 'CCW_90'),
    device: oneOf('BROWSER', 'IOS_SIMULATOR'),
  }),
  prototypeBackgroundColor: color,
})
const event = fields(
  {
    interactionType: oneOf(
      'ON_CLICK',
      'AFTER_TIMEOUT',
      'ON_HOVER',
      'ON_PRESS',
      'MOUSE_IN',
      'MOUSE_OUT',
      'MOUSE_ENTER',
      'MOUSE_LEAVE',
      'MOUSE_DOWN',
      'MOUSE_UP',
      'DRAG',
    ),
    interactionMaintained: bool,
    interactionDuration: nonnegative,
    transitionTimeout: nonnegative,
  },
  'interactionType',
)
const directions = ['LEFT', 'RIGHT', 'TOP', 'BOTTOM']
const actionFields = fields(
  {
    connectionType: oneOf('INTERNAL_NODE', 'BACK', 'CLOSE', 'URL'),
    transitionNodeID: target,
    navigationType: oneOf('NAVIGATE', 'OVERLAY', 'SWAP', 'SWAP_STATE', 'SCROLL_TO'),
    transitionType: oneOf(
      'INSTANT_TRANSITION',
      'DISSOLVE',
      'FADE',
      'SMART_ANIMATE',
      'MAGIC_MOVE',
      'SCROLL_ANIMATE',
      ...['SLIDE_FROM', 'PUSH_FROM', 'MOVE_FROM', 'SLIDE_OUT_TO', 'MOVE_OUT_TO'].flatMap((prefix) =>
        directions.map((d) => prefix + '_' + d),
      ),
    ),
    transitionDuration: nonnegative,
    transitionTimeout: nonnegative,
    easingType: oneOf(
      'IN_CUBIC',
      'OUT_CUBIC',
      'INOUT_CUBIC',
      'LINEAR',
      'IN_BACK_CUBIC',
      'OUT_BACK_CUBIC',
      'INOUT_BACK_CUBIC',
      'CUSTOM_CUBIC',
      'SPRING',
      'GENTLE_SPRING',
      'CUSTOM_SPRING',
      'SPRING_PRESET_ONE',
      'SPRING_PRESET_TWO',
      'SPRING_PRESET_THREE',
      'HOLD',
      'EASE_IN',
    ),
    easingFunction: (v) => Array.isArray(v) && v.length <= 16 && v.every(number),
    transitionShouldSmartAnimate: bool,
    enableJitSmartAnimate: bool,
    transitionPreserveScroll: bool,
    transitionResetScrollPosition: bool,
    transitionResetInteractiveComponents: bool,
    transitionResetVideoPosition: bool,
    transitionOverridesEnabled: bool,
    overlayRelativePosition: point,
    extraScrollOffset: point,
    connectionURL: (v) => typeof v === 'string' && text(v) && /^https?:\/\/[^\s]+$/iu.test(v),
    openUrlInNewTab: bool,
    simpleLink: bool,
    interpolationColorSpace: oneOf('DEFAULT', 'OKLAB', 'OKLCH', 'HSL', 'SRGB_LINEAR'),
    interpolationHueMethod: oneOf('SHORTER', 'LONGER', 'INCREASING', 'DECREASING'),
  },
  'connectionType',
)
function action(a: Action) {
  return (
    actionFields(a) &&
    (a.connectionType === 'INTERNAL_NODE') === (a.transitionNodeID !== undefined) &&
    (a.connectionType === 'URL') === (a.connectionURL !== undefined)
  )
}
const reaction = fields(
  {
    event,
    actions: (v) => Array.isArray(v) && v.length > 0 && v.length <= 100 && v.every(action),
    stateManagementVersion: uint,
  },
  'event',
  'actions',
)
export const validFigFlow = fields({
  editableClick: (v) => v === true,
  prototypeStartingPoint: fields({ name: text, description: text, position: text }),
  overlayPositionType: oneOf(
    'CENTER',
    'TOP_LEFT',
    'TOP_CENTER',
    'TOP_RIGHT',
    'BOTTOM_LEFT',
    'BOTTOM_CENTER',
    'BOTTOM_RIGHT',
    'MANUAL',
  ),
  overlayRelativePosition: point,
  overlayBackgroundInteraction: oneOf('CLOSE_ON_CLICK_OUTSIDE', 'NONE'),
  overlayBackgroundAppearance: fields(
    { backgroundType: oneOf('NONE', 'SOLID_COLOR'), backgroundColor: color },
    'backgroundType',
  ),
  reactions: (v) => Array.isArray(v) && v.length <= 100 && v.every(reaction),
})

const key = (id: Guid) => id.sessionID + ':' + id.localID
function click(r: Reaction, byId: Map<string, Layer>): Interaction | undefined {
  if (r.event.interactionType !== 'ON_CLICK' || r.actions.length !== 1) return
  const a = r.actions[0]
  if (a.connectionType === 'BACK' || a.connectionType === 'CLOSE')
    return { trigger: 'click', action: a.connectionType === 'BACK' ? 'back' : 'close' }
  const target = a.transitionNodeID
  if (typeof target !== 'string' || a.connectionType !== 'INTERNAL_NODE') return
  const overlay = a.navigationType === 'OVERLAY'
  if (!overlay && a.navigationType && a.navigationType !== 'NAVIGATE') return
  const dest = byId.get(target)
  if (dest?.type !== 'frame' || dest.figSection) return
  const position = dest.figFlow?.overlayPositionType
  const transition = a.transitionType
  return {
    trigger: 'click',
    action: overlay ? 'overlay' : 'navigate',
    target,
    transition:
      transition === 'DISSOLVE' || transition === 'FADE'
        ? 'fade'
        : transition?.startsWith('SLIDE_')
          ? 'slide'
          : 'instant',
    ...(a.transitionDuration !== undefined
      ? { duration: Math.min(5000, Math.round(a.transitionDuration * 1000)) }
      : {}),
    ...(overlay
      ? {
          position:
            position === 'BOTTOM_CENTER' ? 'bottom' : position === 'TOP_RIGHT' ? 'right' : 'center',
        }
      : {}),
  }
}
function singleClick(reactions?: Reaction[]) {
  const clicks = reactions?.filter((r) => r.event.interactionType === 'ON_CLICK')
  if (clicks?.length === 1) return clicks[0]
}

function findFrame(parent: Layer | Page, match: (l: Layer) => boolean): Layer | undefined {
  for (const l of parent.children ?? []) {
    if (l.type === 'frame' && match(l)) return l
    const found = findFrame(l, match)
    if (found) return found
  }
}

export function importFigFlow(
  doc: Doc,
  pages: SceneNode[],
  layers: Map<SceneNode, Layer>,
  records: NodeChange[],
) {
  const raw = new Map(records.flatMap((r) => (r.guid ? [[key(r.guid), r] as const] : [])))
  const ids = new Map([...layers].map(([n, l]) => [n.id, l]))
  const byId = new Map([...layers.values()].map((l) => [l.id, l]))
  let primary = false
  pages.forEach((n, i) => {
    const record = raw.get(n.id)
    if (!record) return
    const flow: FigPageFlow = {}
    const start = record.prototypeStartNodeID
    if (start) {
      const layer = ids.get(key(start))
      if (!primary && layer && !layer.figSection && findFrame(doc.pages[i], (l) => l === layer)) {
        layer.flowStart = true
        primary = true
      } else flow.start = layer?.id ?? start
    }
    for (const k of ['prototypeDevice', 'prototypeBackgroundColor'] as const)
      if (record[k] && validFigPageFlow({ [k]: record[k] })) Object.assign(flow, { [k]: record[k] })
    if (Object.keys(flow).length) doc.pages[i].figFlow = flow
  })
  for (const [n, l] of layers) {
    const record = raw.get(n.id)
    if (!record) continue
    const flow: FigFlow = {}
    for (const k of [
      'prototypeStartingPoint',
      'overlayPositionType',
      'overlayRelativePosition',
      'overlayBackgroundInteraction',
      'overlayBackgroundAppearance',
    ])
      if (record[k] !== undefined && validFigFlow({ [k]: record[k] }))
        Object.assign(flow, { [k]: record[k] })
    for (const item of record.prototypeInteractions ?? []) {
      const { id, isDeleted, ...r } = item as Reaction & { id?: Guid; isDeleted?: boolean }
      // An unsupported action invalidates the entire sequence. Never play just its tail.
      if (isDeleted || !reaction(r)) continue
      r.actions = r.actions.map((a) => {
        const ref = a.transitionNodeID
        return ref && typeof ref !== 'string'
          ? { ...a, transitionNodeID: ids.get(key(ref))?.id ?? ref }
          : a
      })
      ;(flow.reactions ??= []).push(r)
    }
    if (Object.keys(flow).length) l.figFlow = flow
  }
  for (const l of layers.values()) {
    const r = singleClick(l.figFlow?.reactions)
    const value = r && click(r, byId)
    if (value) {
      l.interaction = value
      l.figFlow!.editableClick = true
    }
  }
}

// Scope a whole reaction at once so filtering targets cannot change the action order.
export function remapFigFlow(item: Layer | Page, ids: Map<string, string>) {
  if ('type' in item) {
    if (item.interaction?.target) {
      const id = ids.get(item.interaction.target)
      if (id) item.interaction.target = id
      else delete item.interaction
    }
    const flow = item.figFlow
    if (!flow?.reactions) return
    flow.reactions = flow.reactions.filter((r) =>
      r.actions.every((a) => {
        const old = a.transitionNodeID
        if (typeof old !== 'string') return true
        const id = ids.get(old)
        if (!id) return false
        a.transitionNodeID = id
        return true
      }),
    )
    if (!flow.reactions.length) delete flow.reactions
    if (!singleClick(flow.reactions)) delete flow.editableClick
    if (!Object.keys(flow).length) delete item.figFlow
  } else if (typeof item.figFlow?.start === 'string') {
    const id = ids.get(item.figFlow.start)
    if (id) item.figFlow.start = id
    else delete item.figFlow.start
    if (!Object.keys(item.figFlow).length) delete item.figFlow
  }
}

function edited(link: Interaction): Reaction {
  const connectionType =
    link.action === 'back' ? 'BACK' : link.action === 'close' ? 'CLOSE' : 'INTERNAL_NODE'
  return {
    event: { interactionType: 'ON_CLICK' },
    stateManagementVersion: 1,
    actions: [
      {
        connectionType,
        ...(link.target
          ? {
              transitionNodeID: link.target,
              navigationType: link.action === 'overlay' ? 'OVERLAY' : 'NAVIGATE',
              transitionType:
                link.transition === 'slide'
                  ? 'SLIDE_FROM_RIGHT'
                  : link.transition === 'fade'
                    ? 'DISSOLVE'
                    : 'INSTANT_TRANSITION',
              transitionDuration: (link.duration ?? 200) / 1000,
              easingType: 'OUT_CUBIC',
            }
          : {}),
      },
    ],
  }
}
export function exportFigFlow(doc: Doc, records: Map<Layer, NodeChange>, changes: NodeChange[]) {
  const emitted = new Set(changes)
  const byId = new Map<string, Layer>()
  const reserved = new Set(changes.map((n) => key(n.guid!)))
  const unmapped = new Map<string, Guid>()
  let next = 0
  function resolve(target: Target) {
    if (typeof target === 'string') {
      const layer = byId.get(target)
      return layer ? records.get(layer)?.guid : undefined
    }
    const id = key(target)
    if (!reserved.has(id)) return target
    if (!unmapped.has(id)) unmapped.set(id, { sessionID: 5, localID: unmapped.size + 1 })
    return unmapped.get(id)
  }
  for (const [l, n] of records) {
    if (!emitted.has(n)) continue
    byId.set(l.id, l)
    if (l.figFlow) {
      const { reactions, editableClick, ...props } = l.figFlow
      Object.assign(n, props)
    }
  }
  const canvases = changes.filter((n) => n.type === 'CANVAS' && !n.internalOnly)
  doc.pages.forEach((p, i) => {
    const { start, ...props } = p.figFlow ?? {}
    const canvas = canvases[i]
    Object.assign(canvas, props)
    const target = findFrame(p, (l) => !!l.flowStart)?.id ?? start
    const id = target && resolve(target)
    if (id) canvas.prototypeStartNodeID = id
  })
  for (const [l, n] of records) {
    if (!emitted.has(n)) continue
    const reactions = [...(l.figFlow?.reactions ?? [])]
    const raw = singleClick(reactions)
    const before = l.figFlow?.editableClick && raw && click(raw, byId)
    const link = l.interaction
    if (before || link) {
      const same =
        before &&
        link &&
        (['target', 'action', 'transition', 'duration', 'position'] as const).every(
          (k) => before[k] === link[k],
        )
      if (!same) {
        const index = raw ? reactions.indexOf(raw) : reactions.length
        reactions.splice(index, raw ? 1 : 0, ...(link ? [edited(link)] : []))
        if (link?.action === 'overlay') {
          const dest = byId.get(link.target!)
          if (dest)
            records.get(dest)!.overlayPositionType =
              link.position === 'bottom'
                ? 'BOTTOM_CENTER'
                : link.position === 'right'
                  ? 'TOP_RIGHT'
                  : 'CENTER'
        }
      }
    }
    const output = reactions.flatMap((r) => {
      const actions = []
      for (const a of r.actions) {
        if (!a.transitionNodeID) {
          actions.push(a)
          continue
        }
        const id = resolve(a.transitionNodeID)
        if (!id) return []
        actions.push({ ...a, transitionNodeID: id })
      }
      return [{ ...r, actions, id: { sessionID: 4, localID: ++next }, isDeleted: false }]
    })
    if (output.length) n.prototypeInteractions = output
  }
}
