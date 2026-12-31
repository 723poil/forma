import { useMemo, useState } from 'react'
import { Button } from '../packages/design-system/index.ts'
import type { Doc, Layer } from './model.ts'
import { inspectLayers } from './inspection.ts'
import { joinLabels } from './appearance.ts'
import { registeredFonts } from './localFonts.ts'

const px = (value: number) => Number(value.toFixed(2))
const sizes = { fixed: '고정', hug: '내용에 맞춤', fill: '채우기' }
export function Inspection({ doc, selected }: { doc: Doc; selected: Layer[] }) {
  const spec = useMemo(
    () =>
      inspectLayers(
        doc,
        selected.map((l) => l.id),
      ),
    [doc, selected],
  )
  const [status, set] = useState('')
  const text = JSON.stringify(spec, null, 2)
  if (!selected.length) return <section>검사할 레이어를 선택하세요.</section>
  return (
    <div className="dev-spec">
      <section>
        <h3>
          개발 명세
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text)
                set('복사했습니다.')
              } catch {
                set('복사할 수 없습니다. 아래 명세를 선택하세요.')
              }
            }}
          >
            명세 복사
          </Button>
        </h3>
        {status && <p role="status">{status}</p>}
        {spec.distance && (
          <p>
            레이어 간격 X {px(spec.distance.x)}, Y {px(spec.distance.y)} px
          </p>
        )}
      </section>
      {spec.layers.map((l, i) => {
        const { local: b, document: d, insets: m, typography: t, style, layout } = l
        const font = selected[i].font
        const missing = font?.startsWith('local:') && !registeredFonts().some((f) => f === font)
        return (
          <section key={l.id}>
            <h3>{selected[i].name}</h3>
            <dl>
              <dt>부모 기준</dt>
              <dd>
                X {px(b.x)}　Y {px(b.y)}
              </dd>
              <dt>크기</dt>
              <dd>
                {px(b.w)} × {px(b.h)} px
              </dd>
              <dt>문서 기준</dt>
              <dd>
                X {px(d.x)}　Y {px(d.y)}
              </dd>
              {m && (
                <>
                  <dt>부모 간격</dt>
                  <dd>
                    위 {px(m.top)}, 오른쪽 {px(m.right)}
                    <br />
                    아래 {px(m.bottom)}, 왼쪽 {px(m.left)}
                  </dd>
                </>
              )}
              <dt>너비, 높이</dt>
              <dd>
                {sizes[layout.widthMode]}, {sizes[layout.heightMode]}
              </dd>
              {layout.paddingEdges && (
                <>
                  <dt>안쪽 여백</dt>
                  <dd>{layout.paddingEdges.map(px).join(', ')} px</dd>
                </>
              )}
              {layout.gap !== undefined && (
                <>
                  <dt>간격</dt>
                  <dd>{String(layout.gap)} px</dd>
                </>
              )}
              {style.radius > 0 && (
                <>
                  <dt>반경</dt>
                  <dd>{style.radius} px</dd>
                </>
              )}
              <dt>채우기</dt>
              <dd>
                {style.fills?.length
                  ? style.fills.map((p) => (p.type === 'solid' ? p.color : '그라디언트')).join(', ')
                  : style.fill}
              </dd>
              {style.stroke !== 'none' && (
                <>
                  <dt>선</dt>
                  <dd>
                    {style.stroke} {style.strokeWidth}px
                    {style.strokeAlign &&
                      ' ' + { inside: '안쪽', center: '가운데', outside: '바깥쪽' }[style.strokeAlign]}
                    {style.strokeOpacity !== undefined &&
                      ' ' + +(style.strokeOpacity * 100).toFixed(2) + '%'}
                    {style.strokeJoin && ' ' + joinLabels[style.strokeJoin]}
                  </dd>
                </>
              )}
              {t && (
                <>
                  <dt>글꼴</dt>
                  <dd>
                    {missing ? t.fallback + ' (대체)' : t.family}
                    <br />
                    {t.size}px, {t.weight}
                  </dd>
                </>
              )}
              {l.component && (
                <>
                  <dt>컴포넌트</dt>
                  <dd>
                    {l.component.id} / {l.component.variant}
                  </dd>
                </>
              )}
              {l.sharedStyle && (
                <>
                  <dt>공유 스타일</dt>
                  <dd>{l.sharedStyle}</dd>
                </>
              )}
              {Object.entries(l.tokens?.refs ?? {}).map(([slot, token]) => (
                <div key={slot}>
                  <dt>{slot}</dt>
                  <dd>{token}</dd>
                </div>
              ))}
              <dt>내보내기</dt>
              <dd>{l.export.formats.join(', ') || '숨김'}</dd>
              {l.export.assets.map((asset) => (
                <div key={asset.id}>
                  <dt>{asset.format}</dt>
                  <dd>
                    {asset.id} ({px(asset.w)} × {px(asset.h)})
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )
      })}
      <section>
        <details>
          <summary>명세 JSON</summary>
          <pre>{text}</pre>
        </details>
      </section>
    </div>
  )
}
