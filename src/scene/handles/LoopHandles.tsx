import { laidHomeLoops } from '../../sim/loopsPlay'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { useLoopArch } from '../../ui/settings/loopArchChoices'
import { loopsStandArched } from '../homeLoops/arched'
import { useVisuals } from '../interaction/visuals'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { Grip } from './Grip'
import { HOME_LOOP_ENDS, loopEndHandle, loopEndPlaces, startLoopEndDrag } from './loopDrags'
import { END_REACH, END_SIZE, PRIORITY } from './metrics'

export interface LoopHandlesProps {
  loopId: ID
}

/**
 * Handles on the picked loop: a round handle on each of its two ends, the handle that a selected connector has on
 * its ends. Drag one onto another shape and that end of the loop moves there (loopDrags.ts).
 *
 * In the flat view they stand on the line of the loop, where it leaves the shape that it starts at and where it
 * lands on the shape that it ends at; in the 3D view at the two feet of the trip that stands as its arch
 * (`loopEndPlaces`). A loop of which nothing is drawn has none, and what a solid sheet hides from the camera has
 * no handle and takes no press.
 *
 * While an end is carried away from where it was, the loop as it stood is not drawn: the handle in hand is under
 * the pointer, on the end of the ghost, and the other one is away until the release.
 */
export function LoopHandles({ loopId }: LoopHandlesProps) {
  const doc = useDoc((s) => s.doc)
  const shown = useShapesShown()
  const arched = useUI((s) => loopsStandArched(s.viewMode))
  const trip = useLoopArch()
  const carried = useVisuals((s) => (s.homeLoopDraft?.carried?.loopId === loopId ? s.homeLoopDraft.carried : null))

  const laid = laidHomeLoops(doc, shown).get(loopId)
  const places = laid ? loopEndPlaces(doc, laid, arched ? trip : null) : null
  if (!places) return null

  return (
    <>
      {HOME_LOOP_ENDS.map((end) => {
        if (carried?.at && carried.end !== end) return null
        const at = carried?.at ?? places[end]
        return (
          <Grip
            key={end}
            id={loopEndHandle(end)}
            at={at}
            shape="circle"
            size={END_SIZE}
            reach={END_REACH}
            halo
            priority={PRIORITY.point}
            cursor="grab"
            usable={(view) => !pointUnderFloor(view.camera, at.x, at.y, at.z, doc)}
            onPress={(e) => startLoopEndDrag(e, loopId, end, places[end])}
          />
        )
      })}
    </>
  )
}
