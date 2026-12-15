import { useContext, useEffect, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { control } from './focus'

export interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Text after the switch; clicking it toggles too. Inside a `Field` leave it out: the field's label names the switch. */
  label?: ReactNode
  disabled?: boolean
  /** Shown where the pointer rests on the switch and said after its name: why it is greyed, for one. */
  title?: string
  className?: string
  id?: string
  'aria-label'?: string
}

/** Space toggles a checkbox natively; Enter does too here, so a keyboard user never hits a dead key. */
function toggleOnEnter(e: KeyboardEvent<HTMLInputElement>, toggle: () => void): void {
  if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  e.preventDefault()
  e.stopPropagation()
  toggle()
}

/** An on / off setting that takes effect immediately. */
export function Switch({ checked, onChange, label, disabled, title, className, id, 'aria-label': ariaLabel }: SwitchProps) {
  const field = useContext(FieldContext)
  return (
    <label className={cx('k-switch', disabled && 'is-disabled', className)}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="k-switch__input"
        checked={checked}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-labelledby={label || ariaLabel ? undefined : field?.labelId}
        aria-describedby={field?.hintId}
        {...control}
        onChange={(e) => onChange(e.target.checked)}
        onKeyDown={(e) => toggleOnEnter(e, () => onChange(!checked))}
      />
      <span className="k-switch__track" aria-hidden="true">
        <span className="k-switch__thumb" />
      </span>
      {label && <span className="k-switch__label">{label}</span>}
    </label>
  )
}

export interface CheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: ReactNode
  /** Shows a dash instead of a tick: some, but not all, of what it stands for is on. */
  indeterminate?: boolean
  disabled?: boolean
  className?: string
  id?: string
  'aria-label'?: string
}

/** A tick box, for options in a list or a form. */
export function Checkbox({
  checked,
  onChange,
  label,
  indeterminate = false,
  disabled,
  className,
  id,
  'aria-label': ariaLabel,
}: CheckboxProps) {
  const field = useContext(FieldContext)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate
  }, [indeterminate])

  return (
    <label className={cx('k-check', disabled && 'is-disabled', className)}>
      <input
        ref={input}
        id={id}
        type="checkbox"
        className="k-check__input"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={label || ariaLabel ? undefined : field?.labelId}
        aria-describedby={field?.hintId}
        {...control}
        onChange={(e) => onChange(e.target.checked)}
        onKeyDown={(e) => toggleOnEnter(e, () => onChange(!checked))}
      />
      <span className="k-check__box" aria-hidden="true">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {indeterminate ? <path d="M3 6h6" /> : <path d="M2.5 6.2 5 8.6l4.5-5" />}
        </svg>
      </span>
      {label && <span className="k-check__label">{label}</span>}
    </label>
  )
}
