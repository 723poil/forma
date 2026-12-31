import { ArrowDown, ArrowUp, Blend, Eye, EyeOff, Minus, Plus, Radius, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button, ColorPicker, Input, NumberField, Select } from '../packages/design-system/index.ts'
import {
  canAlignStroke,
  joinLabels,
  textStrokeJoin,
  type Effect,
  type Paint,
  type Stop,
} from './appearance.ts'
import type { Layer } from './model.ts'

type Props = { l: Layer; edit: (p: Partial<Layer>) => void }
function replace<T>(list: T[], index: number, value: T) {
  return list.map((v, i) => (i === index ? value : v))
}

// Out-of-range radii and crossed stops must leave the original value intact.
export function StyleNumber({
  label,
  prefix,
  value,
  min = 0,
  max = 1e6,
  suffix,
  onChange,
}: {
  label: string
  prefix?: ReactNode
  value?: number
  min?: number
  max?: number
  suffix?: string
  onChange: (n: number) => void
}) {
  const display = value === undefined ? '' : String(+value.toFixed(4))
  return (
    <label className="field" title={label} data-ui="number-field">
      {prefix}
      <Input
        type="number"
        aria-label={label}
        key={display}
        defaultValue={display}
        placeholder={value === undefined ? '혼합' : undefined}
        min={min}
        max={max}
        step="any"
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = display
          if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const input = e.currentTarget
          const n = input.valueAsNumber
          if (input.value !== display && input.checkValidity() && Number.isFinite(n) && n !== value)
            onChange(n)
          else input.value = display
        }}
      />
      {suffix}
    </label>
  )
}

export function Corners({ l, edit }: Props) {
  const names = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래']
  const { radius: r, corners } = l
  return (
    <>
      <Button
        className="corner-mode"
        aria-pressed={!!corners}
        onClick={() => edit(corners ? { radius: corners[0] } : { corners: [r, r, r, r] })}
      >
        <Radius />
        {corners ? '왼쪽 위 값으로 통일' : '모서리별 반경'}
      </Button>
      {corners && (
        <div className="grid">
          {[0, 1, 3, 2].map((i) => (
            <StyleNumber
              key={i}
              value={corners[i]}
              prefix={names[i]}
              label={names[i] + ' 반경'}
              onChange={(n) => {
                const next = structuredClone(corners)
                next[i] = n
                edit({ corners: next })
              }}
            />
          ))}
        </div>
      )}
    </>
  )
}

export function StrokeOptions({ l, edit }: Props) {
  const dash = l.dash ?? []
  return (
    <div className="stroke-options">
      <div className="grid">
        {canAlignStroke(l) && (
          <Select
            aria-label="선 위치"
            value={l.strokeAlign ?? 'center'}
            onChange={(e) => edit({ strokeAlign: e.target.value as Layer['strokeAlign'] })}
          >
            <option value="inside">안쪽</option>
            <option value="center">가운데</option>
            <option value="outside">바깥쪽</option>
          </Select>
        )}
        <Select
          aria-label="선 종류"
          value={dash.length ? 'dash' : 'solid'}
          onChange={(e) => edit({ dash: e.target.value === 'dash' ? [8, 4] : [] })}
        >
          <option value="solid">실선</option>
          <option value="dash">점선</option>
        </Select>
        {opacity('선', l.strokeOpacity, (strokeOpacity) => edit({ strokeOpacity }))}
        {l.type === 'text' && (
          <Select
            aria-label="선 연결"
            value={textStrokeJoin(l)}
            onChange={(e) => edit({ strokeJoin: e.target.value as Layer['strokeJoin'] })}
          >
            {Object.entries(joinLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </div>
      {dash.length > 0 && (
        <div className="grid">
          {dash.map((v, i) => {
            const name = i % 2 ? '간격' : '길이'
            return (
              <StyleNumber
                key={i}
                value={v}
                label={'점선 ' + name + (i > 1 ? ' ' + (1 + Math.floor(i / 2)) : '')}
                prefix={name}
                min={0.01}
                max={50000}
                onChange={(n) => edit({ dash: replace(dash, i, n) })}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

function Stack<T extends Paint | Effect>({
  items,
  name,
  update,
  render,
}: {
  items: T[]
  name: string
  update: (list: T[]) => void
  render: (item: T, set: (v: T) => void, label: string) => ReactNode
}) {
  return (
    <>
      {items.map((item, i) => {
        const label = name + ' ' + (i + 1)
        const set = (v: T) => update(replace(items, i, v))
        const move = (to: number) => {
          const list = items.slice()
          list.splice(i, 1)
          list.splice(to, 0, item)
          update(list)
        }
        return (
          <div className="style-item" key={i}>
            <div className="style-actions">
              <span>{label}</span>
              {items.length > 1 && (
                <>
                  <Button title={label + ' 위로'} disabled={!i} onClick={() => move(i - 1)}>
                    <ArrowUp />
                  </Button>
                  <Button
                    title={label + ' 아래로'}
                    disabled={i === items.length - 1}
                    onClick={() => move(i + 1)}
                  >
                    <ArrowDown />
                  </Button>
                </>
              )}
              <Button
                title={label + (item.visible === false ? ' 표시' : ' 숨기기')}
                onClick={() => set({ ...item, visible: item.visible === false })}
              >
                {item.visible === false ? <EyeOff /> : <Eye />}
              </Button>
              <Button title={label + ' 제거'} onClick={() => update(items.filter((_, k) => k !== i))}>
                <Minus />
              </Button>
            </div>
            {render(item, set, label)}
          </div>
        )
      })}
    </>
  )
}

function opacity(label: string, value: number | undefined, change: (n: number) => void) {
  return (
    <NumberField
      label={label + ' 불투명도'}
      prefix={<Blend />}
      suffix="%"
      value={(value ?? 1) * 100}
      min={0}
      max={100}
      onChange={(n) => change(n / 100)}
    />
  )
}

function Stops({
  p,
  set,
  label,
}: {
  p: Extract<Paint, { type: 'linear' }>
  set: (v: Paint) => void
  label: string
}) {
  const { stops } = p
  function add() {
    let i = 1
    for (let j = 2; j < stops.length; j++)
      if (stops[j].offset - stops[j - 1].offset > stops[i].offset - stops[i - 1].offset) i = j
    const a = stops[i - 1],
      b = stops[i]
    const color =
      '#' +
      [1, 3, 5]
        .map((k) =>
          Math.round((parseInt(a.color.slice(k, k + 2), 16) + parseInt(b.color.slice(k, k + 2), 16)) / 2)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    const next = stops.slice()
    next.splice(i, 0, {
      offset: (a.offset + b.offset) / 2,
      color,
      opacity: ((a.opacity ?? 1) + (b.opacity ?? 1)) / 2,
    })
    set({ ...p, stops: next })
  }
  const ramp = stops
    .map(
      (s) =>
        s.color +
        Math.round((s.opacity ?? 1) * 255)
          .toString(16)
          .padStart(2, '0') +
        ' ' +
        s.offset * 100 +
        '%',
    )
    .join(',')
  return (
    <>
      <div className="paint-ramp" style={{ background: 'linear-gradient(to right,' + ramp + ')' }} />
      <div className="style-actions">
        <StyleNumber
          label={label + ' 각도'}
          prefix={<RotateCw />}
          suffix="°"
          min={-360}
          max={360}
          value={p.angle}
          onChange={(angle) => set({ ...p, angle })}
        />
        <Button disabled={stops.length >= 32} onClick={add}>
          <Plus />
          정지점 추가
        </Button>
      </div>
      {stops.map((stop, i) => {
        const key = label + ' 정지점 ' + (i + 1)
        const update = (patch: Partial<Stop>) =>
          set({ ...p, stops: replace(stops, i, { ...stop, ...patch }) })
        return (
          <div className="color-stop" key={i}>
            <div className="style-actions">
              <ColorPicker
                label={key + ' 색상'}
                value={stop.color}
                onChange={(color) => update({ color })}
              />
              <Button
                title={key + ' 제거'}
                disabled={stops.length <= 2}
                onClick={() => set({ ...p, stops: stops.filter((_, k) => k !== i) })}
              >
                <Minus />
              </Button>
            </div>
            <div className="grid">
              <StyleNumber
                label={key + ' 위치'}
                prefix="위치"
                suffix="%"
                min={(stops[i - 1]?.offset ?? 0) * 100}
                max={(stops[i + 1]?.offset ?? 1) * 100}
                value={stop.offset * 100}
                onChange={(n) => update({ offset: n / 100 })}
              />
              {opacity(key, stop.opacity, (n) => update({ opacity: n }))}
            </div>
          </div>
        )
      })}
    </>
  )
}

export function Fills({ l, edit }: Props) {
  const fills: Paint[] = l.fills ?? (l.fill === 'none' ? [] : [{ type: 'solid', color: l.fill }])
  function update(items: Paint[]) {
    if (!items.length) edit({ fill: 'none' })
    else if (
      !l.fills &&
      items.length === 1 &&
      items[0].type === 'solid' &&
      items[0].visible !== false &&
      (items[0].opacity ?? 1) === 1
    )
      edit({ fill: items[0].color })
    else edit({ fills: items })
  }
  return (
    <section className="multi-fields">
      <h3>
        채우기
        <Button
          title="채우기 추가"
          disabled={fills.length >= 16}
          onClick={() =>
            update([...fills, { type: 'solid', color: '#25272C', opacity: fills.length ? 0.25 : 1 }])
          }
        >
          <Plus />
        </Button>
      </h3>
      <Stack
        items={fills}
        update={update}
        name="채우기"
        render={(p, set, label) => (
          <>
            <div className="grid">
              <Select
                aria-label={label + ' 종류'}
                value={p.type}
                onChange={() => {
                  const common = { visible: p.visible, opacity: p.opacity }
                  set(
                    p.type === 'solid'
                      ? {
                          ...common,
                          type: 'linear',
                          angle: 90,
                          stops: [
                            { offset: 0, color: p.color },
                            {
                              offset: 1,
                              color: p.color.toUpperCase() === '#FFFFFF' ? '#25272C' : '#FFFFFF',
                            },
                          ],
                        }
                      : { ...common, type: 'solid', color: p.stops[0].color },
                  )
                }}
              >
                <option value="solid">단색</option>
                <option value="linear">선형</option>
              </Select>
              {opacity(label, p.opacity, (n) => set({ ...p, opacity: n }))}
            </div>
            {p.type === 'solid' ? (
              <ColorPicker
                label={fills.length === 1 ? '채우기' : label + ' 색상'}
                value={p.color}
                onChange={(color) => set({ ...p, color })}
              />
            ) : (
              <Stops p={p} set={set} label={label} />
            )}
          </>
        )}
      />
    </section>
  )
}

const shadow: Effect = { type: 'shadow', color: '#201C30', opacity: 0.25, x: 0, y: 6, blur: 8 }
export function Effects({ l, edit }: Props) {
  const items = l.effects ?? []
  return (
    <section className="multi-fields">
      <h3>
        효과
        <Button
          title="효과 추가"
          disabled={items.length >= 8}
          onClick={() => edit({ effects: [...items, shadow] })}
        >
          <Plus />
        </Button>
      </h3>
      <Stack
        items={items}
        update={(effects) => edit({ effects })}
        name="효과"
        render={(f, set, label) => (
          <>
            <div className="grid">
              <Select
                aria-label={label + ' 종류'}
                value={f.type}
                onChange={() =>
                  set(
                    f.type === 'shadow'
                      ? { type: 'blur', blur: f.blur, visible: f.visible }
                      : { ...shadow, visible: f.visible, blur: f.blur },
                  )
                }
              >
                <option value="shadow">그림자</option>
                <option value="blur">흐림</option>
              </Select>
              {opacity(label, f.opacity, (n) => set({ ...f, opacity: n }))}
            </div>
            {f.type === 'shadow' && (
              <>
                <ColorPicker
                  label={label + ' 색상'}
                  value={f.color}
                  onChange={(color) => set({ ...f, color })}
                />
                <div className="grid">
                  {(['x', 'y'] as const).map((k) => (
                    <NumberField
                      key={k}
                      label={label + ' ' + k.toUpperCase()}
                      prefix={k.toUpperCase()}
                      min={-5000}
                      max={5000}
                      value={f[k]}
                      onChange={(v) => set({ ...f, [k]: v })}
                    />
                  ))}
                </div>
              </>
            )}
            <NumberField
              label={label + ' 흐림'}
              prefix="흐림"
              suffix="px"
              value={f.blur}
              min={0}
              max={500}
              onChange={(blur) => set({ ...f, blur })}
            />
          </>
        )}
      />
    </section>
  )
}
