import { useCallback, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { invalidate } from '../../scene/bridge'
import { room } from '../../scene/stageRoom/room'
import { barPlacedAnew } from '../chrome/barPlaced'
import { useUI } from '../../store/uiStore'
import { barSide, barStandsFor, barThing, selectionSays } from '../stageRoom/barInRoom'
import { noRoom } from '../stageRoom/noRoomWords'
import { useStagePlace } from '../stageRoom/useStagePlace'
import type { PlaceHeard } from '../stageRoom/useStagePlace'
import type { Side } from './placement'

/**
 * Keeps the floating toolbar attached to the selection: THE BAR STANDS WHERE THE STAGE'S ROOM PUTS IT.
 * It says what it is and how each of its steps is shown
 * (ui/stageRoom/barInRoom.ts), the drawing says what is selected, and the room's one pass a frame gives it a
 * place that is clear of the other bars of the stage, of the selection's own marks and marker, of the shape in
 * hand and of the pointer that pressed it: in the paint of the frame the scene draws, with no React render.
 * This hook chooses no place and reads no other thing's.
 *
 * After every render of the bar its steps are measured anew (new contents mean new widths), and a bar that
 * already stands for the selection is placed again at once, in that render's paint. A bar for a new selection
 * is placed by the pass of the next frame, where the selection's marker has said its place first; until then
 * it is not on the page (`data-placed`), and a bar that stood for the selection before, which has the new one's
 * tools in it already, is out of sight where it stands (`data-waits`). Where the room stands it for the new
 * selection at the very box it had, the pass of the frame in which the selection is made tells it, and it is
 * never out of sight (scene/stageRoom/room.ts).
 *
 * The element must be absolutely positioned at the top-left of the stage overlay. It gets
 * - `data-placed="true" | "false"`: false while the selection is off the stage or on its way to another layer,
 *   and where the stage has no place for the bar, not even folded to one button: then the status line says what
 *   to close, until the bar stands again or is off the page (noRoomWords.ts);
 * - `data-waits="true"` from the render in which another selection is made until a pass has told the bar its
 *   place for it, or that it has none: one drawing at the most, in which its sheet takes it out of sight and out of reach
 *   without taking it off the page, so that its entry is not played again;
 * - `data-folded="true"` where it stands as one button, for want of room for more (ui/stageRoom/FoldedTools.tsx);
 * - `data-side="above" | "below"`;
 * - `data-plain="true"`, then `data-trimmed="true"`, then `data-compact="true"` as well: the steps of barSteps.ts,
 *   as few as give it a place. The stylesheet then drops what the bar can do without, the lightest first;
 * - what the room gave it (`data-room`, `data-room-at`, `data-room-gave`: ui/stageRoom/useStagePlace.ts).
 * Returns the side the bar is on, so its popovers can open away from the selection.
 */
export function useFollowSelection(barRef: RefObject<HTMLElement | null>): Side {
  const [shownSide, setShownSide] = useState<Side>('above')

  const placed = useCallback<PlaceHeard>(
    (place) => {
      const bar = barRef.current
      if (!bar) return
      // The room has told the bar its place for this selection, or that it has none: the wait is over.
      bar.dataset.waits = 'false'
      const stands = place !== null && !place.hidden
      bar.dataset.placed = String(stands)
      noRoom.placed(place)
      if (!stands) return
      const side = barSide(place, room.last()?.input.selection?.box ?? null)
      bar.dataset.side = side
      setShownSide(side)
      // Its place is written with no word to React: what must never lie on the bar looks now, in this pass.
      barPlacedAnew()
    },
    [barRef],
  )

  // Before the bar says what it is: the pass that places it knows what is selected.
  useLayoutEffect(() => room.sceneSays(selectionSays()), [])
  // The bar is off the page when nothing is selected and while the stage is worked on directly (a drag, a name being
  // typed, a diagram on its way, another tool: ui/SelectionToolbar.tsx): its tools are then away for that and not for
  // want of room, so a sentence of no room is taken back and none is said.
  useLayoutEffect(() => noRoom.away, [])
  useStagePlace(barRef, barThing(), placed)
  // No dependency list on purpose: any render may have changed what is in the bar, and so how wide it is. A bar
  // that stands for this selection is placed anew in this render's own paint; a bar for another selection waits
  // for the frame whose pass tells its place (`barStandsFor`), out of sight where the selection before had it.
  // That frame is asked for here, whoever else asks: a bar that waits is not seen, so it never waits on chance.
  useLayoutEffect(() => {
    const forThisSelection = barStandsFor(useUI.getState().selection)
    if (barRef.current) barRef.current.dataset.waits = String(!forThisSelection)
    if (forThisSelection) room.pass()
    else invalidate()
  })

  return shownSide
}
