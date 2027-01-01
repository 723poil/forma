import { useMemo, useState } from 'react'
import { Plus, Pencil, Check, X, Trash2 } from 'lucide-react'
import {
  Button,
  IconButton,
  Input,
  Select,
  SegmentedControl,
  NumberField,
} from '../packages/design-system/index.ts'
import { slots, type SharedStyle } from '../packages/design-system/catalog.ts'
import { bindable, changeLibrary, describeLibrary, layerTheme, type LibraryOp } from './library.ts'
import { type Doc, type Entry, type Layer, uid, make } from './model.ts'
import { Effects, Fills } from './AppearanceFields.tsx'

const fields = {
  background: '채우기',
  foreground: '글자색',
  fontSize: '글자 크기',
  weight: '굵기',
  radius: '반경',
  stroke: '테두리',
  shadow: '그림자 색',
}
const modes = [
  ['', '상속'],
  ['light', '라이트'],
  ['dark', '다크'],
] as const
export type Draft = { id: string; style: SharedStyle; create: boolean }

export function ThemeFields({
  pageIndex,
  library,
  doc,
  layer,
  save,
}: {
  pageIndex: Map<string, Entry>
  library: ReturnType<typeof describeLibrary>
  doc: Doc
  layer: Layer
  save: (next: Doc) => void
}) {
  const [draft, setDraft] = useState<Draft>()
  const [error, fail] = useState('')
  const { styles, styleUses, tokens } = library
  const info = useMemo(
    () => layerTheme(doc, layer.id, library, pageIndex),
    [doc, layer.id, library, pageIndex],
  )
  const allowed = bindable(layer)
  const compatible = (style: SharedStyle) =>
    (!style.typography || layer.type === 'text') &&
    (!style.fills || !['image', 'line'].includes(layer.type)) &&
    Object.keys(style.props).every((k) => allowed.some((a) => a === k))
  const selected = layer.sharedStyle
  function run(ops: LibraryOp[]) {
    try {
      save(changeLibrary(doc, ops))
      fail('')
      setDraft(undefined)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function open(id?: string) {
    fail('')
    setDraft(
      id
        ? { id, style: structuredClone(styles[id]), create: false }
        : {
            id: 'style-' + uid().toLowerCase().replace(/_/g, '-'),
            create: true,
            style: {
              name: '',
              props: {},
              ...(layer.effects?.length ? { effects: structuredClone(layer.effects) } : {}),
            },
          },
    )
  }
  const missing = info.missingDark.map((id) => tokens[id].name || id)
  const frameMode = (
    <>
      {layer.type === 'frame' && (
        <>
          <h3>
            프레임 모드
            <span className="spacer" />
            <small>{info.mode === 'dark' ? '다크' : '라이트'}</small>
          </h3>
          <SegmentedControl label="프레임 모드">
            {modes.map(([mode, label]) => (
              <Button
                variant="segment"
                key={mode}
                disabled={!!draft}
                aria-pressed={(layer.frameMode ?? '') === mode}
                onClick={() => run([{ op: 'frameMode', id: layer.id, mode: mode || null }])}
              >
                {label}
              </Button>
            ))}
          </SegmentedControl>
        </>
      )}
      {info.mode === 'dark' && !!missing.length && (
        <p role="status" className="tips">
          {missing.join(', ')} 다크 값이 없어 기본색을 씁니다.
        </p>
      )}
    </>
  )
  if (library.scope !== 'project')
    return (
      <section className="theme-fields">
        {frameMode}
        {error && <p role="alert">{error}</p>}
      </section>
    )
  return (
    <section className="theme-fields">
      {frameMode}
      <h3>공유 스타일{selected && <small>{styleUses[selected].length}곳</small>}</h3>
      {!draft && (
        <div className="theme-actions">
          <Select
            aria-label="공유 스타일"
            value={selected ?? ''}
            onChange={(e) => run([{ op: 'useStyle', id: layer.id, style: e.target.value || null }])}
          >
            <option value="">{selected ? '연결 해제' : '스타일 없음'}</option>
            {Object.entries(styles)
              .filter(([, value]) => compatible(value))
              .map(([key, value]) => (
                <option key={key} value={key}>
                  {value.name}
                </option>
              ))}
          </Select>
          <IconButton
            label="공유 스타일 편집"
            disabled={!Object.keys(styles).length}
            onClick={() => open(selected ?? Object.keys(styles)[0])}
          >
            <Pencil />
          </IconButton>
          <IconButton label="공유 스타일 추가" onClick={() => open()}>
            <Plus />
          </IconButton>
        </div>
      )}
      {selected && !draft && <p className="tips">연결된 속성은 공유 스타일에서 편집하세요.</p>}
      {draft && (
        <StyleForm
          draft={draft}
          library={library}
          layer={layer}
          setDraft={setDraft}
          open={open}
          run={run}
          fail={fail}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function StyleForm({
  draft,
  setDraft,
  library,
  layer,
  open,
  run,
  fail,
}: {
  draft: Draft
  setDraft: (next?: Draft) => void
  library: ReturnType<typeof describeLibrary>
  layer?: Layer
  open?: (id: string) => void
  run: (ops: LibraryOp[]) => void
  fail: (reason: string) => void
}) {
  const { styles, styleUses, tokens } = library
  const { style } = draft
  const sample = layer ?? make(style.typography ? 'text' : 'rect')
  const allowed = bindable(sample)
  function patch(value: Partial<SharedStyle>) {
    setDraft({ ...draft, style: { ...style, ...value } })
    fail('')
  }
  return (
    <div className="style-form">
      {!draft.create && open && (
        <Select aria-label="편집할 스타일" value={draft.id} onChange={(e) => open(e.target.value)}>
          {Object.entries(styles).map(([key, v]) => (
            <option key={key} value={key}>
              {v.name} ({styleUses[key].length}곳)
            </option>
          ))}
        </Select>
      )}
      <Input
        aria-label="스타일 이름"
        placeholder="스타일 이름"
        maxLength={80}
        value={style.name}
        onChange={(e) => patch({ name: e.target.value })}
      />
      {style.typography &&
        (['fontSize', 'weight', 'leading', 'tracking'] as const).map((field, i) => {
          const t = style.typography!
          const label = ['글자 크기', '굵기', '줄 높이 배수', '자간'][i]
          const linked =
            style.variableRefs?.[(['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'] as const)[i]]
          return linked ? (
            <p key={field}>
              {label} {tokens[linked.token].name ?? linked.token}
            </p>
          ) : (
            <NumberField
              key={field}
              label={label}
              prefix={label}
              min={[1, 100, 0.1, -1000][i]}
              max={[2000, 900, 10, 1000][i]}
              step={i >= 2 ? 0.01 : 1}
              value={t[field]}
              onChange={(v) => patch({ typography: { ...t, [field]: v } })}
            />
          )
        })}
      {style.fills && (
        <Fills
          l={{ ...sample, fills: style.fills }}
          edit={({ fills }) => patch({ fills: fills ?? [] })}
        />
      )}
      {Object.entries(fields).map(([key, label]) => {
        const k = key as keyof typeof fields
        const special = k === 'stroke' || k === 'shadow'
        if (!special && draft.create && layer && !allowed.includes(k)) return null
        if (k === 'shadow' && !style.effects?.some((f) => f.type === 'shadow')) return null
        const type = special ? 'color' : slots[k]
        const value = special ? style[k] : style.props[k]
        return (
          <label key={k}>
            {label}
            <Select
              aria-label={'공유 ' + label}
              value={value ?? ''}
              onChange={(e) => {
                const v = e.target.value
                if (k === 'stroke' || k === 'shadow') {
                  const next = { ...style }
                  if (v) next[k] = v
                  else {
                    delete next[k]
                    if (k === 'stroke') delete next.strokeWidth
                  }
                  setDraft({ ...draft, style: next })
                } else {
                  const props = { ...style.props }
                  if (v) props[k] = v
                  else delete props[k]
                  patch({ props })
                }
              }}
            >
              <option value="">연결 안 함</option>
              {Object.entries(tokens)
                .filter(([, t]) => t.type === type)
                .map(([id, t]) => (
                  <option value={id} key={id}>
                    {t.name || id}
                  </option>
                ))}
            </Select>
          </label>
        )
      })}
      {style.stroke && (
        <NumberField
          label="공유 선 두께"
          prefix="선"
          min={0}
          max={5000}
          value={style.strokeWidth ?? 1}
          onChange={(strokeWidth) => patch({ strokeWidth })}
        />
      )}
      <Effects
        l={{ ...sample, effects: style.effects }}
        edit={({ effects }) => {
          const next = { ...style, effects: effects ?? [] }
          if (!effects?.some((f) => f.type === 'shadow')) delete next.shadow
          setDraft({ ...draft, style: next })
        }}
      />
      <div className="theme-actions">
        {!draft.create && (
          <IconButton
            label="공유 스타일 삭제"
            disabled={!!styleUses[draft.id].length}
            onClick={() => run([{ op: 'deleteStyle', id: draft.id }])}
          >
            <Trash2 />
          </IconButton>
        )}
        <span className="spacer" />
        <IconButton
          label="스타일 취소"
          onClick={() => {
            setDraft(undefined)
            fail('')
          }}
        >
          <X />
        </IconButton>
        <Button
          variant="primary"
          disabled={!style.name.trim()}
          onClick={() => {
            const ops: LibraryOp[] = [{ op: 'style', id: draft.id, style }]
            if (draft.create && layer) ops.push({ op: 'useStyle', id: layer.id, style: draft.id })
            run(ops)
          }}
        >
          <Check />
          {draft.create ? (layer ? '만들고 연결' : '스타일 만들기') : '모두 적용'}
        </Button>
      </div>
    </div>
  )
}
