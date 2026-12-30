import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { laidHomeLoops, lessMotionHolds } from '../../sim/loopsPlay'
import { somethingPlays, speedInUse } from '../../sim/pulse'
import { loopsShown, shownOnStage } from '../../sim/shownAlone'
import { backgroundOf } from '../../model/backgroundOf'
import { hoverColor, selectionColor } from '../../model/colors'
import { homeLoopsOf } from '../../model/homeLoop'
import type { Color, ID } from '../../model/types'
import { getDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { loopDrawnLit, loopDrawnPicked } from '../../store/canvasToolsHidden'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { useLoopArch } from '../../ui/settings/loopArchChoices'
import { PICK_MARGIN, PICK_PX } from '../edges/EdgeHit'
import { DEPTH_SLOTS } from '../edges/EdgeMesh'
import { plateFor } from '../edges/screen'
import { pixelScale } from '../handles/pointer'
import { interaction } from '../interaction'
import { rayAt } from '../interaction/pointer'
import { useVisuals } from '../interaction/visuals'
import { homeLoopReacts } from '../interaction/reach'
import { stageView } from '../stage/viewState'
import { loopsStandArched } from './arched'
import { HOME_LOOP_LOOK } from './drawn'
import { homeLoopAt } from './homeLoopAt'
import type { LineOfSight } from './homeLoopAt'
import { HomeLoopLabels } from './HomeLoopLabels'
import type { HomeLoopTextsStanding } from './HomeLoopLabels'
import { HomeLoopSheaf } from './HomeLoopSheaf'
import { createHomeLoopSheaves, loopsToDraw } from './sheaves'
import { homeLoopTextAt } from './textAt'
import { createTravelClock } from './travelClock'

/**
 * The loops of the open diagram, in both views. In the flat view each is an ellipse from its home to its end on
 * the plane of its home's layer, under the shapes (see geometry/homeLoopLayout.ts for where it lies and drawn.ts
 * for its line). In the 3D view one of its trips lies there too, dashed, and the other stands up as an arch
 * between the tops of its two shapes, or as a chain of such arches from shape to shape where it passes more
 * (geometry/homeLoopArch.ts; arched.ts says which). A loop is drawn while both its shapes are shown,
 * and takes no room among the others while it is not.
 *
 * A loop is no object of the scene and takes no pointer: in both views the stage asks which drawn loop lies
 * under a press (homeLoopAt.ts, and textAt.ts for its texts), and a click on its line picks it, on the floor or on its arch. The picked loop
 * is drawn in the colour of the selection, its arch, its arrowheads and what travels on it too, and the loop that
 * a click would pick where the pointer rests in the hover colour; in a picture and in front of a room each is
 * drawn as every loop, but in the film of a recording that asked for the tools of the canvas, which shows the
 * picked and the lit loop that it laid.
 *
 * However many they are, the loops are drawn by a few meshes (sheaves.ts). They are laid out whenever the document
 * changes; a loop that lies as it lay is not worked out or written again.
 *
 * While the data flow, a run or the loops alone play, small arrowheads travel along each loop and show which way
 * it runs (travelClock.ts): round it in the flat view, and in the 3D view over its arch on the trip that stands
 * and along the floor beside it on the other. A short loop is round sooner than a long one, in the same seconds in both views. A turn of
 * the view keeps them at their place of the lap. They are gone in the frame in which it pauses or ends, and
 * while some colours of the data flow are shown alone without the loops (sim/shownAlone.ts).
 *
 * While the camera travels between the two views the loops move with it, by the number that moves the camera
 * (`stageView.flat`): the trip of each that stands rises from the floor into its arch or comes down from it, and
 * the other stays where it lies and goes between the solid line and the dashed one (`turn` of sheaves.ts). Where the
 * system asks for less motion the camera is placed at once, and so are the loops.
 *
 * A loop may say a text on each trip (HomeLoopLabels.tsx): it stands on that trip as it is drawn, on the arch or
 * on the floor, clear of the arrowheads of the loop (labelPlace.ts). While the camera travels between the two
 * views the texts wait until it has arrived. A drawn text is a place of its trip for the pointer, wherever it
 * stands: a click on it picks its loop and two clicks open its field.
 */

/** After the camera rig has said how far the switch between the views has come (-0.5), and before the sheaves draw by it (0). */
const AFTER_THE_RIG = -0.25

/**
 * The line of sight of a pointer position (client pixels), with the reach of a loop's line at a place: a
 * connector's, as many pixels either side of the line and, far in, never less than a little beyond its own edge.
 */
function sightAt(clientX: number, clientY: number): LineOfSight | null {
  const ray = rayAt(clientX, clientY)
  return ray && { ray, reach: (at) => Math.max(HOME_LOOP_LOOK.width / 2 + PICK_MARGIN, PICK_PX * pixelScale(at)) }
}

/** Whether the loop of this id is there for the pointer now. */
function reactsNow(id: ID): boolean {
  const doc = getDoc()
  const asked = homeLoopsOf(doc).find((one) => one.id === id)
  return asked !== undefined && homeLoopReacts(doc, asked)
}

export function HomeLoopsView() {
  const doc = useDocApart()
  const stands = useUI((s) => loopsStandArched(s.viewMode))
  // On the way to the flat view the arrays keep the form of the 3D view until the camera has arrived: the loops come down with it.
  const [landed, setLanded] = useState(() => stageView.flat === 1)
  const arched = stands || !landed
  // The texts of the loops stand where the view at rest draws their trips: they wait while the camera travels.
  const [arrived, setArrived] = useState(() => stageView.flat === (stands ? 0 : 1))
  const shown = useShapesShown()
  const [drawn] = useState(createHomeLoopSheaves)
  const [travel] = useState(createTravelClock)
  // The texts that are drawn now, written by each as it comes and goes: read for the one under a press.
  const [texts] = useState<HomeLoopTextsStanding>(() => new Map())
  const get = useThree((state) => state.get)
  // Heard, not read: a turn of the person's choice draws this again, and the one writer of the arrays asks which trip stands.
  useLoopArch()
  // After the data flow and the run were moved on, which may end one in this very frame (-2), and before the loops
  // place what travels on them (0). A negative priority leaves the drawing of the stage to the library.
  useFrame((_, delta) => travel.step(somethingPlays() && !lessMotionHolds() && loopsShown(shownOnStage()), speedInUse(), delta), -1)
  // The one place that reads how far the switch between the views has come: the loops are drawn by that number.
  useFrame(() => {
    setLanded(stageView.flat === 1)
    setArrived(stageView.flat === (stands ? 0 : 1))
    drawn.turn(stageView.flat)
  }, AFTER_THE_RIG)
  // The stage asks here which drawn loop lies under a press that nothing claimed, in both views. A text is drawn
  // in front of every line: on its plate the press is the text's, and its trip answers.
  useEffect(() => {
    interaction.setHomeLoopProbe((clientX, clientY) => {
      const sight = sightAt(clientX, clientY)
      if (!sight) return null
      const { camera } = get()
      return homeLoopTextAt(texts.values(), sight.ray, (plate) => plateFor(plate, camera), reactsNow) ?? homeLoopAt(drawn, sight, reactsNow)
    })
    return () => interaction.setHomeLoopProbe(null)
  }, [drawn, texts, get])
  // Picked and lit as the canvas draws them now: at work by the person, in a capture only where the film of a
  // recording laid them. In front of a room the stage is for an audience: no loop is marked.
  const picked = useUI((s) => (s.presenting ? null : loopDrawnPicked(s)))
  const litByThePerson = useVisuals((s) => s.litHomeLoopId)
  const lit = useUI((s) => (s.presenting ? null : loopDrawnLit(s, litByThePerson)))
  // The loop whose end is carried away by its handle is drawn by the ghost of that drag alone; the others stay as they lie.
  const carried = useVisuals((s) => (s.homeLoopDraft?.carried?.at ? s.homeLoopDraft.carried.loopId : null))
  // Kept while the document and what is shown stand: a pick lays out nothing anew.
  const toDraw = useMemo(() => loopsToDraw(doc, laidHomeLoops(doc, shown), DEPTH_SLOTS, arched).filter((one) => one.id !== carried), [doc, shown, arched, carried])
  // The one writer of the arrays: taking the same loops and the same mark a second time writes nothing.
  const marked = (id: ID | null, colorOn: (background: string) => Color) => (id === null ? null : { id, color: colorOn(backgroundOf(doc)) })
  drawn.take(toDraw, marked(picked, selectionColor), marked(lit, hoverColor))
  return (
    // Where each drawn loop stands hangs on the group, for whoever asks the scene what it draws.
    <group name="home-loops" userData={{ homeLoopsDrawn: drawn.standing }}>
      {[...drawn.sheaves.values()].map((sheaf) => (
        <HomeLoopSheaf key={sheaf.key} sheaf={sheaf} points={sheaf.points} written={sheaf.written} tinted={sheaf.tinted} travel={travel} />
      ))}
      {arrived && <HomeLoopLabels drawn={toDraw} flat={!stands} standing={texts} />}
    </group>
  )
}
