import { StyleLibrary } from './StyleLibrary.tsx'
import { componentImpact } from './componentImpact.ts'
import { LibrarySync } from './LibrarySync.tsx'
import { LibraryTools } from './LibraryTools.tsx'
import { IconFields } from './InteractionFields.tsx'
import { memo, useMemo, useState, type CSSProperties } from 'react'
import { Boxes, Copy, Plus, Unlink, Trash2 } from 'lucide-react'
import {
  Button,
  Input,
  Select,
  Tabs,
  Badge,
  IconButton,
  ListRow,
  NumberField,
  ColorPicker,
  Textarea,
  SegmentedControl,
  Toggle,
} from '../packages/design-system/index.ts'
import {
  unit,
  controls,
  defaults,
  families,
  ranges,
  slots,
  swatches,
  type Component,
  type Token,
  type Slot,
  type TokenType,
} from '../packages/design-system/catalog.ts'
import { ComponentFields, propNames } from './ComponentFields.tsx'
import { drawLayers } from './render.ts'
import {
  inheritedVariant,
  bindable,
  changeLibrary,
  previewComponent,
  describeLibrary,
  type LibraryOp,
} from './library.ts'
import { uid, type Doc, type Layer } from './model.ts'
import './library.css'

const typeNames: Record<TokenType, string> = {
  color: '색상',
  number: '수치',
  string: '문자열',
  boolean: '참과 거짓',
  font: '글꼴',
  text: '글자 크기',
  weight: '굵기',
  leading: '줄 높이',
  size: '크기',
  measure: '치수',
  line: '선과 자간',
  stroke: '선 두께',
  radius: '반경',
  space: '간격',
  effect: '효과',
  motion: '모션',
  level: '표시 순서',
  opacity: '불투명도',
}
function sample(token: Token): CSSProperties {
  const v = token.value
  switch (token.type) {
    case 'string':
    case 'number':
    case 'boolean':
      return {}
    case 'color':
      return { background: 'light-dark(' + v + ', ' + (token.dark ?? v) + ')' }
    case 'font':
      return { fontFamily: String(v) }
    case 'text':
      return { fontSize: Math.min(32, Number(v)) }
    case 'weight':
      return { fontWeight: v }
    case 'radius':
      return { borderRadius: Number(v), background: 'var(--accent)' }
    case 'opacity':
      return { opacity: Number(v) }
    case 'effect':
      return { boxShadow: '0 0 ' + v + 'px var(--accent)', background: 'var(--panel)' }
    case 'measure':
      return {
        width: Number(v),
        maxWidth: '100%',
        height: 'var(--space-8)',
        background: 'var(--accent)',
      }
    case 'line':
    case 'stroke':
      return { width: '66%', height: Number(v), background: 'var(--accent)' }
    case 'space':
    case 'size':
      return { width: Number(v), height: Number(v), background: 'var(--accent)' }
    case 'leading':
      return { lineHeight: v, whiteSpace: 'pre-line' }
    case 'motion':
      return { animationDuration: v + 'ms' }
    default:
      return { zIndex: v }
  }
}
function componentSample(value: Component, tokens: Record<string, Token>) {
  const css: CSSProperties = {}
  for (const [key, id] of Object.entries(value.props)) {
    const token = tokens[id]
    const property: Record<Slot, string> = {
      background: 'background',
      stroke: 'borderColor',
      strokeWidth: 'borderWidth',
      foreground: 'color',
      height: 'height',
      radius: 'borderRadius',
      fontSize: 'fontSize',
      weight: 'fontWeight',
      padding: 'paddingInline',
      gap: 'gap',
    }
    Object.assign(css, {
      [property[key as Slot]]: token.type === 'color' ? sample(token).background : token.value,
    })
  }
  if (value.props.stroke) css.borderStyle = 'solid'
  return css
}

function ComponentPreview({
  id,
  item,
  tokens,
}: {
  id: string
  item: Component
  tokens: Record<string, Token>
}) {
  const styles = componentSample(item, tokens)
  const preview = () => {
    switch (id) {
      case 'primary':
      case 'button':
        return (
          <Button variant={id === 'primary' ? 'primary' : 'ghost'} style={styles}>
            <Plus />
            {item.name}
          </Button>
        )
      case 'input':
        return <Input style={styles} value="레이어 검색" readOnly />
      case 'select':
        return (
          <Select style={styles}>
            <option>프레임 선택</option>
          </Select>
        )
      case 'textarea':
        return <Textarea style={styles} value="새로운 텍스트" readOnly />
      case 'number':
        return <NumberField label="미리보기 숫자" prefix="W" value={1440} onChange={() => {}} />
      case 'color':
        return (
          <ColorPicker
            label="미리보기 색상"
            value={String(tokens.accent?.value ?? tokens[Object.keys(tokens)[0]].value)}
            onChange={() => {}}
          />
        )
      case 'toggle':
        return <Toggle label="문서 조회" detail="list, get" checked readOnly />
      case 'segment':
        return (
          <SegmentedControl label="예시">
            <Button variant="segment" aria-pressed>
              가로
            </Button>
            <Button variant="segment">세로</Button>
          </SegmentedControl>
        )
      case 'tabs':
        return <Tabs label="예시" items={['디자인', '코드']} selected={0} onSelect={() => {}} />
      case 'row':
        return (
          <ListRow>
            <Boxes />
            기본 프레임
          </ListRow>
        )
      case 'badge':
        return <Badge>3개</Badge>
      default:
        return (
          <span className="library-example" style={styles}>
            <Boxes />
            {item.name}
          </span>
        )
    }
  }
  const vars = Object.fromEntries(
    Object.entries(item.props).map(([key, ref]) => {
      const token = tokens[ref]
      return [
        '--ds-' + id + '-' + key,
        token.type === 'color' ? sample(token).background : String(token.value) + unit(token.type),
      ]
    }),
  )
  return (
    <div inert className="library-widget" style={vars}>
      {preview()}
    </div>
  )
}

const TreePreview = memo(function TreePreview({
  images,
  id,
  item,
  variant,
  components,
  tokens,
  styles,
  mode,
}: {
  images?: Doc['images']
  styles: NonNullable<Doc['library']>['styles']
  id: string
  item: Component
  variant: string
  components: Record<string, Component>
  tokens: Record<string, Token>
  mode: 'light' | 'dark'
}) {
  try {
    const definitions = Object.fromEntries(Object.entries(tokens).map(([k, { alias, ...t }]) => [k, t]))
    const frame = previewComponent(
      id,
      item,
      variant,
      { mode, tokens: definitions, styles, components },
      images,
    )
    return (
      <svg
        aria-label="컴포넌트 미리보기"
        width={frame.w}
        height={frame.h}
        viewBox={'0 0 ' + frame.w + ' ' + frame.h}
        dangerouslySetInnerHTML={{ __html: drawLayers([frame], images, 'demo-') }}
      />
    )
  } catch (e) {
    return <small>{(e as Error).message}</small>
  }
})

export function LibraryPanel({
  index,
  revision,
  refresh,
  doc,
  pageId,
  layer,
  save,
  busy,
  error,
  goTo,
}: {
  index?: ReturnType<typeof describeLibrary>
  revision: string
  refresh: () => Promise<void>
  goTo: (id: string) => void
  doc: Doc
  pageId: string
  layer?: Layer
  save: (next: Doc, inserted?: string) => void
  busy: boolean
  error: string
}) {
  const library = useMemo(() => index ?? describeLibrary(doc), [index, doc])
  const { tokens, components, uses, instances, parents, scope, mode } = library
  const [styleTab, showStyles] = useState<string>()
  const [tool, setTool] = useState(0)
  const tools = (
    <LibraryTools
      doc={doc}
      layer={layer}
      merge={tool === 3}
      key={tool}
      busy={busy}
      cancel={() => setTool(0)}
      done={(next, key) => {
        save(next)
        setTool(0)
        setTab(key ? 1 : 0)
        select(key ?? Object.keys(next.library!.tokens)[0] ?? '')
        filter('')
        search('')
        say('프로젝트에 저장했습니다.')
      }}
    />
  )
  const project = scope === 'project'
  const tokenTypes = Object.entries(typeNames).filter(
    ([key]) => project || !['string', 'boolean', 'number'].includes(key),
  )
  const first = (index: number) =>
    index
      ? components.primary
        ? 'primary'
        : (Object.keys(components)[0] ?? '')
      : tokens.accent
        ? 'accent'
        : (Object.keys(tokens)[0] ?? '')
  const [tab, setTab] = useState(layer?.component ? 1 : 0)
  const [id, choose] = useState(layer?.component ?? first(0))
  const inherited = useMemo(() => inheritedVariant(doc, layer), [doc, layer])
  const effective = layer?.variant ?? inherited
  const [variant, pick] = useState(effective === 'default' ? '' : (effective ?? ''))
  const [slot, setSlot] = useState<Slot>()
  const [query, search] = useState('')
  const [group, filter] = useState('')
  const [draft, setDraft] = useState<Token | Component>()
  const [newId, create] = useState<string>()
  const [failure, fail] = useState('')
  const [message, say] = useState('')
  const list = tab ? components : tokens
  const item = draft ?? list[id]
  const isNew = newId !== undefined
  const fixedColor = !project && !isNew && swatches.includes(id)
  const builtin =
    !project &&
    (tab ? Object.hasOwn(controls, id) : Object.hasOwn(defaults, id) || swatches.includes(id))
  const refs = (tab ? instances : uses)[id] ?? []
  const impact = useMemo(
    () => (project && tab && !isNew && refs.length ? componentImpact(doc, id) : []),
    [doc, project, tab, id, isNew, refs.length],
  )
  const matches = (
    tab || project || !doc.library
      ? Object.keys(list)
      : [...swatches, ...Object.keys(list).filter((k) => !swatches.includes(k))]
  ).filter(
    (k) =>
      (tab || !group || tokens[k].type === group) &&
      [k, list[k].name, tab ? '' : typeNames[tokens[k].type]]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
  )
  function select(key: string) {
    choose(key)
    pick(layer?.component === key && effective !== 'default' ? (effective ?? '') : '')
    setSlot(undefined)
    setDraft(undefined)
    create(undefined)
    fail('')
    say('')
  }
  function update(next: Token | Component) {
    setDraft(next)
    say('')
    fail('')
  }
  function run(op: LibraryOp, target = id) {
    try {
      const next = changeLibrary(doc, [op])
      save(next, op.op === 'insert' ? op.id : undefined)
      select(target)
      if (op.op === 'component') pick(variant)
      if (op.op === 'variant' || op.op === 'attach')
        pick(op.variant === 'default' ? '' : (op.variant ?? inherited ?? ''))
      if (op.op === 'detach') pick('')
      say('변경을 적용했습니다.')
      if (isNew || op.op === 'init') {
        filter('')
        search('')
      }
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function apply() {
    const key = newId ?? id
    if (isNew && Object.hasOwn(list, key)) {
      fail('이미 있는 ID입니다.')
      return
    }
    if ('props' in item) run({ op: 'component', id: key, component: item }, key)
    else
      run(
        {
          op: 'token',
          id: key,
          token: item.alias ? { name: item.name, type: item.type, alias: item.alias } : item,
        },
        key,
      )
  }
  function startToken(type: TokenType): Token {
    if (type === 'color') return { type, value: '#714757', dark: '#e2b5c6' }
    if (type === 'font') return { type, value: families[0] }
    if (type === 'string' || type === 'boolean') return { type, value: type === 'string' ? '' : 'false' }
    return { type, value: ranges[type][0] }
  }
  function start() {
    select('')
    create('')
    const color = Object.keys(tokens).find((k) => tokens[k].type === 'color')
    update(
      tab
        ? { name: '새 컴포넌트', props: color ? { background: color } : {} }
        : { ...startToken((group || 'color') as TokenType), name: '새 토큰' },
    )
  }
  if (tool === 4)
    return (
      <LibrarySync
        name={doc.name}
        revision={revision}
        busy={busy || !!error}
        refresh={refresh}
        close={() => {
          setTool(0)
          setTab(0)
          select(first(0))
        }}
      />
    )
  if (tool) return tools
  if (!doc.library)
    return (
      <div className="library-intro">
        <div className="library-welcome">
          <div className="library-illustration" aria-hidden="true">
            <div>
              <i />
              <i />
              <i />
              <i />
            </div>
            <div>
              <Badge>배지</Badge>
              <Button variant="primary" tabIndex={-1}>
                계속
              </Button>
            </div>
          </div>
          <h3>이 프로젝트의 디자인 시스템</h3>
          <p>
            색상과 간격을 토큰으로 만들고 버튼과 카드에 연결하세요.
            <br />이 문서에만 저장됩니다.
          </p>
          <Button variant="primary" disabled={busy} onClick={() => run({ op: 'init' }, 'accent')}>
            <Plus />
            라이브러리 만들기
          </Button>
          <small>기본 토큰 16개, 컴포넌트 3개</small>
          <Button onClick={() => setTool(3)}>프로젝트 병합</Button>
          <Button onClick={() => setTool(4)}>동기화</Button>
          {(failure || error) && <p role="alert">{error || failure}</p>}
        </div>
      </div>
    )
  const selectedVariant = item && 'props' in item ? item.variants?.[variant] : undefined
  const available =
    layer && item && 'type' in item
      ? bindable(layer, !project).filter((key) => slots[key] === item.type)
      : []
  function bindingLabel(key: Slot) {
    if (key === 'background' && layer?.glyph) return '아이콘 색상'
    if (key === 'background' && layer?.type === 'path') return '채우기'
    return propNames[key]
  }
  const binding = slot && available.includes(slot) ? slot : available[0]
  const colorValue = (value: unknown) =>
    /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : '#000000'
  const tabs = (
    <Tabs
      label="라이브러리 종류"
      items={['토큰', '스타일', '컴포넌트', '트리 등록', '병합', '동기화']}
      selected={styleTab !== undefined ? 1 : tab === 1 ? 2 : 0}
      onSelect={(position) => {
        if (position === 1) {
          select(id)
          showStyles('')
          return
        }
        showStyles(undefined)
        const i = position > 1 ? position - 1 : position
        if (i >= 2) {
          setTool(i)
          return
        }
        setTab(i)
        select(first(i))
        filter('')
        search('')
      }}
    />
  )
  if (styleTab !== undefined)
    return (
      <>
        {tabs}
        <StyleLibrary
          doc={doc}
          library={library}
          initial={styleTab}
          save={save}
          busy={busy}
          error={error}
          goTo={goTo}
          token={(key) => {
            showStyles(undefined)
            setTab(0)
            select(key)
            filter('')
            search('')
          }}
        />
      </>
    )
  return (
    <>
      {tabs}
      <div className="library-body" data-library-draft={draft ? true : undefined}>
        <div className="library-list">
          <div className="library-filter">
            <Input
              aria-label="라이브러리 검색"
              placeholder={tab ? '컴포넌트 검색' : '토큰 검색'}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {!tab && (
              <Select aria-label="토큰 종류" value={group} onChange={(e) => filter(e.target.value)}>
                <option value="">모든 종류</option>
                {tokenTypes.map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="library-create">
            <Button disabled={busy} onClick={start}>
              <Plus />
              {tab ? '컴포넌트 추가' : '토큰 추가'}
            </Button>
          </div>
          <div className="library-results" aria-label="항목">
            {matches.map((key) => (
              <Button key={key} aria-pressed={key === id && !isNew} onClick={() => select(key)}>
                {tab ? (
                  <Boxes />
                ) : tokens[key].type === 'color' ? (
                  <i style={sample(tokens[key])} />
                ) : (
                  <small>{typeNames[tokens[key].type]}</small>
                )}
                <span>{list[key].name || key}</span>
                {!tab && tokens[key].type !== 'color' && (
                  <small>
                    {tokens[key].value}
                    {unit(tokens[key].type)}
                  </small>
                )}
              </Button>
            ))}
            {!matches.length && <p>검색 결과 없음</p>}
          </div>
        </div>
        <div className="library-detail" key={id + (isNew ? ':new' : '') + tab}>
          {!item ? (
            <p>항목을 선택하거나 추가하세요.</p>
          ) : (
            <>
              <div className="library-heading">
                <h3>{isNew ? '새 ' + (tab ? '컴포넌트' : '토큰') : item.name || id}</h3>
                <Badge>{'props' in item ? '컴포넌트' : typeNames[item.type]}</Badge>
                <span className="spacer" />
                {!isNew && (
                  <IconButton
                    label="복제해서 만들기"
                    onClick={() => {
                      create('')
                      update({ ...item, name: (item.name || id) + ' 복사' })
                    }}
                  >
                    <Copy />
                  </IconButton>
                )}
                {!isNew && !builtin && (
                  <IconButton
                    label="정의 삭제"
                    disabled={!!refs.length || !!(tab && parents[id]?.length) || busy}
                    onClick={() =>
                      run(
                        { op: tab ? 'deleteComponent' : 'deleteToken', id },
                        Object.keys(list).find((k) => k !== id) ?? '',
                      )
                    }
                  >
                    <Trash2 />
                  </IconButton>
                )}
              </div>
              {!isNew && item.name && <code>{id}</code>}
              {!!impact.length && (
                <details className="component-impact">
                  <summary>삭제 영향 확인 ({impact.length}개)</summary>
                  {impact.map((row) => (
                    <p key={row.id}>
                      {row.page} / {row.name} ({row.id}) {row.locked && '잠김'}
                      <br />
                      {row.values.join(', ') || '개별 값 없음'}
                    </p>
                  ))}
                  {parents[id]?.length ? (
                    <p>먼저 상위 컴포넌트에서 연결을 해제하세요.</p>
                  ) : impact.some((row) => row.locked) ? (
                    <p>잠긴 프레임을 먼저 해제하세요.</p>
                  ) : (
                    <>
                      <p>현재 모양과 문구를 남기고 모든 인스턴스의 연결과 정의를 삭제합니다.</p>
                      <Button
                        disabled={busy || !!draft}
                        onClick={() =>
                          run(
                            { op: 'detachAndDelete', id },
                            Object.keys(list).find((k) => k !== id) ?? '',
                          )
                        }
                      >
                        모두 분리하고 정의 삭제
                      </Button>
                    </>
                  )}
                </details>
              )}
              {!isNew && tab === 1 && doc.library.sources?.[id] && (
                <div className="library-actions">
                  <Badge>자동 반영</Badge>
                  <Button onClick={() => goTo(doc.library!.sources![id])}>원본으로 이동</Button>
                  <Button disabled={busy || !!draft} onClick={() => run({ op: 'unlinkSource', id })}>
                    자동 반영 해제
                  </Button>
                </div>
              )}
              <div className="library-preview">
                {'props' in item ? (
                  project || item.parts?.length || item.tree || item.icons ? (
                    <TreePreview
                      images={doc.images}
                      id={isNew ? '' : id}
                      item={item}
                      variant={variant}
                      components={components}
                      tokens={tokens}
                      styles={doc.library.styles}
                      mode={mode}
                    />
                  ) : (
                    <ComponentPreview
                      id={isNew ? '' : id}
                      item={{ ...item, props: { ...item.props, ...selectedVariant?.props } }}
                      tokens={tokens}
                    />
                  )
                ) : item.type === 'color' ? (
                  <div className="library-pair">
                    {[item.value, item.dark ?? item.value].map((v, i) => (
                      <div key={i}>
                        <i style={{ background: colorValue(v) }} />
                        {i ? '다크' : '라이트'} {v}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span
                    key={String(item.value)}
                    className={'library-sample ' + item.type}
                    style={sample(item)}
                  >
                    {[
                      'color',
                      'line',
                      'stroke',
                      'measure',
                      'space',
                      'size',
                      'radius',
                      'effect',
                      'motion',
                    ].includes(item.type)
                      ? ''
                      : item.type === 'level'
                        ? String(item.value)
                        : item.type === 'leading'
                          ? '첫째 줄\n둘째 줄'
                          : 'Forma 디자인'}
                  </span>
                )}
              </div>
              <fieldset disabled={busy}>
                {isNew && (
                  <label>
                    새 ID
                    <Input
                      aria-label="새 ID"
                      placeholder="영문 소문자, 숫자, 붙임표"
                      value={newId}
                      onChange={(e) => create(e.target.value)}
                    />
                  </label>
                )}
                {(tab || !fixedColor) && (
                  <label>
                    이름
                    <Input
                      aria-label="정의 이름"
                      maxLength={80}
                      value={item.name ?? id}
                      onChange={(e) => update({ ...item, name: e.target.value })}
                    />
                  </label>
                )}
                {'type' in item && isNew && (
                  <label>
                    종류
                    <Select
                      aria-label="새 토큰 종류"
                      value={item.type}
                      onChange={(e) =>
                        update({ ...startToken(e.target.value as TokenType), name: item.name })
                      }
                    >
                      {tokenTypes.map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                {'type' in item && !fixedColor && (
                  <label>
                    별칭
                    <Select
                      aria-label="별칭 대상"
                      value={item.alias ?? ''}
                      onChange={(e) => {
                        const source = e.target.value
                        const { alias, ...literal } = item
                        if (!source) update(literal)
                        else update({ ...tokens[source], alias: source, name: item.name })
                      }}
                    >
                      <option value="">직접 입력</option>
                      {Object.keys(tokens)
                        .filter((k) => (isNew || k !== id) && tokens[k].type === item.type)
                        .map((k) => (
                          <option key={k} value={k}>
                            {k} ({tokens[k].value}){unit(item.type)}
                          </option>
                        ))}
                    </Select>
                  </label>
                )}
                {project && 'type' in item && item.type === 'color' && !item.dark && (
                  <p className="library-hint">다크 값이 없어 기본색을 씁니다.</p>
                )}
                {'props' in item ? (
                  <ComponentFields
                    id={isNew ? newId : id}
                    item={item}
                    components={components}
                    tokens={tokens}
                    update={update}
                    variant={variant}
                    pick={pick}
                    fixed={builtin && !isNew}
                  />
                ) : item.alias ? (
                  <p className="library-hint">
                    {item.alias} 값을 따릅니다. 직접 입력으로 바꿔도 현재 값은 유지됩니다.
                  </p>
                ) : item.type === 'color' ? (
                  (['value', 'dark'] as const).map((key, i) => (
                    <label key={key}>
                      {i ? '다크' : '라이트'}
                      <div className="library-color">
                        <Input
                          type="color"
                          aria-label={(i ? '다크' : '라이트') + ' 선택'}
                          value={colorValue(item[key] ?? item.value)}
                          onChange={(e) => update({ ...item, [key]: e.target.value })}
                        />
                        <Input
                          aria-label={i ? '다크 색상' : '라이트 색상'}
                          maxLength={7}
                          value={item[key] ?? ''}
                          onChange={(e) => {
                            if (project && key === 'dark' && !e.target.value) {
                              const { dark, ...rest } = item
                              update(rest)
                            } else update({ ...item, [key]: e.target.value })
                          }}
                        />
                      </div>
                    </label>
                  ))
                ) : item.type === 'string' || item.type === 'boolean' ? (
                  <label>
                    값
                    {item.type === 'string' ? (
                      <Input
                        aria-label="토큰 값"
                        value={item.value}
                        onChange={(e) => update({ ...item, value: e.target.value })}
                      />
                    ) : (
                      <Select
                        aria-label="토큰 값"
                        value={item.value}
                        onChange={(e) => update({ ...item, value: e.target.value })}
                      >
                        <option value="true">참</option>
                        <option value="false">거짓</option>
                      </Select>
                    )}
                  </label>
                ) : item.type === 'font' ? (
                  <label>
                    글꼴
                    <Select
                      aria-label="글꼴 선택"
                      value={item.value}
                      onChange={(e) => update({ ...item, value: e.target.value })}
                    >
                      {families.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </Select>
                  </label>
                ) : (
                  <label>
                    값 {unit(item.type)}
                    <Input
                      aria-label="토큰 값"
                      type="number"
                      step="any"
                      min={ranges[item.type][0]}
                      max={ranges[item.type][1]}
                      value={item.value}
                      onChange={(e) =>
                        update({ ...item, value: e.target.value === '' ? '' : Number(e.target.value) })
                      }
                    />
                  </label>
                )}
                <div className="library-actions">
                  {draft && <Button onClick={() => select(id)}>취소</Button>}
                  <Button variant="primary" disabled={!draft || (isNew && !newId)} onClick={apply}>
                    {isNew ? '만들기' : '변경 적용'}
                  </Button>
                </div>
              </fieldset>
              {failure || error ? (
                <p role="alert">{error || failure}</p>
              ) : (
                message && <p role="status">{busy ? '저장 중' : message}</p>
              )}
              {!isNew && (
                <>
                  {!tab && layer && binding && (
                    <div className="library-inline">
                      <Select
                        aria-label="선택 속성"
                        value={binding}
                        onChange={(e) => setSlot(e.target.value as Slot)}
                      >
                        {available.map((k) => (
                          <option key={k} value={k}>
                            {layer.name} ({bindingLabel(k)})
                          </option>
                        ))}
                      </Select>
                      <Button
                        disabled={busy || !!draft}
                        onClick={() =>
                          run({
                            op: 'bind',
                            id: layer.id,
                            slot: binding,
                            token: layer.bindings?.[binding] === id ? null : id,
                          })
                        }
                      >
                        {layer.bindings?.[binding] === id ? '연결 해제' : '선택에 연결'}
                      </Button>
                    </div>
                  )}
                  {!!tab && layer?.component === id && (
                    <>
                      <div className="library-inline">
                        <span>{layer.name}</span>
                        <Button
                          disabled={busy || !!draft}
                          onClick={() =>
                            run({
                              op: 'variant',
                              id: layer.id,
                              variant: variant || (inherited ? 'default' : null),
                            })
                          }
                        >
                          선택에 변형 적용
                        </Button>
                        {layer.part && layer.variant && (
                          <Button
                            disabled={busy || !!draft}
                            onClick={() => run({ op: 'variant', id: layer.id, variant: null })}
                          >
                            변형 초기화
                          </Button>
                        )}
                      </div>
                      <IconFields
                        item={components[id]}
                        values={layer.icons}
                        disabled={busy || !!draft}
                        instance
                        onChange={(slot, icon) =>
                          run({ op: 'icon', id: layer.id, slot, icon: icon ?? null })
                        }
                      />
                      {Object.entries(layer.bindings ?? {}).map(([key, value]) => (
                        <div className="library-inline" key={key}>
                          <span>
                            {propNames[key as Slot]} {value}
                          </span>
                          <Button
                            disabled={busy || !!draft}
                            onClick={() =>
                              run({ op: 'bind', id: layer.id, slot: key as Slot, token: null })
                            }
                          >
                            초기화
                          </Button>
                        </div>
                      ))}
                    </>
                  )}
                  {!!tab && !!parents[id]?.length && (
                    <>
                      <h3>상위 컴포넌트</h3>
                      <div className="library-refs">
                        {parents[id].map((ref) => (
                          <Button
                            key={ref}
                            disabled={!!draft}
                            onClick={() => {
                              select(ref.split('.')[0])
                              search('')
                            }}
                          >
                            {ref}
                          </Button>
                        ))}
                      </div>
                    </>
                  )}
                  <h3>
                    {tab ? '연결된 프레임' : '사용처'} <Badge>{refs.length}개</Badge>
                  </h3>
                  <div className="library-refs">
                    {!refs.length
                      ? '연결 없음'
                      : refs.map((ref) => (
                          <Button
                            key={ref}
                            disabled={!!draft}
                            onClick={() => {
                              if (ref.startsWith('style:')) {
                                const key = ref.slice(6).split('.')[0]
                                const target = doc.library!.styles?.[key]
                                if (target) showStyles(key)
                                return
                              }
                              if (tab || ref.startsWith('layer:')) {
                                goTo(tab ? ref : ref.slice(6).split('.')[0])
                                return
                              }
                              if (ref.startsWith('alias:')) select(ref.slice(6))
                              else {
                                setTab(1)
                                select(ref.split('.')[0])
                                pick(ref.split('.').length === 3 ? ref.split('.')[1] : '')
                              }
                              filter('')
                              search('')
                            }}
                          >
                            {ref}
                          </Button>
                        ))}
                  </div>
                  {!!tab && (
                    <div className="library-actions library-insert">
                      {layer?.type === 'frame' &&
                        (!components[id]?.tree || layer.component === id) &&
                        (layer.component === id ? (
                          <Button
                            disabled={busy || !!draft}
                            onClick={() => run({ op: 'detach', id: layer.id })}
                          >
                            <Unlink />
                            선택 분리
                          </Button>
                        ) : (
                          <Button
                            title={layer.name + '에 스타일 연결'}
                            disabled={busy || !!draft}
                            onClick={() =>
                              run({
                                op: 'attach',
                                id: layer.id,
                                component: id,
                                variant: variant || undefined,
                              })
                            }
                          >
                            선택에 연결
                          </Button>
                        ))}
                      <Button
                        disabled={busy || !!draft}
                        onClick={() =>
                          run({
                            op: 'insert',
                            id: uid(),
                            page: pageId,
                            component: id,
                            variant: variant || undefined,
                          })
                        }
                      >
                        <Plus />
                        페이지에 삽입
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}
