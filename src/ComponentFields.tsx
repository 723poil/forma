import { InteractionFields } from './InteractionFields.tsx'
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button, IconButton, Input, Select } from '../packages/design-system/index.ts'
import {
  slots,
  unit,
  type Bindings,
  type Component,
  type Part,
  type Slot,
  type Token,
} from '../packages/design-system/catalog.ts'

export const propNames: Record<Slot, string> = {
  background: '배경',
  stroke: '선 색상',
  strokeWidth: '선 두께',
  foreground: '글자색',
  radius: '반경',
  height: '높이',
  fontSize: '글자 크기',
  weight: '굵기',
  padding: '좌우 여백',
  gap: '간격',
}
export function VariantOptions({ item }: { item: Component }) {
  return (
    <>
      <option value="">기본</option>
      {Object.entries(item.variants ?? {}).map(([id, v]) => (
        <option key={id} value={id}>
          {v.name}
        </option>
      ))}
    </>
  )
}

export function ComponentFields({
  id,
  item,
  components,
  tokens,
  update,
  variant,
  pick,
  fixed,
}: {
  id: string
  item: Component
  components: Record<string, Component>
  tokens: Record<string, Token>
  update: (value: Component) => void
  variant: string
  pick: (key: string) => void
  fixed: boolean
}) {
  const [key, edit] = useState('')
  const [adding, toggle] = useState(false)
  const [child, setChild] = useState('')
  const [failure, fail] = useState('')
  const variants = item.variants ?? {}
  const selected = variants[variant]
  const parts = item.parts ?? []
  const props = selected?.props ?? item.props
  function setSlot(slot: Slot, value: string) {
    const next: Bindings = { ...props }
    if (value) next[slot] = value
    else delete next[slot]
    if (selected) update({ ...item, variants: { ...variants, [variant]: { ...selected, props: next } } })
    else update({ ...item, props: next })
  }
  function add() {
    if (!/^[a-z][a-z0-9-]{0,49}$/.test(key) || key === 'default' || key in variants) {
      fail('영문 소문자로 시작하는 새 ID를 입력하세요. 숫자와 붙임표도 쓸 수 있습니다.')
      return
    }
    update({ ...item, variants: { ...variants, [key]: { name: key, props: {} } } })
    pick(key)
    edit('')
    toggle(false)
    fail('')
  }
  function patch(part: Part, index: number) {
    update({ ...item, parts: parts.map((p, i) => (i === index ? part : p)) })
  }
  return (
    <>
      <div className="library-subheading">
        <h3>Variant</h3>
        <Button
          onClick={() => {
            toggle(!adding)
            fail('')
          }}
        >
          <Plus />
          변형 추가
        </Button>
      </div>
      {adding && (
        <div className="library-inline">
          <Input
            aria-label="변형 ID"
            value={key}
            placeholder="예시  small-pressed"
            onChange={(e) => edit(e.target.value)}
          />
          <Button onClick={add}>추가</Button>
        </div>
      )}
      {failure && <p role="alert">{failure}</p>}
      <label>
        변형
        <Select aria-label="변형 선택" value={variant} onChange={(e) => pick(e.target.value)}>
          <VariantOptions item={item} />
        </Select>
      </label>
      {selected && (
        <label>
          변형 이름
          <div className="library-inline">
            <Input
              aria-label="변형 이름"
              value={selected.name}
              onChange={(e) =>
                update({
                  ...item,
                  variants: { ...variants, [variant]: { ...selected, name: e.target.value } },
                })
              }
            />
            <IconButton
              label="변형 삭제"
              onClick={() => {
                const next = { ...variants }
                delete next[variant]
                update({ ...item, variants: next })
                pick('')
              }}
            >
              <Trash2 />
            </IconButton>
          </div>
        </label>
      )}
      {(Object.keys(slots) as Slot[])
        .filter((slot) => (!fixed && !selected) || !!item.props[slot])
        .map((slot) => (
          <label key={slot}>
            {propNames[slot]}
            <Select
              aria-label={propNames[slot] + ' 토큰'}
              value={props[slot] ?? ''}
              onChange={(e) => setSlot(slot, e.target.value)}
            >
              {(!fixed || selected) && (
                <option value="">{selected ? '기본값 ' + item.props[slot] : '연결 없음'}</option>
              )}
              {Object.entries(tokens)
                .filter(([, t]) => t.type === slots[slot])
                .map(([key, t]) => (
                  <option key={key} value={key}>
                    {key} ({t.value}){unit(t.type)}
                  </option>
                ))}
            </Select>
          </label>
        ))}
      <InteractionFields item={item} update={update} />
      <div className="library-subheading">
        <h3>중첩 컴포넌트</h3>
        <small>모든 변형에 적용</small>
      </div>
      {parts.map((part, index) => (
        <div className="library-part" key={part.id}>
          <div className="library-inline">
            <strong>{components[part.component].name}</strong>
            <code>{part.id}</code>
            <span className="spacer" />
            <IconButton
              label={part.id + ' 중첩 제거'}
              onClick={() => update({ ...item, parts: parts.filter((_, i) => i !== index) })}
            >
              <Trash2 />
            </IconButton>
          </div>
          <label>
            문구
            <Input
              aria-label={part.id + ' 중첩 문구'}
              value={part.text ?? components[part.component].name}
              onChange={(e) => patch({ ...part, text: e.target.value }, index)}
            />
          </label>
          <label>
            변형
            <Select
              aria-label={part.id + ' 중첩 변형'}
              value={part.variant ?? ''}
              onChange={(e) => patch({ ...part, variant: e.target.value || undefined }, index)}
            >
              <VariantOptions item={components[part.component]} />
            </Select>
          </label>
        </div>
      ))}
      <div className="library-inline">
        <Select aria-label="하위 컴포넌트" value={child} onChange={(e) => setChild(e.target.value)}>
          <option value="">컴포넌트 선택</option>
          {Object.entries(components)
            .filter(([key]) => id !== key)
            .map(([key, c]) => (
              <option key={key} value={key}>
                {c.name}
              </option>
            ))}
        </Select>
        <Button
          disabled={!child}
          onClick={() => {
            let n = 1
            while (parts.some((p) => p.id === 'part-' + n)) n++
            update({
              ...item,
              parts: [...parts, { id: 'part-' + n, component: child, text: components[child].name }],
            })
            setChild('')
          }}
        >
          <Plus />
          중첩 추가
        </Button>
      </div>
      {parts.length > 0 && (
        <p className="library-hint">중첩을 해제해도 프레임 모양은 그대로 남습니다.</p>
      )}
    </>
  )
}
