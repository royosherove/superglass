import { useContext, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { ariaKeyShortcut } from './chord'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { control } from './focus'
import { Icon } from './Icon'
import { ToolbarContext } from './toolbarContext'
import { Tooltip } from './Tooltip'

export interface SegmentedOption<T extends string = string> {
  value: T
  /** Visible text. Leave out for an icon-only option (then give it a `title`). */
  label?: string
  /** The whole text where the label is its cut beginning: what a screen reader is told in the label's place. */
  whole?: string
  icon?: ReactNode
  /** Tooltip text; also the accessible name of an icon-only option. */
  title?: string
  /** Registry chord shown in the tooltip: '2'. */
  shortcut?: string
  disabled?: boolean
}

export interface SegmentedProps<T extends string = string> {
  value: T
  options: Array<SegmentedOption<T>>
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  /** Stretch to the container's width, with equal-width options. */
  fill?: boolean
  /** Let the options go onto a second row where one row has no room for them. */
  wrap?: boolean
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

/**
 * A segmented control: a few mutually exclusive options side by side. One Tab stop; the arrow keys move to
 * the neighbouring option and choose it (like radio buttons), Home / End jump to the ends.
 */
export function Segmented<T extends string = string>({
  value,
  options,
  onChange,
  size = 'md',
  fill,
  wrap,
  disabled,
  className,
  'aria-label': ariaLabel,
}: SegmentedProps<T>) {
  const field = useContext(FieldContext)
  const toolbar = useContext(ToolbarContext)
  const root = useRef<HTMLDivElement>(null)
  const checked = options.findIndex((o) => o.value === value)
  const usable: number[] = []
  options.forEach((o, i) => {
    if (!disabled && !o.disabled) usable.push(i)
  })
  const tabStop = usable.includes(checked) ? checked : usable[0]

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    const at = usable.indexOf(index)
    let to: number
    if (e.key === 'ArrowRight' || (!toolbar && e.key === 'ArrowDown')) to = at + 1
    else if (e.key === 'ArrowLeft' || (!toolbar && e.key === 'ArrowUp')) to = at - 1
    else if (!toolbar && e.key === 'Home') to = 0
    else if (!toolbar && e.key === 'End') to = usable.length - 1
    else return
    // Inside a toolbar the arrows carry on to the next toolbar item at either end instead of wrapping around.
    if (toolbar && (to < 0 || to >= usable.length)) return
    e.preventDefault()
    e.stopPropagation()
    const next = usable[(to + usable.length) % usable.length]
    if (next === undefined || next === index) return
    root.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
    onChange(options[next].value)
  }

  return (
    <div
      ref={root}
      role="radiogroup"
      className={cx('k-seg', size === 'sm' && 'k-seg--sm', fill && 'k-seg--fill', wrap && 'k-seg--wrap', className)}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : field?.labelId}
      aria-disabled={disabled || undefined}
    >
      {options.map((option, index) => {
        const button = (
          <button
            key={option.value}
            type="button"
            role="radio"
            className={cx('k-seg__opt', !option.label && 'k-seg__opt--icon')}
            aria-checked={index === checked}
            aria-label={option.whole ?? (option.label ? undefined : option.title)}
            aria-keyshortcuts={option.shortcut ? ariaKeyShortcut(option.shortcut) : undefined}
            tabIndex={index === tabStop ? 0 : -1}
            disabled={disabled || option.disabled}
            {...control}
            onClick={() => {
              if (option.value !== value) onChange(option.value)
            }}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {option.icon && <Icon>{option.icon}</Icon>}
            {option.label && <span>{option.label}</span>}
          </button>
        )
        return option.title || option.shortcut ? (
          <Tooltip key={option.value} content={option.title ?? option.label} shortcut={option.shortcut}>
            {button}
          </Tooltip>
        ) : (
          button
        )
      })}
    </div>
  )
}
