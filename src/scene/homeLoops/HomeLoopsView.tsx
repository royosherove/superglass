import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { movieDrives } from '../../factory/movie/driving'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { somethingPlays, speedInUse } from '../../sim/pulse'
import { selectionColor } from '../../model/colors'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ID } from '../../model/types'
import { getDoc, useDoc } from '../../store/docStore'
import { drawsHomeLoops } from '../../store/drawsHomeLoops'
import { useShapesShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { PICK_MARGIN, PICK_PX } from '../edges/EdgeHit'
import { DEPTH_SLOTS } from '../edges/EdgeMesh'
import { pixelScale } from '../handles/pointer'
import { interaction } from '../interaction'
import { planePoint } from '../interaction/pointer'
import { homeLoopReacts } from '../interaction/reach'
import { prefersReducedMotion } from '../stage/sheets/pulse'
import { HOME_LOOP_LOOK } from './drawn'
import { homeLoopAt } from './homeLoopAt'
import type { PlaceOnPlane } from './homeLoopAt'
import { HomeLoopSheaf } from './HomeLoopSheaf'
import { createHomeLoopSheaves, loopsToDraw } from './sheaves'
import { createTravelClock } from './travelClock'

/**
 * The loops of the open diagram in the flat view: each an ellipse from its home to its end on the plane of its
 * home's layer, under the shapes (see geometry/homeLoopLayout.ts for where it lies and drawn.ts for its line). A
 * loop is drawn while both its shapes are shown, and takes no room among the others while it is not. The 3D view
 * draws none.
 *
 * A loop is no object of the scene and takes no pointer: the stage asks which drawn loop lies under a press
 * (homeLoopAt.ts), and a click on its line picks it. The picked loop is drawn in the colour of the selection,
 * its arrowheads and what travels on it too; in a picture and in front of a room it is drawn as every loop.
 *
 * However many they are, the loops are drawn by a few meshes (sheaves.ts). They are laid out whenever the document
 * changes; a loop that lies as it lay is not worked out or written again.
 *
 * While the data flow or a run plays, small arrowheads travel round each loop and show which way it runs
 * (travelClock.ts). They are gone in the frame in which it pauses or ends.
 */
export function HomeLoopsView() {
  const flat = useUI((s) => drawsHomeLoops(s.viewMode))
  return flat ? <FlatHomeLoops /> : null
}

/**
 * Whether what travels is held back: the system asks for less motion. A picture or a clip that is being made is
 * not watched and a movie that drives was chosen to be played: they move as always.
 */
const lessMotionHolds = (): boolean => prefersReducedMotion() && !useUI.getState().exporting && !movieDrives()

/**
 * Where a pointer position (client pixels) meets the plane of a height, with the reach of a loop's line there: a
 * connector's, as many pixels either side of the line and, far in, never less than a little beyond its own edge.
 */
function onPlane(clientX: number, clientY: number, height: number): PlaceOnPlane | null {
  const point = planePoint(clientX, clientY, height)
  return point && { x: point.x, z: point.z, reach: Math.max(HOME_LOOP_LOOK.width / 2 + PICK_MARGIN, PICK_PX * pixelScale(point)) }
}

/** Whether the loop of this id is there for the pointer now. */
function reactsNow(id: ID): boolean {
  const doc = getDoc()
  const asked = homeLoopsOf(doc).find((one) => one.id === id)
  return asked !== undefined && homeLoopReacts(doc, asked)
}

function FlatHomeLoops() {
  const doc = useDoc((s) => s.doc)
  const shown = useShapesShown()
  const [drawn] = useState(createHomeLoopSheaves)
  const [travel] = useState(createTravelClock)
  // After the data flow and the run were moved on, which may end one in this very frame (-2), and before the loops
  // place what travels on them (0). A negative priority leaves the drawing of the stage to the library.
  useFrame((_, delta) => travel.step(somethingPlays() && !lessMotionHolds(), speedInUse(), delta), -1)
  // The stage asks here which drawn loop lies under a press that nothing claimed; the 3D view, which draws none, takes the answer back.
  useEffect(() => {
    interaction.setHomeLoopProbe((clientX, clientY) => homeLoopAt(drawn, (height) => onPlane(clientX, clientY, height), reactsNow))
    return () => interaction.setHomeLoopProbe(null)
  }, [drawn])
  const picked = useUI((s) => s.pickedHomeLoopId)
  // While presenting the stage is for an audience, as a capture is: the marks of the editor are not drawn.
  const plain = useUI((s) => s.presenting || s.exporting)
  // Kept while the document and what is shown stand: a pick lays out nothing anew.
  const toDraw = useMemo(() => loopsToDraw(doc, layoutHomeLoops(doc, { shown }), DEPTH_SLOTS), [doc, shown])
  // The one writer of the arrays: taking the same loops and the same mark a second time writes nothing.
  drawn.take(toDraw, picked === null || plain ? null : { id: picked, color: selectionColor(doc.settings.background) })
  return (
    // Where each drawn loop stands hangs on the group, for whoever asks the scene what it draws.
    <group name="home-loops" userData={{ homeLoopsDrawn: drawn.standing }}>
      {[...drawn.sheaves.values()].map((sheaf) => (
        <HomeLoopSheaf key={sheaf.key} sheaf={sheaf} points={sheaf.points} written={sheaf.written} tinted={sheaf.tinted} travel={travel} />
      ))}
    </group>
  )
}
