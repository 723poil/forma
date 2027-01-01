import { copyDoc } from './sharedImages.ts'
import {
  triggers,
  type Transition,
  type Trigger,
  type Component,
} from '../packages/design-system/catalog.ts'
import { entries, prepare, type Doc, type Layer } from './model.ts'

export function validateTransitions(c: Component) {
  if (c.transitions === undefined) return
  if (!Array.isArray(c.transitions) || c.transitions.length > 128)
    throw Error('전환은 128개까지 등록하세요.')
  const keys = new Set<string>()
  const timed = new Map<string, string>()
  for (const rule of c.transitions) {
    const valid = (v: string) =>
      typeof v === 'string' && (v === 'default' || Object.hasOwn(c.variants ?? {}, v))
    if (
      !rule ||
      typeof rule !== 'object' ||
      Object.keys(rule).some((k) => !['on', 'from', 'to', 'ms'].includes(k)) ||
      !valid(rule.from) ||
      !valid(rule.to) ||
      !triggers.includes(rule.on) ||
      rule.from === rule.to
    )
      throw Error('전환 조건과 대상 변형을 확인하세요.')
    if (rule.on === 'delay') {
      if (!Number.isInteger(rule.ms) || rule.ms! < 50 || rule.ms! > 60000)
        throw Error('대기 시간은 50~60000ms입니다.')
      timed.set(rule.from, rule.to)
    } else if (rule.ms !== undefined) throw Error('대기 전환에만 시간을 지정하세요.')
    const key = rule.from + ':' + rule.on
    if (keys.has(key)) throw Error('같은 상태의 전환 조건이 중복됩니다.')
    keys.add(key)
  }
  for (const key of timed.keys()) {
    const path = new Set<string>()
    for (let k: string | undefined = key; k; k = timed.get(k)) {
      if (path.has(k)) throw Error('대기 전환이 순환합니다.')
      path.add(k)
    }
  }
}

export type PlaybackEvent = { id: string; on: Trigger; ms?: number }
export function rules(doc: Doc, l: Layer, parent?: Layer) {
  if (!l.component) return []
  const defs = doc.library!.components
  const inherited =
    parent?.component && l.part
      ? defs[parent.component].parts?.find((p) => p.id === l.part)?.variant
      : undefined
  const state = l.variant ?? inherited ?? 'default'
  return defs[l.component].transitions?.filter((t) => t.from === state) ?? []
}
export function simulate(doc: Doc, events: PlaybackEvent[]) {
  if (!Array.isArray(events) || events.length > 256) throw Error('전환 입력 배열을 확인하세요.')
  const next = copyDoc(doc)
  const all = new Map(next.pages.flatMap(entries).map((e) => [e.layer.id, e]))
  for (const event of events) {
    const e = all.get(event?.id)
    if (!e || e.hidden || !e.layer.component || !triggers.includes(event.on))
      throw Error('전환할 인스턴스와 이벤트를 확인하세요.')
    const rule = rules(next, e.layer, 'type' in e.parent ? e.parent : undefined).find(
      (t) => t.on === event.on,
    )
    if (event.on === 'delay' && (!Number.isFinite(event.ms) || event.ms! < 0))
      throw Error('대기 시간을 확인하세요.')
    if (rule && (rule.ms === undefined || event.ms! >= rule.ms)) e.layer.variant = rule.to
  }
  return prepare(next)
}
