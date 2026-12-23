import { movieDrives } from '../../factory/movie/driving'
import { isInsideSubDiagram } from '../../model/diagrams'
import { poseOfTurn, turnedAfter, turnIsOver } from '../../model/slowTurn'
import { opensTurning, startViewOf } from '../../model/startView'
import type { CameraPose, SavedView } from '../../model/types'
import { useTake } from '../../record/takeSession'
import { bridge } from '../../scene/bridge'
import { ANGLE_EPSILON } from '../../scene/stage/constants'
import { prefersReducedMotion } from '../../scene/stage/sheets/pulse'
import { somethingPlays } from '../../sim/pulse'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { poseViewMode } from '../inspector/views'

/**
 * The slow turn of a drawing that opens with one: once its start view has been shown through its camera
 * (startView.ts tells it, handed in by app/boot.ts) the camera goes once round the point that the view looks at
 * and comes to rest at the start view again (model/slowTurn.ts reckons it). Each frame places the SAVED camera
 * turned by the degrees so far, never the camera as it reads back, so nothing drifts. The stage draws on demand:
 * the turn asks for each of its frames itself and for none once it has ended.
 *
 * It never starts where it would not be seen to turn evenly: through a camera that stands upright over or under
 * the point it looks at, or too near that point. The drawing then opens still at its start view.
 *
 * It never starts, and it ends for good with the camera left where it is, where the system asks for less motion,
 * while the app presents, exports, plays or records, and once the drawing is no longer on the stage at its top
 * diagram in 3D. It ends where it is once its view is removed, is no longer the start view or no longer says that
 * the drawing opens turning, whoever changed that. It ends at the first press, key, wheel, touch or pinch
 * anywhere on the page, which goes on to whoever listens for it. And it ends when anybody else has placed the
 * camera: the camera then no longer reads back as the turn left it. How far a lens stands is not read back, so
 * the zoom of an agent (remote/viewReach.ts) tells the turn to end, by the word that the turn lays on the bridge of
 * the scene while it is under way (`bridge.endTurn`). The embedded viewer hands no turn in and never loads this
 * file.
 */

/** What a person does that ends the turn: heard on the window on its way in, before the stage hears it. */
const ENDS_IT = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'gesturestart'] as const
/** A millionth: how far a camera may read back from where the turn left it, as a share of the way to the point it looks at, and how near that point an eye may stand for a turn. */
const SAME_WITHIN = 1e-6

/** Whether nothing of the app forbids a turn now. */
function mayTurn(): boolean {
  const { presenting, exporting } = useUI.getState()
  return !prefersReducedMotion() && !presenting && !exporting && !somethingPlays() && !movieDrives() && useTake.getState().phase === 'idle'
}

/** The line of sight of a camera: one unit from the point it looks at towards the eye, and how far the eye is. */
function sightOf(pose: CameraPose): { towards: number[]; distance: number } {
  const offset = pose.position.map((at, axis) => at - pose.target[axis])
  const distance = Math.hypot(...offset)
  return { towards: offset.map((along) => along / Math.max(distance, Number.EPSILON)), distance }
}

/**
 * Whether a turn round the point that this camera looks at would be seen to go evenly. Upright over or under that
 * point, within the least angle that the stage tells apart, every camera of the turn is the same one. And an eye
 * nearer to the point than a millionth of how far out the point lies (of one unit, near the middle) has too few
 * numbers left between the two for the small steps of a turn.
 */
function turnWouldShow(pose: CameraPose): boolean {
  const { towards, distance } = sightOf(pose)
  return distance > SAME_WITHIN * Math.max(1, ...pose.target.map(Math.abs)) && Math.hypot(towards[0], towards[2]) >= ANGLE_EPSILON
}

/**
 * Whether the camera still stands where the turn left it: the same lens, the same point looked at and the same
 * line of sight, and the same zoom through a lens without depth. How far a lens with depth stands is the
 * stage's to reckon from its own height, which changes with the window: it is not held.
 */
function standsAs(left: CameraPose, now: CameraPose): boolean {
  const [was, is] = [sightOf(left), sightOf(now)]
  const near = (a: number, b: number, bound: number) => Math.abs(a - b) <= bound
  return (
    now.projection === left.projection &&
    left.target.every((at, axis) => near(at, now.target[axis], SAME_WITHIN * Math.max(1, was.distance))) &&
    was.towards.every((along, axis) => near(along, is.towards[axis], SAME_WITHIN)) &&
    (left.projection !== 'orthographic' || near(left.zoom, now.zoom, SAME_WITHIN * left.zoom))
  )
}

/** Ends the turn that is under way, the camera left where it is; nothing where none turns. */
export function endTurn(): void {
  bridge.endTurn?.()
}

/**
 * Turns the stage once round the start view `view`, which has just been shown through its camera, where that
 * view says that the drawing opens turning, is one of 3D and would be seen to turn. A turn that is under way ends
 * first.
 */
export function turnOnce(view: SavedView): void {
  endTurn()
  const camera = bridge.camera
  if (!camera || !opensTurning([view]) || poseViewMode(view.pose) !== '3d' || !turnWouldShow(view.pose) || !mayTurn()) return
  const { id } = useDoc.getState().doc
  let degrees = 0
  let left = camera.getPose()
  let before: number | null = null
  let asked = 0

  const end = (): void => {
    cancelAnimationFrame(asked)
    for (const type of ENDS_IT) window.removeEventListener(type, end, true)
    delete bridge.endTurn
  }
  /**
   * Whether the turn is still the only one to place the camera of this drawing, on the stage at its top diagram
   * in 3D, and the view that turns is still the drawing's start view and still says that it opens turning.
   */
  const goesOn = (): boolean => {
    const { doc } = useDoc.getState()
    const stillItsView = doc.id === id && startViewOf(doc.views)?.id === view.id && opensTurning(doc.views)
    return bridge.camera === camera && stillItsView && !isInsideSubDiagram(doc) && useUI.getState().viewMode === '3d' && mayTurn() && standsAs(left, camera.getPose())
  }
  const step = (now: number): void => {
    if (!goesOn()) return end()
    // The first frame only begins the count: the camera stands at the start view already.
    if (before !== null) {
      degrees = turnedAfter(degrees, (now - before) / 1000)
      void camera.setPose(poseOfTurn(view.pose, degrees), { animate: false })
      left = camera.getPose()
    }
    before = now
    if (turnIsOver(degrees)) end()
    else asked = requestAnimationFrame(step)
  }

  for (const type of ENDS_IT) window.addEventListener(type, end, { capture: true, passive: true })
  bridge.endTurn = end
  asked = requestAnimationFrame(step)
}
