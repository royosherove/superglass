import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { clampInto, draggedTo } from '../kit/headDrag'
import type { Box, Point } from '../kit/headDrag'
import { chipDragBegun } from './chipCorner'
import { STEP } from './Picker'
import { stageFrame } from './windowFrame'

/** The press that ends a drag presses nothing: the click it would make is taken on its way down, and only that one. */
function pressesNothing(view: Window): void {
  const taken = (click: MouseEvent): void => {
    click.preventDefault()
    click.stopPropagation()
  }
  view.addEventListener('click', taken, { capture: true, once: true })
  view.setTimeout(() => view.removeEventListener('click', taken, true), 0)
}

/**
 * THE CHIP TAKEN BY THE POINTER, a mouse and a finger alike: a press anywhere on it but on the two arrows of its
 * picker (they are pressed twice quickly) becomes a drag once the pointer has gone far enough
 * (`chipDragBegun`). The chip then follows inside the frame the window may stand in, and let go it is told
 * once where (`letGo`: its box, counted from the stage's top left corner). The release of a drag presses
 * nothing. Escape in the middle, or a pointer that is lost, puts the chip back where it stood, and Escape there
 * is the drag's alone. A press that never went that far stays the press it was.
 *
 * `held` is where the drag has the chip's top left corner right now; null while nobody drags it.
 */
export function useChipDrag(letGo: (at: Box) => void): { held: Point | null; onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void } {
  const [held, setHeld] = useState<Point | null>(null)
  const abandon = useRef<(() => void) | null>(null)
  useEffect(() => () => abandon.current?.(), [])

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    const chip = event.currentTarget
    const view = chip.ownerDocument.defaultView
    const frame = stageFrame()
    if (!view || !frame || event.button !== 0 || (event.target as Element).closest(`.${STEP}`)) return
    const id = event.pointerId
    const from = { x: event.clientX, y: event.clientY }
    const box = chip.getBoundingClientRect()
    const size = { width: box.width, height: box.height }
    const stood = { x: box.left - frame.corner.x, y: box.top - frame.corner.y }
    /** True once the pointer has gone far enough: from then on this press is a drag, whatever ends it. */
    let begun = false
    /** Where the drag has the chip; null before it began and once Escape put the chip back. */
    let dragged: Point | null = null
    const put = (at: Point | null): void => {
      dragged = at
      setHeld(at)
    }
    const moved = (move: PointerEvent): void => {
      const to = { x: move.clientX, y: move.clientY }
      if (move.pointerId !== id || (begun ? !dragged : !chipDragBegun(from, to))) return
      // The pointer is the chip's from here: nothing of the move reaches the drawing under it.
      if (!begun) chip.setPointerCapture?.(id)
      begun = true
      put(clampInto(draggedTo(stood, from, to), size, frame.box))
    }
    const end = (letGoAt: Point | null): void => {
      view.removeEventListener('pointermove', moved)
      view.removeEventListener('pointerup', up)
      view.removeEventListener('pointercancel', lost)
      view.removeEventListener('keydown', key, true)
      abandon.current = null
      if (!begun) return
      if (chip.hasPointerCapture?.(id)) chip.releasePointerCapture(id)
      put(null)
      if (letGoAt) letGo({ ...letGoAt, ...size })
    }
    const up = (lift: PointerEvent): void => {
      if (lift.pointerId !== id) return
      if (begun) pressesNothing(view)
      end(dragged)
    }
    const lost = (gone: PointerEvent): void => {
      if (gone.pointerId === id) end(null)
    }
    const key = (pressed: KeyboardEvent): void => {
      if (pressed.key !== 'Escape' || !dragged) return
      pressed.preventDefault()
      pressed.stopPropagation()
      put(null)
    }
    abandon.current = () => end(null)
    view.addEventListener('pointermove', moved)
    view.addEventListener('pointerup', up)
    view.addEventListener('pointercancel', lost)
    view.addEventListener('keydown', key, true)
  }

  return { held, onPointerDown }
}
