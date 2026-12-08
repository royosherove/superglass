import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import type { FocusEvent, PointerEvent, ReactElement, ReactNode, Ref, RefObject } from 'react'
import { hasOpenPopup } from './focus'
import { Kbd } from './Kbd'
import { Portal } from './Portal'
import type { Side } from './placement'
import { refOf, useMergedRef } from './refs'
import { boxOf, useFloating } from './useFloating'

/** What the tooltip needs from its child: it must pass these props (and `ref`) on to one DOM element. */
interface AnchorProps {
  ref?: Ref<HTMLElement>
  onPointerEnter?: (e: PointerEvent<HTMLElement>) => void
  onPointerLeave?: (e: PointerEvent<HTMLElement>) => void
  onPointerDown?: (e: PointerEvent<HTMLElement>) => void
  onFocus?: (e: FocusEvent<HTMLElement>) => void
  onBlur?: (e: FocusEvent<HTMLElement>) => void
  'aria-describedby'?: string
  'aria-label'?: string
}

export interface TooltipProps {
  /** What the control is or does, in a few words. Nothing is shown when this is empty. */
  content: ReactNode
  /** Registry chord shown as key caps after the text: 'Mod+D'. */
  shortcut?: string
  /** Preferred side; flips when there is no room. Default 'top'. */
  side?: Side
  /** Exactly one element that forwards `ref` and DOM event props (every kit control and any DOM element does). */
  children: ReactElement<AnchorProps>
}

export const HOVER_DELAY = 450
/** Moving from one control to the next within this long shows the next tooltip almost at once. */
const WARM_WINDOW = 500
const WARM_DELAY = 60
let lastHidden = -Infinity

/** A finger that rests this long on a control is asking what it is: the name shows and the release presses nothing. */
const LONG_PRESS = 500
/** A finger that wanders further than this before then is scrolling or dragging, not asking. */
const TOUCH_SLOP = 10
/** How long the name stays after the finger is lifted (the finger was in the way until then). */
const TOUCH_LINGER = 1500
/** How long after the release the click it sends can still arrive (browsers that send one send it at once). */
const CLICK_WINDOW = 700

/** True where a long press belongs to the text under it (selecting, pasting): the tooltip leaves those to the browser. */
function editsText(target: EventTarget): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLTextAreaElement || target.isContentEditable) return true
  return target instanceof HTMLInputElement && !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(target.type)
}

/** What a browser makes up for the mouse once a finger has lifted, in the order it sends them. */
const AFTER_TOUCH = ['mousedown', 'mouseup', 'click'] as const

/**
 * Keeps what the browser sends after a long press has ended away from `el`: the press was a question, not a
 * press of the control. That is the click, and before it the mouse press, which is what would move the cursor
 * (into a field whose letter or unit was held, or out of the field someone was typing in).
 * Not every browser sends them (Android and Windows end a long press without a click), so this gives up at the
 * click, at the next press anywhere and after a moment.
 */
function swallowRelease(el: Element): void {
  let expiry = 0
  const done = () => {
    window.clearTimeout(expiry)
    for (const type of AFTER_TOUCH) window.removeEventListener(type, onMouse, true)
    window.removeEventListener('pointerdown', done, true)
  }
  const onMouse = (e: MouseEvent) => {
    if (e.type === 'click') done()
    if (!(e.target instanceof Node) || !el.contains(e.target)) return
    e.preventDefault()
    e.stopPropagation()
  }
  for (const type of AFTER_TOUCH) window.addEventListener(type, onMouse, true)
  window.addEventListener('pointerdown', done, true)
  expiry = window.setTimeout(done, CLICK_WINDOW)
}

/**
 * Names a control on hover (after a short pause), on keyboard focus (at once) and, on a touch screen, when a
 * finger rests on it (the release then does not press the control).
 * It adds no element around the child and never takes focus.
 */
export function Tooltip({ content, shortcut, side = 'top', children }: TooltipProps) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLElement | null>(null)
  const timer = useRef(0)
  /** Mirrors `open` for event handlers: leaving one control and entering the next happen in the same pointer move, before any re-render. */
  const shown = useRef(false)
  /** True while the tooltip is up because of a long press: it then outlives the release, and the blur that follows it. */
  const byTouch = useRef(false)
  /** Stops watching the finger that is down on the control, if one is (see `watchTouch`). */
  const unwatch = useRef<(() => void) | null>(null)
  const id = useId()
  const props = children.props
  const ref = useMergedRef(anchor, refOf(children))
  const hasContent = content !== null && content !== undefined && content !== false && content !== ''

  const show = (delay: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      // Not while the control's own menu or popover is open: the tooltip would sit on top of it.
      if (hasOpenPopup(anchor.current)) return
      shown.current = true
      setOpen(true)
    }, delay)
  }
  const hide = () => {
    window.clearTimeout(timer.current)
    if (shown.current) lastHidden = performance.now()
    shown.current = false
    byTouch.current = false
    setOpen(false)
  }

  /**
   * Follows a finger that came down on the control until it lifts. Held still for `LONG_PRESS`, it gets the name;
   * lifting it afterwards leaves the name up for a moment and does not press the control.
   *
   * Android and Windows turn the same hold into a context menu request. When the control (or something around
   * it) answers that with a menu of its own, the tooltip stays out of the way; otherwise the request is the long
   * press, and the browser's page menu is kept from opening over the name.
   */
  const watchTouch = (down: PointerEvent<HTMLElement>) => {
    unwatch.current?.()
    // `pressed` is the whole control the finger is on. Usually that is the anchor; around a number field the
    // anchor is its input, and the press may be on the letter or the unit beside it.
    const { pointerId, clientX, clientY, currentTarget: pressed } = down
    let named = false
    let hold = 0
    const stop = () => {
      window.clearTimeout(hold)
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onCancel, true)
      window.removeEventListener('contextmenu', onMenu)
      unwatch.current = null
    }
    const name = () => {
      window.clearTimeout(hold)
      if (named) return
      // The control's own menu or flyout opened on the hold (a family on the tool rail): that is its answer.
      if (hasOpenPopup(anchor.current)) return stop()
      named = true
      window.clearTimeout(timer.current)
      shown.current = true
      byTouch.current = true
      setOpen(true)
    }
    const onMove = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId || named) return
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) > TOUCH_SLOP) stop()
    }
    const onUp = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return
      stop()
      if (!named) return
      swallowRelease(pressed)
      if (shown.current) timer.current = window.setTimeout(hide, TOUCH_LINGER)
    }
    const onCancel = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return
      stop()
      if (named) hide()
    }
    const onMenu = (e: MouseEvent) => {
      if (!(e.target instanceof Node) || !pressed.contains(e.target)) return
      if (e.defaultPrevented) {
        stop()
        if (named) hide()
        return
      }
      e.preventDefault()
      name()
    }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onCancel, true)
    // In the bubble phase on `window`: last of all, so it can tell whether anyone took the request for a menu.
    window.addEventListener('contextmenu', onMenu)
    hold = window.setTimeout(name, LONG_PRESS)
    unwatch.current = stop
  }

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      unwatch.current?.()
    },
    [],
  )

  useEffect(() => {
    if (!open) return
    const close = () => {
      window.clearTimeout(timer.current)
      shown.current = false
      byTouch.current = false
      setOpen(false)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', close, true)
    // A press anywhere: the next tap after a long press, or a click elsewhere while the keyboard's tooltip is up.
    window.addEventListener('pointerdown', close, true)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', close, true)
      window.removeEventListener('pointerdown', close, true)
    }
  }, [open])

  // An icon button is already named by its aria-label ("Fill", or "Fill: #ffd23f"); describing it with the
  // same words would say them twice.
  const repeatsLabel = typeof content === 'string' && !!props['aria-label']?.startsWith(content)
  // oxlint-disable-next-line react/refs -- the ref callback is handed to the child element, not read here
  const child = cloneElement(children, {
    ref,
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      props.onPointerEnter?.(e)
      if (e.pointerType !== 'touch') show(performance.now() - lastHidden < WARM_WINDOW ? WARM_DELAY : HOVER_DELAY)
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      props.onPointerLeave?.(e)
      // A finger "leaves" when it lifts: what a long press showed stays for a moment (see `watchTouch`).
      if (e.pointerType !== 'touch') hide()
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      props.onPointerDown?.(e)
      hide()
      // A text field is named when it takes the keyboard (below); a finger held on it is selecting or pasting.
      if (e.pointerType === 'touch' && e.isPrimary && hasContent && !editsText(e.target)) watchTouch(e)
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      props.onFocus?.(e)
      if (e.target.matches(':focus-visible')) show(0)
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      props.onBlur?.(e)
      // The release of a long press blurs the control (the kit's rule for pointer focus); the name stays.
      if (!byTouch.current) hide()
    },
    'aria-describedby': open && hasContent && !repeatsLabel ? id : props['aria-describedby'],
  })

  return (
    <>
      {child}
      {open && hasContent && <Bubble id={id} anchor={anchor} side={side} content={content} shortcut={shortcut} />}
    </>
  )
}

function Bubble({
  id,
  anchor,
  side,
  content,
  shortcut,
}: {
  id: string
  anchor: RefObject<HTMLElement | null>
  side: Side
  content: ReactNode
  shortcut?: string
}) {
  const { ref, style, side: usedSide } = useFloating(true, () => boxOf(anchor.current), { side, align: 'center', gap: 6 })
  return (
    <Portal>
      <div ref={ref} id={id} role="tooltip" className="k-tooltip" data-side={usedSide} style={style}>
        <span>{content}</span>
        {shortcut && <Kbd chord={shortcut} />}
      </div>
    </Portal>
  )
}
