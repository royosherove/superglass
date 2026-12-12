import { useFrame } from '@react-three/fiber'
import { useState } from 'react'
import { movieDrives } from '../../factory/movie/driving'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { somethingPlays, speedInUse } from '../../sim/pulse'
import { useDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { DEPTH_SLOTS } from '../edges/EdgeMesh'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { HomeLoopSheaf } from './HomeLoopSheaf'
import { createHomeLoopSheaves, loopsToDraw } from './sheaves'
import { createTravelClock } from './travelClock'

/**
 * The loops of the open diagram in the flat view: each an ellipse from its home to its end on the plane of its
 * home's layer, under the shapes (see geometry/homeLoopLayout.ts for where it lies and drawn.ts for its line). A
 * loop is drawn while both its shapes are shown, and takes no room among the others while it is not. The 3D view
 * draws none.
 *
 * However many they are, the loops are drawn by a few meshes (sheaves.ts). They are laid out whenever the document
 * changes; a loop that lies as it lay is not worked out or written again.
 *
 * While the data flow or a run plays, small arrowheads travel round each loop and show which way it runs
 * (travelClock.ts). They are gone in the frame in which it pauses or ends.
 */
export function HomeLoopsView() {
  const flat = useUI((s) => s.viewMode === '2d')
  return flat ? <FlatHomeLoops /> : null
}

/**
 * Whether what travels is held back: the system asks for less motion. A picture or a clip that is being made is
 * not watched and a movie that drives was chosen to be played: they move as always.
 */
const lessMotionHolds = (): boolean => prefersReducedMotion() && !useUI.getState().exporting && !movieDrives()

function FlatHomeLoops() {
  const doc = useDoc((s) => s.doc)
  const shown = useShapesShown()
  const [drawn] = useState(createHomeLoopSheaves)
  const [travel] = useState(createTravelClock)
  // After the data flow and the run were moved on, which may end one in this very frame (-2), and before the loops
  // place what travels on them (0). A negative priority leaves the drawing of the stage to the library.
  useFrame((_, delta) => travel.step(somethingPlays() && !lessMotionHolds(), speedInUse(), delta), -1)
  // The one writer of the arrays: taking the same loops a second time writes nothing.
  drawn.take(loopsToDraw(doc, layoutHomeLoops(doc, { shown }), DEPTH_SLOTS))
  return (
    // Where each drawn loop stands hangs on the group, for whoever asks the scene what it draws.
    <group name="home-loops" userData={{ homeLoopsDrawn: drawn.standing }}>
      {[...drawn.sheaves.values()].map((sheaf) => (
        <HomeLoopSheaf key={sheaf.key} sheaf={sheaf} points={sheaf.points} written={sheaf.written} tinted={sheaf.tinted} travel={travel} />
      ))}
    </group>
  )
}
