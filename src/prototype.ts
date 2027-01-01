import { entries, type Doc } from './model.ts'

export type Interaction = {
  trigger: 'click'
  action: 'navigate' | 'back' | 'overlay' | 'close'
  target?: string
  transition?: 'instant' | 'fade' | 'slide'
  duration?: number
  position?: 'center' | 'right' | 'bottom'
}
export function validInteraction(value: Interaction | null | undefined) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.trigger !== 'click')
    return false
  const keys = ['action', 'trigger']
  if (value.action === 'navigate' || value.action === 'overlay') {
    if (typeof value.target !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value.target)) return false
    keys.push('target', 'transition', 'duration')
    if (value.transition !== undefined && !['instant', 'fade', 'slide'].includes(value.transition))
      return false
    if (
      value.duration !== undefined &&
      (!Number.isInteger(value.duration) || value.duration < 0 || value.duration > 5000)
    )
      return false
    if (value.action === 'overlay') {
      keys.push('position')
      if (value.position !== undefined && !['center', 'right', 'bottom'].includes(value.position))
        return false
    }
  } else if (value.action !== 'back' && value.action !== 'close') return false
  return Object.keys(value).every((k) => keys.includes(k))
}
export function connections(doc: Doc) {
  const all = doc.pages.flatMap(entries)
  const frames = all.filter((e) => e.layer.type === 'frame' && !e.layer.figSection && !e.hidden)
  const targets = new Set(frames.map((e) => e.layer.id))
  const start = all.find((e) => e.layer.flowStart)?.layer.id
  const links = all.flatMap(({ layer }) =>
    layer.interaction
      ? [
          {
            source: layer.id,
            ...layer.interaction,
            broken: !!layer.interaction.target && !targets.has(layer.interaction.target),
          },
        ]
      : [],
  )
  return { start: start ?? null, brokenStart: !!start && !targets.has(start), links, frames }
}
