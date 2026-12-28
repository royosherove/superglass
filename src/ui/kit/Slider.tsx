import { useContext, useId, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, FocusEventHandler, KeyboardEvent, PointerEventHandler, Ref } from 'react'
import { useAtUnmount } from './atUnmount'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { control } from './focus'
import { clamp, decimalsOf, formatNumber, snapToStep } from './numeric'
import { useMergedRef } from './refs'

export interface SliderProps {
  value: number
  /** Called with the new value (already clamped and snapped to `step`) while dragging or stepping. */
  onChange: (value: number) => void
  /** Before the first change of a drag or of a held key. Start an undo group here (`useDoc.begin()`). */
  onChangeStart?: () => void
  /** After the last change of that drag / key hold. Close the undo group here (`useDoc.commit()`). */
  onChangeEnd?: () => void
  /** Default 0. */
  min?: number
  /** Default 100. */
  max?: number
  /** Default 1. */
  step?: number
  /** Shown above the track, with the value on the right. Without it the value sits after the track. */
  label?: string
  /** Text of the value readout: `(v) => `${Math.round(v * 100)}%``. Default: the number itself. */
  format?: (value: number) => string
  /** Default true. */
  showValue?: boolean
  disabled?: boolean
  className?: string
  id?: string
  'aria-label'?: string
  /** Ids of elements that say more about the slider. They are read after the hint of the `Field` around it. */
  'aria-describedby'?: string
  /**
   * What a `Tooltip` around the slider hands it: the pointer handlers cover the whole control (its label and its
   * value included), focus and blur are the track's.
   */
  onPointerEnter?: PointerEventHandler<HTMLElement>
  onPointerLeave?: PointerEventHandler<HTMLElement>
  onPointerDown?: PointerEventHandler<HTMLElement>
  onFocus?: FocusEventHandler<HTMLElement>
  onBlur?: FocusEventHandler<HTMLElement>
  /** The track: the element with `role="slider"`. */
  ref?: Ref<HTMLDivElement>
}

/** Width of the thumb in px; must match `.k-slider__thumb` in kit.css. */
const THUMB = 8
const STEP_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

/**
 * A horizontal slider. Arrows step, Shift+arrows and PageUp / PageDown step ×10, Home / End jump to the ends.
 * `onChangeStart` / `onChangeEnd` bracket each drag and each key hold so it can be one undo step.
 */
export function Slider({
  value,
  onChange,
  onChangeStart,
  onChangeEnd,
  min = 0,
  max = 100,
  step = 1,
  label,
  format,
  showValue = true,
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
}: SliderProps) {
  const field = useContext(FieldContext)
  const labelId = useId()
  const track = useRef<HTMLDivElement>(null)
  const trackRef = useMergedRef(track, ref)
  const dragging = useRef(false)
  const stepping = useRef(false)
  /** The value last sent out: pointer moves arrive faster than re-renders, so `value` alone can be stale. */
  const last = useRef(value)
  useLayoutEffect(() => {
    last.current = value
  }, [value])

  const ratio = max > min ? clamp((value - min) / (max - min), 0, 1) : 0
  const text = format ? format(value) : formatNumber(value, decimalsOf(step))

  const emit = (raw: number) => {
    const next = snapToStep(raw, min, max, step)
    if (next === last.current) return
    last.current = next
    onChange(next)
  }
  const valueAt = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect()
    const travel = rect ? rect.width - THUMB : 0
    if (!rect || travel <= 0) return last.current
    return min + clamp((clientX - rect.left - THUMB / 2) / travel, 0, 1) * (max - min)
  }
  const endDrag = () => {
    if (!dragging.current) return
    dragging.current = false
    onChangeEnd?.()
  }
  const endStepping = () => {
    if (!stepping.current) return
    stepping.current = false
    onChangeEnd?.()
  }
  useAtUnmount(() => {
    endDrag()
    endStepping()
  })

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || e.metaKey || e.ctrlKey || e.altKey || !STEP_KEYS.has(e.key)) return
    const big = step * 10
    const from = last.current
    const next =
      e.key === 'Home'
        ? min
        : e.key === 'End'
          ? max
          : e.key === 'PageUp'
            ? from + big
            : e.key === 'PageDown'
              ? from - big
              : e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? from + (e.shiftKey ? big : step)
                : from - (e.shiftKey ? big : step)
    e.preventDefault()
    e.stopPropagation()
    if (!stepping.current) {
      stepping.current = true
      onChangeStart?.()
    }
    emit(next)
  }

  return (
    <div
      className={cx('k-slider', label && 'k-slider--labelled', disabled && 'is-disabled', className)}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
    >
      {label && (
        <span id={labelId} className="k-slider__label">
          {label}
        </span>
      )}
      <div
        ref={trackRef}
        id={id}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        className="k-slider__track"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format ? text : undefined}
        aria-orientation="horizontal"
        aria-disabled={disabled || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : label ? labelId : field?.labelId}
        aria-describedby={cx(field?.hintId, describedBy) || undefined}
        style={{ '--k-ratio': ratio } as CSSProperties}
        {...control}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragging.current = true
          onChangeStart?.()
          emit(valueAt(e.clientX))
        }}
        onPointerMove={(e) => {
          if (dragging.current) emit(valueAt(e.clientX))
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (STEP_KEYS.has(e.key)) endStepping()
        }}
        onFocus={onFocus}
        onBlur={(e) => {
          endStepping()
          onBlur?.(e)
        }}
      >
        <span className="k-slider__rail">
          <span className="k-slider__fill" />
        </span>
        <span className="k-slider__thumb" />
      </div>
      {showValue && <output className="k-slider__value">{text}</output>}
    </div>
  )
}
