import type { ThreeEvent } from '@react-three/fiber'
import type { ID } from '../../model/types'
import type { PlacingSpec } from '../../store/uiStore'
import * as armed from './armed'
import * as controller from './controller'
import type { PointerSample } from './pointer'

export type { PointerSample } from './pointer'
export { useDotsWords, useDotsWordsOf } from './view/dotsHeldBack'

/**
 * The interaction controller: what happens when the user points at things in the scene.
 * Node and edge meshes forward their pointer events here; they contain no interaction logic themselves.
 *
 * The behaviour lives in this folder:
 *   controller.ts   listeners, the one active gesture, hover, Escape, Option in the 3D view
 *   gestures/       move (with duplicate, zones, snapping, bends, layers seen edge-on), marquee, connect, place
 *   snapping.ts, marquee.ts, zones.ts, pick.ts, dots.ts, ends.ts, edgeBody.ts, rules.ts, cursor.ts   the pure rules, unit-tested
 *   reach.ts        what the pointer can reach right now: the layer rules plus "show only"
 *   armed.ts        which armed shapes stay armed drop after drop ("Shift keeps it armed")
 *   footprint.ts    a shape's outline and standing height as the pointer sees them (artwork included)
 *   visuals.ts      what should be drawn right now (read by InteractionLayer and InteractionOverlay)
 *
 * Two things are the handles module's and are only called from here: the drag of a connector's end
 * (`startEndDrag`, started by a press on the last pixels of an unselected connector) and the rule for where a
 * dropped end attaches (`findLanding`, asked when a new connector is dropped from a connection dot).
 *
 * What else is drawn on the stage says which presses are its own: a handle, the view cube or a layer's name tab
 * with `claimPointer` (and then runs its own drag), the work of a run with `takePress` (a click and nothing more).
 */
export interface InteractionApi {
  nodePointerDown: (e: ThreeEvent<PointerEvent>, nodeId: ID) => void
  nodePointerEnter: (nodeId: ID) => void
  nodePointerLeave: (nodeId: ID) => void
  /** `onItsName`: the clicks went down on the plate that the name of the shape is read on. */
  nodeDoubleClick: (e: ThreeEvent<MouseEvent>, nodeId: ID, onItsName?: boolean) => void
  /** The pointer came onto the plate that the name of a shape is read on, or left it: over it the shape is the one pointed at, whatever is behind the plate. */
  namePointerEnter: (nodeId: ID) => void
  namePointerLeave: (nodeId: ID) => void
  edgePointerDown: (e: ThreeEvent<PointerEvent>, edgeId: ID) => void
  edgePointerEnter: (edgeId: ID) => void
  edgePointerLeave: (edgeId: ID) => void
  edgeDoubleClick: (e: ThreeEvent<MouseEvent>, edgeId: ID) => void
  /**
   * Any other pickable editor object (resize handle, gizmo, view cube, a layer's name tab…) calls this from its
   * pointer-down handler so the canvas-level "pointer went down on empty space" handling ignores that press:
   * a claimed press starts no marquee, clears no selection and, doubled, drops no box.
   */
  claimPointer: (e: ThreeEvent<PointerEvent> | PointerEvent) => void
  /**
   * Something on the stage that takes clicks, cannot be dragged and is not the diagram's own (a piece of work of
   * a run) calls this from its pointer-down handler to take the press. A taken press moves no shape, draws no
   * connection and no marquee, pans nothing, selects nothing and clears no selection; doubled, it opens no text
   * on the shape behind and drops no box. `onClick` runs when it is let go where it went down.
   *
   * False, with nothing done, when the press is not there for the taking (another button, a second finger, a
   * tool other than Select, a stage that takes no input, a press a handle has claimed): the caller
   * then leaves the event alone, and it carries on to what is behind. See `controller.takePress`.
   */
  takePress: (e: ThreeEvent<PointerEvent> | PointerEvent, onClick?: (at: PointerSample) => void) => boolean
  /**
   * Whoever draws the work of a run says how to tell whether a piece of work is under a pointer position, in
   * client pixels (null takes it back). While the pointer is on work no connection dot is taken hold of (the one
   * within its reach is not drawn), and a connector is found only on its line and its label, not in the slack
   * round it: a press on work waiting at a shape's door, beside the connector it came along, is the work's. It
   * pulls no connector out of the shape, selects no connector and takes hold of no connector's end. The stage
   * cursor says "pointer" there. Asked on pointer events and as a gesture ends: keep it cheap.
   */
  setWorkProbe: (probe: ((clientX: number, clientY: number) => boolean) | null) => void
  /**
   * Whoever draws the loops says which drawn loop lies under a pointer position, in client pixels, with the
   * piece of its line there (null takes it back). With the Select tool a click on empty space that lands on such
   * a line picks the loop; a drag from there does what it does on empty space.
   */
  setHomeLoopProbe: (probe: controller.HomeLoopProbe | null) => void
  /**
   * Whoever draws the bands of the Sankeys says which band lies under a pointer position, in client pixels, with
   * the place where the sight meets it (null takes it back). With the Select tool a click on empty space that
   * lands on a band selects its connector, and with Shift adds it or takes it out, as a click on a line does.
   */
  setBandProbe: (probe: controller.BandProbe | null) => void
  /**
   * Press and double click on the text of a loop, from the object of the scene that stands for its plate. Where
   * the press picks the loop it is kept from the shape behind the text and left to the stage, unclaimed; anywhere
   * else it goes on to what is behind.
   */
  homeLoopTextPointerDown: (e: ThreeEvent<PointerEvent>) => void
  homeLoopTextDoubleClick: (e: ThreeEvent<MouseEvent>) => void
}

/**
 * Cancels the pointer gesture in progress (move, marquee, connect, placing a shape…), restoring the document
 * to how it was before the gesture. With no gesture in progress it puts down an armed tool instead (a shape
 * waiting to be placed, the Connect tool) and goes back to selecting. Returns true when there was something
 * to cancel.
 */
export function cancelActiveGesture(): boolean {
  return controller.cancelActiveGesture()
}

/** The loop that a click where the pointer is now would pick, or null: the menu of the stage asks, for a right click. */
export function homeLoopUnderPointer(): ID | null {
  return controller.homeLoopUnderPointer()
}

/** The band of a Sankey whose connector a click where the pointer is now would select, or null: for a right click on a band and for the band that the pointer is over, which is no object of the scene. */
export function bandUnderPointer(): ID | null {
  return controller.bandUnderPointer()
}

export type { StageClick } from './controller'

/**
 * Calls the listener when a press on a shape or a connector of the diagram is let go where it went down, with
 * the Select tool and nothing dragged, after the stage has done what it does with the click (selected what was
 * clicked, or with Shift added it to the selection or taken it out). `node` or `edge` is its id in the diagram
 * on the stage. For a view that goes by what is clicked. Story's recording is the one listener: it does not
 * watch the selection, and it clears it after a click that added to the story (lead-addenda 29 b).
 *
 * Not called for a drag, a marquee, a press on empty space, a press a handle claimed, a press on a piece of
 * work, a press with another tool armed, a press that was called off, or the second click of a double-click
 * (the first is told). Several may listen; one that throws keeps the others from nothing and breaks nothing on
 * the stage. Returns a function that stops the listener.
 */
export function onStageClick(listener: (click: controller.StageClick) => void): () => void {
  return controller.onStageClick(listener)
}

/**
 * True when the place tool stays armed after this spec is dropped (ARCHITECTURE.md 4.18, "Shift keeps it
 * armed"): the stage then drops one on every click until the tool is put down. That is a spec with `keep` set
 * and one that was armed by a press with Shift held on its tile or button (armed.ts). For whoever else drops
 * the armed shape or says what a click will do: ask with the spec in the store (`useUI.getState().placing`).
 */
export function staysArmed(spec: PlacingSpec | null): boolean {
  return armed.staysArmed(spec)
}

export const interaction: InteractionApi = {
  nodePointerDown: controller.nodePointerDown,
  nodePointerEnter: controller.nodePointerEnter,
  nodePointerLeave: controller.nodePointerLeave,
  nodeDoubleClick: controller.nodeDoubleClick,
  namePointerEnter: controller.namePointerEnter,
  namePointerLeave: controller.namePointerLeave,
  edgePointerDown: controller.edgePointerDown,
  edgePointerEnter: controller.edgePointerEnter,
  edgePointerLeave: controller.edgePointerLeave,
  edgeDoubleClick: controller.edgeDoubleClick,
  claimPointer: controller.claimPointer,
  takePress: controller.takePress,
  setWorkProbe: controller.setWorkProbe,
  setHomeLoopProbe: controller.setHomeLoopProbe,
  setBandProbe: controller.setBandProbe,
  homeLoopTextPointerDown: controller.homeLoopTextPointerDown,
  homeLoopTextDoubleClick: controller.homeLoopTextDoubleClick,
}
