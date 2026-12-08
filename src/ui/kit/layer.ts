import { createContext, useContext, useEffect, useId, useMemo, useRef } from 'react'
import type {
  FocusEventHandler,
  KeyboardEventHandler,
  MouseEventHandler,
  PointerEventHandler,
  RefObject,
  SyntheticEvent,
  WheelEventHandler,
} from 'react'

/**
 * Floating layers (menu, popover, listbox, dialog) render in portals on <body>, so DOM containment cannot tell
 * whether a click landed "inside" a popover that has, say, a Select list open. Every layer therefore marks its
 * root element with `data-k-layer="<path>"`, where the path extends the path of the layer it was opened from.
 * A target is inside a layer when its nearest marked ancestor has that path or one that starts with it.
 */
export interface LayerInfo {
  /** '' for docked chrome; '/a' for a top-level layer; '/a/b' for a layer opened from inside '/a'. */
  path: string
  /** True at or below a modal dialog: nested layers must stack above the scrim. */
  modal: boolean
}

export const LayerContext = createContext<LayerInfo>({ path: '', modal: false })

/** Creates the layer record for a floating element. Put it on the element (`data-k-layer`) and provide it to children. */
export function useLayer(modal = false): LayerInfo {
  const parent = useContext(LayerContext)
  const id = useId()
  return useMemo(
    () => ({ path: `${parent.path}/${id}`, modal: modal || parent.modal }),
    [parent.path, parent.modal, id, modal],
  )
}

/** True inside any floating layer (controls use it to decide whether Esc should bubble to the layer). */
export function useInLayer(): boolean {
  return useContext(LayerContext).path !== ''
}

/** True when `target` is inside the layer with this path or inside a layer opened from it. */
export function inLayer(target: EventTarget | null, path: string): boolean {
  if (!(target instanceof Element)) return false
  const host = target.closest('[data-k-layer]')
  if (!host) return false
  const p = host.getAttribute('data-k-layer') ?? ''
  return p === path || p.startsWith(`${path}/`)
}

/**
 * Calls `onOutside` for a pointer press that lands outside the layer (and outside the `ignore` elements,
 * typically the trigger). Listens in the capture phase on `window`, so nothing can swallow the press first.
 */
export function useOutsidePointerDown(
  active: boolean,
  path: string,
  onOutside: (e: PointerEvent) => void,
  ignore: Array<RefObject<Element | null>> = [],
): void {
  const latest = useRef({ onOutside, ignore })
  useEffect(() => {
    latest.current = { onOutside, ignore }
  })
  useEffect(() => {
    if (!active) return
    const onDown = (e: PointerEvent) => {
      if (inLayer(e.target, path)) return
      const target = e.target
      if (target instanceof Node && latest.current.ignore.some((r) => r.current?.contains(target))) return
      latest.current.onOutside(e)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [active, path])
}

/**
 * Ends an event's journey through the React tree here, without touching the native event.
 *
 * React bubbles events along the component tree, so an event inside a portaled layer also reaches the React
 * ancestors of whatever opened it: a press in a colour palette would reach the `onPointerDown` of the list row
 * its chip sits in. A layer is a separate surface, so its events stop at its edge. The native event carries on
 * to `document` and `window` untouched (the hotkeys, other modules' global listeners), which `stopPropagation()`
 * would prevent.
 *
 * This relies on React's dispatcher asking `event.isPropagationStopped()` before each ancestor, which it has
 * done since React 17; if that ever changes, layers go back to plain React bubbling and nothing else breaks.
 */
export function contain(e: SyntheticEvent): void {
  e.isPropagationStopped = () => true
}

/**
 * Event props for the root element of a layer: every event that could reach the React ancestors of whatever
 * opened the layer is `contain`ed. Spread it first, then give the layer's own handlers for individual events,
 * each ending with `contain(e)`:  `<div {...sealed} onKeyDown={(e) => { …; contain(e) }} />`.
 */
export const sealed: {
  onClick: MouseEventHandler<HTMLDivElement>
  onDoubleClick: MouseEventHandler<HTMLDivElement>
  onContextMenu: MouseEventHandler<HTMLDivElement>
  onPointerDown: PointerEventHandler<HTMLDivElement>
  onPointerUp: PointerEventHandler<HTMLDivElement>
  onMouseDown: MouseEventHandler<HTMLDivElement>
  onMouseUp: MouseEventHandler<HTMLDivElement>
  onKeyDown: KeyboardEventHandler<HTMLDivElement>
  onKeyUp: KeyboardEventHandler<HTMLDivElement>
  onFocus: FocusEventHandler<HTMLDivElement>
  onBlur: FocusEventHandler<HTMLDivElement>
  onWheel: WheelEventHandler<HTMLDivElement>
} = {
  onClick: contain,
  onDoubleClick: contain,
  onContextMenu: contain,
  onPointerDown: contain,
  onPointerUp: contain,
  onMouseDown: contain,
  onMouseUp: contain,
  onKeyDown: contain,
  onKeyUp: contain,
  onFocus: contain,
  onBlur: contain,
  onWheel: contain,
}
