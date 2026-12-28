import { FontSelect } from './FontSelect.tsx'
import { isLocalFont, fontStack, localReferences, fontName } from './fontNames.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Underline,
  RotateCcw,
  X,
  Check,
} from 'lucide-react'
import { Button, Input, Select, Textarea } from '../packages/design-system/index.ts'
import type { Entry } from './model.ts'
import { useView, type Viewport } from './useViewport.ts'
import { textLayout, textRange } from './text.ts'

import {
  alignments,
  alignParagraphs,
  editParagraphs,
  paragraphRange,
  type ParagraphAlign,
  rangeFonts,
  editStyles,
  formatRange,
  styleReader,
  textareaStyles,
  toggleBold,
  type TextStyle,
} from './textStyles.ts'

export function InlineText({
  entry,
  canvas,
  store,
  apply,
  cancel,
}: {
  entry: Entry
  canvas: HTMLElement
  store: Viewport['store']
  apply: (text: string, styles: TextStyle[], paragraphs: ParagraphAlign[]) => void
  cancel: () => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const outside = useRef(false)
  const { layer: l, world: m } = entry
  const { x, y, z } = useView(store)
  const auto = l.textWrap === 'word'
  const { font } = textLayout(l)
  const line = l.fontSize! * l.leading!

  const originalText = l.text!.replace(/\r\n?/g, '\n')
  const [draft, setDraft] = useState(() => ({
    text: originalText,
    paragraphs: l.paragraphAlign ?? [],
    styles: textareaStyles(l.text!, l.textStyles ?? []),
  }))
  const [[start, end], setRange] = useState([0, originalText.length])
  const at = useRef<number | undefined>(undefined)
  const runs = styleReader(draft.styles)(start, end, l.weight!)
  const [first, last] = paragraphRange(draft.text, start, end)
  const selected = draft.paragraphs[first] ?? null
  const mixed =
    draft.paragraphs.slice(first, last + 1).some((value) => value !== selected) ||
    (selected !== null && last >= draft.paragraphs.length)
  const current = selected ?? l.align!
  const AlignIcon = mixed
    ? AlignJustify
    : { left: AlignLeft, center: AlignCenter, right: AlignRight }[current]
  const labels = { left: '왼쪽', center: '가운데', right: '오른쪽' }
  function align(value: string) {
    if (composing.current) return
    const choice = alignments.find((item) => item === value) ?? null
    setDraft((prev) => ({ ...prev, paragraphs: alignParagraphs(prev.paragraphs, first, last, choice) }))
    input.current!.focus({ preventScroll: true })
  }
  const bold = runs.length > 0 && runs.every((r) => (r.weight ?? l.weight!) >= 700)
  const selectedFont = runs.some((r) => r.font !== runs[0]?.font) ? 'mixed' : (runs[0]?.font ?? '')
  const underlined = runs.length > 0 && runs.every((r) => r.underline)
  const color = runs[0]?.color ?? (/^#[a-f0-9]{6}$/i.test(l.fill ?? '') ? l.fill : '#000000')
  function sync() {
    if (composing.current) return
    const text = input.current!.value
    const pos = at.current
    at.current = undefined
    setDraft((prev) => ({
      text,
      paragraphs: editParagraphs(prev.paragraphs, prev.text, text, pos),
      styles: editStyles(prev.styles, prev.text, text, pos),
    }))
    normalize()
  }
  function format(action: 'bold' | 'underline' | 'color' | 'font', value?: string) {
    if (composing.current) return
    const el = input.current!
    const [a, b] = textRange(el.value, el.selectionStart, el.selectionEnd)
    if (a === b) return
    setDraft((prev) => ({
      ...prev,
      styles:
        action === 'bold'
          ? toggleBold(prev.styles, a, b, l.weight!)
          : formatRange(
              prev.styles,
              a,
              b,
              action === 'underline'
                ? { underline: underlined ? undefined : true }
                : action === 'font'
                  ? { font: isLocalFont(value) ? value : rangeFonts.find((face) => face === value) }
                  : { color: value },
            ),
    }))
    if (action !== 'color' || !value) el.focus({ preventScroll: true })
    setRange([a, b])
  }

  function normalize() {
    const el = input.current!
    if (composing.current) return
    const { selectionStart: start, selectionEnd: end, selectionDirection } = el
    const [a, b] = textRange(el.value, start, end)
    setRange((prev) => (prev[0] === a && prev[1] === b ? prev : [a, b]))
    if (a !== start || b !== end) el.setSelectionRange(a, b, selectionDirection)
  }
  useLayoutEffect(() => {
    const el = input.current!
    const original = canvas.querySelector<SVGGElement>(`.sheet [data-layer="${CSS.escape(l.id)}"]`)
    original?.style.setProperty('visibility', 'hidden')
    el.focus({ preventScroll: true })
    el.select()
    function before(event: InputEvent) {
      if (event.isComposing || composing.current) return
      normalize()
      // Native deletion can remove only a combining mark on some platforms.
      const i = el.selectionStart
      at.current = i
      if (i !== el.selectionEnd) return
      if (event.inputType === 'deleteContentBackward' && i > 0)
        el.setSelectionRange(...textRange(el.value, i - 1, i))
      if (event.inputType === 'deleteContentForward' && i < el.value.length)
        el.setSelectionRange(...textRange(el.value, i, i + 1))
      at.current = el.selectionStart
    }
    el.addEventListener('beforeinput', before)
    return () => {
      el.removeEventListener('beforeinput', before)
      original?.style.removeProperty('visibility')
    }
  }, [canvas, l.id])

  useLayoutEffect(() => {
    const el = input.current!,
      bar = actions.current!
    function place() {
      const area = canvas.getBoundingClientRect()
      const left = area.left + x + z * m.x,
        top = area.top + y + z * m.y
      el.style.left = left + 'px'
      el.style.top = top + 'px'
      const bounds = el.getBoundingClientRect()
      const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8))
      // Keep editing reachable when opened from the inspector outside the viewport.
      el.style.left = left + clamp(bounds.left, innerWidth - bounds.width) - bounds.left + 'px'
      el.style.top = top + clamp(bounds.top, innerHeight - bounds.height) - bounds.top + 'px'
      const r = el.getBoundingClientRect()
      bar.style.left =
        clamp((r.left + r.right - bar.offsetWidth) / 2, innerWidth - bar.offsetWidth) + 'px'
      bar.style.top =
        (r.bottom + bar.offsetHeight + 16 <= innerHeight
          ? r.bottom + 8
          : Math.max(8, r.top - bar.offsetHeight - 8)) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(canvas)
    observer.observe(el)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [canvas, x, y, z, m])
  function save() {
    const text = input.current!.value
    const styles = editStyles(draft.styles, draft.text, text, at.current)
    const paragraphs = editParagraphs(draft.paragraphs, draft.text, text, at.current)
    if (text === originalText) apply(l.text!, textareaStyles(l.text!, styles, true), paragraphs)
    else apply(text, styles, paragraphs)
  }
  return (
    <div
      className="inline-text"
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (outside.current && e.target === e.currentTarget) save()
      }}
    >
      <Textarea
        ref={input}
        aria-label="텍스트 편집"
        defaultValue={l.text}
        spellCheck={false}
        wrap={auto ? 'soft' : 'off'}
        style={{
          transform: `matrix(${z * m.a},${z * m.b},${z * m.c},${z * m.d},0,0)`,
          width: Math.min(Math.max(l.w, 2 / z), (innerWidth - 16) / z),
          minHeight: Math.max(line, Math.min(l.h, innerHeight / 2 / z)),
          maxHeight: Math.max(line, innerHeight / 2 / z),
          fontFamily: isLocalFont(l.font)
            ? fontStack(l.font)
            : font + (auto ? ', Pretendard' : ', Arial') + ', sans-serif',
          fontSize: l.fontSize,
          fontWeight: l.weight,
          lineHeight: l.leading,
          letterSpacing: l.tracking,
          textAlign: l.align,
          color: l.fill,
        }}
        onSelect={normalize}
        onInput={sync}
        onCompositionStart={() => {
          at.current = input.current!.selectionStart
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
          sync()
        }}
        onKeyDown={(e) => {
          if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) {
            if (e.key === 'Enter') e.preventDefault()
            e.stopPropagation()
            return
          }
          if (['b', 'u'].includes(e.key.toLowerCase()) && !e.shiftKey && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            format(e.key.toLowerCase() === 'b' ? 'bold' : 'underline')
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            save()
          }
        }}
      />
      <div className="floating" ref={actions}>
        <FontSelect
          inline
          references={localReferences({ font: l.font, textStyles: draft.styles })}
          title={
            selectedFont === 'mixed'
              ? '여러 서체'
              : fontName(selectedFont) || '기본 서체 (' + fontName(l.font!) + ')'
          }
          disabled={!runs.length}
          value={selectedFont}
          onChange={(value) => format('font', value)}
        >
          {selectedFont === 'mixed' && (
            <option disabled value="mixed">
              여러 서체
            </option>
          )}
          <option value="">기본 서체 ({fontName(l.font!)})</option>
          {rangeFonts.map((face) => (
            <option key={face} value={face}>
              {face}
            </option>
          ))}
        </FontSelect>
        <span
          className="style-preview"
          aria-label="선택 서식 미리보기"
          style={{ fontFamily: isLocalFont(l.font) ? fontStack(l.font) : font }}
        >
          {runs.map((r) => (
            <span
              key={r.start}
              style={{
                fontFamily: r.font ? fontStack(r.font) : undefined,
                fontWeight: r.weight,
                color: r.color,
                textDecoration: r.underline ? 'underline' : undefined,
              }}
            >
              {draft.text.slice(r.start, r.end)}
            </span>
          ))}
        </span>
        <Button
          aria-label="굵게"
          aria-pressed={
            bold ? 'true' : runs.some((r) => (r.weight ?? l.weight!) >= 700) ? 'mixed' : 'false'
          }
          disabled={!runs.length}
          title="굵게 (⌘B / Ctrl+B)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => format('bold')}
        >
          <Bold />
        </Button>
        <Button
          aria-pressed={underlined ? 'true' : runs.some((r) => r.underline) ? 'mixed' : 'false'}
          disabled={!runs.length}
          aria-label="밑줄"
          title="밑줄 (⌘U / Ctrl+U)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => format('underline')}
        >
          <Underline />
        </Button>
        <Input
          type="color"
          className={
            runs.some((r) => (r.color ?? l.fill) !== (runs[0]?.color ?? l.fill))
              ? 'mixed-color'
              : undefined
          }
          aria-label="글자색"
          title="글자색"
          disabled={!runs.length}
          value={color}
          onChange={(e) => format('color', e.target.value)}
        />
        <Button
          disabled={!runs.some((r) => r.color)}
          onClick={() => format('color')}
          aria-label="기본색"
          title="레이어의 글자색으로 되돌리기"
        >
          <RotateCcw />
        </Button>
        <label className="paragraph-align">
          <AlignIcon aria-hidden="true" />
          <Select
            aria-label="문단 정렬"
            title={mixed ? '여러 문단 정렬' : '문단 정렬 (' + labels[current] + ')'}
            value={mixed ? 'mixed' : (selected ?? '')}
            onChange={(e) => align(e.target.value)}
          >
            {mixed && (
              <option value="mixed" disabled>
                여러 정렬
              </option>
            )}
            <option value="">기본 정렬 ({labels[l.align!]})</option>
            {alignments.map((item) => (
              <option key={item} value={item}>
                {labels[item]} 맞춤
              </option>
            ))}
          </Select>
        </label>
        <span className="style-divider" />
        <Button aria-label="취소" onClick={cancel} title="취소 (Esc)">
          <X />
        </Button>
        <Button variant="primary" aria-label="적용" onClick={save} title="적용 (⌘Enter / Ctrl+Enter)">
          <Check />
        </Button>
      </div>
    </div>
  )
}
