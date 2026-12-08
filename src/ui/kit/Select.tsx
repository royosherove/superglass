import { Check, ChevronsUpDown } from 'lucide-react'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { control, inFloatingLayer } from './focus'
import { Icon } from './Icon'
import { contain, sealed, useLayer, useOutsidePointerDown } from './layer'
import type { Side } from './placement'
import { Portal } from './Portal'
import { createTypeahead, isTypingKey, typeaheadMatch } from './typeahead'
import { boxOf, useFloating } from './useFloating'

export interface SelectOption<T extends string = string> {
  value: T
  label: string
  /** A second, quieter line under the label in the open list ("Installed"). The closed select shows the label only. */
  description?: string
  icon?: ReactNode
  disabled?: boolean
}

export interface SelectProps<T extends string = string> {
  /** The chosen option's value. Null (or a value that is not among the options) shows the placeholder. */
  value: T | null
  options: Array<SelectOption<T>>
  onChange: (value: T) => void
  /** Shown when nothing is chosen. Default 'Choose'. */
  placeholder?: string
  size?: 'sm' | 'md'
  /** Which side of the select the list opens on; it flips when there is no room there. Default 'bottom'. */
  side?: Side
  disabled?: boolean
  className?: string
  id?: string
  'aria-label'?: string
}

/**
 * A compact dropdown for choosing one option. Keyboard: ↑ / ↓ / Enter / Space open the list; in the list
 * ↑ / ↓ / Home / End move, typing jumps to a label, Enter or Space chooses, Esc closes. Typing while the list
 * is closed changes the value directly.
 */
export function Select<T extends string = string>({
  value,
  options,
  onChange,
  placeholder = 'Choose',
  size = 'md',
  side: preferredSide = 'bottom',
  disabled,
  className,
  id,
  'aria-label': ariaLabel,
}: SelectProps<T>) {
  const field = useContext(FieldContext)
  const layer = useLayer()
  const baseId = useId()
  const listId = `${baseId}-list`
  const valueId = `${baseId}-value`
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  /** True while the keyboard drives the highlight (it then carries the accent marker, as in menus). */
  const [keyboard, setKeyboard] = useState(false)
  const [typeahead] = useState(createTypeahead)
  const lastPoint = useRef<{ x: number; y: number } | null>(null)
  /** True from a mouse open until a key moves the highlight: Esc then hands the keyboard back to the stage. */
  const pointerOpened = useRef(false)
  /** The list is at least as wide as the trigger; measured when it opens. */
  const [minWidth, setMinWidth] = useState<number | undefined>(undefined)
  const { ref: list, style, side } = useFloating<HTMLDivElement>(open, () => boxOf(trigger.current), {
    side: preferredSide,
    align: 'start',
    gap: 4,
  })

  const selectedIndex = options.findIndex((o) => o.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined
  const usable: number[] = []
  options.forEach((o, i) => {
    if (!o.disabled) usable.push(i)
  })
  const labels = options.map((o) => (o.disabled ? null : o.label))

  const show = (byKeyboard: boolean) => {
    if (disabled) return
    setActive(selectedIndex >= 0 ? selectedIndex : (usable[0] ?? -1))
    setKeyboard(byKeyboard)
    // A click on a select that already had keyboard focus (its ring showing) is still a keyboard user's select.
    pointerOpened.current = !byKeyboard && !trigger.current?.matches(':focus-visible')
    setMinWidth(trigger.current?.offsetWidth)
    lastPoint.current = null
    setOpen(true)
    // The list's keys are handled on the trigger, so it must have focus however the list was opened.
    trigger.current?.focus({ preventScroll: true })
  }
  const hide = () => setOpen(false)
  const choose = (index: number) => {
    const option = options[index]
    if (!option || option.disabled) return
    hide()
    if (option.value !== value) onChange(option.value)
  }

  useOutsidePointerDown(open, layer.path, hide, [trigger])

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, listId])

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Any key that is not part of a word ends the word being typed.
    if (!isTypingKey(e) && e.key !== ' ') typeahead.reset()
    if (!open) {
      if (e.key === ' ' && typeahead.pending()) {
        // A space inside a word typed on the closed select ("rounded b…").
        e.preventDefault()
        e.stopPropagation()
        const hit = typeaheadMatch(labels, typeahead.push(' '), selectedIndex)
        if (hit >= 0 && options[hit].value !== value) onChange(options[hit].value)
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        show(true)
      } else if (isTypingKey(e)) {
        e.preventDefault()
        e.stopPropagation()
        const hit = typeaheadMatch(labels, typeahead.push(e.key), selectedIndex)
        if (hit >= 0 && options[hit].value !== value) onChange(options[hit].value)
      }
      return
    }
    // An open list owns the keyboard.
    e.stopPropagation()
    const at = usable.indexOf(active)
    const go = (index: number | undefined) => {
      pointerOpened.current = false
      if (index === undefined) return
      setActive(index)
      setKeyboard(true)
    }
    switch (e.key) {
      case 'ArrowDown':
        go(usable[Math.min(at + 1, usable.length - 1)])
        break
      case 'ArrowUp':
        go(usable[at < 0 ? usable.length - 1 : Math.max(at - 1, 0)])
        break
      case 'Home':
      case 'PageUp':
        go(usable[0])
        break
      case 'End':
      case 'PageDown':
        go(usable[usable.length - 1])
        break
      case 'Enter':
        if (active >= 0) choose(active)
        break
      case ' ':
        // Mid-word a space is part of what is being typed; otherwise it chooses, like Enter.
        if (typeahead.pending()) {
          const hit = typeaheadMatch(labels, typeahead.push(' '), active)
          if (hit >= 0) go(hit)
        } else if (active >= 0) {
          choose(active)
        }
        break
      case 'Escape':
        hide()
        // A docked select opened with the mouse and never driven from the keyboard: do not leave the keyboard on
        // it. Inside a popover or dialog it keeps focus, so the next Esc closes that surface and Tab goes on from here.
        if (pointerOpened.current && !inFloatingLayer(e.currentTarget)) e.currentTarget.blur()
        break
      case 'Tab':
        // Not prevented: the list closes and focus moves on from the trigger.
        hide()
        return
      default: {
        if (!isTypingKey(e)) return
        const hit = typeaheadMatch(labels, typeahead.push(e.key), active)
        if (hit >= 0) go(hit)
      }
    }
    e.preventDefault()
  }

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        className={cx('k-select', size === 'sm' && 'k-select--sm', open && 'is-open', className)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel || !field ? undefined : `${field.labelId} ${valueId}`}
        aria-describedby={field?.hintId}
        disabled={disabled}
        {...control}
        onClick={() => (open ? hide() : show(false))}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          // Some browsers click a button when Space is released even though its keydown was handled.
          if (e.key === ' ') e.preventDefault()
        }}
      >
        {selected?.icon && <Icon>{selected.icon}</Icon>}
        <span id={valueId} className={cx('k-select__value', !selected && 'is-placeholder')}>
          {selected ? selected.label : placeholder}
        </span>
        <Icon className="k-select__caret">
          <ChevronsUpDown />
        </Icon>
      </button>
      {open && (
        <Portal>
          <div
            ref={list}
            id={listId}
            role="listbox"
            className="k-menu k-listbox"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabel ? undefined : field?.labelId}
            data-k-layer={layer.path}
            data-side={side}
            data-keyboard={keyboard || undefined}
            data-over-dialog={layer.modal || undefined}
            style={{ ...style, minWidth }}
            onPointerLeave={() => {
              lastPoint.current = null
            }}
            {...sealed}
            onMouseDown={(e) => {
              // Focus stays on the trigger while the list is open.
              e.preventDefault()
              contain(e)
            }}
          >
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                className={cx('k-menu__item', option.description && 'k-menu__item--two')}
                aria-selected={index === selectedIndex}
                aria-disabled={option.disabled || undefined}
                data-active={index === active || undefined}
                onPointerMove={(e) => {
                  const prev = lastPoint.current
                  // A move re-sent because the list scrolled under a resting pointer is not the person pointing.
                  if (prev && prev.x === e.clientX && prev.y === e.clientY) return
                  lastPoint.current = { x: e.clientX, y: e.clientY }
                  setKeyboard(false)
                  if (!option.disabled) setActive(index)
                }}
                onClick={() => choose(index)}
              >
                <span className="k-menu__lead">
                  {index === selectedIndex && (
                    <Icon>
                      <Check />
                    </Icon>
                  )}
                </span>
                {option.icon && <Icon>{option.icon}</Icon>}
                {option.description ? (
                  <span className="k-menu__text">
                    <span className="k-menu__label">{option.label}</span>
                    <span className="k-menu__desc">{option.description}</span>
                  </span>
                ) : (
                  <span className="k-menu__label">{option.label}</span>
                )}
              </div>
            ))}
          </div>
        </Portal>
      )}
    </>
  )
}
