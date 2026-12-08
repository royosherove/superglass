import { samePixel } from '../handles/hover'

/**
 * WHEN THE VIEW HAS COME TO REST AFTER IT MOVED UNDER A POINTER AT REST, THE RIM IS WHAT A PRESS THERE WOULD FIND.
 * The scene works out what the pointer is on when the pointer moves, and a zoom or a
 * turn of the view moves the drawing under a pointer that does not: a handle of a shape comes to stand on a
 * leaving line, or leaves it. So the rim watches the view (`viewNow`) and, in the one frame in which it stands
 * again, has the scene look where the pointer is (`moveToLookAt`, then the stage's own look for a pointer at rest:
 * handles/hover.ts). And what is drawn of a fading connector goes by its arrow's place on the page: it is laid
 * anew some frames after a zoom has come to rest, under the same pointer (`laidAnewUnder`): the scene looks then too.
 *
 * AND WHENEVER A BUTTON RISES OR A PRESS IS CANCELLED OVER THE STAGE, AND WHEN A THING OF THE PAGE THAT STOOD OVER
 * THE STAGE HAS GONE. While a button is held the pointer's moves are the drag's, and a
 * menu, a list or a dialog over the stage takes them from the canvas: when the button rises, or the thing goes,
 * the pointer may rest on a line with no move to say so. Where a rise leaves it at rest on the stage
 * (`restsOnStage`) the rim takes its place from the rise; where the canvas hears the pointer come over it with no
 * button held, from that; and when a key rises the scene looks again where the rim knows the pointer. Where the
 * page says nothing of the pointer as a thing goes, the rim says nothing until the pointer moves (ruled known).
 */

/** What a frame finds of the view against the frame before it: it moves, it has just come to rest, it rests. */
export type ViewNow = 'moves' | 'rested' | 'rests'

/** The view as the frame before left it. */
export interface ViewWatch {
  /** The camera's two matrices: where it stands and looks, and its lens. */
  pose: Float64Array
  /** It moved, and no frame has seen it stand since. */
  moving: boolean
}

export const viewWatch = (): ViewWatch => ({ pose: new Float64Array(32), moving: false })

/**
 * Notes the camera's two matrices in `watch` and says what this frame finds: 'moves' where either differs from
 * the frame before, 'rested' in the FIRST frame in which both stand again (said once: there the scene is asked
 * to look), 'rests' in every frame after.
 */
export function viewNow(watch: ViewWatch, stands: ArrayLike<number>, lens: ArrayLike<number>): ViewNow {
  let differs = false
  for (let i = 0; i < 32; i++) {
    const now = i < 16 ? stands[i] : lens[i - 16]
    if (watch.pose[i] === now) continue
    watch.pose[i] = now
    differs = true
  }
  if (differs) {
    watch.moving = true
    return 'moves'
  }
  if (!watch.moving) return 'rests'
  watch.moving = false
  return 'rested'
}

/** What the rim had under the pointer in the frame before, and whether the pointer has moved since. */
export interface UnderWatch {
  under: string | null
  stirred: boolean
}

/**
 * Notes in `watch` what the rim has under the pointer in this frame, and says whether it is another thing than
 * in the frame before WITH NO MOVE OF THE POINTER between the two: the rim's own lines or plates were laid anew
 * under a pointer at rest. A move of the pointer is the scene's own to hear.
 */
export function laidAnewUnder(watch: UnderWatch, under: string | null): boolean {
  const anew = !watch.stirred && under !== watch.under
  watch.under = under
  watch.stirred = false
  return anew
}

/** Where an event of the page was heard, and with which buttons held. */
interface Heard {
  clientX: number
  clientY: number
  buttons: number
}

/**
 * The event the scene's look is made with where the pointer rests: the pointer's last move, where what the scene
 * heard last is another event on that very pixel with no button held. A wheel and a click are heard in WHOLE
 * pixels, a pointer's move and its press in parts of one: at the edge of a handle's reach the look at the
 * wheel's place found one thing and the press, half a pixel beside it, another. Null where the scene's last
 * event is to stay: it is that move, a button is held (the press's or the drag's own), or it was heard elsewhere.
 */
export function moveToLookAt<Move extends Heard>(last: Heard | null | undefined, moved: Move | null): Move | null {
  if (!last || !moved || last === moved || last.buttons !== 0) return null
  return samePixel(last.clientX, last.clientY, moved.clientX, moved.clientY) ? moved : null
}

/**
 * Whether the pointer, as the page last heard of it, rests on the stage: no button is held, and the stage is the
 * topmost thing of the page at that place (`topmost`: the page's own answer for a point). A button still held is
 * a drag's that goes on; under a menu, a list or a dialog the press is that thing's.
 */
export function restsOnStage<Thing>(heard: Heard | null, stage: Thing, topmost: (x: number, y: number) => Thing | null): boolean {
  return heard !== null && heard.buttons === 0 && topmost(heard.clientX, heard.clientY) === stage
}
