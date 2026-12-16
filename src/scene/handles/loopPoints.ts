import type { ThreeEvent } from '@react-three/fiber'
import { SIDE_FULL } from '../../commands/defs/homeLoopWords'
import { ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { homeLoopPointByHand, homeLoopShapedByHand, homeLoopSideAsLaid, homeLoopSideByHand, nearestOnSide } from '../../geometry/homeLoopShape'
import type { HomeLoopSideByHand } from '../../geometry/homeLoopShape'
import { differsByHomeLoopAlone, homeLoopBendAngle, homeLoopBends, homeLoopBendsKey, homeLoopTripShown, homeLoopsOf, sameBendPoints } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, HomeLoopBendPoint, ID, Vec2, Vec3 } from '../../model/types'
import { laidHomeLoops } from '../../sim/loopsPlay'
import { beforeGesture, getDoc, useDoc } from '../../store/docStore'
import { shapesShownIn } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { beginHandleDrag } from './drag'
import { sayOnDrag } from './edgeDrags'
import { useHandleState } from './handleStore'
import { loopEndPlaces } from './loopDrags'
import { loopTextPlates } from './loopWidth'
import { GIVE_BACK_PX } from './metrics'
import { heldAt, pixelScale, planePoint } from './pointer'

/**
 * The points that bend a side of a picked loop in the flat view, as a hand meets them: a dot on the line at each,
 * and what dragging one does. A dot is dragged as a bend point of a connector is: it stays under the pointer,
 * and pulled back onto the line that its side takes without it, it is given back to the line. A pull on the
 * line lays a point and drags it, and so do two clicks on the line.
 */

/** The family of the handles on the points of a loop (handleStore.ts). */
export const LOOP_POINT = 'loopPoint'

/** The id of the dot of a point: its trip and its place among the points of that trip. */
export const loopPointHandle = (trip: HomeLoopTrip, place: number): string => `${LOOP_POINT}:${trip}:${place}`

/** A point that bends a side of a laid loop: its trip, its place among the points of that trip (`homeLoopBends`) and where it stands on the line. */
export interface LoopPointDot {
  trip: HomeLoopTrip
  place: number
  at: Vec2
}

/** The dots of a laid loop of this drawing: one for each point that is laid on a side that is drawn. A loop that takes no point by hand has none. */
export function loopPointDots(doc: ArchDocument, laid: LaidHomeLoop): LoopPointDot[] {
  const loop = homeLoopsOf(doc).find((one) => one.id === laid.id)
  if (!loop || !homeLoopShapedByHand(doc, laid)) return []
  return (laid.bend?.points ?? []).filter(({ trip }) => homeLoopTripShown(loop, trip)).map(({ trip, place, a }) => ({ trip, place, at: ringPoint(laid, a) }))
}

const shownIn = (doc: ArchDocument): ReadonlySet<ID> => shapesShownIn(doc, useUI.getState().shownNodeIds)

/** Writes these as the points of a trip of a loop: one change of the loop, held to the one rule of its points by the model. */
const writePoints = (loopId: ID, trip: HomeLoopTrip, points: readonly HomeLoopBendPoint[]): boolean => useDoc.getState().updateHomeLoop(loopId, { [homeLoopBendsKey(trip)]: points })

/**
 * Drags a point of a side of a picked loop: the one at `moved` among the points of that trip, or with none a new
 * one, which a pull on the line lays. The side is asked once, at the first move (`homeLoopSideByHand`); at every
 * move the pointer on the plane of the loop is asked of that answer and what it says is written, so the loops are
 * laid once a move, by whoever draws them.
 *
 * While the pointer lies within `GIVE_BACK_PX` pixels of the line that the side takes without the point, the
 * point is not written and a hollow handle stands under the pointer on that line: let go there, the side is
 * without it. With Mod held nothing is given back.
 *
 * Let go, it is one undo step with the loop still picked; a window that loses focus ends the drag as letting go
 * does. Ended where it began, the side has the points of the press and there is no step to undo. On Escape the document is the one
 * of before. A press that does not travel changes nothing, and a loop that is gone meanwhile is written no more.
 *
 * `pickedUpAt` is where the point stands or the line was grabbed: the pointer keeps its place on it. Returns true
 * when it took the press.
 */
export function startLoopPointDrag(e: ThreeEvent<PointerEvent>, loopId: ID, trip: HomeLoopTrip, pickedUpAt: Vec3, moved?: number): boolean {
  const pressed = homeLoopsOf(getDoc()).find((one) => one.id === loopId)
  if (!pressed) return false
  const began = homeLoopBends(pressed, trip)
  /** The side without the point in the drag; false where it takes none. */
  let side: HomeLoopSideByHand | false | null = null
  const { put } = heldAt(e, pickedUpAt)

  return beginHandleDrag(e, {
    handleId: loopPointHandle(trip, moved ?? began.length),
    gesture: 'move',
    cursor: 'move',
    update: (input) => {
      const doc = getDoc()
      if (!homeLoopsOf(doc).some((one) => one.id === loopId)) return
      if (side === null) {
        const answer = homeLoopSideByHand(doc, loopId, trip, shownIn(doc), moved)
        side = answer.why === null ? answer : false
      }
      const { x, y, back } = put(input)
      const hit = planePoint(x, y, pickedUpAt.y)
      // Where the plane of the layer cannot be followed (seen edge-on), the side stays as the last move left it.
      if (!side || !hit) return
      // Back where it was picked up, the side has the points of the press, to the number: a point of a loop has no grid to come back to.
      if (back) {
        writePoints(loopId, trip, began)
        return useHandleState.setState({ givenBack: null })
      }
      const onLine = nearestOnSide(side, hit)
      if (!input.mod && Math.hypot(hit.x - onLine.x, hit.z - onLine.z) <= GIVE_BACK_PX * pixelScale(hit)) {
        writePoints(loopId, trip, side.others)
        useHandleState.setState({ givenBack: { x: onLine.x, y: pickedUpAt.y, z: onLine.z } })
        return
      }
      const answer = homeLoopPointByHand(side, hit)
      if (answer.why !== null) return
      writePoints(loopId, trip, answer.bends)
      // A point that the pull has laid is a point that is moved from here on: it stops at its neighbours.
      if (side.from === null) side = { ...side, from: homeLoopBendAngle(answer.point.at) }
      const handle = loopPointHandle(trip, answer.place)
      if (useHandleState.getState().givenBack || useHandleState.getState().pressed !== handle) useHandleState.setState({ givenBack: null, pressed: handle })
    },
    release: () => {
      const doc = getDoc()
      const loop = homeLoopsOf(doc).find((one) => one.id === loopId)
      if (!loop || !sameBendPoints(homeLoopBends(loop, trip), began)) return 'commit'
      const begun = beforeGesture()
      if (!begun || differsByHomeLoopAlone(doc, begun, loopId)) return 'cancel'
      // Something else was written since the drag began, and stays: the step begins on the document as it stands now.
      useDoc.getState().rebaseGesture(doc)
      return 'commit'
    },
    releasesAtLostWindow: true,
    done: () => useHandleState.setState({ givenBack: null }),
  })
}

/** A double click on the dot of a point: the point is taken off its side, in one undo step. The stage hears nothing of the click. */
export function removeLoopPoint(e: ThreeEvent<MouseEvent>, loopId: ID, trip: HomeLoopTrip, place: number): void {
  e.stopPropagation()
  const doc = getDoc()
  const side = homeLoopSideByHand(doc, loopId, trip, shownIn(doc), place)
  if (side.why === null) writePoints(loopId, trip, side.others)
}

/**
 * What the line of a picked loop offers a hand at a place of it, in the flat view: the side that the place is on
 * and the place on the line, at the height of the loop, with `why` null where a point can be laid there, `full`
 * where the side holds as many as it may, and `none` where no point may stand.
 */
export interface LoopLinePull {
  side: HomeLoopSideByHand
  at: Vec3
  why: null | 'full' | 'none'
}

/**
 * What a hand finds on the line of a loop of the open diagram under a place of the pointer, where the line of
 * that trip was found there; null where the loop takes no point or the place is on a text of the loop, which is
 * not its line. The loop is asked by its own laid entry: nothing is laid here.
 */
export function loopLinePullAt(loopId: ID, trip: HomeLoopTrip, clientX: number, clientY: number): LoopLinePull | null {
  const doc = getDoc()
  const { shownNodeIds } = useUI.getState()
  const laid = laidHomeLoops(doc, shapesShownIn(doc, shownNodeIds)).get(loopId)
  const floor = laid && loopEndPlaces(doc, laid, null)?.home.y
  const hit = floor === undefined ? null : planePoint(clientX, clientY, floor)
  const side = homeLoopSideAsLaid(doc, laid, loopId, trip)
  if (floor === undefined || !hit || side.why !== null) return null
  const onText = loopTextPlates(doc, shownNodeIds, loopId).some(({ at, plate }) => Math.abs(hit.x - at.x) <= plate.halfWidth && Math.abs(hit.z - at.z) <= plate.halfHeight)
  if (onText) return null
  const onLine = nearestOnSide(side, hit)
  const { why } = homeLoopPointByHand(side, onLine)
  return { side, at: { x: onLine.x, y: floor, z: onLine.z }, why: why === null || why === 'full' ? why : 'none' }
}

/** A press of the stage as a handle takes one: the line of a loop is no object of the scene, so the stage hears the press itself. */
const asHandlePress = (e: PointerEvent): ThreeEvent<PointerEvent> =>
  ({ button: e.button, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, nativeEvent: e, stopPropagation: () => {} }) as unknown as ThreeEvent<PointerEvent>

/**
 * A press on the line of a picked loop where a hand can lay a point (`loopLinePullAt`): once it travels, a point
 * is laid where the line was grabbed and follows the pointer, as a pull on the line of a connector lays a bend
 * point. On a side that is full the press says so once it travels and writes nothing. A press that does not
 * travel changes nothing. Returns true when it took the press.
 */
export function startLoopLinePull(e: PointerEvent, loopId: ID, { side, at, why }: LoopLinePull): boolean {
  if (why === 'none') return false
  return why === 'full' ? sayOnDrag(asHandlePress(e), SIDE_FULL) : startLoopPointDrag(asHandlePress(e), loopId, side.trip, at)
}

/** Two clicks on the line of a picked loop: a point is laid where the line lies there, in one undo step; a side that is full says so, and where no point may stand nothing is laid. */
export function layLoopPoint(loopId: ID, { side, at, why }: LoopLinePull): void {
  if (why === 'full') return useUI.getState().toast(SIDE_FULL)
  const answer = homeLoopPointByHand(side, at)
  if (answer.why === null) writePoints(loopId, side.trip, answer.bends)
}
