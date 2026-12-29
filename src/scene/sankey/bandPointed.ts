import { useSyncExternalStore } from 'react'
import type { ID } from '../../model/types'
import { bandUnderPointer } from '../interaction'
import { isOnStage } from '../interaction/stage'

/**
 * The band of a Sankey that the pointer is over, for the views that fade the others. A band is no line of the
 * stage and has no hover of its own, so this asks the stage which band a click where the pointer is would
 * pick (the same rule as a press: a shape in front keeps the band, Option is the camera's).
 *
 * IT IS ASKED WHEN THE POINTER MOVES, once a frame at the most, and never at a frame: a pointer that rests
 * reads nothing. A move over a panel or a bar, or with a button held, asks nothing. It listens only while a
 * view reads it.
 */
let pointed: ID | null = null
const readers = new Set<() => void>()

/** The frame that will read, while one is asked for, and whether the last move was over the stage with no button held. */
let asked: number | null = null
let over = false

function say(band: ID | null): void {
  if (band === pointed) return
  pointed = band
  for (const reader of readers) reader()
}

function read(): void {
  asked = null
  say(over ? bandUnderPointer() : null)
}

function onMove(event: PointerEvent): void {
  if (event.buttons !== 0) return
  over = isOnStage(event.target)
  asked ??= requestAnimationFrame(read)
}

/** The pointer left the page: nothing is pointed at. */
function onLeave(): void {
  over = false
  say(null)
}

function hear(reader: () => void): () => void {
  if (readers.size === 0) {
    window.addEventListener('pointermove', onMove)
    document.documentElement.addEventListener('pointerleave', onLeave)
  }
  readers.add(reader)
  return () => {
    readers.delete(reader)
    if (readers.size > 0) return
    window.removeEventListener('pointermove', onMove)
    document.documentElement.removeEventListener('pointerleave', onLeave)
    if (asked !== null) cancelAnimationFrame(asked)
    asked = null
    over = false
    pointed = null
  }
}

/** The connector of the band that the pointer is over, or null, for a recording that notes it; null too while no view draws a band. */
export const bandPointedNow = (): ID | null => pointed

/** The connector of the band that the pointer is over, or null. The view is drawn again when it changes. */
export function useBandPointed(): ID | null {
  return useSyncExternalStore(hear, bandPointedNow)
}
