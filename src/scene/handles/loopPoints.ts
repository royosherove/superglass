import type { ThreeEvent } from '@react-three/fiber'
import { applyBurst } from '../../commands/burst'
import { SIDE_FULL } from '../../commands/defs/homeLoopWords'
import { stepIn } from '../../commands/navigate'
import { ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { homeLoopFreeMiddle, homeLoopPointByHand, homeLoopShapedByHand, homeLoopSideAsLaid, homeLoopSideByHand, nearestOnSide } from '../../geometry/homeLoopShape'
import type { HomeLoopSideByHand } from '../../geometry/homeLoopShape'
import { HOME_LOOP_TRIPS, differsByHomeLoopAlone, homeLoopBendAngle, homeLoopBends, homeLoopBendsKey, homeLoopTripShown, homeLoopsOf, patchedHomeLoop, putHomeLoop, sameBendPoints } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, HomeLoopBendPoint, ID, Vec2, Vec3 } from '../../model/types'
import { laidHomeLoops } from '../../sim/loopsPlay'
import { beforeGesture, getDoc, useDoc } from '../../store/docStore'
import { shapesShownIn } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { loopsStandArched } from '../homeLoops/arched'
import { useVisuals } from '../interaction/visuals'
import { beginHandleDrag } from './drag'
import { sayOnDrag } from './edgeDrags'
import { handleFamily, letGoOfLoopPoint, useHandleState } from './handleStore'
import { loopEndPlaces } from './loopDrags'
import { loopTextPlates } from './loopWidth'
import { GIVE_BACK_PX } from './metrics'
import { heldAt, pixelScale, planePoint } from './pointer'

/**
 * The points that bend a side of a picked loop in the flat view, as a hand meets them: a dot on the line at each,
 * and what dragging one does. A dot is dragged as a bend point of a connector is: it stays under the pointer,
 * and pulled back onto the line that its side takes without it, it is given back to the line. A pull on the
 * line lays a point and drags it, and so do two clicks on the line.
 *
 * The point that a person last clicked, dragged or laid is in hand (`loopPointInHand` of handleStore.ts), as a
 * bend point of a connector is: the keys remove it and move it, and never the loop.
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

/**
 * The dots that the stage draws on a loop of the open diagram now, in the order in which the line of the loop
 * runs: from the shape that the loop starts at along the way out, then along the way back. None in the 3D view,
 * where a loop is not bent, and none while an end of the loop is carried. The handles draw these, and whoever
 * asks which points a loop wears reads them here.
 */
export function loopDotsDrawn(loopId: ID): LoopPointDot[] {
  const doc = getDoc()
  const laid = laidHomeLoops(doc, shownIn(doc)).get(loopId)
  const carried = useVisuals.getState().homeLoopDraft?.carried
  const away = loopsStandArched(useUI.getState().viewMode) || (carried?.loopId === loopId && carried.at)
  return laid && !away ? loopPointDots(doc, laid) : []
}

/** Writes these as the points of a trip of a loop: one change of the loop, held to the one rule of its points by the model. */
const writePoints = (loopId: ID, trip: HomeLoopTrip, points: readonly HomeLoopBendPoint[]): boolean => useDoc.getState().updateHomeLoop(loopId, { [homeLoopBendsKey(trip)]: points })

/** Takes the point at this place of a trip of a loop in hand; with no place, none is in hand. */
const takeInHand = (loopId: ID, trip: HomeLoopTrip, place: number | null): void => useHandleState.setState({ loopPointInHand: place === null ? null : { loopId, trip, place } })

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
 * The point that was dragged is in hand afterwards, where the side still has it, and so is the dot of a press
 * that did not travel: a click on it.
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
  /** The place of the point among the points of its side as the last move wrote them; null where that move wrote the side without it. */
  let stands: number | null = moved ?? null
  let travelled = false
  const { put } = heldAt(e, pickedUpAt)

  return beginHandleDrag(e, {
    handleId: loopPointHandle(trip, moved ?? began.length),
    gesture: 'move',
    cursor: 'move',
    update: (input) => {
      const doc = getDoc()
      if (!homeLoopsOf(doc).some((one) => one.id === loopId)) return
      if (!travelled) {
        travelled = true
        letGoOfLoopPoint()
      }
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
        stands = moved ?? null
        return useHandleState.setState({ givenBack: null })
      }
      const onLine = nearestOnSide(side, hit)
      if (!input.mod && Math.hypot(hit.x - onLine.x, hit.z - onLine.z) <= GIVE_BACK_PX * pixelScale(hit)) {
        writePoints(loopId, trip, side.others)
        stands = null
        useHandleState.setState({ givenBack: { x: onLine.x, y: pickedUpAt.y, z: onLine.z } })
        return
      }
      const answer = homeLoopPointByHand(side, hit)
      if (answer.why !== null) return
      writePoints(loopId, trip, answer.bends)
      stands = answer.place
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
    done: () => {
      useHandleState.setState({ givenBack: null })
      if (!travelled) return
      // Where the side has the points of the press again (Escape, or a drag that came back), the point stands where it stood.
      const loop = homeLoopsOf(getDoc()).find((one) => one.id === loopId)
      const now = loop ? homeLoopBends(loop, trip) : []
      const place = sameBendPoints(now, began) ? (moved ?? null) : stands
      takeInHand(loopId, trip, place !== null && place < now.length ? place : null)
    },
    tap: moved === undefined ? undefined : () => takeInHand(loopId, trip, moved),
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

/** Lays a point where the line of a side lies at this place, in one undo step, and takes it in hand; false where no point may stand there. */
function layOnLine(loopId: ID, side: HomeLoopSideByHand, at: Vec2): boolean {
  const answer = homeLoopPointByHand(side, at)
  const laid = answer.why === null && writePoints(loopId, side.trip, answer.bends)
  if (answer.why === null && laid) takeInHand(loopId, side.trip, answer.place)
  return laid
}

/** Two clicks on the line of a picked loop: a point is laid where the line lies there, in one undo step, and is in hand; a side that is full says so, and where no point may stand nothing is laid. */
export function layLoopPoint(loopId: ID, { side, at, why }: LoopLinePull): void {
  if (why === 'full') return useUI.getState().toast(SIDE_FULL)
  layOnLine(loopId, side, at)
}

/**
 * Where a point is added to a loop of the open diagram without a pointer: the middle of the widest free stretch
 * of the first side that takes one, the way out before the way back; null where neither side takes one more.
 * The loop is asked by its own laid entry: nothing is laid here.
 */
function freeOnLine(loopId: ID): { side: HomeLoopSideByHand; at: Vec2 } | null {
  const doc = getDoc()
  const laid = laidHomeLoops(doc, shownIn(doc)).get(loopId)
  for (const trip of HOME_LOOP_TRIPS) {
    const side = homeLoopSideAsLaid(doc, laid, loopId, trip)
    const at = side.why === null ? homeLoopFreeMiddle(side) : null
    if (side.why === null && at && homeLoopPointByHand(side, at).why === null) return { side, at }
  }
  return null
}

/** Whether a side of this loop takes one point more, laid without a pointer (`addLoopPoint`). */
export const loopTakesPoint = (loopId: ID): boolean => freeOnLine(loopId) !== null

/**
 * Adds a point to a loop without a pointer: at the middle of the widest free stretch of the first side that takes
 * one, with the line where it lay, in one undo step, and in hand, so that the arrow keys move it and Delete takes
 * it off again. False, and nothing done, where no side takes one more.
 */
export function addLoopPoint(loopId: ID): boolean {
  const free = freeOnLine(loopId)
  return free !== null && layOnLine(loopId, free.side, free.at)
}

/**
 * Removes the point in hand, and never the loop, in one undo step. The dot of the loop that is left nearest to
 * where it stood is in hand afterwards; with none left none is, and only then does Delete take the loop. False
 * when no point is in hand.
 */
export function removeLoopPointInHand(): boolean {
  const inHand = useHandleState.getState().loopPointInHand
  if (!inHand) return false
  const { loopId, trip, place } = inHand
  const doc = getDoc()
  const stood = loopDotsDrawn(loopId).find((dot) => dot.trip === trip && dot.place === place)?.at
  const side = homeLoopSideByHand(doc, loopId, trip, shownIn(doc), place)
  const gone = stood !== undefined && side.why === null && writePoints(loopId, trip, side.others)
  const away = (dot: LoopPointDot): number => (stood ? Math.hypot(dot.at.x - stood.x, dot.at.z - stood.z) : 0)
  const [nearest] = gone ? loopDotsDrawn(loopId).sort((one, other) => away(one) - away(other)) : []
  takeInHand(loopId, nearest?.trip ?? trip, nearest?.place ?? null)
  return true
}

/**
 * Moves the point in hand this far on the plane, as far as its side lets it: it stops at the ends of its side and
 * short of its neighbours, and nothing is given back to the line. Steps in quick succession are one undo step, as
 * the nudges of a shape are. The point stays in hand. False where nothing moved.
 */
export function moveLoopPointInHand(by: Vec2): boolean {
  const inHand = useHandleState.getState().loopPointInHand
  if (!inHand) return false
  const { loopId, trip, place } = inHand
  const doc = getDoc()
  const stood = loopDotsDrawn(loopId).find((dot) => dot.trip === trip && dot.place === place)?.at
  const side = homeLoopSideByHand(doc, loopId, trip, shownIn(doc), place)
  const answer = stood !== undefined && side.why === null ? homeLoopPointByHand(side, { x: stood.x + by.x, z: stood.z + by.z }) : null
  const loop = answer?.why === null ? patchedHomeLoop(doc, loopId, { [homeLoopBendsKey(trip)]: answer.bends }) : null
  if (!answer || answer.why !== null || !loop || homeLoopsOf(doc).includes(loop)) return false
  const moved = applyBurst(`${LOOP_POINT}:${loopId}:${trip}:${place}`, (draft) => putHomeLoop(draft, loop))
  takeInHand(loopId, trip, answer.place)
  return moved
}

/**
 * The points of the picked loop as a person counts them: how many dots the stage draws on it, and which of them is
 * in hand, from 1 in the order of `loopDotsDrawn`; `inHand` is null with none in hand.
 */
export interface LoopPointsCount {
  inHand: number | null
  of: number
}

/** The points of the picked loop, counted; null while no loop is picked. */
export function pickedLoopPoints(): LoopPointsCount | null {
  const loopId = useUI.getState().pickedHomeLoopId
  if (loopId === null) return null
  const dots = loopDotsDrawn(loopId)
  const inHand = useHandleState.getState().loopPointInHand
  const at = inHand?.loopId === loopId ? dots.findIndex((dot) => dot.trip === inHand.trip && dot.place === inHand.place) : -1
  return { inHand: at < 0 ? null : at + 1, of: dots.length }
}

/** The loop whose handles stand on the stage: the watch of its point in hand lives as long as they do (`watchLoopPointInHand`). */
let handlesStandOn: ID | null = null

/**
 * The dots of the picked loop that a key can go to, each under the id of its handle: those that the stage draws,
 * while the handles of the loop stand and none is dragged. A point that nobody sees is never taken in hand.
 */
function dotsToGoTo(): Array<LoopPointDot & { id: string }> {
  const loopId = useUI.getState().pickedHomeLoopId
  if (loopId === null || loopId !== handlesStandOn || useHandleState.getState().dragging) return []
  return loopDotsDrawn(loopId).map((dot) => ({ ...dot, id: loopPointHandle(dot.trip, dot.place) }))
}

/** Whether the picked loop has a point that a key can go to now. */
export const loopPointToGoTo = (): boolean => dotsToGoTo().length > 0

/**
 * Takes in hand the dot of the picked loop after the point in hand, or with -1 the one before it, in the order in
 * which the line of the loop runs; after the last comes the first, and with none in hand the first is taken, or
 * with -1 the last. Nothing is written: the drawing and its steps of Undo are as they were.
 */
export function goToLoopPoint(direction: 1 | -1): void {
  const inHand = useHandleState.getState().loopPointInHand
  const next = stepIn(dotsToGoTo(), inHand ? loopPointHandle(inHand.trip, inHand.place) : undefined, direction)
  if (next && handlesStandOn !== null) takeInHand(handlesStandOn, next.trip, next.place)
}

/**
 * Lets the point in hand of this loop go when it is no longer the one that a person took: another hand changes
 * the points of the loop, a step back or forward, the 3D view, a press on another handle. A point that the hand
 * itself writes is taken in hand again after the write. Returns what ends the watch and lets the point go: the
 * handles of the loop call it when they go (the loop is picked no more, a text is typed).
 */
export function watchLoopPointInHand(loopId: ID): () => void {
  const sides = (): ReadonlyArray<readonly HomeLoopBendPoint[]> => {
    const loop = homeLoopsOf(getDoc()).find((one) => one.id === loopId)
    return loop ? HOME_LOOP_TRIPS.map((trip) => homeLoopBends(loop, trip)) : []
  }
  let watched = sides()
  handlesStandOn = loopId
  const offHandles = useHandleState.subscribe((s, prev) => {
    if (s.loopPointInHand !== prev.loopPointInHand) watched = sides()
    else if (s.pressed !== null && s.pressed !== prev.pressed && handleFamily(s.pressed) !== LOOP_POINT) letGoOfLoopPoint()
  })
  const offDoc = useDoc.subscribe((s, prev) => {
    if (!useHandleState.getState().loopPointInHand) return
    const stepped = s.future.length > prev.future.length || (s.future.length < prev.future.length && s.past.length > prev.past.length)
    const now = sides()
    if (stepped || now.length !== watched.length || now.some((points, side) => !sameBendPoints(points, watched[side]))) letGoOfLoopPoint()
  })
  const offView = useUI.subscribe((s, prev) => {
    if (s.viewMode !== prev.viewMode && s.viewMode !== '2d') letGoOfLoopPoint()
  })
  return () => {
    offHandles()
    offDoc()
    offView()
    letGoOfLoopPoint()
    if (handlesStandOn === loopId) handlesStandOn = null
  }
}
