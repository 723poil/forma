import { useLayoutEffect, useRef, useState } from 'react'
import { Button, Textarea } from '../packages/design-system/index.ts'
import type { Entry } from './model.ts'
import type { View } from './navigation.ts'
import { textLayout, textRange } from './text.ts'

import { editStyles, styleReader, textareaStyles, toggleBold, type TextStyle } from './textStyles.ts'

export function InlineText({
  entry,
  canvas,
  view,
  apply,
  cancel,
}: {
  entry: Entry
  canvas: HTMLElement
  view: View
  apply: (text: string, styles: TextStyle[]) => void
  cancel: () => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const outside = useRef(false)
  const { layer: l, world: m } = entry
  const { x, y, z } = view
  const auto = l.textWrap === 'word'
  const { font } = textLayout(l)
  const line = l.fontSize! * l.leading!

  const originalText = l.text!.replace(/\r\n?/g, '\n')
  const [draft, setDraft] = useState(() => ({
    text: originalText,
    styles: textareaStyles(l.text!, l.textStyles ?? []),
  }))
  const [[start, end], setRange] = useState([0, originalText.length])
  const at = useRef<number | undefined>(undefined)
  const runs = styleReader(draft.styles)(start, end, l.weight!)
  const bold = runs.length > 0 && runs.every((r) => r.weight >= 700)
  function sync() {
    if (composing.current) return
    const text = input.current!.value
    const pos = at.current
    at.current = undefined
    setDraft((prev) => ({ text, styles: editStyles(prev.styles, prev.text, text, pos) }))
    normalize()
  }
  function toggle() {
    if (composing.current) return
    const el = input.current!
    const [a, b] = textRange(el.value, el.selectionStart, el.selectionEnd)
    if (a === b) return
    setDraft((prev) => ({ ...prev, styles: toggleBold(prev.styles, a, b, l.weight!) }))
    el.focus({ preventScroll: true })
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
      bar.style.left = clamp(r.right - bar.offsetWidth, innerWidth - bar.offsetWidth) + 'px'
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
    if (text === originalText) apply(l.text!, textareaStyles(l.text!, styles, true))
    else apply(text, styles)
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
          fontFamily: font + (auto ? ', Pretendard' : ', Arial') + ', sans-serif',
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
          if (e.key.toLowerCase() === 'b' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            toggle()
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            save()
          }
        }}
      />
      <div className="floating" ref={actions}>
        {runs.length > 0 && (
          <span className="style-preview" aria-label="선택 서식 미리보기" style={{ fontFamily: font }}>
            {runs.map((r) => (
              <span key={r.start} style={{ fontWeight: r.weight }}>
                {draft.text.slice(r.start, r.end)}
              </span>
            ))}
          </span>
        )}
        <Button
          aria-pressed={bold ? 'true' : runs.some((r) => r.weight >= 700) ? 'mixed' : 'false'}
          disabled={!runs.length}
          title="Ctrl 또는 ⌘ + B"
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggle}
        >
          굵게
        </Button>
        <Button onClick={cancel} title="Esc">
          취소
        </Button>
        <Button variant="primary" onClick={save} title="Ctrl 또는 ⌘ + Enter">
          적용
        </Button>
      </div>
    </div>
  )
}
