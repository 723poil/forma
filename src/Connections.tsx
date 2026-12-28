import { useMemo } from 'react'
import { Select, NumberField } from '../packages/design-system/index.ts'
import { connections, type Interaction } from './prototype.ts'
import type { Doc, Entry } from './model.ts'
import type { Operation } from './ops.ts'

export function Connections({
  doc,
  entry,
  execute,
}: {
  doc: Doc
  entry?: Entry
  execute: (ops: Operation[]) => unknown
}) {
  const { frames, start, links, brokenStart } = useMemo(() => connections(doc), [doc])
  const layer = entry?.layer
  const link = layer?.interaction
  const targets = frames.map(({ layer: l }) => (
    <option key={l.id} value={l.id}>
      {l.name} ({l.id})
    </option>
  ))
  function save(interaction: Interaction | null) {
    if (layer) execute([{ op: 'set', id: layer.id, props: { interaction } }])
  }
  function change(action: string) {
    if (!action) return save(null)
    if (action === 'back' || action === 'close') return save({ trigger: 'click', action })
    const target =
      link?.target ??
      frames.find((e) => e.layer.id !== start && e.layer.id !== layer?.id)?.layer.id ??
      frames[0]?.layer.id
    if (target) save({ trigger: 'click', action: action === 'overlay' ? 'overlay' : 'navigate', target })
  }
  return (
    <section className="connections">
      <h3>화면 연결</h3>
      <label>
        시작 화면
        <Select
          aria-label="시작 화면"
          value={start ?? ''}
          onChange={(e) => {
            const id = e.target.value
            execute([
              ...(start ? [{ op: 'set', id: start, props: { flowStart: false } }] : []),
              ...(id ? [{ op: 'set', id, props: { flowStart: true } }] : []),
            ])
          }}
        >
          <option value="">선택한 화면</option>
          {brokenStart && <option value={start!}>숨김 ({start})</option>}
          {targets}
        </Select>
      </label>
      {layer ? (
        <fieldset disabled={entry.locked}>
          <h3>{layer.name}</h3>
          <label>
            클릭 동작
            <Select
              aria-label="클릭 동작"
              value={link?.action ?? ''}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">없음</option>
              <option disabled={!targets.length} value="navigate">
                화면 이동
              </option>
              <option value="back">뒤로 가기</option>
              <option disabled={!targets.length} value="overlay">
                패널 열기
              </option>
              <option value="close">패널 닫기</option>
            </Select>
          </label>
          {link?.target && (
            <>
              <label>
                목적지
                <Select
                  aria-label="목적지"
                  value={link.target}
                  onChange={(e) => save({ ...link, target: e.target.value })}
                >
                  {!frames.some((e) => e.layer.id === link.target) && (
                    <option value={link.target}>연결 끊김 ({link.target})</option>
                  )}
                  {targets}
                </Select>
              </label>
              <label>
                전환
                <Select
                  aria-label="화면 전환"
                  value={link.transition ?? 'instant'}
                  onChange={(e) =>
                    save({ ...link, transition: e.target.value as Interaction['transition'] })
                  }
                >
                  <option value="instant">즉시</option>
                  <option value="fade">페이드</option>
                  <option value="slide">슬라이드</option>
                </Select>
              </label>
              {link.transition && link.transition !== 'instant' && (
                <NumberField
                  prefix="시간(ms)"
                  label="전환 시간(ms)"
                  min={0}
                  max={5000}
                  value={link.duration ?? 200}
                  onChange={(duration) => save({ ...link, duration: Math.round(duration) })}
                />
              )}
              {link.action === 'overlay' && (
                <label>
                  위치
                  <Select
                    aria-label="패널 위치"
                    value={link.position ?? 'center'}
                    onChange={(e) =>
                      save({ ...link, position: e.target.value as Interaction['position'] })
                    }
                  >
                    <option value="center">가운데</option>
                    <option value="right">오른쪽</option>
                    <option value="bottom">아래</option>
                  </Select>
                </label>
              )}
            </>
          )}
        </fieldset>
      ) : (
        <p>클릭할 레이어 하나를 선택하세요.</p>
      )}
      {layer && links.some((l) => l.target === layer.id) && (
        <p>
          이 화면으로 연결된 레이어{' '}
          {links
            .filter((l) => l.target === layer.id)
            .map((l) => l.source)
            .join(', ')}
        </p>
      )}
      {brokenStart && <p role="alert">시작 화면이 숨겨져 있습니다.</p>}
      {links
        .filter((l) => l.broken)
        .map((l) => (
          <p role="alert" key={l.source}>
            연결 끊김 {l.source} → {l.target}
          </p>
        ))}
    </section>
  )
}
