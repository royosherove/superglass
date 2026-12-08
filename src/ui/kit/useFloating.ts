import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'
import { place } from './placement'
import type { Box, PlaceOptions, Side } from './placement'

export interface FloatingResult<T extends HTMLElement> {
  /** Attach to the floating element (which must be `position: fixed`). */
  ref: RefObject<T | null>
  /**
   * Spread into the floating element's style. Transparent until the first measurement, so it never flashes at
   * 0,0 (transparent rather than `visibility: hidden`, which would make it impossible to focus).
   */
  style: CSSProperties
  /** The side actually used, for `data-side` (transform origin of the open animation). */
  side: Side
  /** Re-measure now (the hook already does so on resize, scroll and when the element changes size). */
  update: () => void
}

/**
 * Positions a `position: fixed` element next to an anchor while `open`, flipping and shifting to stay in the
 * viewport. `anchor()` is called at layout time and returns the anchor's viewport box (an element's
 * `getBoundingClientRect()`, or a zero-size box for a point), or null when there is nothing to anchor to.
 */
export function useFloating<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  anchor: () => Box | null,
  options: PlaceOptions = {},
): FloatingResult<T> {
  const ref = useRef<T | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; side: Side } | null>(null)
  const latest = useRef({ anchor, options })
  useLayoutEffect(() => {
    latest.current = { anchor, options }
  })

  const update = useCallback(() => {
    const el = ref.current
    const box = latest.current.anchor()
    if (!el || !box) return
    // offsetWidth/Height ignore the scale of the open animation, unlike getBoundingClientRect().
    const next = place(
      box,
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      latest.current.options,
    )
    setPos((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.side === next.side ? prev : next,
    )
  }, [])

  // Re-place after every render while open: the anchor (a point, a moving trigger) or the content may have
  // changed. `update` only sets state when the result differs, so this settles after one extra pass.
  // (A position left over from the previous time it was open is harmless: it is replaced before the first paint.)
  useLayoutEffect(() => {
    if (open) update()
  })

  useEffect(() => {
    if (!open) return
    const el = ref.current
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    if (el) observer?.observe(el)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, update])

  return {
    ref,
    style: pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, opacity: 0 },
    side: pos?.side ?? options.side ?? 'bottom',
    update,
  }
}

/** The viewport box of an element, in the shape `useFloating` wants. */
export function boxOf(el: Element | null | undefined): Box | null {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}
