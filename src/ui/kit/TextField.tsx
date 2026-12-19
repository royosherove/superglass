import { useContext, useLayoutEffect, useRef } from 'react'
import type { InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from 'react'
import { isCommandChord, isImeKey } from './chord'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { Icon } from './Icon'
import { useInLayer } from './layer'
import { useMergedRef } from './refs'

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size'> {
  value: string
  /** Every keystroke. */
  onChange: (value: string) => void
  /** Enter, and leaving the field after its text changed. Use it for anything that should be one undo step. */
  onCommit?: (value: string) => void
  /** Leading icon. */
  icon?: ReactNode
  size?: 'sm' | 'md'
  /** Marks the field as holding a value that will not be accepted. */
  invalid?: boolean
  ref?: Ref<HTMLInputElement>
}

/** A single-line text input. Outside a popover or dialog, Esc leaves the field and returns the keyboard to the stage. */
export function TextField({
  value,
  onChange,
  onCommit,
  icon,
  size = 'md',
  invalid,
  className,
  disabled,
  onFocus,
  onBlur,
  onKeyDown,
  'aria-describedby': describedBy,
  ref,
  ...rest
}: TextFieldProps) {
  const field = useContext(FieldContext)
  const layered = useInLayer()
  const input = useRef<HTMLInputElement>(null)
  const inputRef = useMergedRef(input, ref)
  /** The text as of the last commit (or of taking focus): blur only commits when it differs. */
  const committed = useRef(value)

  return (
    <div
      className={cx('k-input', size === 'sm' && 'k-input--sm', invalid && 'is-invalid', disabled && 'is-disabled', className)}
      onMouseDown={(e) => {
        // A press on the icon or the padding puts the caret in the field.
        if (e.target === input.current) return
        e.preventDefault()
        input.current?.focus()
      }}
    >
      {icon && <Icon>{icon}</Icon>}
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-labelledby={rest['aria-label'] ? undefined : field?.labelId}
        // The hint of the field around it first, then whatever the caller (or a tooltip) adds.
        aria-describedby={cx(field?.hintId, describedBy) || undefined}
        {...rest}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => {
          committed.current = value
          onFocus?.(e)
        }}
        onBlur={(e) => {
          onBlur?.(e)
          if (value === committed.current) return
          committed.current = value
          onCommit?.(value)
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.defaultPrevented) return
          // While an input method is putting a word together its keys are its own: Enter accepts a candidate
          // and Esc takes one back, without committing or leaving the field.
          if (isImeKey(e.nativeEvent)) return
          if (e.key === 'Enter') {
            committed.current = value
            onCommit?.(value)
          } else if (e.key === 'Escape' && !layered) {
            e.preventDefault()
            e.stopPropagation()
            e.currentTarget.blur()
          } else if (isCommandChord(e.nativeEvent) && value !== committed.current) {
            // A command is about to run from the keyboard (⌘S): it must see what has been typed.
            committed.current = value
            onCommit?.(value)
          }
        }}
      />
    </div>
  )
}

export interface TextAreaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onSubmit'> {
  value: string
  /** Every keystroke. */
  onChange: (value: string) => void
  /** ⌘/Ctrl+Enter, and leaving the field after its text changed. (Plain Enter starts a new line.) */
  onCommit?: (value: string) => void
  /**
   * Makes the field a message box: Enter calls this instead of starting a new line (Shift+Enter still makes one).
   * Enter that finishes an IME composition is left alone.
   */
  onSubmit?: (value: string) => void
  /** Lets the field grow with its text, from `rows` up to this many lines; beyond that it scrolls. */
  maxRows?: number
  invalid?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

/** The height that shows `rows` lines of `el`'s text, padding and border included. */
function heightForRows(el: HTMLTextAreaElement, rows: number): number {
  const style = getComputedStyle(el)
  const px = (v: string) => Number.parseFloat(v) || 0
  const line = px(style.lineHeight) || px(style.fontSize) * 1.4
  const frame = px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth)
  return rows * line + frame
}

/** A multi-line text input. With `maxRows` it grows with its text; with `onSubmit` Enter sends. */
export function TextArea({
  value,
  onChange,
  onCommit,
  onSubmit,
  maxRows,
  invalid,
  className,
  rows = 3,
  onFocus,
  onBlur,
  onKeyDown,
  'aria-describedby': describedBy,
  ref,
  ...rest
}: TextAreaProps) {
  const field = useContext(FieldContext)
  const layered = useInLayer()
  const committed = useRef(value)
  const area = useRef<HTMLTextAreaElement>(null)
  const areaRef = useMergedRef(area, ref)

  // Fit the height to the text: measured with the height released, then capped at `maxRows` lines.
  useLayoutEffect(() => {
    const el = area.current
    if (!el || maxRows === undefined) return
    const fit = () => {
      el.style.height = 'auto'
      // A field without a box (behind a closed heading) measures nothing: it stays as tall as its rows until it shows.
      if (el.checkVisibility?.() === false) return
      const border = el.offsetHeight - el.clientHeight
      const wanted = el.scrollHeight + border
      const most = heightForRows(el, Math.max(rows, maxRows))
      el.style.height = `${Math.min(wanted, most)}px`
      el.style.overflowY = wanted > most + 1 ? 'auto' : 'hidden'
    }
    fit()
    // The same text wraps differently when the panel around the field changes width.
    let width = el.offsetWidth
    let frame = 0
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (el.offsetWidth === width) return
            width = el.offsetWidth
            // On the next frame: resizing the element from inside its own observer is reported as a loop error.
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(fit)
          })
    observer?.observe(el)
    // And when a font arrives: until the web font is in, the words (or the placeholder) are laid out in a wider
    // stand-in and may take a line more. Nothing else changes when it comes, so the box is asked again.
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    fonts?.addEventListener?.('loadingdone', fit)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      fonts?.removeEventListener?.('loadingdone', fit)
    }
  }, [value, rows, maxRows])

  return (
    <textarea
      ref={areaRef}
      className={cx('k-textarea', maxRows !== undefined && 'k-textarea--grow', invalid && 'is-invalid', className)}
      rows={rows}
      value={value}
      aria-invalid={invalid || undefined}
      aria-labelledby={rest['aria-label'] ? undefined : field?.labelId}
      aria-describedby={cx(field?.hintId, describedBy) || undefined}
      {...rest}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => {
        committed.current = value
        onFocus?.(e)
      }}
      onBlur={(e) => {
        onBlur?.(e)
        if (value === committed.current) return
        committed.current = value
        onCommit?.(value)
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        if (e.defaultPrevented) return
        // An input method's keys are its own (see TextField).
        if (isImeKey(e.nativeEvent)) return
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          committed.current = value
          onCommit?.(value)
          onSubmit?.(value)
        } else if (e.key === 'Enter' && onSubmit && !e.shiftKey && !e.altKey) {
          e.preventDefault()
          onSubmit(value)
        } else if (e.key === 'Escape' && !layered) {
          e.preventDefault()
          e.stopPropagation()
          e.currentTarget.blur()
        } else if (isCommandChord(e.nativeEvent) && value !== committed.current) {
          // A command is about to run from the keyboard (⌘S): it must see what has been typed.
          committed.current = value
          onCommit?.(value)
        }
      }}
    />
  )
}
