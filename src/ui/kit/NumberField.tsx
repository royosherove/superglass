import { useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEventHandler, KeyboardEvent, PointerEvent, PointerEventHandler, Ref } from 'react'
import { useAtUnmount } from './atUnmount'
import { isCommandChord, isImeKey } from './chord'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { useInLayer } from './layer'
import { clamp, decimalsOf, formatNumber, parseNumber, roundTo } from './numeric'
import { useMergedRef } from './refs'

export interface NumberFieldProps {
  /** The number, or null when there is no single value to show (a mixed selection): the placeholder shows instead. */
  value: number | null
  /**
   * Called with a committed value (clamped to min / max, rounded to `precision`): on Enter, on blur,
   * on ↑ / ↓ (unless `arrowsType`) and while scrubbing the label. Not called on every keystroke.
   */
  onChange: (value: number) => void
  /** Before the first change of a label scrub or of a held ↑ / ↓. Start an undo group here. */
  onChangeStart?: () => void
  /** After the last change of that scrub / key hold. Close the undo group here. */
  onChangeEnd?: () => void
  min?: number
  max?: number
  /** Amount for ↑ / ↓ and per pixel of scrubbing. Shift ×10, Alt ×0.1. Default 1. */
  step?: number
  /**
   * ↑ / ↓ change the number in the field as typing does and commit nothing: Enter or blur commits it once, and
   * Esc takes it back. For a value whose every commit is costly or rounds. Default false: each press commits.
   */
  arrowsType?: boolean
  /** Most decimals kept and shown. Default: those of `step`, but at least 2. Pass 0 for whole numbers. */
  precision?: number
  /** Unit shown after the number: '°', 'px', '%'. */
  suffix?: string
  /** One or two letters in front: 'W', 'X'. Drag it sideways to scrub the value. */
  label?: string
  /** Shown while `value` is null. Default 'Mixed'. */
  placeholder?: string
  size?: 'sm' | 'md'
  disabled?: boolean
  className?: string
  id?: string
  'aria-label'?: string
  /** Ids of elements that say more about the field. They are read after the hint of the `Field` around it. */
  'aria-describedby'?: string
  /**
   * What a `Tooltip` around the field hands it: the pointer handlers cover the whole field (letter and unit
   * included), focus and blur are the input's.
   */
  onPointerEnter?: PointerEventHandler<HTMLElement>
  onPointerLeave?: PointerEventHandler<HTMLElement>
  onPointerDown?: PointerEventHandler<HTMLElement>
  onFocus?: FocusEventHandler<HTMLInputElement>
  onBlur?: FocusEventHandler<HTMLInputElement>
  ref?: Ref<HTMLInputElement>
}

/**
 * A compact number input. Type a number or simple arithmetic ("160/2", "80+12"); Enter or leaving the field
 * commits it, Esc puts the old value back, and anything that is not a number reverts.
 */
export function NumberField({
  value,
  onChange,
  onChangeStart,
  onChangeEnd,
  min = -Infinity,
  max = Infinity,
  step = 1,
  arrowsType = false,
  precision = Math.max(decimalsOf(step), 2),
  suffix,
  label,
  placeholder = 'Mixed',
  size = 'md',
  disabled,
  className,
  id,
  'aria-label': ariaLabel,
  'aria-describedby': describedBy,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onFocus,
  onBlur,
  ref,
}: NumberFieldProps) {
  const field = useContext(FieldContext)
  const layered = useInLayer()
  const glyphId = useId()
  const input = useRef<HTMLInputElement>(null)
  const inputRef = useMergedRef(input, ref)
  /** What is being typed; null while the field simply shows `value`. */
  const [draft, setDraft] = useState<string | null>(null)
  const last = useRef(value)
  const stepping = useRef(false)
  const scrub = useRef<{ x: number; from: number; moved: boolean } | null>(null)
  /** True from the release of a press on the letter that did not scrub until the click that follows it. */
  const tapped = useRef(false)
  /** Select the whole number after the next render (after a commit, a step or a revert). */
  const selectAfterRender = useRef(false)
  /** True from focus until the first key or click: a click that only focused the field selects everything. */
  const freshFocus = useRef(false)

  // After every render: a number that the owner did not take is not the last one, the one shown is.
  useLayoutEffect(() => {
    last.current = value
  })
  useLayoutEffect(() => {
    if (!selectAfterRender.current) return
    selectAfterRender.current = false
    if (document.activeElement === input.current) input.current?.select()
  })

  const emit = (raw: number) => {
    const next = roundTo(clamp(raw, min, max), precision)
    if (next === last.current) return
    last.current = next
    onChange(next)
  }
  const commit = () => {
    if (draft === null) return
    const parsed = parseNumber(draft)
    setDraft(null)
    if (parsed !== null) emit(parsed)
  }
  const endStepping = () => {
    if (!stepping.current) return
    stepping.current = false
    onChangeEnd?.()
  }
  useAtUnmount(() => {
    endStepping()
    const wasMoved = scrub.current?.moved
    scrub.current = null
    if (wasMoved) onChangeEnd?.()
  })

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    freshFocus.current = false
    // An input method's keys are its own: Enter accepts what it composed, Esc takes it back.
    if (isImeKey(e.nativeEvent)) return
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      commit()
      // Selected now, for the next number typed over it: where nothing was changed no render follows to do it.
      e.currentTarget.select()
      selectAfterRender.current = true
    } else if (e.key === 'Escape') {
      if (draft !== null) {
        // First Esc: undo the typing.
        e.preventDefault()
        e.stopPropagation()
        setDraft(null)
        selectAfterRender.current = true
      } else if (!layered) {
        // Nothing to undo: hand the keyboard back to the stage. (Inside a popover or dialog, Esc closes that.)
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.blur()
      }
    } else if (isCommandChord(e.nativeEvent)) {
      // A command is about to run from the keyboard (⌘S): it must see the number that has been typed.
      commit()
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      e.stopPropagation()
      const base = draft !== null ? (parseNumber(draft) ?? last.current) : last.current
      if (base === null) return
      const stepped = base + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1)
      selectAfterRender.current = true
      if (arrowsType) {
        // The step is typed, not committed: it stands in the field as a number typed there would.
        setDraft(formatNumber(roundTo(clamp(stepped, min, max), precision), precision))
        return
      }
      if (!stepping.current) {
        stepping.current = true
        onChangeStart?.()
      }
      setDraft(null)
      emit(stepped)
    }
  }

  const onScrubMove = (e: PointerEvent<HTMLSpanElement>) => {
    const s = scrub.current
    if (!s) return
    const dx = Math.round(e.clientX - s.x)
    if (!s.moved) {
      if (Math.abs(dx) < 3) return
      s.moved = true
      setDraft(null)
      onChangeStart?.()
    }
    emit(s.from + dx * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1))
  }
  const onScrubEnd = (e: PointerEvent<HTMLSpanElement>) => {
    const s = scrub.current
    if (!s) return
    scrub.current = null
    if (s.moved) onChangeEnd?.()
    // A press that did not scrub is a click on the letter (see `onClick` there).
    else tapped.current = e.type === 'pointerup'
  }

  const labelledBy = ariaLabel ? undefined : cx(field?.labelId, label && glyphId) || undefined

  return (
    <div
      className={cx('k-input', 'k-num', size === 'sm' && 'k-input--sm', disabled && 'is-disabled', className)}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
      onMouseDown={(e) => {
        // A press on the padding or the unit puts the caret in the field instead of taking focus away from it.
        if (e.target !== input.current) e.preventDefault()
        if (e.target !== input.current && !(e.target as Element).closest('.k-num__label')) input.current?.focus()
      }}
    >
      {label && (
        <span
          id={glyphId}
          className="k-num__label"
          onPointerDown={(e) => {
            tapped.current = false
            if (disabled || e.button !== 0 || last.current === null) return
            e.currentTarget.setPointerCapture(e.pointerId)
            scrub.current = { x: e.clientX, from: last.current, moved: false }
          }}
          onPointerMove={onScrubMove}
          onPointerUp={onScrubEnd}
          onPointerCancel={onScrubEnd}
          onLostPointerCapture={onScrubEnd}
          onClick={() => {
            // A click on the letter puts the caret in the field. On the click and not on the release before it:
            // a finger that rested on the letter to read the field's tooltip pressed nothing, and sends no click.
            if (!tapped.current) return
            tapped.current = false
            input.current?.focus()
          }}
        >
          {label}
        </span>
      )}
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        role="spinbutton"
        autoComplete="off"
        spellCheck={false}
        value={draft ?? (value === null ? '' : formatNumber(value, precision))}
        placeholder={value === null ? placeholder : undefined}
        disabled={disabled}
        aria-valuenow={value ?? undefined}
        aria-valuemin={Number.isFinite(min) ? min : undefined}
        aria-valuemax={Number.isFinite(max) ? max : undefined}
        aria-valuetext={value !== null && suffix ? `${formatNumber(value, precision)}${suffix}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        aria-describedby={cx(field?.hintId, describedBy) || undefined}
        onChange={(e) => {
          // A select-all that waited for a render that did not come must not fall on what is typed now.
          selectAfterRender.current = false
          setDraft(e.target.value)
        }}
        onFocus={(e) => {
          freshFocus.current = true
          e.currentTarget.select()
          onFocus?.(e)
        }}
        onMouseUp={(e) => {
          // The click that focused the field would otherwise replace the select-all with a caret.
          if (!freshFocus.current) return
          freshFocus.current = false
          if (e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
            e.preventDefault()
            e.currentTarget.select()
          }
        }}
        onBlur={(e) => {
          freshFocus.current = false
          endStepping()
          commit()
          onBlur?.(e)
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') endStepping()
        }}
      />
      {suffix && (
        <span className="k-num__suffix" aria-hidden="true">
          {suffix}
        </span>
      )}
    </div>
  )
}
