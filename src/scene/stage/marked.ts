import type { ID } from '../../model/types'
import { bridge } from '../bridge'
import { freeBeside } from './freeNow'
import { framingIsAutomatic, roomBesideOver } from './Rig'

/**
 * A shape that a dialog marks on the stage is brought into view beside the dialog: the dialog hangs over the
 * stage ("Connect this shape to…", "Select a shape by its name…"), the highlighted row's shape wears the mark,
 * and a mark that is under the dialog or off the stage is on something nobody sees. The move is the camera's
 * least one (`fit` with `least`), into the part of the stage the dialog leaves free (`freeBeside`): a shape
 * that is in view there moves nothing. While the framing is the automatic one the rest of the drawing comes
 * with it, once, and goes back when the dialog has gone. A view a person placed is kept before the first mark
 * moves it and comes back when the dialog goes with nothing chosen; a choice leaves it where the mark brought it.
 */

/**
 * How long a mark must rest on a shape before the camera goes to it, in ms. An arrow key held down walks the
 * list at thirty rows a second and a name being typed moves the mark at every letter: the mark is there at
 * once, and the stage does not swing after it. Under the pause between two presses of a hand that steps row by
 * row, so each row it stops on is shown.
 */
export const MARK_RESTS = 250

/**
 * What the marks of the dialog that hangs over the stage do with a view a person placed: nothing so far;
 * `kept`, the camera keeps it to give it back (`CameraApi.keepView`); `left`, it stays wherever it is taken.
 */
let placedView: 'asItWas' | 'kept' | 'left' = 'asItWas'

/**
 * Keeps the view a person placed before the dialog's first mark moves it. Once for a dialog: where the camera
 * cannot keep it now (a move of the person's still runs, the playback holds the camera) or the person takes
 * the camera meanwhile, no later mark keeps one, which would be a view that a mark left.
 */
function keepPlacedView(): void {
  if (placedView !== 'asItWas' || framingIsAutomatic()) return
  const taken = (): void => {
    placedView = 'left'
  }
  placedView = bridge.camera?.keepView?.(taken) ? 'kept' : 'left'
}

/** Brings a shape into the part of the stage that `hung`, a dialog of the page, leaves free. Nothing where there is no dialog or no stage. */
export function showBeside(id: ID, hung: Element | null): void {
  const into = hung && freeBeside(hung.getBoundingClientRect(), true)
  if (into) bridge.camera?.fit([id], { least: true, into })
}

/**
 * `showBeside` once the mark has rested on the shape (`MARK_RESTS`); the dialog is asked for when it has.
 * @returns what calls it off: the mark has gone on, or the dialog has closed
 */
export function showBesideSoon(id: ID, hung: () => Element | null): () => void {
  const rested = setTimeout(() => {
    keepPlacedView()
    showBeside(id, hung())
  }, MARK_RESTS)
  return () => clearTimeout(rested)
}

/**
 * A shape was chosen in the dialog, which says so before it closes: the view stays where the mark brought it,
 * the person's from here, and is not given back when the dialog has gone.
 */
export function viewStays(): void {
  if (placedView === 'kept') bridge.camera?.forgetKeptView?.()
  placedView = 'left'
}

/**
 * The shape chosen in the dialog comes to rest where its mark would have brought it, beside where the dialog
 * hung: an Enter that follows the name at once has not waited for the mark's move. For a view a person placed;
 * the automatic framing has every shape in view, and what it moved for the dialog it takes back (`besideOver`).
 */
export function restBeside(id: ID, hung: Element | null): void {
  if (!framingIsAutomatic()) showBeside(id, hung)
}

/**
 * The dialog has gone. With nothing chosen, the view a person placed comes back by the camera's own way home,
 * which is no move where no mark moved it; the room the automatic framing made beside the dialog is given back
 * (`roomBesideOver` of the rig).
 */
export function besideOver(): void {
  if (placedView === 'kept') void bridge.camera?.giveViewBack?.()
  placedView = 'asItWas'
  roomBesideOver()
}
