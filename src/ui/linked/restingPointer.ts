import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * A POINTER THAT RESTS WHERE A BUTTON CAME UP. A button of a question may come onto the screen under a pointer
 * that pressed what stood there a moment ago. A hand that presses again without moving was not aimed at the new
 * button, so a press of a pointer is taken only once that pointer has been somewhere else since the button came.
 * A pointer that the page never heard before the button came pressed nothing there, and its press is taken.
 *
 * A press with no pointer behind it is not held to this: a key on the button, and the press that a screen
 * reader or a switch makes of the button itself.
 */

/** How far from where it was a pointer is somewhere else, in CSS pixels: a hand at rest moves it by less. */
export const ELSEWHERE_PX = 6

interface Place {
  x: number
  y: number
}

/** What a browser tells of a press or of a pointer: where it is, and for a press how many presses stand behind it. */
type Told = Pick<MouseEvent, 'clientX' | 'clientY'>

const placeOf = (told: Told): Place => ({ x: told.clientX, y: told.clientY })

/** Where a pointer was last heard on this page: null until one is heard. */
let heard: Place | null = null

function onPointer(hear: (e: PointerEvent) => void): () => void {
  window.addEventListener('pointermove', hear, true)
  window.addEventListener('pointerdown', hear, true)
  return () => {
    window.removeEventListener('pointermove', hear, true)
    window.removeEventListener('pointerdown', hear, true)
  }
}

/** Hears where the pointer is for as long as the caller stands on the page, so a button that comes later knows where the pointer was before it came. */
export function useHearsPointer(): void {
  useEffect(
    () =>
      onPointer((e) => {
        heard = placeOf(e)
      }),
    [],
  )
}

/** A pointer since a button came: where it was then, and whether it has been somewhere else. */
interface Since {
  /** Null where no pointer was heard on the page before the button came: none pressed what stood there before it. */
  was: Place | null
  elsewhere: boolean
}

function hears(since: Since, at: Place): void {
  if (since.was !== null && Math.hypot(at.x - since.was.x, at.y - since.was.y) >= ELSEWHERE_PX) since.elsewhere = true
}

/**
 * For a button that came onto the screen with `what`: whether a press was aimed at it. A press of a pointer was,
 * once the pointer has been somewhere else than where it was when the button came; a press with no pointer behind
 * it (`detail` 0) always.
 */
export function useAimedAt(what: string): (press: Told & Pick<MouseEvent, 'detail'>) => boolean {
  const pointer = useRef<Since>({ was: null, elsewhere: true })
  useLayoutEffect(() => {
    const since: Since = { was: heard, elsewhere: heard === null }
    pointer.current = since
    return onPointer((e) => hears(since, placeOf(e)))
  }, [what])
  return (press) => {
    if (press.detail === 0) return true
    // A press tells its own place too, where the browser told of no pointer before it.
    hears(pointer.current, placeOf(press))
    return pointer.current.elsewhere
  }
}
