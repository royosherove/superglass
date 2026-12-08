import { X } from 'lucide-react'
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { HTMLAttributes, KeyboardEvent as ReactKeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent, ReactNode, Ref } from 'react'
import { IconButton } from './Button'
import { cx } from './cx'
import { control } from './focus'
import { clampInto, dragBegun, draggedTo, settled, stepOf } from './headDrag'
import type { Box, Point } from './headDrag'
import { keyboardEntry } from './keyboardEntry'

/** Where a window that moves may stand, in the page's pixels, as its user reads it from the page. */
export interface WindowFrame {
  /** The corner the window's place (`at`) is counted from: a stage's top left. */
  corner: Point
  /** The box the window stays inside, counted from that corner. */
  box: Box
}

interface WindowBase extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** The window's name, at the left of its head; its name for a screen reader too. */
  title: string
  /** What the head holds beside the name: what a person reads first of the window. */
  head?: ReactNode
  /** What the x does, in words: "Hide the phases’ window". It is the x's name and its tooltip. */
  closeLabel: string
  /** The x's press, handed on as it came: the window's user may ask whether a key or a pointer made it. */
  onClose: (press: MouseEvent<HTMLButtonElement>) => void
  /** The most the body is tall, in px: past it the body scrolls and the head stays in sight. With none the body is as tall as what it holds. */
  bodyMost?: number
  ref?: Ref<HTMLDivElement>
}

/** A window that stays where its user's sheet lays it. */
interface Still {
  moveTitle?: undefined
  at?: undefined
  onPlace?: undefined
  within?: undefined
}

/** A window a person moves by its head. */
interface Moved {
  /** What moving it is called, in words: "Move the phases’ window". The grip's name, and the start of the head's tooltip. */
  moveTitle: string
  /** Where a person put it: its top left corner from the frame's corner, in px. Null: at its first place, where the sheet lays it. */
  at: Point | null
  /** Told ONCE as a move ends (the drop, the grip giving the keyboard back, a double press on the head): the new place, null for the first place. The user keeps it and hands it back as `at`. */
  onPlace: (at: Point | null) => void
  /** Asked whenever the window is placed: where it may stand now. Null where there is nothing to measure: the window then stands at its first place. */
  within: () => WindowFrame | null
}

export type FloatWindowProps = WindowBase & (Still | Moved)

/** After the grip's name in the head's tooltip: how a pointer or a finger moves the window, and where the keys move it from. */
export const MOVED_BY_ITS_HEAD = 'drag it by its head, or move it with the arrow keys from the grip at its top; press the head twice to put it back in its place'

/** Said beside the window while its grip has the keyboard: every key of a move, none of them a function key. */
export const MOVED_BY_KEYS = 'Arrow keys move this window, Shift moves it further. Enter puts it back. Esc when done.'

/** What a press on the head never takes for a move: the x and every control the head holds. The grip is the head's own. */
const CONTROLS = 'button:not(.k-window__grip), a[href], input, select, textarea, [role="radio"], [role="button"], [role="combobox"]'

function onAControl(target: EventTarget, head: HTMLElement): boolean {
  const found = target instanceof Element ? target.closest(CONTROLS) : null
  return found !== null && head.contains(found)
}

const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })

/** The room a line of words takes under a window, in px: where it has none the keys are said above the window. */
const KEYS_LINE = 40

/**
 * A MOVE UNDER WAY AND THE WINDOW'S PLACE ON THE PAGE. The window never leaves the seat its user's sheet gives it:
 * moved, it is drawn from there by a transform, so nothing of its user's layout changes when it moves, and where
 * its first place is can be read at any moment. The place asked (`at`, or the move's own while one is under way)
 * is brought inside the frame as it is drawn; what is kept is never rewritten by that.
 */
function useHeadMove({ at, onPlace, within, bodyMost }: Pick<FloatWindowProps, 'at' | 'onPlace' | 'within' | 'bodyMost'>) {
  const own = useRef<HTMLDivElement>(null)
  /** Where a move has the window, until the move ends: its user is not told before. */
  const [live, setLive] = useState<{ at: Point; by: 'pointer' | 'keys' } | null>(null)
  /** As last drawn: where the first place is, and how far from it the window is drawn. */
  const drawn = useRef<{ home: Point; by: Point } | null>(null)
  /** Ends the pointer's move that is under way, without telling. */
  const abandon = useRef<(() => void) | null>(null)
  const asked = live?.at ?? at ?? null
  const askedX = asked?.x
  const askedY = asked?.y

  /** Draws the window where it is asked to. False where its user has no frame to hand yet (a stage that is not ready): asked again then. */
  const place = useCallback((): boolean => {
    const element = own.current
    const [head, body] = element ? ([...element.children] as HTMLElement[]) : []
    if (!element || !head || !body) return true
    const frame = within?.() ?? null
    // The body scrolls past the most it is handed, and past what the frame leaves under the head: the head and the x never leave the frame.
    const most = Math.min(bodyMost ?? Infinity, frame ? Math.max(frame.box.height - head.offsetHeight, 0) : Infinity)
    body.style.maxHeight = Number.isFinite(most) ? `${most}px` : ''
    element.style.transform = ''
    drawn.current = null
    if (!frame) return within === undefined
    const box = element.getBoundingClientRect()
    const home = { x: box.left - frame.corner.x, y: box.top - frame.corner.y }
    const stands = askedX === undefined || askedY === undefined ? home : clampInto({ x: askedX, y: askedY }, box, frame.box)
    drawn.current = { home, by: { x: stands.x - home.x, y: stands.y - home.y } }
    if (stands !== home) element.style.transform = `translate(${stands.x - home.x}px, ${stands.y - home.y}px)`
    element.dataset.keysSide = stands.y + box.height + KEYS_LINE > frame.box.y + frame.box.height ? 'above' : 'below'
    return true
  }, [within, bodyMost, askedX, askedY])

  useLayoutEffect(() => {
    const element = own.current
    const view = element?.ownerDocument.defaultView
    if (!element || !view) return
    // A window may be drawn before the page it stands on can be measured: it is placed in the first frame that can.
    let later = 0
    const placeWhenItCan = (): void => {
      if (!place()) later = view.requestAnimationFrame(placeWhenItCan)
    }
    placeWhenItCan()
    // The frame changes with the page (a bar comes, the browser's window is made narrower) and the window with what it holds.
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    sized?.observe(element)
    if (element.parentElement) sized?.observe(element.parentElement)
    view.addEventListener('resize', place)
    return () => {
      view.cancelAnimationFrame(later)
      sized?.disconnect()
      view.removeEventListener('resize', place)
    }
  }, [place])

  useEffect(() => () => abandon.current?.(), [])

  /** Where the window is drawn now, counted from the frame's corner, read anew from the page: the place a move starts from. */
  const standsNow = (): Point | null => {
    place()
    return drawn.current ? plus(drawn.current.home, drawn.current.by) : null
  }

  const fits = (to: Point): Point => {
    const frame = within?.()
    return frame && own.current ? clampInto(to, own.current.getBoundingClientRect(), frame.box) : to
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    const head = event.currentTarget
    const view = head.ownerDocument.defaultView
    const stood = standsNow()
    if (!onPlace || !view || !stood || event.button !== 0 || onAControl(event.target, head)) return
    const id = event.pointerId
    const from = { x: event.clientX, y: event.clientY }
    const home = drawn.current?.home ?? null
    /** Where the drag has the window; null until the pointer has gone far enough to begin one. */
    let dragged: Point | null = null
    const moved = (move: PointerEvent): void => {
      const to = { x: move.clientX, y: move.clientY }
      if (move.pointerId !== id || (!dragged && !dragBegun(from, to))) return
      // The pointer is the window's from here: nothing of the move reaches the drawing under it.
      if (!dragged) head.setPointerCapture?.(id)
      dragged = fits(draggedTo(stood, from, to))
      setLive({ at: dragged, by: 'pointer' })
    }
    const end = (tell: boolean): void => {
      view.removeEventListener('pointermove', moved)
      view.removeEventListener('pointerup', up)
      view.removeEventListener('pointercancel', cancelled)
      view.removeEventListener('keydown', key, true)
      abandon.current = null
      if (!dragged) return
      if (head.hasPointerCapture?.(id)) head.releasePointerCapture(id)
      setLive(null)
      if (tell) onPlace(settled(dragged, home))
    }
    const up = (lift: PointerEvent): void => {
      if (lift.pointerId === id) end(true)
    }
    const cancelled = (lost: PointerEvent): void => {
      if (lost.pointerId === id) end(false)
    }
    // Escape in the middle of a drag puts the window back where it stood, and is the drag's alone: caught on its way down, a selection stays.
    const key = (pressed: KeyboardEvent): void => {
      if (pressed.key !== 'Escape' || !dragged) return
      pressed.preventDefault()
      pressed.stopPropagation()
      end(false)
    }
    abandon.current = () => end(false)
    view.addEventListener('pointermove', moved)
    view.addEventListener('pointerup', up)
    view.addEventListener('pointercancel', cancelled)
    view.addEventListener('keydown', key, true)
  }

  /** A press on the head leaves the keyboard where it was: the head is taken, nothing is focused. */
  const onMouseDown = (event: MouseEvent<HTMLElement>): void => {
    if (!onAControl(event.target, event.currentTarget)) event.preventDefault()
  }

  const onDoubleClick = (event: MouseEvent<HTMLElement>): void => {
    if (onPlace && !onAControl(event.target, event.currentTarget)) onPlace(null)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    const stood = live?.at ?? standsNow()
    if (!onPlace || !stood || event.altKey || event.ctrlKey || event.metaKey) return
    const step = stepOf(event.key, event.shiftKey)
    const home = event.key === 'Enter' || event.key === 'Home'
    if (!step && !home) return
    event.preventDefault()
    event.stopPropagation()
    if (step) setLive({ at: fits(plus(stood, step)), by: 'keys' })
    else {
      setLive(null)
      onPlace(null)
    }
  }

  /** The grip gives the keyboard back (Tab, Escape, a press elsewhere): the place the arrows left is told, once. */
  const onBlur = (): void => {
    if (!onPlace || live?.by !== 'keys') return
    setLive(null)
    onPlace(settled(live.at, drawn.current?.home ?? null))
  }

  return { own, moving: live !== null, head: { onPointerDown, onMouseDown, onDoubleClick }, grip: { onKeyDown, onBlur } }
}

/**
 * A window that floats over the stage: a head with its name, what the head holds and the x at its right, where
 * every x of the app is; under it the body. Not a dialog: it takes no keyboard by itself, traps none, and Escape
 * does not close it (Escape gives the keyboard back to the stage, as on every bar). Only the x calls `onClose`:
 * the window's user says what stays and how the window comes back. The keyboard that comes to the stage's bars
 * lands in the body (`keyboardEntry`): the x is reached from there, never met first.
 *
 * HANDED `onPlace`, IT IS MOVED BY ITS HEAD (the sums are ./headDrag.ts's): a pointer or a finger takes the head,
 * or anything the head holds that is no control, and after 4 px the window follows; it stays inside the frame its
 * user hands (`within`), and its user is told the place once, at the drop. Escape in the middle puts it back. A
 * double press on the head, or a drop within 12 px of the first place, is the first place again. BY KEYS: the grip
 * at the top of the head is a control (Tab reaches it; its user may put the keyboard on it): the arrows move the
 * window 16 px, with Shift 64, Enter puts it back in its place, and its user is told once, as the grip gives the
 * keyboard back; while the grip has the keyboard the keys are said in words beside the window. The window carries
 * `data-moved` while it stands where a person put it.
 */
export function FloatWindow({ title, head, closeLabel, onClose, bodyMost, moveTitle, at, onPlace, within, className, children, ref, ...rest }: FloatWindowProps) {
  const { own, moving, head: taken, grip } = useHeadMove({ at, onPlace, within, bodyMost })
  useImperativeHandle(ref, () => own.current as HTMLDivElement, [own])
  const [keysOnGrip, setKeysOnGrip] = useState(false)
  const keysSaid = useId()
  const moves = onPlace !== undefined
  // On the head whole, where a hand rests, and on the grip: the x says its own (its empty `title` keeps the head's off it), and so does what the head holds wherever it has one.
  const howItMoves = moves ? `${moveTitle}: ${MOVED_BY_ITS_HEAD}` : undefined
  return (
    <div ref={own} role="group" aria-label={title} className={cx('k-window', className)} data-moved={at ? '' : undefined} data-moving={moving ? '' : undefined} {...rest}>
      <header className="k-window__head" title={howItMoves} data-moves={moves ? '' : undefined} {...(moves ? taken : undefined)}>
        <span className="k-window__title">{title}</span>
        {moves && (
          <button
            type="button"
            className="k-window__grip"
            aria-label={moveTitle}
            title={howItMoves}
            aria-describedby={keysOnGrip ? keysSaid : undefined}
            {...control}
            onKeyDown={grip.onKeyDown}
            onFocus={() => setKeysOnGrip(true)}
            onBlur={() => {
              setKeysOnGrip(false)
              grip.onBlur()
            }}
          />
        )}
        {head !== undefined && <div className="k-window__held">{head}</div>}
        <IconButton icon={<X />} label={closeLabel} size="sm" tooltipSide="bottom" title={moves ? '' : undefined} onClick={onClose} />
      </header>
      <div className="k-window__body" {...keyboardEntry}>
        {children}
      </div>
      {keysOnGrip && (
        <p id={keysSaid} className="k-window__keys" role="status">
          {MOVED_BY_KEYS}
        </p>
      )}
    </div>
  )
}
