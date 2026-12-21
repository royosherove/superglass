import { create } from 'zustand'
import type { HomeLoopEnd, HomeLoopEndRefused, HomeLoopRefused } from '../../geometry/homeLoopLayout'
import type { CompassSide } from '../../geometry/outline'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { Color, EdgeItem, ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import type { DrawnHomeLoop } from '../homeLoops/drawn'
import type { DotSide } from './dots'
import type { GuideLine } from './snapping'
import type { PlaceHeld } from './wallPlaces'

/**
 * What the interaction controller wants drawn right now. The controller writes it; the in-scene visuals
 * (InteractionLayer) and the HTML overlay (InteractionOverlay) read it. Kept apart from `useUI` because nothing
 * outside this module needs it and it changes on every pointer move during a gesture.
 */

/** The marquee rectangle in pixels relative to the stage element. */
export interface MarqueeBox {
  left: number
  top: number
  width: number
  height: number
}

/** The line shown while a connection is being drawn. */
export interface ConnectionPreview {
  sourceId: ID
  /** The shape the connection will land on if released now. */
  targetId: ID | null
  /** True when it would attach at the very point `to` on that shape's edge, rather than automatically. */
  onEdge?: boolean
  from: Vec3
  to: Vec3
}

/** A connector that is not in the document, as it is drawn: the one a pull out of a dot would make. */
export interface PulledConnector {
  edge: EdgeItem
  route: RoutedEdge
}

/**
 * The loop that a drag from a connection dot is drawing out of a shape (gestures/homeLoop.ts): it is in no diagram.
 * Also the loop of the diagram whose end is carried by its handle (handles/loopDrags.ts): `carried` says so, and
 * `homeId` is then the shape at the end that stays.
 */
export interface HomeLoopDraftShown {
  homeId: ID
  /**
   * The shape or the zone under the pointer that the loop would run to, and why a release there makes none (null:
   * it makes the loop). Null over empty space, over the shape it is drawn out of, and over what is no end: a zone
   * that this shape stands in, a shape that takes no press.
   */
  over: { endId: ID; why: HomeLoopRefused | HomeLoopEndRefused | null } | null
  /**
   * Whether the pointer is dragged over empty space, where a release adds a shape with the loop to it: bare
   * stage and what is no end. Not so before the first move, nor over the shape the loop is drawn out of.
   */
  overEmpty?: boolean
  /**
   * The shape that a release adds over empty space, where it will stand, and the colour of the ghost that its
   * outline is lit in. It is in no diagram. There while `overEmpty` holds, and absent otherwise.
   */
  adds?: { shape: NodeItem; color: Color }
  /** The ghost: the loop as it will lie where a release makes it, else out to the shape that a release adds. Null where none is drawn. */
  drawn: DrawnHomeLoop | null
  /**
   * Over a shape that can be the end, once the pointer has rested there and shapes under the new line can step
   * aside: how many a release moves, and whether the key that moves none is held (they are back then). Absent otherwise.
   */
  room?: { moves: number; held: boolean }
  /**
   * While an end of a loop of the diagram is carried by its handle: the loop, which of its two ends, and where the
   * pointer has the end. While `at` is a place the stage draws the ghost in the place of that loop; null back where
   * the end was picked up and over the shape that it is on: the loop is drawn as it was.
   */
  carried?: { loopId: ID; end: HomeLoopEnd; at: Vec3 | null }
}

export interface InteractionVisuals {
  marquee: MarqueeBox | null
  guides: readonly GuideLine[]
  /** World Y of the plane the guides are drawn on. */
  guidesY: number
  /** Where the armed shape would be dropped on the active layer, or null when the pointer is off the stage. */
  ghost: Vec2 | null
  connection: ConnectionPreview | null
  /**
   * While a connector is pulled out of a dot: the connector it would be if it were let go now, routed as it
   * will be, which is drawn in place of the plain line of `connection`. Null with the Connect tool, and where no
   * route leads to the pointer (gestures/pulled.ts).
   */
  pulled: PulledConnector | null
  /** While a loop is drawn out of a shape: what is shown of it. Null at rest. */
  homeLoopDraft: HomeLoopDraftShown | null
  /** The shape whose connection dots are shown because the pointer is on it or still close to it. */
  dotHostId: ID | null
  /** The connection dot under the pointer. */
  hotDot: { nodeId: ID; side: DotSide } | null
  /**
   * While a connector's end is carried (a moved end, a new connector pulled out of a dot): the shape whose four
   * dots are up for it, and the dot whose point the end stands on, which is drawn larger. Written by
   * `landCarried` (carry.ts) alone; null while nothing is carried, and while the end has found no shape.
   */
  carriedTo: { nodeId: ID; dot: DotSide | null } | null
  /**
   * While a carried end is on a wall of a shape that stands tall (the 3D view): that shape, the side whose wall
   * it is, and the place of the wall's nine that holds the end, null where none does. The wall then shows its
   * places (view/WallMarks.tsx). Written by `landCarried` alone; null wherever `carriedTo` is null, and where
   * the answer says no height: from above, on a dot, over the middle of the top face, on a low shape.
   */
  carriedOnWall: { nodeId: ID; side: CompassSide; held: PlaceHeld | null } | null
  /** The end of an unselected connector that a press would take hold of: the pointer is on its last few pixels. */
  hotEnd: { edgeId: ID; end: 'source' | 'target' } | null
  /**
   * The loop that a click where the pointer rests would pick: it is drawn lit, the stage shows the cursor of a
   * connector, and its home wears the dashed ring. Null off the line of every loop, and wherever a press would
   * not reach the stage as a click on a loop.
   */
  litHomeLoopId: ID | null
  /**
   * The cursor that says what a pull on the hovered connector's line would do where the pointer is: the two-way
   * arrow square to a leg that would slide, `move` where a bend point would be made. Null off a connector and
   * where nothing can be pulled.
   */
  pullCursor: string | null
  /** True while a pointer is held down on the stage (the Hand tool shows a closed hand). */
  stagePressed: boolean
  /**
   * True while the pointer is on a piece of work of a run, as far as whoever draws the work has said
   * (`setWorkProbe`): the work is what is pointed at. No connection dot is taken hold of there, a connector
   * counts only where it is drawn, and the stage cursor says the work takes a click.
   */
  onWork: boolean
  /**
   * True while the pointer is on the line of an arrow that reaches an open diagram from outside, as far as
   * whoever draws those arrows has said (`setOnRimArrow`): the arrow is what is pointed at, and a press there
   * takes it. No connection dot is offered or taken hold of there.
   */
  onRimArrow: boolean
}

/**
 * True while the connection dots step aside: what the pointer is on stands where a dot does and takes the press
 * there itself (a piece of work of a run, an arrow that reaches an open diagram from outside).
 */
export function dotsStepAside(visuals: Pick<InteractionVisuals, 'onWork' | 'onRimArrow'>): boolean {
  return visuals.onWork || visuals.onRimArrow
}

const NO_GUIDES: readonly GuideLine[] = []

export const useVisuals = create<InteractionVisuals>()(() => ({
  marquee: null,
  guides: NO_GUIDES,
  guidesY: 0,
  ghost: null,
  connection: null,
  pulled: null,
  homeLoopDraft: null,
  dotHostId: null,
  hotDot: null,
  carriedTo: null,
  carriedOnWall: null,
  hotEnd: null,
  litHomeLoopId: null,
  pullCursor: null,
  stagePressed: false,
  onWork: false,
  onRimArrow: false,
}))

export function showGuides(guides: readonly GuideLine[], y: number): void {
  const current = useVisuals.getState()
  if (guides.length === 0 && current.guides.length === 0) return
  useVisuals.setState({ guides: guides.length === 0 ? NO_GUIDES : guides, guidesY: y })
}

export function clearGuides(): void {
  if (useVisuals.getState().guides.length > 0) useVisuals.setState({ guides: NO_GUIDES })
}
