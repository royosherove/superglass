import { useUI } from '../../store/uiStore'
import type { PlacingSpec, Tool } from '../../store/uiStore'

/**
 * Carrying a shape off the rail: a press that begins on a button or a tile and is dragged off it takes the
 * shape along, and the stage drops it where the press ends.
 */

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * True once a press that began inside `box` has been taken out of it. A finger counts as leaving only when
 * it goes out sideways: up and down it may be scrolling the list it is on.
 */
export function hasLeft(box: Box, x: number, y: number, pointerType: string): boolean {
  if (x < box.left || x > box.right) return true
  return pointerType !== 'touch' && (y < box.top || y > box.bottom)
}

/** What a press hands over to be let go of: a pointer-down event. */
export interface CapturedPress {
  pointerId: number
  target: unknown
  currentTarget: unknown
}

/**
 * Lets go of the pointer a finger or a pen captures for what it lands on, so the press can leave: the flyout
 * sees it go, and the stage sees it arrive and end. The capture is held by the very element that was hit,
 * which is as often the picture inside a button or a tile as the button or tile itself.
 */
export function releaseCapture(e: CapturedPress): void {
  if (typeof Element === 'undefined') return
  for (const el of [e.target, e.currentTarget]) {
    if (el instanceof Element && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
  }
}

/** The tool in hand, and what the place tool is armed with. */
export interface Hand {
  tool: Tool
  placing: PlacingSpec | null
}

export function handNow(): Hand {
  const { tool, placing } = useUI.getState()
  return { tool, placing }
}

/**
 * Puts the tool back the way it was before a drag armed it, when that drag came to nothing. Only while the
 * tool still holds what the drag armed: a shape that was dropped, or a tool chosen since, is left alone,
 * and so is a shape that was armed before the drag began.
 */
export function putBack(before: Hand, armed: PlacingSpec | null): void {
  const ui = useUI.getState()
  if (ui.tool !== 'place' || ui.placing !== armed || before.placing === armed) return
  if (before.tool === 'place' && before.placing) ui.startPlacing(before.placing)
  else ui.setTool(before.tool === 'place' ? 'select' : before.tool)
}

/** The start of a press: a pointer-down event on the button or the tile. */
export interface PressStart {
  pointerId: number
  pointerType: string
  currentTarget: { getBoundingClientRect: () => Box }
}

/** Where a press is followed: the window, in the app. */
export type PressSource = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>

export interface FollowOptions {
  /** The press ended while it was followed: the pointer was lifted ('up') or the browser took it away ('cancel'). */
  ended?: (how: 'up' | 'cancel') => void
  source?: PressSource
}

/** Stops following the press that is being followed, if any: one press is followed at a time. */
let stopFollowing: (() => void) | null = null

/**
 * Follows a press until it ends. Once the pointer has been taken off the element the press began on
 * (`hasLeft`), `carry` runs, once: it arms the place tool and answers true, or answers false when this press
 * is not one that carries anything. The shape then goes along with the pointer and the stage drops it where
 * the press ends.
 *
 * When the browser takes the press away instead (a finger's drag that it reads as a scroll of the list ends
 * in `pointercancel`), nothing was dropped: the tool is put back, so the next tap on the stage does not drop
 * a shape nobody meant to be holding.
 *
 * Followed on the window: once the capture is let go the press ends on whatever is under the pointer by
 * then, not on the element it began on, and the flyout a tile is in closes (and the tile is gone) while the
 * press is still on. `ended` hears of that end, so whoever began timing the press can stop. Returns what
 * stops the following.
 */
export function followPress(e: PressStart, carry: () => boolean, { ended, source = window }: FollowOptions = {}): () => void {
  stopFollowing?.()
  const { pointerId, pointerType } = e
  const box = e.currentTarget.getBoundingClientRect()
  /** The tool as it was before this press armed it; null until the press has carried the shape off. */
  let before: Hand | null = null
  let armed: PlacingSpec | null = null

  const stop = () => {
    source.removeEventListener('pointermove', onMove)
    source.removeEventListener('pointerup', onUp)
    source.removeEventListener('pointercancel', onCancel)
    if (stopFollowing === stop) stopFollowing = null
  }
  const onMove = (event: Event) => {
    const move = event as PointerEvent
    if (move.pointerId !== pointerId || before) return
    if (!hasLeft(box, move.clientX, move.clientY, pointerType)) return
    const was = handNow()
    if (!carry()) {
      stop()
      return
    }
    before = was
    armed = useUI.getState().placing
  }
  const onUp = (event: Event) => {
    if ((event as PointerEvent).pointerId !== pointerId) return
    stop()
    ended?.('up')
  }
  const onCancel = (event: Event) => {
    if ((event as PointerEvent).pointerId !== pointerId) return
    stop()
    if (before) putBack(before, armed)
    ended?.('cancel')
  }
  source.addEventListener('pointermove', onMove)
  source.addEventListener('pointerup', onUp)
  source.addEventListener('pointercancel', onCancel)
  stopFollowing = stop
  return stop
}
