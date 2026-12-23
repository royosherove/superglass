import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * A POINTER THAT RESTS WHERE A BUTTON CAME UP. A button of a question may come onto the screen under a pointer
 * that pressed what stood there a moment ago. A hand that presses again without moving was not aimed at the new
 * button, so a press of a pointer is taken only once that pointer has been somewhere else since the button came.
 * A pointer that the page never heard before the button came pressed nothing there, and its press is taken.
 *
 * A FINGER IS SOMEWHERE ELSE ONLY FURTHER AWAY. Two taps of a finger that was not aimed anew fall further apart
 * than two presses of a mouse at rest, so a place that a finger tells is somewhere else from a wider measure.
 * The measure goes by the pointer that tells the place, whichever pointer rested when the button came.
 *
 * A press with no pointer behind it is not held to this: a key on the button, and the press that a screen
 * reader or a switch makes of the button itself.
 */

/** How far from where it was a pointer is somewhere else, in CSS pixels: a hand at rest moves it by less. */
export const ELSEWHERE_PX = 6
/** The same for a finger: a second tap that was not aimed anew falls nearer to the first than this. */
export const ELSEWHERE_BY_FINGER_PX = 24

interface Place {
  x: number
  y: number
}

/** The kind of a pointer as the browser names it, `touch` for a finger: undefined where it names none. */
type Kind = string | undefined

/** Where a pointer was heard, and which kind of pointer told it. */
interface Heard extends Place {
  kind: Kind
}

/** What a browser tells of a press or of a pointer: where it is, and for a press how many presses stand behind it. */
type Told = Pick<MouseEvent, 'clientX' | 'clientY'>

const placeOf = (told: Told): Place => ({ x: told.clientX, y: told.clientY })
const heardOf = (e: PointerEvent): Heard => ({ ...placeOf(e), kind: e.pointerType || undefined })

/** Where a pointer was last heard on this page: null until one is heard. */
let heard: Heard | null = null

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
        heard = heardOf(e)
      }),
    [],
  )
}

/** A pointer since a button came: where it was then, whether it has been somewhere else, and the kind of the pointer heard last. */
interface Since {
  /** Null where no pointer was heard on the page before the button came: none pressed what stood there before it. */
  was: Place | null
  elsewhere: boolean
  kind: Kind
}

function hears(since: Since, { x, y, kind }: Heard): void {
  since.kind = kind
  const measure = kind === 'touch' ? ELSEWHERE_BY_FINGER_PX : ELSEWHERE_PX
  if (since.was !== null && Math.hypot(x - since.was.x, y - since.was.y) >= measure) since.elsewhere = true
}

/**
 * For a button that came onto the screen with `what`: whether a press was aimed at it. A press of a pointer was,
 * once the pointer has been somewhere else than where it was when the button came; a press with no pointer behind
 * it (`detail` 0) always.
 */
export function useAimedAt(what: string): (press: Told & Pick<MouseEvent, 'detail'>) => boolean {
  const pointer = useRef<Since>({ was: null, elsewhere: true, kind: undefined })
  useLayoutEffect(() => {
    const since: Since = { was: heard, elsewhere: heard === null, kind: heard?.kind }
    pointer.current = since
    return onPointer((e) => hears(since, heardOf(e)))
  }, [what])
  return (press) => {
    if (press.detail === 0) return true
    // A press tells its own place too, where the browser told of no pointer before it. Not every browser
    // tells the kind of pointer behind a press: it is of the pointer heard last.
    hears(pointer.current, { ...placeOf(press), kind: pointer.current.kind })
    return pointer.current.elsewhere
  }
}
