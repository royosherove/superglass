import { create } from 'zustand'
import type { CompassSide } from '../../geometry/outline'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ID, Vec3 } from '../../model/types'

/**
 * Which handle the pointer is on / is dragging. Lives outside React state because the drag itself runs on
 * window listeners (see drag.ts), independent of which components happen to be mounted.
 *
 * Handle ids are `family` or `family:part`: `resize:ne`, `rotate`, `height`, `lift`, `axis:x`, `axis:z`,
 * `axis:plane`, `end:source`, `end:target`, `waypoint:2`, `mid:0`, `loopEnd:home`, `loopEnd:end`, `loopWidth:out`,
 * `loopWidth:back`, `loopPoint:out:0`, `frame:se`.
 */
export interface HandleState {
  /** Handle under the pointer. */
  hovered: string | null
  /** Handle the pointer went down on, until it is released. */
  pressed: string | null
  /** True once that press has travelled far enough to be a drag (the document is being changed). */
  dragging: boolean
  /** Where a connector end being dragged is right now: its handle follows the pointer, and so does its line wherever no shape has the end (carried.ts). */
  endPreview: EndPreview | null
  /**
   * The bend point in hand: the one a person last clicked, dragged, made by a pull or slid (the first of a slid
   * leg's two corners). Delete and Backspace remove it, and not the connector. View state, not the document:
   * it is let go when the selection changes, when anything else on the stage is pressed and when another hand
   * changes the connector's bend points (inHand.ts).
   */
  inHand: BendInHand | null
  /**
   * The point of a side of a picked loop in hand: the one a person last clicked, dragged or laid. Delete and
   * Backspace remove it, and not the loop, and the arrow keys move it. View state, as the bend point of a
   * connector in hand is: it is let go when the loop is picked no more, when another hand changes the points of
   * the loop and when another handle is pressed (loopPoints.ts).
   */
  loopPointInHand: LoopPointInHand | null
  /**
   * The band of a Sankey whose dot is in hand: the one a person last pulled and let go. The arrow keys move its
   * bend, and Delete and Backspace straighten it and do not delete it. View state, as the point of a loop in
   * hand is: it is let go when the band wears no dot any more, when another hand changes its bend, at a step
   * back or forward and when another handle is pressed (bandBow.ts).
   */
  bandDotInHand: ID | null
  /**
   * While what a drag is placing would lie on the line anyway and is not written: where the hollow handle
   * stands (under the pointer, on the line), with "Let go to remove it" beside it. A bend point of a connector
   * and a point of a side of a loop are given back alike.
   */
  givenBack: Vec3 | null
  /** While a corner of the frame of a group is dragged: its shapes have stopped at the least size of one of them. */
  atLeast: boolean
}

/** The family of the four corners of the one frame round a group: `frame:nw`, `frame:ne`, `frame:se`, `frame:sw`. */
export const FRAME = 'frame'

/** A bend point of a connector, by its place in `waypoints` (`NONE_LEFT`: the connector, for one press of the key). */
export interface BendInHand {
  edgeId: ID
  index: number
}

/** A point that bends a side of a loop, by its trip and its place among the points of that trip. */
export interface LoopPointInHand {
  loopId: ID
  trip: HomeLoopTrip
  place: number
}

/**
 * The `index` of a connector whose last bend points went together at one press of Delete or Backspace (the
 * one in hand, and with it those that would have made the line loop): no bend point is in hand, and the key
 * pressed again takes nothing, once. So "Delete, Delete" on a slid leg takes its two corners and never the
 * connector, also where the first press took both. It is let go as a bend point in hand is.
 */
export const NONE_LEFT = -1

/** A connector end on its way to another point of its shape, or to another shape. */
export interface EndPreview {
  /** The connector whose end it is, and which of its two. */
  edgeId: ID
  end: 'source' | 'target'
  /**
   * Where the pointer has the end: on the sheet it was picked up from, and where that sheet cannot be followed
   * (seen edge-on) on the pointer's ray, beside the place it was picked up at. Null back where the end was.
   */
  point: Vec3 | null
  /** False where `point` is off the sheet the end was picked up from: no route leads there, the line runs straight to it (carried.ts). */
  onSheet: boolean
  /**
   * The shape the end would attach to if it were let go now: another shape or the one it is already on.
   * Null over nothing it can attach to.
   */
  nodeId: ID | null
  /** How it would attach there: 'auto' over the middle of the shape, a compass side near its edge. */
  side: 'auto' | CompassSide | null
  /** Near an edge: the point of the shape's outline the end would attach at, in world space. */
  anchor: Vec3 | null
}

export const IDLE: HandleState = { hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, loopPointInHand: null, bandDotInHand: null, givenBack: null, atLeast: false }

export const useHandleState = create<HandleState>()(() => ({ ...IDLE }))

/** Lets the point of a loop in hand go; false where none was in hand. */
export function letGoOfLoopPoint(): boolean {
  const had = useHandleState.getState().loopPointInHand !== null
  if (had) useHandleState.setState({ loopPointInHand: null })
  return had
}

/** Lets the dot of a band in hand go; false where none was in hand. */
export function letGoOfBandDot(): boolean {
  const had = useHandleState.getState().bandDotInHand !== null
  if (had) useHandleState.setState({ bandDotInHand: null })
  return had
}

/** The first part of a handle id: which kind of control it is. */
export function handleFamily(id: string | null): string | null {
  return id ? id.split(':')[0] : null
}

/** The handle to draw as "in use": the pressed one, else the hovered one. */
export function hotHandle(state: HandleState): string | null {
  return state.pressed ?? state.hovered
}

/** The handle being dragged right now, if any. */
export function draggedHandle(state: HandleState): string | null {
  return state.dragging ? state.pressed : null
}

/**
 * The corner of the frame of a group that is dragged right now: `least` while its shapes stand at the least
 * size and can get no smaller, `held` otherwise; null while no such corner is dragged. The one place that
 * knows it: the handle of the heights of several shapes reports a resize too, and is none.
 */
export function frameCorner(state: HandleState): 'held' | 'least' | null {
  if (handleFamily(draggedHandle(state)) !== FRAME) return null
  return state.atLeast ? 'least' : 'held'
}
