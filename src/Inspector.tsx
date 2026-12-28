import { FontSelect } from './FontSelect.tsx'
import { isLocalFont, localReferences } from './fontNames.ts'
import { booleanNames, booleanShape, type BooleanMode } from './boolean.ts'
import { Corners, Fills, StrokeOptions, Effects, StyleNumber } from './AppearanceFields.tsx'
import { hasCorners } from './appearance.ts'
import type { Axis, Placement } from './guides.ts'
import {
  Button,
  Input,
  Select,
  NumberField,
  ColorPicker,
  Sidebar,
  Badge,
  Tabs,
  SegmentedControl,
} from '../packages/design-system/index.ts'
import { textLayout } from './text.ts'
import {
  active,
  gridColumns,
  wrapsColumns,
  pins,
  paddingKeys,
  pads,
  layoutOverflow,
  limitKeys,
} from './layout.ts'
import { useState, type ReactNode } from 'react'
import {
  ArrowDown,
  Grid2X2,
  ArrowRight,
  Crosshair,
  BetweenHorizontalStart,
  Scan,
  WrapText,
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Blend,
  ChevronDown,
  Eye,
  EyeOff,
  Frame,
  Group,
  Image,
  Lock,
  LockOpen,
  Minus,
  Plus,
  Radius,
  Spline,
  RectangleHorizontal,
  Circle,
  Type,
  Scaling,
  Proportions,
  SquareDashed,
  ArrowDownToLine,
} from 'lucide-react'
import { fonts, names, maskShape, imageFocuses, type Layer, type Entry } from './model.ts'
export const icons = {
  frame: Frame,
  group: Group,
  rect: RectangleHorizontal,
  ellipse: Circle,
  line: Minus,
  text: Type,
  image: Image,
  path: Spline,
}
export const sizes = [
  ['데스크톱', 1440, 1024],
  ['노트북', 1280, 800],
  ['태블릿', 768, 1024],
  ['모바일', 390, 844],
  ['모바일 S', 360, 800],
] as const
const limitNames = { minW: '최소 너비', maxW: '최대 너비', minH: '최소 높이', maxH: '최대 높이' }
function SizeLimits({ l, edit }: { l: Layer; edit: (patch: Partial<Layer>) => void }) {
  const count = limitKeys.filter((key) => l[key] !== undefined).length
  const [expanded, setExpanded] = useState(count > 0)
  return (
    <>
      <Button
        className="limits-toggle"
        aria-label="크기 제한"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ChevronDown />
        크기 제한
        {count > 0 && <Badge>{count}개</Badge>}
      </Button>
      {expanded && (
        <div className="grid limits">
          {limitKeys.map((key) => {
            const value = l[key] ?? ''
            return (
              <label key={key}>
                {limitNames[key]}
                <Input
                  key={value}
                  aria-label={limitNames[key]}
                  inputMode="decimal"
                  placeholder="없음"
                  defaultValue={value}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (e.key === 'Escape') e.currentTarget.value = String(value)
                    if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur()
                  }}
                  onBlur={(e) => {
                    const raw = e.target.value.trim()
                    const next = raw === '' ? undefined : Number(raw)
                    e.target.value = String(value)
                    if (next !== l[key]) edit({ [key]: next })
                  }}
                />
              </label>
            )
          })}
        </div>
      )}
    </>
  )
}
function OverflowNotice({ layer, parent }: { layer: Layer; parent?: boolean }) {
  const overflow = layoutOverflow(layer)
  if (!overflow) return null
  const { x, y } = overflow
  return (
    <p className="layout-overflow" role="status">
      {parent ? '부모 영역 넘침' : '내용 넘침'},{' '}
      {[x && `가로 ${x}px`, y && `세로 ${y}px`].filter(Boolean).join(', ')}
    </p>
  )
}
const pinNames = { start: '시작', end: '끝', both: '양쪽', center: '중앙', scale: '비율' }
function PinPanel({ l, edit }: { l: Layer; edit: (patch: Partial<Layer>) => void }) {
  return (
    <section className="pin-panel">
      <h3>고정점</h3>
      <div className="grid sizing">
        {(['pinX', 'pinY'] as const).map((key, i) => (
          <label key={key}>
            {i ? '세로' : '가로'}
            <Select
              aria-label={i ? '세로 고정점' : '가로 고정점'}
              value={l[key] ?? ''}
              onChange={(e) => {
                edit({ [key]: e.currentTarget.value || undefined })
                e.currentTarget.blur()
              }}
            >
              <option value="">기본</option>
              {pins.map((pin) => (
                <option key={pin} value={pin}>
                  {pinNames[pin]}
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>
    </section>
  )
}
function LayoutPanel({
  l,
  parent,
  edit,
  enable,
}: {
  l: Layer
  parent: Layer | null
  edit: (p: Partial<Layer>) => void
  enable: () => void
}) {
  const [split, setSplit] = useState(false)
  const enabled = active(l)
  const flow = active(parent) && !l.absolute
  const grid = l.layout === 'grid'
  const horizontal = l.layout !== 'vertical'
  const verticalWrap = wrapsColumns(l)
  const wrapKey = horizontal ? 'wrap' : 'columnWrap'
  const justify = grid && l.justify === 'space-between' ? 'start' : (l.justify ?? 'start'),
    align = l.alignItems ?? 'start'
  const pad = pads(l)
  const asymmetric = new Set(pad).size > 1
  const values = ['start', 'center', 'end'] as const
  const spacing = (label: string, value: number, change: (n: number) => void, prefix?: ReactNode) => (
    <NumberField label={label} min={0} max={50000} value={value} onChange={change} prefix={prefix} />
  )
  const modes = (
    <div className="grid sizing">
      {(['widthMode', 'heightMode'] as const).map((key, i) => {
        const value = l[key] || 'fixed'
        return (
          <label key={key}>
            {i ? '높이' : '너비'}
            <Select
              aria-label={i ? '높이 조절' : '너비 조절'}
              value={value === 'fill' && !flow ? 'fixed' : value}
              onChange={(e) => {
                edit({ [key]: e.target.value })
                e.target.blur()
              }}
            >
              <option value="fixed">고정</option>
              {(enabled || (l.type === 'text' && i === 1)) && <option value="hug">내용 맞춤</option>}
              {flow && <option value="fill">채우기</option>}
            </Select>
          </label>
        )
      })}
    </div>
  )
  return (
    <>
      {active(parent) && (
        <section className="layout-panel">
          <h3>
            레이아웃 항목
            <Button
              className={l.absolute ? 'on' : ''}
              title="절대 위치"
              aria-pressed={!!l.absolute}
              onClick={() => edit({ absolute: !l.absolute })}
            >
              <Crosshair />
              절대 위치
            </Button>
          </h3>
          {!enabled && flow && modes}
        </section>
      )}
      {parent && !flow && <PinPanel l={l} edit={edit} />}
      {l.type === 'text' && !flow && <section className="layout-panel">{modes}</section>}
      {l.children && (
        <section className="layout-panel">
          <h3>
            오토 레이아웃
            <Button
              title={enabled ? '오토 레이아웃 해제' : '오토 레이아웃 추가 (Shift + A)'}
              onClick={() => (enabled ? edit({ layout: 'none' }) : enable())}
            >
              {enabled ? <Minus /> : <Plus />}
            </Button>
          </h3>
          {enabled && (
            <>
              <SegmentedControl className="directions" label="배치 방향">
                <Button
                  aria-pressed={l.layout === 'horizontal'}
                  onClick={() => edit({ layout: 'horizontal' })}
                >
                  <ArrowRight />
                  가로
                </Button>
                <Button aria-pressed={!horizontal} onClick={() => edit({ layout: 'vertical' })}>
                  <ArrowDown />
                  세로
                </Button>
                <Button aria-pressed={grid} onClick={() => edit({ layout: 'grid' })}>
                  <Grid2X2 />
                  그리드
                </Button>
              </SegmentedControl>
              {modes}
              <div className="layout-details">
                <div className="alignment-pad" role="group" aria-label="내용 정렬">
                  {Array.from({ length: 9 }, (_, i) => {
                    const x = i % 3,
                      y = Math.floor(i / 3)
                    const main = values[horizontal ? x : y],
                      cross = values[horizontal ? y : x]
                    const checked =
                      (justify === 'space-between' ? main === 'center' : main === justify) &&
                      align === cross
                    const label = ['위', '중간', '아래'][y] + ' ' + ['왼쪽', '가운데', '오른쪽'][x]
                    return (
                      <Button
                        key={i}
                        title={label}
                        aria-pressed={checked}
                        onClick={() =>
                          edit({
                            justify: justify === 'space-between' ? justify : main,
                            alignItems: cross,
                          })
                        }
                      >
                        {checked ? (
                          <span className={horizontal ? 'h' : 'v'}>
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : (
                          <i />
                        )}
                      </Button>
                    )
                  })}
                </div>
                <div className="layout-gap">
                  {grid ? (
                    <label className="field" data-ui="number-field">
                      열 수
                      <Input
                        key={gridColumns(l)}
                        aria-label="열 수"
                        type="number"
                        min={1}
                        max={100}
                        defaultValue={gridColumns(l)}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') e.currentTarget.value = String(gridColumns(l))
                          if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur()
                        }}
                        onBlur={(e) => {
                          const columns = e.currentTarget.valueAsNumber
                          e.currentTarget.value = String(gridColumns(l))
                          if (!Number.isNaN(columns) && columns !== gridColumns(l)) edit({ columns })
                        }}
                      />
                    </label>
                  ) : (
                    <Button
                      title="여백 균등 분배"
                      aria-pressed={justify === 'space-between'}
                      onClick={() =>
                        edit({ justify: justify === 'space-between' ? 'start' : 'space-between' })
                      }
                    >
                      <BetweenHorizontalStart />
                      균등 분배
                    </Button>
                  )}
                  {grid || verticalWrap
                    ? spacing('행 간격', l.rowGap ?? l.gap ?? 0, (rowGap) => edit({ rowGap }), '행 간격')
                    : spacing(
                        '항목 간격',
                        l.gap ?? 0,
                        (gap) => edit({ gap }),
                        justify === 'space-between' ? '최소' : '간격',
                      )}
                </div>
              </div>
              <div className="wrap-setting">
                {!grid && (
                  <Button
                    title={horizontal ? '줄 바꿈' : '세로 줄 바꿈'}
                    aria-pressed={!!l[wrapKey]}
                    onClick={() => edit({ [wrapKey]: !l[wrapKey] })}
                  >
                    <WrapText />줄 바꿈
                  </Button>
                )}
                {grid || verticalWrap
                  ? spacing(
                      '열 간격',
                      l.columnGap ?? l.gap ?? 0,
                      (columnGap) => edit({ columnGap }),
                      '열 간격',
                    )
                  : horizontal &&
                    l.wrap &&
                    spacing('줄 간격', l.rowGap ?? l.gap ?? 0, (rowGap) => edit({ rowGap }), '줄 간격')}
              </div>
              <div className="padding-title">
                패딩
                <Button
                  aria-pressed={split || asymmetric}
                  title="방향별 패딩"
                  onClick={() => {
                    if (split || asymmetric) {
                      edit({ padding: pad[0] })
                      setSplit(false)
                    } else setSplit(true)
                  }}
                >
                  <Scan />
                </Button>
              </div>
              {split || asymmetric ? (
                <div className="grid">
                  {paddingKeys.map((key, i) => {
                    const side = ['위', '오른쪽', '아래', '왼쪽'][i]
                    return (
                      <span key={key}>
                        {spacing(side + ' 패딩', pad[i], (v) => edit({ [key]: v }), side)}
                      </span>
                    )
                  })}
                </div>
              ) : (
                spacing('전체 패딩', pad[0], (padding) => edit({ padding }), <SquareDashed />)
              )}
            </>
          )}
        </section>
      )}
    </>
  )
}
function AlignButtons({ disabled, action }: { disabled: boolean; action: (i: number) => void }) {
  return (
    <div className="align">
      {[
        AlignHorizontalJustifyStart,
        AlignHorizontalJustifyCenter,
        AlignHorizontalJustifyEnd,
        AlignVerticalJustifyStart,
        AlignVerticalJustifyCenter,
        AlignVerticalJustifyEnd,
      ].map((Icon, i) => (
        <Button
          key={i}
          title={['왼쪽', '가로 가운데', '오른쪽', '위쪽', '세로 가운데', '아래쪽'][i] + ' 정렬'}
          disabled={disabled}
          onClick={() => action(i)}
        >
          <Icon />
        </Button>
      ))}
    </div>
  )
}
export function Inspector({
  themeFields,
  connections,
  inspection,
  combine,
  editPath,
  enableLayout,
  componentName,
  openLibrary,
  selected,
  arrange,
  group,
  duplicate,
  remove,
  entry,
  edit,
  addFrame,
  openExport,
  openText,
  replace,
  kind,
}: {
  inspection: ReactNode
  connections: ReactNode
  themeFields?: ReactNode
  combine: (mode: BooleanMode) => void
  editPath: () => void
  enableLayout: () => void
  componentName?: string
  openLibrary: () => void
  selected: Layer[]
  arrange: (axis: Axis, placement: Placement) => void
  group: (ungroup?: boolean, maskId?: string) => void
  duplicate: () => void
  remove: () => void
  entry?: Entry
  edit: (props: Partial<Layer>) => void
  addFrame: (w: number, h: number) => void
  openExport: () => void
  openText: () => void
  replace: () => void
  kind: string
}) {
  const [chosenMask, chooseMask] = useState('')
  const masks = selected.filter(maskShape)
  const mask = masks.find((m) => m.id === chosenMask) ?? masks.at(-1)
  const [linked, link] = useState(false)
  const [tab, setTab] = useState(0)
  const code = tab === 1
  const l = entry?.layer
  const wrapped = l?.textWrap === 'word' ? textLayout(l) : null
  const Heading = l ? icons[l.type] : SquareDashed
  const parent = entry && 'w' in entry.parent ? entry.parent : null
  const flow = active(parent) && !l?.absolute
  const ratio = l ? l.w / l.h : 1
  const multi = selected.length > 1
  const fixedByLayout = active(parent) && selected.some((a) => !a.absolute)
  function common<K extends keyof Layer>(field: K) {
    const value = selected[0][field]
    return selected.every((a) => a[field] === value) ? value : undefined
  }
  const inspect =
    code &&
    JSON.stringify(
      multi ? selected : l,
      (k, v) => (k === 'src' && v?.startsWith('data:') ? '(embedded image)' : v),
      2,
    )
  const appearance = l && (
    <>
      <section className={multi ? 'multi-fields' : undefined}>
        <h3>{multi ? '크기와 모양' : '모양'}</h3>
        <div className="grid">
          {multi && (
            <>
              <NumberField
                label="너비"
                prefix="W"
                value={common('w')}
                min={1}
                max={50000}
                onChange={(w) => edit({ w })}
              />
              <NumberField
                label="높이"
                prefix="H"
                value={common('h')}
                min={1}
                max={50000}
                onChange={(h) => edit({ h })}
              />
            </>
          )}
          <NumberField
            label="불투명도"
            suffix="%"
            prefix={<Blend />}
            value={common('opacity') === undefined ? undefined : selected[0].opacity * 100}
            min={0}
            max={100}
            onChange={(v) => edit({ opacity: v / 100 })}
          />
          {selected.every(hasCorners) && (multi || !l.corners) && (
            <StyleNumber
              label="모서리 반경"
              prefix={<Radius />}
              value={selected.some((a) => a.corners) ? undefined : common('radius')}
              min={0}
              onChange={(radius) => edit({ radius })}
            />
          )}
        </div>
        {!multi && hasCorners(l) && <Corners l={l} edit={edit} />}
      </section>
      {(['fill', 'stroke'] as const).map((key) => {
        if (selected.some((a) => a.type === 'image' || (key === 'fill' && a.type === 'line')))
          return null
        if (!multi && key === 'fill') return <Fills key={key} l={l} edit={edit} />
        if (key === 'stroke' && selected.some((a) => a.glyph)) return null
        const title = key === 'fill' ? '채우기' : '테두리'
        const layered = key === 'fill' && selected.some((a) => a.fills?.length)
        const none = !layered && common(key) === 'none'
        return (
          <section key={key} className="multi-fields">
            <h3>
              {title}
              <Button
                title={title + (none ? ' 추가' : ' 제거')}
                onClick={() =>
                  edit({
                    [key]: none ? '#25272C' : 'none',
                    ...(key === 'stroke' && none && !common('strokeWidth') ? { strokeWidth: 1 } : {}),
                  })
                }
              >
                {none ? <Plus /> : <Minus />}
              </Button>
            </h3>
            {!none && (
              <div className="paintRow">
                <ColorPicker
                  samples={multi ? selected.map((l) => l[key]) : undefined}
                  label={title}
                  value={layered ? undefined : common(key)}
                  onChange={(value) => edit({ [key]: value })}
                />
                {key === 'stroke' && (
                  <NumberField
                    label="선 두께"
                    prefix={<Scaling />}
                    value={common('strokeWidth')}
                    min={0}
                    max={5000}
                    onChange={(strokeWidth) => edit({ strokeWidth })}
                  />
                )}
              </div>
            )}
            {!multi && key === 'stroke' && !none && <StrokeOptions l={l} edit={edit} />}
          </section>
        )
      })}
      {!multi && <Effects l={l} edit={edit} />}
      {!multi && (
        <section>
          <h3>변환</h3>
          <div className="grid">
            <NumberField
              label="회전"
              prefix="회전"
              suffix="°"
              value={l.rotation ?? 0}
              onChange={(rotation) => edit({ rotation })}
            />
            <Button
              onClick={() => edit({ rotation: 0, flipX: false, flipY: false, pivotX: 50, pivotY: 50 })}
            >
              변환 초기화
            </Button>
            <NumberField
              label="피벗 X"
              prefix="피벗 X"
              suffix="%"
              value={l.pivotX ?? 50}
              min={0}
              max={100}
              onChange={(pivotX) => edit({ pivotX })}
            />
            <NumberField
              label="피벗 Y"
              prefix="피벗 Y"
              suffix="%"
              value={l.pivotY ?? 50}
              min={0}
              max={100}
              onChange={(pivotY) => edit({ pivotY })}
            />
            <Button aria-pressed={!!l.flipX} onClick={() => edit({ flipX: !l.flipX })}>
              좌우 반전
            </Button>
            <Button aria-pressed={!!l.flipY} onClick={() => edit({ flipY: !l.flipY })}>
              상하 반전
            </Button>
          </div>
        </section>
      )}
    </>
  )
  const presets = (
    <section>
      <h3>프레임 프리셋</h3>
      {sizes.map(([name, w, h]) => (
        <Button key={name} className="preset" onClick={() => addFrame(w, h)}>
          {name}
          <small>
            {w} × {h}
          </small>
        </Button>
      ))}
    </section>
  )
  return (
    <Sidebar className="right">
      <Tabs
        label="속성 보기"
        items={['디자인', '코드', '연결', '검사']}
        selected={tab}
        onSelect={(i) => {
          setTab(i)
          document.querySelector('.right')?.scrollTo(0, 0)
        }}
      />
      {tab === 3 ? (
        inspection
      ) : tab === 2 ? (
        connections
      ) : code ? (
        <section>
          {l ? (
            <>
              <h3>
                레이어 JSON
                <Button
                  onClick={() =>
                    navigator.clipboard.writeText(JSON.stringify(multi ? selected : l, null, 2))
                  }
                >
                  복사
                </Button>
              </h3>
              <pre>{inspect}</pre>
            </>
          ) : (
            <p>레이어를 선택하세요.</p>
          )}
        </section>
      ) : multi ? (
        <div key={selected.map((l) => l.id).join(',')}>
          <section>
            <h3>
              <Group />
              레이어 {selected.length}개 선택
            </h3>
            <div className="multi-actions">
              <Button className="wide" variant="primary" onClick={() => group()}>
                그룹으로 묶기
              </Button>
              {mask && (
                <>
                  <Select
                    aria-label="마스크 도형"
                    value={mask.id}
                    onChange={(e) => chooseMask(e.target.value)}
                  >
                    {masks.map((m) => (
                      <option key={m.id} value={m.id}>
                        마스크 {m.name}
                      </option>
                    ))}
                  </Select>
                  <Button className="wide" onClick={() => group(false, mask.id)}>
                    마스크 만들기
                  </Button>
                </>
              )}
              <div className="grid">
                <Button className="wide" onClick={duplicate}>
                  복제
                </Button>
                <Button className="wide" onClick={remove}>
                  삭제
                </Button>
              </div>
              <Button className="wide" onClick={enableLayout}>
                <Plus />
                오토 레이아웃으로 묶기
              </Button>
            </div>
          </section>
          {selected.every(booleanShape) && (
            <section>
              <h3>도형 연산</h3>
              <div className="boolean-actions">
                {(['union', 'difference', 'intersection'] as const).map((mode) => (
                  <Button
                    key={mode}
                    className="wide"
                    disabled={fixedByLayout}
                    onClick={() => combine(mode)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    >
                      <path d="M3 3H15V15H3Z M9 9H21V21H9Z" opacity=".4" />
                      <path
                        fill="currentColor"
                        d={
                          {
                            union: 'M3 3H15V9H21V21H9V15H3Z',
                            difference: 'M3 3H15V9H9V15H3Z',
                            intersection: 'M9 9H15V15H9Z',
                          }[mode]
                        }
                      />
                    </svg>
                    {booleanNames[mode]}
                  </Button>
                ))}
              </div>
              <p className="tips">
                {fixedByLayout ? (
                  '절대 위치로 바꾸면 연산할 수 있습니다.'
                ) : (
                  <>
                    차집합은 <strong>‘{selected[0].name}’</strong>에서 나머지를 뺍니다.
                  </>
                )}
              </p>
            </section>
          )}
          <section className="arrange">
            <h3>정렬과 간격</h3>
            <AlignButtons
              disabled={fixedByLayout}
              action={(i) => arrange(i < 3 ? 'x' : 'y', (['start', 'center', 'end'] as const)[i % 3])}
            />
            <div className="grid">
              <Button
                className="wide"
                disabled={fixedByLayout || selected.length < 3}
                onClick={() => arrange('x', 'distribute')}
              >
                가로 균등 배분
              </Button>
              <Button
                className="wide"
                disabled={fixedByLayout || selected.length < 3}
                onClick={() => arrange('y', 'distribute')}
              >
                세로 균등 배분
              </Button>
            </div>
            {fixedByLayout && <p className="tips">위치를 직접 지정하려면 절대 위치로 바꾸세요.</p>}
          </section>
          {appearance}
          <section>
            <Button className="wide" onClick={openExport}>
              선택 내보내기
            </Button>
          </section>
        </div>
      ) : !l || kind === 'frame' ? (
        <>
          {presets}
          <section className="tips">프레임을 추가하거나 캔버스 위에 직접 그려보세요.</section>
        </>
      ) : (
        <>
          <section>
            <h3>
              <Heading />
              {names[l.type]}
              <span className="spacer" />
              <Button
                title={l.locked ? '잠금 해제' : '잠금'}
                onClick={() => edit({ locked: !l.locked })}
              >
                {l.locked ? <Lock /> : <LockOpen />}
              </Button>
              <Button title={l.hidden ? '표시' : '숨기기'} onClick={() => edit({ hidden: !l.hidden })}>
                {l.hidden ? <EyeOff /> : <Eye />}
              </Button>
            </h3>
            {l.type === 'path' && (
              <Button className="wide" disabled={entry?.locked || entry?.hidden} onClick={editPath}>
                <Spline />점 편집
              </Button>
            )}
            {parent?.maskId === l.id && <p>마스크 도형</p>}
            {l.maskId && <p>마스크 {l.children?.find((c) => c.id === l.maskId)?.name}</p>}
            {l.type === 'group' && (
              <Button className="wide" disabled={entry?.locked} onClick={() => group(true)}>
                {l.maskId ? '마스크 해제' : '그룹 해제'}
              </Button>
            )}
            {componentName && (
              <Button
                className="wide"
                title="라이브러리에서 스타일 변경 또는 분리"
                onClick={openLibrary}
              >
                연결된 스타일 {componentName}
              </Button>
            )}
            <fieldset disabled={entry?.locked}>
              {l.type === 'frame' && (
                <div className="selectWrap size">
                  <Select
                    aria-label="프레임 크기"
                    value={l.w + 'x' + l.h}
                    onChange={(e) => {
                      const [w, h] = e.target.value.split('x').map(Number)
                      edit({ w, h })
                    }}
                  >
                    <option value={l.w + 'x' + l.h}>{l.name}</option>
                    {sizes.map(([name, w, h]) => (
                      <option key={name} value={w + 'x' + h}>
                        {name} ({w} × {h})
                      </option>
                    ))}
                  </Select>
                  <ChevronDown />
                </div>
              )}
              <AlignButtons
                disabled={!parent || flow}
                action={(i) =>
                  parent &&
                  edit(
                    i < 3
                      ? { x: Math.round(((parent.w - l.w) * i) / 2) }
                      : { y: Math.round(((parent.h - l.h) * (i - 3)) / 2) },
                  )
                }
              />
              <div className="grid">
                <fieldset disabled={flow}>
                  <NumberField label="X" prefix="X" value={l.x} onChange={(x) => edit({ x })} />
                </fieldset>
                <fieldset disabled={flow}>
                  <NumberField label="Y" prefix="Y" value={l.y} onChange={(y) => edit({ y })} />
                </fieldset>
                <NumberField
                  label="너비"
                  prefix="W"
                  min={l.minW ?? 1}
                  max={l.maxW ?? 50000}
                  value={l.w}
                  onChange={(w) => edit(linked ? { w, h: Math.max(1, Math.round(w / ratio)) } : { w })}
                />
                <NumberField
                  label="높이"
                  prefix="H"
                  min={l.minH ?? 1}
                  max={l.maxH ?? 50000}
                  value={l.h}
                  onChange={(h) => edit(linked ? { h, w: Math.max(1, Math.round(h * ratio)) } : { h })}
                />
                <Button
                  className={linked ? 'link on' : 'link'}
                  title="비율 고정"
                  onClick={() => link(!linked)}
                >
                  <Proportions />
                </Button>
              </div>
              <SizeLimits key={l.id} l={l} edit={edit} />
            </fieldset>
            <OverflowNotice layer={l} />
            {flow && !l.hidden && <OverflowNotice layer={parent} parent />}
          </section>
          <fieldset disabled={entry?.locked}>
            {themeFields}
            <LayoutPanel key={l.id} l={l} parent={parent} edit={edit} enable={enableLayout} />
            {l.type === 'text' && (
              <section>
                <h3>
                  텍스트
                  <Button disabled={entry?.hidden} onClick={openText}>
                    내용 편집
                  </Button>
                </h3>
                <label className="text-wrap">
                  줄 바꿈
                  <Select
                    aria-label="텍스트 줄 바꿈"
                    value={l.textWrap ?? 'manual'}
                    onChange={(e) => edit({ textWrap: e.target.value as Layer['textWrap'] })}
                  >
                    <option value="manual">수동</option>
                    <option value="word">자동</option>
                  </Select>
                </label>
                {wrapped && wrapped.height > l.h && (
                  <p className="text-clip" role="status">
                    글이 잘립니다.{' '}
                    {l.maxH !== undefined && l.maxH < wrapped.height
                      ? `최대 높이를 ${wrapped.height}px 이상으로 늘리세요.`
                      : `높이를 ${wrapped.height}px로 늘리거나 내용 맞춤을 선택하세요.`}
                  </p>
                )}
                <FontSelect
                  key={l.id}
                  value={l.font!}
                  references={localReferences(l)}
                  onChange={(font) => edit({ font })}
                >
                  {fonts.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </FontSelect>
                {wrapped && !isLocalFont(l.font) && wrapped.font !== l.font && (
                  <p className="tips">자동 줄 바꿈에서는 {wrapped.font}로 표시합니다.</p>
                )}
                <div className="grid">
                  <Select
                    aria-label="글꼴 두께"
                    value={l.weight}
                    onChange={(e) => edit({ weight: +e.target.value })}
                  >
                    {[...new Set([300, 400, 500, 600, 700, 800, l.weight])].sort().map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </Select>
                  <NumberField
                    label="글자 크기"
                    value={l.fontSize!}
                    min={1}
                    max={2000}
                    onChange={(fontSize) => edit({ fontSize })}
                    suffix="px"
                  />
                  <NumberField
                    label="줄 높이"
                    prefix="↕"
                    value={l.leading!}
                    min={0.1}
                    max={10}
                    step={0.1}
                    onChange={(leading) => edit({ leading })}
                  />
                  <NumberField
                    label="자간"
                    prefix="↔"
                    value={l.tracking!}
                    min={-1000}
                    max={1000}
                    step={0.1}
                    onChange={(tracking) => edit({ tracking })}
                  />
                </div>
                <div className="align">
                  {[AlignLeft, AlignCenter, AlignRight].map((Icon, i) => (
                    <Button
                      title={['왼쪽', '가운데', '오른쪽'][i] + ' 맞춤'}
                      key={i}
                      className={['left', 'center', 'right'][i] === l.align ? 'on' : ''}
                      onClick={() => edit({ align: (['left', 'center', 'right'] as const)[i] })}
                    >
                      <Icon />
                    </Button>
                  ))}
                </div>
              </section>
            )}
            {l.type === 'image' && (
              <section>
                <h3>이미지</h3>
                <label className="text-wrap">
                  표시 방식
                  <Select
                    aria-label="이미지 표시 방식"
                    value={l.imageFit ?? 'cover'}
                    onChange={(e) => edit({ imageFit: e.target.value as Layer['imageFit'] })}
                  >
                    <option value="contain">맞춤</option>
                    <option value="cover">채움</option>
                    <option value="crop">자르기</option>
                  </Select>
                </label>
                <label className="text-wrap">
                  초점
                  <Select
                    aria-label="이미지 초점"
                    value={l.imageFocus ?? 'center'}
                    onChange={(e) => edit({ imageFocus: e.target.value as Layer['imageFocus'] })}
                  >
                    {imageFocuses.map((focus, i) => (
                      <option key={focus} value={focus}>
                        {
                          [
                            '왼쪽 위',
                            '위',
                            '오른쪽 위',
                            '왼쪽',
                            '가운데',
                            '오른쪽',
                            '왼쪽 아래',
                            '아래',
                            '오른쪽 아래',
                          ][i]
                        }
                      </option>
                    ))}
                  </Select>
                </label>
                {l.imageFit === 'crop' && (
                  <div className="text-wrap">
                    <span>확대</span>
                    <NumberField
                      label="이미지 확대"
                      suffix="%"
                      value={l.imageZoom ?? 150}
                      min={100}
                      max={1000}
                      onChange={(imageZoom) => edit({ imageZoom })}
                    />
                  </div>
                )}
                <Button className="wide" onClick={replace}>
                  이미지 교체
                </Button>
              </section>
            )}
            {appearance}
          </fieldset>
          <section>
            <h3>
              내보내기
              <Button title="내보내기 설정" onClick={openExport}>
                <ArrowDownToLine />
              </Button>
            </h3>
            <Button className="wide" onClick={openExport}>
              {l.name} 내보내기
            </Button>
          </section>
        </>
      )}
    </Sidebar>
  )
}
