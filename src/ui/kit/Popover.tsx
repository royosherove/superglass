import { cloneElement, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactElement, ReactNode, Ref, RefObject } from 'react'
import { isImeKey } from './chord'
import { cx } from './cx'
import { dropFocus, focusInto, focusToRestore, restoreFocus, trapTab } from './focus'
import { contain, sealed, useLayer, useOutsidePointerDown } from './layer'
import type { LayerInfo } from './layer'
import { LayerScope } from './LayerScope'
import type { Align, Box, Side } from './placement'
import { Portal } from './Portal'
import { refOf, useMergedRef } from './refs'
import { boxOf, useFloating } from './useFloating'

/** What the popover needs from its trigger: it must pass these props (and `ref`) on to one DOM element. */
interface TriggerProps {
  ref?: Ref<HTMLElement>
  onClick?: (e: MouseEvent<HTMLElement>) => void
  'aria-haspopup'?: 'dialog'
  'aria-expanded'?: boolean
  'aria-controls'?: string
}

export interface PopoverProps {
  /** The element that opens the popover (any kit button), or a function of the open state that returns it. */
  trigger: ReactElement<TriggerProps> | ((state: { open: boolean }) => ReactElement<TriggerProps>)
  /** The panel's content, or a function that receives `close()` (which puts focus back the way Esc does). */
  children: ReactNode | ((api: { close: () => void }) => ReactNode)
  /** Controlled open state. Leave undefined to let the popover manage it. */
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Preferred side of the trigger; flips when there is no room. Default 'bottom'. */
  side?: Side
  /** Default 'start'. */
  align?: Align
  /** Accessible name of the panel. */
  label?: string
  /** Class for the panel. */
  className?: string
}

/**
 * A floating panel anchored to its trigger. Opening moves focus into it; Esc closes it and returns focus to
 * the trigger when the keyboard opened it (after a mouse open the keyboard goes back to the stage); a press
 * anywhere else closes it and leaves focus where that press put it.
 */
export function Popover({
  trigger,
  children,
  open: controlled,
  defaultOpen = false,
  onOpenChange,
  side = 'bottom',
  align = 'start',
  label,
  className,
}: PopoverProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen)
  const open = controlled ?? uncontrolled
  const layer = useLayer()
  const id = useId()
  const anchor = useRef<HTMLElement | null>(null)
  const element = typeof trigger === 'function' ? trigger({ open }) : trigger
  const ref = useMergedRef(anchor, refOf(element))

  const setOpen = (next: boolean) => {
    if (controlled === undefined) setUncontrolled(next)
    onOpenChange?.(next)
  }
  const close = () => setOpen(false)

  useOutsidePointerDown(open, layer.path, () => setOpen(false), [anchor])

  return (
    <>
      {/* oxlint-disable-next-line react/refs -- the ref callback is handed to the trigger element, not read here */}
      {cloneElement(element, {
        ref,
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': open ? id : undefined,
        onClick: (e: MouseEvent<HTMLElement>) => {
          element.props.onClick?.(e)
          if (e.defaultPrevented) return
          if (open) close()
          else setOpen(true)
        },
      })}
      {open && (
        <PopoverPanel
          id={id}
          layer={layer}
          anchor={anchor}
          side={side}
          align={align}
          label={label}
          className={className}
          onClose={close}
        >
          {children}
        </PopoverPanel>
      )}
    </>
  )
}

/** The floating panel itself, shared with `Flyout`. Internal: not exported from the index. */
export function PopoverPanel({
  id,
  layer,
  anchor,
  side,
  align,
  label,
  className,
  onClose,
  children,
}: {
  id: string
  layer: LayerInfo
  /** The element it opens beside, or the box of a point of the window (`PopoverAt`). */
  anchor: RefObject<Element | null> | Box
  side: Side
  align: Align
  label?: string
  className?: string
  /** Set the open state to false. The panel has already put focus where it belongs. */
  onClose: () => void
  children: PopoverProps['children']
}) {
  const { ref: panel, style, side: usedSide } = useFloating<HTMLDivElement>(true, () => ('current' in anchor ? boxOf(anchor.current) : anchor), {
    side,
    align,
    gap: 6,
  })
  // Read during the first render, before focus moves into the panel.
  const [restoreTo] = useState(focusToRestore)
  /** Esc, or `close()` called by the content. */
  const dismiss = () => {
    // Before the panel unmounts, so focus never passes through <body> on its way back to a control.
    if (restoreTo) restoreFocus(restoreTo)
    else dropFocus()
    onClose()
  }

  useLayoutEffect(() => {
    const el = panel.current
    // A child with `autoFocus` may already have taken focus.
    if (el && !el.contains(document.activeElement)) focusInto(el)
  }, [panel])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // An input method is composing a word in one of the panel's fields: there Esc takes a candidate back and Tab
    // walks through them. The panel neither closes on such a key nor moves focus with it.
    if (isImeKey(e.nativeEvent)) return contain(e)
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      dismiss()
    } else if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey && panel.current) {
      e.stopPropagation()
      trapTab(e, panel.current)
    }
    // Other keys go on to the app's hotkeys (⌘Z after picking a colour), but not to React ancestors.
    contain(e)
  }

  return (
    <Portal>
      <div
        ref={panel}
        id={id}
        role="dialog"
        tabIndex={-1}
        className={cx('k-popover', className)}
        aria-label={label}
        data-k-layer={layer.path}
        data-side={usedSide}
        data-over-dialog={layer.modal || undefined}
        style={style}
        {...sealed}
        onKeyDown={onKeyDown}
      >
        <LayerScope layer={layer}>
          {typeof children === 'function' ? children({ close: dismiss }) : children}
        </LayerScope>
      </div>
    </Portal>
  )
}

export interface PopoverAtProps {
  /** Viewport coordinates (`clientX` / `clientY`) to open at; null keeps the popover closed. */
  position: { x: number; y: number } | null
  /** Called when the popover should close (Esc, a press elsewhere, `close()`): set `position` back to null. */
  onClose: () => void
  /** Accessible name of the panel. */
  label?: string
  /** Class for the panel: set its width and inner layout here. */
  className?: string
  /** The panel's content, or a function that receives `close()` (which puts focus back the way Esc does). */
  children: PopoverProps['children']
}

/**
 * A popover that opens at a point, for a panel that a right-click leads to. It is a `Popover` without a trigger,
 * as `ContextMenu` is a menu without one: the caller owns the position. Opening moves focus into it; Esc closes it
 * and puts focus back where the keyboard was (with the stage, when it was nowhere); a press anywhere else closes
 * it and leaves focus where that press put it. It stays inside the window.
 */
export function PopoverAt(props: PopoverAtProps) {
  // Keyed by the point: opening somewhere else is a new panel, not the old one moved.
  return props.position ? (
    <OpenPopoverAt key={`${props.position.x},${props.position.y}`} {...props} position={props.position} />
  ) : null
}

function OpenPopoverAt({
  position,
  onClose,
  label,
  className,
  children,
}: PopoverAtProps & { position: { x: number; y: number } }) {
  const layer = useLayer()
  const id = useId()
  useOutsidePointerDown(true, layer.path, () => onClose())
  return (
    <PopoverPanel
      id={id}
      layer={layer}
      anchor={{ left: position.x, top: position.y, width: 0, height: 0 }}
      side="bottom"
      align="start"
      label={label}
      className={className}
      onClose={onClose}
    >
      {children}
    </PopoverPanel>
  )
}
