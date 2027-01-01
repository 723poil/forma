import type { Layer } from '../../src/model.ts'
import { metrics } from './metrics.ts'
// Values in the project are data. Only these types and application slots can emit CSS.
export const ranges = {
  number: [-1e6, 1e6],
  measure: [1, 1600],
  line: [0.05, 8],
  stroke: [0.1, 6],
  space: [0, 40],
  radius: [0, 999],
  size: [20, 64],
  text: [1, 2000],
  weight: [100, 900],
  motion: [0, 1000],
  level: [0, 100],
  opacity: [0, 1],
  effect: [0, 48],
  leading: [1, 2.5],
} as const
export const families = ['Pretendard', 'Inter', 'Space Grotesk', 'system-ui']
export type TokenType = keyof typeof ranges | 'color' | 'font' | 'string' | 'boolean'
export const unit = (type: TokenType) =>
  type === 'motion'
    ? 'ms'
    : ['text', 'size', 'radius', 'space', 'effect', 'measure', 'line'].includes(type)
      ? 'px'
      : ''
export type FigID = { sessionID: number; localID: number }
export type FigOrigin = {
  publishable?: boolean
  asset?: {
    key: string
    version: string
    sourceLibraryKey: string
    publishID?: FigID
    userFacingVersion?: string
  }
}
export type FigCollection = FigOrigin & {
  name: string
  light: string
  dark?: string
  lightID?: FigID
  darkID?: FigID
}
export type FigToken = FigOrigin & {
  scopes?: string[]
  codeSyntax?: Partial<Record<'WEB' | 'ANDROID' | 'iOS', string>>
  collection: FigCollection
}
export type Token = {
  fig?: FigToken
  type: TokenType
  value: string | number
  alpha?: number
  dark?: string
  name?: string
  alias?: string
}
export type TokenDefinition =
  Token | { fig?: FigToken; type: TokenType; alias: string; name?: string; value?: never; dark?: never }
export const swatches = ['canvas', 'panel', 'soft', 'ink', 'muted', 'line', 'accent', 'highlight-fill']
export const slots = {
  background: 'color',
  stroke: 'color',
  strokeWidth: 'stroke',
  foreground: 'color',
  radius: 'radius',
  height: 'size',
  padding: 'space',
  gap: 'space',
  fontSize: 'text',
  weight: 'weight',
} as const
export type Slot = keyof typeof slots
export type Bindings = Partial<Record<Slot, string>>
export type Variant = { name: string; props: Bindings }
export type Part = { id: string; component: string; text?: string; variant?: string }
export const icons = {
  none: '',
  check: 'M5 12l5 5L20 7',
  plus: 'M12 4v16M4 12h16',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  star: 'M12 2 15 9 22 10 17 15 18 22 12 18 6 22 7 15 2 10 9 9Z',
  heart: 'M12 21 4 13C-2 6 6 0 12 7 18 0 26 6 20 13Z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  close: 'M5 5l14 14M5 19 19 5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  download: 'M12 3v12M7 10l5 5 5-5M4 16v5h16v-5',
}
export type Icon = keyof typeof icons
export type IconSlot = 'start' | 'end'
export type IconSlots = Partial<Record<IconSlot, Icon>>
export const triggers = ['enter', 'leave', 'press', 'release', 'click', 'delay'] as const
export type Trigger = (typeof triggers)[number]
export type Transition = { from: string; on: Trigger; to: string; ms?: number }
export type Component = Variant & {
  variants?: Record<string, Variant>
  parts?: Part[]
  tree?: Layer
  icons?: IconSlots
  transitions?: Transition[]
}
export type ThemeMode = 'light' | 'dark'
export type VariableRefs = Record<string, { token: string; scale?: number }>
export type SharedStyle = {
  fig?: FigOrigin
  typography?: Required<Pick<Layer, 'font' | 'fontSize' | 'weight' | 'leading' | 'tracking'>>
  fills?: Layer['fills']
  variableRefs?: VariableRefs
  name: string
  props: Pick<Bindings, 'background' | 'foreground' | 'fontSize' | 'weight' | 'radius'>
  stroke?: string
  strokeWidth?: number
  shadow?: string
  effects?: Layer['effects']
}
export type Library = {
  styles?: Record<string, SharedStyle>
  version: 1
  scope?: 'project'
  mode?: 'light' | 'dark'
  tokens: Record<string, TokenDefinition>
  components: Record<string, Component>
  sources?: Record<string, string>
}
export const levels = ['workspace', 'tools', 'header', 'menu', 'modal']
export const defaults: Record<string, Token> = {}
function scale(type: TokenType, prefix: string, values: Record<string, number>) {
  for (const [id, value] of Object.entries(values)) defaults[prefix + '-' + id] = { type, value }
}
for (const value of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 25])
  defaults['space-' + value] = { type: 'space', value }
scale('radius', 'radius', {
  dot: 1,
  xs: 4,
  sm: 6,
  md: 8,
  input: 9,
  row: 10,
  item: 12,
  card: 16,
  menu: 18,
  dialog: 24,
  pill: 999,
})
scale('size', 'control', {
  tiny: 23,
  small: 28,
  compact: 32,
  field: 33,
  row: 34,
  size: 36,
  action: 38,
  large: 40,
  touch: 44,
})
scale('text', 'text', {
  micro: 11,
  caption: 11.5,
  small: 12,
  row: 12.5,
  body: 13,
  label: 14,
  title: 19,
  brand: 21,
})
scale('weight', 'weight', {
  regular: 450,
  medium: 500,
  action: 550,
  semibold: 600,
  heading: 650,
  bold: 700,
  brand: 760,
})
scale('leading', 'leading', { body: 1.65, notice: 1.5, help: 1.7 })
scale('motion', 'motion', { feedback: 150, enter: 180 })
scale('effect', 'effect', { blur: 14, panel: 24, raise: 10 })
scale('opacity', 'opacity', { disabled: 0.5, draft: 0.7, glass: 0.94, backdrop: 0.32, shadow: 0.19 })
levels.forEach((id, i) => (defaults['z-' + id] = { type: 'level', value: [0, 1, 2, 3, 5][i] }))
defaults['tree-indent'] = { type: 'space', value: 15 }
defaults['font-family'] = { type: 'font', value: 'Pretendard' }
for (const [id, value, dark] of [
  ['success', '#18714c', '#89daba'],
  ['error-ink', '#9c293b', '#ffb3bf'],
  ['warning-ink', '#934008', '#ffdebe'],
  ['warning-fill', '#fff5e8', '#48352b'],
  ['shade', '#000000', '#000000'],
  ['glint', '#ffffff', '#ffffff'],
])
  defaults[id] = { type: 'color', value, dark }

Object.assign(defaults, metrics)
const field = {
  background: 'soft',
  foreground: 'ink',
  radius: 'radius-input',
  height: 'control-field',
  fontSize: 'text-small',
}
export const controls: Record<string, Component> = {
  primary: {
    name: '주 버튼',
    props: {
      background: 'ink',
      foreground: 'panel',
      height: 'control-size',
      padding: 'space-15',
      radius: 'radius-pill',
      fontSize: 'text-body',
      weight: 'weight-semibold',
    },
  },
  button: {
    name: '기본 버튼',
    props: {
      height: 'control-small',
      radius: 'radius-input',
      padding: 'space-6',
      gap: 'space-7',
      weight: 'weight-medium',
    },
  },
  input: { name: '입력', props: { ...field } },
  select: { name: '선택', props: { ...field } },
  textarea: {
    name: '여러 줄 입력',
    props: {
      background: 'soft',
      foreground: 'ink',
      radius: 'radius-input',
      fontSize: 'text-label',
      padding: 'space-12',
    },
  },
  number: { name: '숫자 입력', props: { ...field } },
  color: { name: '색상 선택', props: { ...field } },
  toggle: { name: '스위치', props: { background: 'ink', foreground: 'panel', radius: 'radius-pill' } },
  segment: {
    name: '선택 버튼',
    props: { background: 'ink', foreground: 'panel', height: 'control-compact', radius: 'radius-pill' },
  },
  tabs: { name: '탭', props: { foreground: 'ink', gap: 'space-24', weight: 'weight-semibold' } },
  row: {
    name: '목록 행',
    props: {
      height: 'control-row',
      radius: 'radius-row',
      gap: 'space-9',
      fontSize: 'text-row',
      foreground: 'ink',
    },
  },
  badge: {
    name: '배지',
    props: {
      background: 'highlight-fill',
      foreground: 'accent',
      radius: 'radius-xs',
      fontSize: 'text-micro',
    },
  },
  menu: { name: '메뉴', props: { background: 'panel', radius: 'radius-menu', padding: 'space-8' } },
  dialog: {
    name: '대화상자',
    props: { background: 'panel', radius: 'radius-dialog', padding: 'space-22' },
  },
  sidebar: { name: '사이드바', props: { background: 'panel', foreground: 'ink' } },
  toolbar: {
    name: '도구 모음',
    props: { background: 'panel', radius: 'radius-pill', gap: 'space-3', padding: 'space-6' },
  },
  notice: { name: '알림', props: { background: 'ink', foreground: 'panel', radius: 'radius-row' } },
  tooltip: {
    name: '도움말',
    props: { background: 'ink', foreground: 'panel', radius: 'radius-sm', fontSize: 'text-small' },
  },
}
