import { useId } from 'react'
import type { ReactNode, RefObject } from 'react'
import { cx } from './cx'
import { useLayer, useOutsidePointerDown } from './layer'
import type { Align, Side } from './placement'
import { PopoverPanel } from './Popover'

export interface FlyoutProps {
  open: boolean
  /** Called for Esc, a press outside and `close()`: set `open` to false. */
  onClose: () => void
  /** The element the flyout opens beside (a rail button). A press on it does not count as "outside". */
  anchor: RefObject<Element | null>
  /**
   * Other elements that open and close the flyout (a second button with a toggle of its own). A press on one does
   * not count as "outside" either: otherwise the press would close the flyout and the click would open it again.
   */
  openers?: Array<RefObject<Element | null>>
  /** Preferred side of the anchor; flips when there is no room. Default 'right'. */
  side?: Side
  /** Default 'start': the flyout's top edge lines up with the anchor's. */
  align?: Align
  /** Accessible name of the panel. */
  label?: string
  /** Class for the panel: set its width and inner layout here. */
  className?: string
  /** The panel's content, or a function that receives `close()` (which puts focus back the way Esc does). */
  children: ReactNode | ((api: { close: () => void }) => ReactNode)
}

/**
 * A panel that flies out beside an element you own, for a button whose click already means something else
 * (the rail: a click arms the shape, the corner mark or an arrow key opens the family). It is a `Popover` without
 * the trigger wiring: you hold `open`, and you decide what opens it. Opening moves focus inside; Esc closes it
 * and returns focus to where the keyboard was (the anchor, when an arrow key on it opened the flyout); after a
 * mouse open the keyboard goes back to the stage. It stays inside the window.
 */
export function Flyout(props: FlyoutProps) {
  return props.open ? <OpenFlyout {...props} /> : null
}

function OpenFlyout({
  onClose,
  anchor,
  openers = [],
  side = 'right',
  align = 'start',
  label,
  className,
  children,
}: FlyoutProps) {
  const layer = useLayer()
  const id = useId()
  useOutsidePointerDown(true, layer.path, () => onClose(), [anchor, ...openers])
  return (
    <PopoverPanel
      id={id}
      layer={layer}
      anchor={anchor}
      side={side}
      align={align}
      label={label}
      className={cx('k-flyout', className)}
      onClose={onClose}
    >
      {children}
    </PopoverPanel>
  )
}
