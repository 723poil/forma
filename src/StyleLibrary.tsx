import { fontName, fontStack } from './fontNames.ts'
import { useMemo, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Badge, Button, IconButton, Input, Select } from '../packages/design-system/index.ts'
import type { SharedStyle } from '../packages/design-system/catalog.ts'
import { StyleForm, type Draft } from './ThemeFields.tsx'
import { changeLibrary, type describeLibrary } from './library.ts'
import { entries, uid, type Doc } from './model.ts'

function kinds(s: SharedStyle) {
  const types = []
  if (s.typography || s.props.fontSize || s.props.weight) types.push('글자')
  if (s.effects?.length) types.push('효과')
  if (s.fills || s.props.background || s.props.foreground) types.push('채우기')
  if (s.stroke) types.push('테두리')
  if (s.props.radius || !types.length) types.push('기타')
  return types
}
export function StyleLibrary({
  doc,
  library,
  initial,
  save,
  busy,
  error,
  goTo,
  token,
}: {
  doc: Doc
  library: ReturnType<typeof describeLibrary>
  initial: string
  save: (next: Doc) => void
  busy: boolean
  error: string
  goTo: (id: string) => void
  token: (id: string) => void
}) {
  const { styles, styleUses, tokens } = library
  const [query, search] = useState('')
  const [kind, filter] = useState('')
  const [selected, select] = useState(initial)
  const [draft, edit] = useState<Draft>()
  const [failure, fail] = useState('')
  const names = useMemo(
    () =>
      new Map(
        doc.pages.flatMap((p) =>
          entries(p).map(({ layer }) => [layer.id, p.name + ' / ' + layer.name] as const),
        ),
      ),
    [doc],
  )
  const matches = Object.keys(styles).filter(
    (k) =>
      (!kind || kinds(styles[k]).includes(kind)) &&
      styles[k].name.normalize().toLowerCase().includes(query.trim().normalize().toLowerCase()),
  )
  const id = matches.includes(selected) ? selected : matches[0]
  const style = styles[id]
  const refs = styleUses[id] ?? []
  const t = style?.typography
  const links = style
    ? new Set(
        [
          ...Object.values(style.props),
          style.stroke,
          style.shadow,
          ...Object.values(style.variableRefs ?? {}).map((r) => r.token),
        ].filter((key): key is string => !!key),
      )
    : new Set<string>()
  function setDraft(next?: Draft) {
    edit(next)
    fail('')
  }
  return (
    <div className="library-body" data-library-draft={draft ? true : undefined}>
      <div className="library-list">
        <div className="library-filter">
          <Input
            aria-label="스타일 검색"
            placeholder="스타일 검색"
            disabled={!!draft}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <Select
            aria-label="스타일 종류"
            disabled={!!draft}
            value={kind}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">모든 종류</option>
            {['글자', '채우기', '효과', '테두리', '기타'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
        </div>
        {library.scope === 'project' && (
          <div className="library-create">
            <Button
              disabled={!!draft || busy}
              onClick={() =>
                setDraft({
                  id: 'style-' + uid().toLowerCase().replace(/_/g, '-'),
                  style: { name: '', props: {} },
                  create: true,
                })
              }
            >
              <Plus />
              스타일 추가
            </Button>
            <small>{matches.length}개</small>
          </div>
        )}
        <div className="library-results" aria-label="스타일 목록">
          {matches.map((k) => (
            <Button
              key={k}
              title={styles[k].name}
              disabled={!!draft}
              aria-pressed={id === k && !draft?.create}
              onClick={() => select(k)}
            >
              <small>{kinds(styles[k])[0]}</small>
              <span>{styles[k].name}</span>
              <small>{styleUses[k].length}곳</small>
            </Button>
          ))}
          {!matches.length && <p>{query || kind ? '검색 결과 없음' : '공유 스타일이 없습니다.'}</p>}
        </div>
      </div>
      <div className="library-detail style-detail" key={draft ? 'edit-' + draft.id : id}>
        {draft ? (
          <fieldset disabled={busy}>
            <h3>{draft.create ? '새 스타일' : '공유 스타일 편집'}</h3>
            <StyleForm
              library={library}
              draft={draft}
              setDraft={setDraft}
              fail={fail}
              run={(ops) => {
                try {
                  const next = changeLibrary(doc, ops)
                  save(next)
                  filter('')
                  search('')
                  select(draft.id)
                  setDraft(undefined)
                } catch (e) {
                  fail((e as Error).message)
                }
              }}
            />
          </fieldset>
        ) : style ? (
          <>
            <div className="library-heading">
              <h3>{style.name}</h3>
              <Badge>{kinds(style).length > 1 ? '복합' : kinds(style)[0]}</Badge>
              <span className="spacer" />
              <IconButton
                label="공유 스타일 편집"
                disabled={busy}
                onClick={() => setDraft({ id, style: structuredClone(style), create: false })}
              >
                <Pencil />
              </IconButton>
            </div>
            {t && (
              <div className="library-preview style-preview">
                <span
                  style={{
                    fontFamily: fontStack(t.font),
                    fontSize: Math.min(52, t.fontSize),
                    fontWeight: t.weight,
                    letterSpacing: t.tracking,
                  }}
                >
                  다람쥐 헌 쳇바퀴에 타고파
                </span>
                <small>
                  {fontName(t.font)}, {t.fontSize}px, 굵기 {t.weight}, 줄 높이{' '}
                  {+(t.leading * t.fontSize).toFixed(2)}px, 자간 {+t.tracking.toFixed(2)}px
                </small>
              </div>
            )}
            {style.effects?.map((e, i) => (
              <p key={i}>
                {e.type === 'shadow' && (
                  <>
                    {e.inner ? '안쪽 그림자' : '그림자'}{' '}
                    {style.shadow ? tokens[style.shadow].value : e.color}, 불투명도{' '}
                    {Math.round((e.opacity ?? 1) * 100)}%, X {e.x}, Y {e.y}, 확산 {e.spread ?? 0}px,{' '}
                  </>
                )}
                흐림 {e.blur}px
              </p>
            ))}
            {style.fills?.map((f, i) => (
              <p key={i}>
                {f.type === 'solid' ? f.color : '그라디언트 ' + f.stops.map((s) => s.color).join(', ')}
              </p>
            ))}
            {links.size > 0 && (
              <>
                <h3>연결된 토큰</h3>
                <div className="library-refs">
                  {[...links].map((k) => (
                    <Button key={k} onClick={() => token(k)}>
                      {tokens[k].name || k}
                    </Button>
                  ))}
                </div>
              </>
            )}
            <h3>
              사용처 <Badge>{refs.length}곳</Badge>
            </h3>
            <div className="library-refs">
              {refs.length
                ? refs.map((key) =>
                    names.has(key) ? (
                      <Button key={key} title={names.get(key)} onClick={() => goTo(key)}>
                        {names.get(key)}
                      </Button>
                    ) : (
                      <small key={key}>
                        컴포넌트 / {library.components[key.split('.tree.')[0]]?.name ?? key}
                      </small>
                    ),
                  )
                : '연결 없음'}
            </div>
          </>
        ) : (
          <p>스타일을 선택하세요.</p>
        )}
        {(failure || error) && <p role="alert">{error || failure}</p>}
      </div>
    </div>
  )
}
