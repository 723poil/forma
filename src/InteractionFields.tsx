import { Button, IconButton, Input, Select } from '../packages/design-system/index.ts'
import { Plus, Trash2 } from 'lucide-react'
import {
  triggers,
  type Component,
  type Icon,
  type Transition,
  type Trigger,
  type IconSlot,
  type IconSlots,
} from '../packages/design-system/catalog.ts'

const labels: Record<Icon, string> = {
  none: '숨김',
  arrow: '화살표',
  check: '체크',
  plus: '더하기',
  star: '별',
  heart: '하트',
  search: '검색',
  menu: '메뉴',
  close: '닫기',
  download: '다운로드',
  mail: '메일',
}
const triggerNames: Record<Trigger, string> = {
  click: '클릭',
  enter: '포인터 진입',
  leave: '포인터 이탈',
  press: '누름',
  release: '놓기',
  delay: '대기',
}
export function IconFields({
  item,
  values,
  onChange,
  instance = false,
  disabled = false,
}: {
  item: Component
  values?: IconSlots
  instance?: boolean
  disabled?: boolean
  onChange: (slot: IconSlot, value?: Icon) => void
}) {
  return (
    <>
      {(['start', 'end'] as const)
        .filter((slot) => !instance || !!item.icons?.[slot])
        .map((slot) => {
          const name = (slot === 'start' ? '시작' : '끝') + ' 아이콘'
          return (
            <label key={slot}>
              {name}
              <Select
                disabled={disabled}
                aria-label={(instance ? '선택 ' : '') + name}
                value={values?.[slot] ?? ''}
                onChange={(e) => onChange(slot, (e.target.value as Icon) || undefined)}
              >
                <option value="">
                  {instance ? '기본값 ' + labels[item.icons![slot]!] : '슬롯 없음'}
                </option>
                {Object.entries(labels).map(([id, text]) => (
                  <option key={id} value={id}>
                    {text}
                  </option>
                ))}
              </Select>
            </label>
          )
        })}
    </>
  )
}

export function InteractionFields({
  item,
  update,
}: {
  item: Component
  update: (item: Component) => void
}) {
  const states = [
    ['default', '기본'],
    ...Object.entries(item.variants ?? {}).map(([id, v]) => [id, v.name]),
  ]
  const steps = item.transitions ?? []
  function patch(i: number, change: Partial<Transition>) {
    const next = { ...steps[i], ...change }
    if (next.on !== 'delay') delete next.ms
    else next.ms ??= 800
    update({ ...item, transitions: steps.map((s, n) => (n === i ? next : s)) })
  }
  return (
    <>
      <div className="library-subheading">
        <h3>아이콘 슬롯</h3>
        <small>인스턴스마다 교체</small>
      </div>
      <IconFields
        item={item}
        values={item.icons}
        onChange={(slot, value) => {
          const icons = { ...item.icons }
          if (value) icons[slot] = value
          else delete icons[slot]
          update({ ...item, icons })
        }}
      />
      <div className="library-subheading">
        <h3>상태 전환</h3>
        <Button
          disabled={states.length < 2}
          onClick={() => {
            const on =
              triggers.find((on) => !steps.some((rule) => rule.from === 'default' && rule.on === on)) ??
              'click'
            update({
              ...item,
              transitions: [
                ...steps,
                { from: 'default', to: states[1][0], on, ...(on === 'delay' ? { ms: 800 } : {}) },
              ],
            })
          }}
        >
          <Plus />
          전환 추가
        </Button>
      </div>
      {!steps.length && (
        <p className="library-hint">
          {states.length === 1
            ? '변형을 먼저 추가하세요.'
            : '조건과 도착 상태를 고르고 전환을 미리 보세요.'}
        </p>
      )}
      {steps.map((s, i) => (
        <div key={i} className="transition-row">
          <Select
            aria-label={'출발 상태 ' + (i + 1)}
            value={s.from}
            onChange={(e) => patch(i, { from: e.target.value })}
          >
            {states.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            aria-label={'전환 조건 ' + (i + 1)}
            value={s.on}
            onChange={(e) => patch(i, { on: e.target.value as Trigger })}
          >
            {triggers.map((t) => (
              <option key={t} value={t}>
                {triggerNames[t]}
              </option>
            ))}
          </Select>
          <Select
            aria-label={'도착 상태 ' + (i + 1)}
            value={s.to}
            onChange={(e) => patch(i, { to: e.target.value })}
          >
            {states.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          <IconButton
            label={'전환 삭제 ' + (i + 1)}
            onClick={() => update({ ...item, transitions: steps.filter((_, n) => n !== i) })}
          >
            <Trash2 />
          </IconButton>
          {s.on === 'delay' && (
            <label>
              대기 ms
              <Input
                type="number"
                min={50}
                max={60000}
                aria-label={'대기 시간 ' + (i + 1)}
                value={s.ms}
                onChange={(e) => patch(i, { ms: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
      ))}
    </>
  )
}
