import { useRef } from 'react'
import type { FocusEvent, HTMLAttributes, KeyboardEvent, Ref } from 'react'
import { isTextInput } from '../../commands/registry'
import { cx } from './cx'
import { tabbables } from './focus'
import { useMergedRef } from './refs'
import { ToolbarContext } from './toolbarContext'

export interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  /** Direction of the bar and of its arrow keys. Default 'horizontal'. */
  orientation?: 'horizontal' | 'vertical'
  /** No surface of its own (no background, border, shadow): for a bar docked in the shell, like the tool rail. */
  flat?: boolean
  ref?: Ref<HTMLDivElement>
}

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]'

/**
 * A bar of controls: floating by default (selection toolbar, view and flow bars), or `flat` when docked.
 * It is one Tab stop. Inside, the arrow keys (←/→, or ↑/↓ when vertical) move between the controls, Home / End
 * jump to the ends, and Tab leaves. Coming back with Tab returns to the control that was last used.
 * Give it an `aria-label`.
 */
export function Toolbar({
  orientation = 'horizontal',
  flat = false,
  className,
  children,
  onKeyDown,
  onFocus,
  onPointerDownCapture,
  ref,
  ...rest
}: ToolbarProps) {
  const root = useRef<HTMLDivElement>(null)
  const rootRef = useMergedRef(root, ref)
  /** The control that was last focused or pressed: where keyboard focus lands when it comes back. */
  const remembered = useRef<HTMLElement | null>(null)
  /** True during the hop to the edge that precedes leaving with Tab; that hop is not the user choosing a control. */
  const leaving = useRef(false)

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e)
    const el = root.current
    if (!el || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    // Events also bubble here through React from portals opened inside the bar; those are not the bar's.
    if (!(e.target instanceof Node) || !el.contains(e.target)) return
    const stops = tabbables(el)
    if (e.key === 'Tab') {
      // One Tab stop: step to the edge first, so the browser's own Tab then leaves the bar.
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1]
      if (edge && edge !== document.activeElement) {
        leaving.current = true
        edge.focus({ preventScroll: true })
        leaving.current = false
      }
      return
    }
    const next = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown'
    const previous = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp'
    if (e.shiftKey || (e.key !== next && e.key !== previous && e.key !== 'Home' && e.key !== 'End')) return
    // While typing, the arrows and Home / End belong to the caret.
    if (isTextInput(e.target) || stops.length === 0) return
    const at = document.activeElement instanceof HTMLElement ? stops.indexOf(document.activeElement) : -1
    const to =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? stops.length - 1
          : at < 0
            ? 0
            : (at + (e.key === next ? 1 : -1) + stops.length) % stops.length
    e.preventDefault()
    e.stopPropagation()
    stops[to]?.focus()
  }

  const handleFocus = (e: FocusEvent<HTMLDivElement>) => {
    onFocus?.(e)
    const el = root.current
    if (!el || leaving.current || !el.contains(e.target)) return
    const from = e.relatedTarget
    const entering = !(from instanceof Node && el.contains(from))
    const back = remembered.current
    if (
      entering &&
      e.target.matches(':focus-visible') &&
      back &&
      back !== e.target &&
      el.contains(back) &&
      tabbables(el).includes(back)
    ) {
      back.focus({ preventScroll: true })
      return
    }
    remembered.current = e.target
  }

  return (
    <div
      ref={rootRef}
      role="toolbar"
      aria-orientation={orientation}
      className={cx('k-toolbar', orientation === 'vertical' && 'k-toolbar--vertical', flat && 'k-toolbar--flat', className)}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onPointerDownCapture={(e) => {
        onPointerDownCapture?.(e)
        // Browsers that do not focus a button on click (Safari) would otherwise forget which control was used.
        const item = e.target instanceof Element ? e.target.closest<HTMLElement>(FOCUSABLE) : null
        if (item && root.current?.contains(item)) remembered.current = item
      }}
      {...rest}
    >
      <ToolbarContext value={orientation}>{children}</ToolbarContext>
    </div>
  )
}

export interface ToolbarGroupProps extends HTMLAttributes<HTMLDivElement> {
  ref?: Ref<HTMLDivElement>
}

/** A cluster of related controls inside a `Toolbar`. Neighbouring groups are separated by a hairline. */
export function ToolbarGroup({ className, ...rest }: ToolbarGroupProps) {
  return <div role="group" className={cx('k-toolbar__group', className)} {...rest} />
}
