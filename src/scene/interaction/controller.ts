import type { ThreeEvent } from '@react-three/fiber'
import { landingAt } from '../../commands/dropRoom'
import { letGoToDropAlone } from '../../commands/place'
import { isTextInput, runCommand } from '../../commands/registry'
import { RENAME } from '../../commands/renameId'
import { endTextSelection } from '../../commands/textSelection'
import { dragOfShapes, getRoutes } from '../../geometry/routing'
import { leftDragOnEmpty } from '../../pointer/gestures'
import { nodeBaseY, pointInFootprint } from '../../model/geometry'
import { pressPicks } from '../../model/group'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { isNodeEditable, layerElevation } from '../../model/layers'
import type { ID, Vec2, Vec3 } from '../../model/types'
import { isStickyNote } from '../../model/noteDoc'
import { wordsAreAll } from '../../model/wordsAreAll'
import { apartOnStage } from '../../store/apartOnStage'
import { getDoc, useDoc } from '../../store/docStore'
import type { DocState } from '../../store/docStore'
import { isLayerInert, isNodeShown } from '../../store/selectors'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { escLetGo, nameLeads } from '../../ui/chrome/leanPlace'
import { isFileShape } from '../../ui/fileShape/fileShape'
import { NOTE_EDIT } from '../../ui/noteDoc/noteDocCommands'
import { EDIT_OPTIONS } from '../../ui/shapeOptions/commands'
import { gesturesInUse } from '../../ui/settings/choices'
import { bridge, worldToScreen } from '../bridge'
import { goInsideByPress } from '../../ui/linked/goInside'
import { pullAt, pullCursor, startEndDrag, startLinePull } from '../handles/edgeDrags'
import { layLoopPoint, loopLinePullAt, startLoopLinePull } from '../handles/loopPoints'
import type { LoopLinePull } from '../handles/loopPoints'
import { useHandleState } from '../handles/handleStore'
import { startLabelDrag } from '../handles/labelDrag'
import { pixelScale } from '../handles/pointer'
import { alongTheStack } from '../layerCarry/carry'
import { pointerOnModel } from '../miniature/state'
import { nameOnRay } from '../stage/sheets/tabHit'
import { keepArmed, pressKeepsArmed } from './armed'
import { addBoxAt, layerPointAt, sayNoSpot } from './create'
import type { DotSide } from './dots'
import { nearDots, offersDots } from './dotsUp'
import { onConnectorOverWork, onDrawnConnector, onLabel } from './edgeBody'
import { endAt } from './ends'
import type { EdgeEndName } from './ends'
import type { Gesture } from './gesture'
import { createConnectGesture } from './gestures/connect'
import { createHomeLoopGesture } from './gestures/homeLoop'
import { createHoldGesture, createTapGesture, withTap } from './gestures/hold'
import { createMarqueeGesture, emptyPressIsClick } from './gestures/marquee'
import { createMoveGesture } from './gestures/move'
import { createPlaceGesture, dropArmedShape } from './gestures/place'
import { isModifierKey } from './keys'
import { frontmostHover, pickNode, rayHitsNode, rayToPolyline, shapeInFrontOf, shapeKeepsPointer } from './pick'
import { dragThreshold, isPrimaryPress, modsOf, planePoint, pressOf, rayAt, sampleOf, travelled } from './pointer'
import type { Mods, PointerSample, PressInfo } from './pointer'
import { edgeReacts, nodeReacts } from './reach'
import { afterRest } from './roomGlide'
import { isOnStage, isOverStage, setStageElement } from './stage'
import { handPoints, viewMovedSinceHand } from './viewAtHand'
import { clearGuides, dotsStepAside, useVisuals } from './visuals'
import { onZoneTitle } from './zones'

/**
 * The interaction controller: one place that turns pointer and key events on the stage into gestures.
 *
 * HOW EVENTS ARRIVE
 * - Shapes, connectors, handles and connection dots are objects in the scene. react-three-fiber listens on the
 *   element that wraps the canvas and calls their handlers; those call in here (`nodePointerDown`, `claimPointer`…)
 *   and the DOM event they came from is remembered as claimed.
 * - The stage element is an ancestor of that wrapper, so its own bubbling listeners run afterwards for the same
 *   event. A press that reaches them unclaimed went down on empty space.
 * - Once a gesture is under way it is fed from capturing listeners on the window: nothing on the page can
 *   swallow a move or a release, wherever the pointer wanders.
 *
 * At most one gesture is active. While it owns the pointer the camera's own input is switched off. A finger on
 * a shape is the exception: the camera keeps hearing of it until it starts to drag, because it may be the first
 * finger of a pinch, and the camera can only make a pinch of fingers it has seen land.
 *
 * WHAT REACTS
 * Content on a layer that is hidden, locked or inert (out of focus, or ghosted by the dive), and content that
 * "show only" has taken off the stage, is not there as far as the pointer goes: it is not hovered, pressed,
 * caught by the marquee, lined up with or connected to, and a press on it carries on to whatever lies behind
 * (rules.ts, reach.ts). While one diagram is being swapped for another (`useUI.diagramTransition`) or a capture
 * is rendering, the stage takes no input at all.
 *
 * OPTION IN THE 3D VIEW
 * The pointer map (ARCHITECTURE.md 4.4) gives Option + drag two meanings: it orbits the 3D view, and it
 * duplicates a dragged shape. In the 3D view the first wins wherever the press lands, on a shape and on a
 * connector as much as on empty space: it is the left button's way to orbit (the right button's drag is the
 * other, wherever it begins), and there the pointer is on a shape most of the time. A shape is duplicated
 * there by holding Option once the drag is under way (which works in the flat view too, see gestures/move.ts).
 * In the flat view Option-drag on a shape duplicates it as ever.
 */

let active: Gesture | null = null
/** The DOM event of the press the active gesture is acting on: the one that started it, or its latest click. */
let startedBy: Event | null = null
/** The DOM event most recently claimed by an object in the scene. */
let claimed: Event | null = null
/**
 * The DOM event most recently claimed by something that is not this module's to call off: a handle, the view
 * cube, a layer's name tab, a piece of work of a run. (A shape or a connector claims its press too, but what
 * this module began on it can still be called off for whoever takes the press after all.)
 */
let claimedOutside: Event | null = null
/** The DOM events of the last two presses of the main button, the latest last: a double-click is made of them. */
let lastPresses: [Event | null, Event | null] = [null, null]
/** The picked loop on whose line each of those two presses went down, null for a press anywhere else: two clicks bend a loop only where the first went down on its line too, and it was picked before that. */
let pickedLinePresses: [ID | null, ID | null] = [null, null]
/** The presses that were taken for a piece of work of a run (`takePress`). */
const takenPresses = new WeakSet<Event>()
/** Tells whether a piece of work of a run is under a pointer position. Set by whoever draws the work. */
let workProbe: ((clientX: number, clientY: number) => boolean) | null = null
let homeLoopProbe: HomeLoopProbe | null = null
/** The probe of loops has failed and that was said: a probe that fails at every ask is said once. */
let homeLoopProbeFailed = false
let bandProbe: BandProbe | null = null
/** The wait for the pointer to rest before it is asked which loop is under it: the call ends the wait. */
let lightWait: (() => void) | null = null
/** Where the pointer rested when the loop that is lit was found under it. */
let litAt: PointerSample | null = null
/** A loop under a press, with the trip of its line there. */
interface PressedLoop {
  id: ID
  trip: HomeLoopTrip
}
/** The loop on whose line the latest press on the stage went down, with the DOM event of that press: a double-click there opens the text of that trip. */
let loopPress: { event: Event; loop: PressedLoop } | null = null
/** The latest press of the stage where it went down on a band of a Sankey: two clicks there open the amount of that band. */
let bandPress: { event: Event; band: ID } | null = null
/** Whether each of the last two presses on the stage went down on empty space: a double-click needs both. */
let emptyPresses: [boolean, boolean] = [false, false]
/** The DOM event of the press most recently counted as one on empty space. */
let emptyPressEvent: PointerEvent | null = null
let pressBeganOnStage = false
/** Whether the press in progress began on something button-like (a shape in the rail or the library). */
let pressBeganOnButton = false
let pressBeganAt = 0
let armedAt = -1
/** True from a press anywhere on the page until it is let go, taken away or left behind by the window. */
let pressIsDown = false
/**
 * True while a press that keeps what it arms armed is going on (Shift held, on a tile or a button: armed.ts):
 * from the moment it lands until its click has been delivered, with no key in between. A shape that is armed
 * while this holds was armed by that press: a tile arms its shape as the press lands (so it can be carried
 * onto the stage), a family's button on the click. Whatever is armed later, by a script or an agent, was not.
 */
let keepingPress = false
/** The timer that ends such a press when no click of its own does: it was let go somewhere else. */
let keepingPressEnds: number | null = null

/** A click on a shape or a connector of the diagram, as whoever listens for them is told of it (`onStageClick`). */
export interface StageClick {
  /** The shape that was clicked, … */
  node?: ID
  /** … or the connector. */
  edge?: ID
  /** Whether Shift was held as the press went down. */
  shift: boolean
}
const clickListeners = new Set<(click: StageClick) => void>()
/**
 * The press in progress on a shape or a connector, with the Select tool, for as long as it can still end as a
 * click: nothing has called it off or claimed it, and the pointer has not travelled.
 */
let pressedOn: { press: PressInfo; click: StageClick } | null = null
/** The click a press has just ended as, until its listeners have been told (`tellClickSoon`). */
let clickToTell: { click: StageClick; timer: number } | null = null

const NO_MODS: Mods = { shift: false, alt: false, mod: false }
/** Last known pointer position and modifier keys, for anything that must react without a pointer event. */
const pointer = { x: 0, y: 0, known: false, mods: NO_MODS }

/** Shapes and connectors the scene reports the pointer to be over, in the order it entered them. */
const enteredNodes = new Set<ID>()
const enteredEdges = new Set<ID>()
/** The shape on the plate of whose name the pointer is. */
let enteredName: ID | null = null

/* ------------------------------------------------------------ gestures */

function setCameraInput(enabled: boolean): void {
  bridge.camera?.setInputEnabled(enabled)
}

/** True while this module has the camera's input switched off for the gesture in progress. */
let cameraHeld = false

/**
 * Switches the camera off for the active gesture once it owns the camera. Most gestures do from the press on;
 * a finger on a shape only when it starts to drag (see the gestures), so this is asked again after every move.
 */
function holdCameraIfOwned(): void {
  if (!active?.ownsCamera || cameraHeld) return
  cameraHeld = true
  setCameraInput(false)
}

/**
 * Hands the drag of a left press to the camera where the person's table of gestures (src/pointer/gestures.ts)
 * gives that press the pan or the orbit, and says whether it did. The press decides: Cmd or Ctrl pressed or
 * let go in mid drag changes nothing.
 */
function handsToCamera(press: PressInfo): boolean {
  const does = leftDragOnEmpty(gesturesInUse(), press.mods.mod)
  if (does === 'box') return false
  bridge.camera?.leftDragMoves?.(does)
  return true
}

/**
 * Makes `gesture` the one in progress. `holdsCameraNow: false` leaves the camera listening at the press, for a
 * press that may be called off before it drags anything: the camera is switched off as soon as the gesture moves.
 */
function start(gesture: Gesture, by: Event, holdsCameraNow = true): void {
  active = gesture
  startedBy = by
  if (holdsCameraNow) holdCameraIfOwned()
  publishHover()
}

function end(): void {
  const gesture = active
  if (!gesture) return
  active = null
  startedBy = null
  const ui = useUI.getState()
  // Only take down a gesture this module put up (a finger on empty space leaves the camera's own pan alone).
  if (ui.gesture === 'move' || ui.gesture === 'marquee' || ui.gesture === 'connect' || ui.gesture === 'homeLoop') ui.setGesture(null)
  // A capture that began meanwhile has switched the camera off for its own reasons: that is not ours to undo.
  if (cameraHeld && !ui.exporting) setCameraInput(true)
  cameraHeld = false
  try {
    // Nobody was asked where the work is while the gesture had the pointer.
    refreshOnWork()
  } finally {
    publishHover()
    refreshGhost()
  }
}

function abort(): void {
  // Whatever is called off was no click.
  pressedOn = null
  if (!active) return
  active.cancel()
  clearGuides()
  end()
}

/**
 * The gesture cannot go on (the window lost focus, another drawing came onto the stage): let it keep or drop
 * what it has done, then end it. The button may still be down: the release that follows finds nothing in hand.
 */
function interrupt(): void {
  pressedOn = null
  if (!active) return
  active.interrupt()
  clearGuides()
  end()
}

/**
 * Runs a step of the active gesture. A gesture that throws must not leave the app stuck mid-drag, with the
 * camera switched off and an undo step left open: it is cancelled, and the error goes on to be reported.
 */
function step<T>(run: (gesture: Gesture) => T): T | undefined {
  if (!active) return undefined
  try {
    return run(active)
  } catch (error) {
    try {
      active.cancel()
    } catch {
      // Whatever broke the gesture may break its cancellation too; ending it is what matters.
    }
    clearGuides()
    end()
    throw error
  }
}

function release(e: PointerEvent): void {
  const outcome = step((gesture) => gesture.release(sampleOf(e)))
  if (outcome === 'done') end()
  // Waiting for a second click: hand the camera back so the view can be moved to reach the other shape.
  else if (outcome === 'pending') {
    cameraHeld = false
    setCameraInput(true)
  }
}

function pressAgain(e: PointerEvent): void {
  if (!active?.press) return
  startedBy = e
  step((gesture) => gesture.press?.(e.pointerId, sampleOf(e)))
  holdCameraIfOwned()
}

/**
 * Cancels the pointer gesture in progress (move, marquee, connect, placing a shape…), restoring the document
 * to how it was before the gesture; failing that, puts an armed tool (a shape to place, the Connect tool) down
 * and goes back to selecting. Returns true when there was something to cancel.
 */
export function cancelActiveGesture(): boolean {
  const ui = useUI.getState()
  pressedOn = null
  if (active) {
    abort()
    // A press with an armed shape is one thing to the person: Escape drops both.
    if (ui.tool === 'place') ui.setTool('select')
    return true
  }
  if (ui.tool === 'place' || ui.tool === 'connect') {
    ui.setTool('select')
    return true
  }
  return false
}

/* --------------------------------------------------------------- hover */

/**
 * True while the stage is not the person's to touch: a capture is rendering it, or a shape is exploding into
 * its diagram (or a diagram collapsing back into its shape) and what is on the stage is about to be swapped.
 */
function stageBusy(ui: UIState): boolean {
  return ui.exporting || ui.diagramTransition !== null
}

/** True for a shape that offers its dots now: one that takes a connector. */
function connectable(id: ID): boolean {
  const doc = withShapesOnStage(getDoc())
  const node = doc.nodes[id]
  return !!node && offersDots(doc, node)
}

function hoverAllowed(ui: UIState): boolean {
  if (active || ui.gesture !== null || stageBusy(ui)) return false
  return ui.tool === 'select' || ui.tool === 'connect'
}

function dotsAllowed(ui: UIState): boolean {
  // A name being typed is no reason, on its own shape either (`offersDots`).
  if (active || ui.tool !== 'select' || ui.gesture !== null || stageBusy(ui) || ui.presenting) return false
  // On a piece of work the work is what is pointed at, and on an arrow from outside the arrow: a dot there
  // would take the press meant for it.
  return !dotsStepAside(useVisuals.getState())
}

/**
 * In front of a room the stage shows no mark of the editor on a connector: no end lights up under the pointer
 * to be taken hold of, and the pointer does not say what a pull on the line would do.
 */
function connectorMarksAllowed(ui: UIState): boolean {
  return !ui.presenting
}

/**
 * Asks whether the pointer is on a piece of work of a run, where it is now. Called as each pointer event
 * arrives, ahead of the scene's own handling of that event, so that the connection dots and the connectors have
 * stepped aside by the time the scene looks for what is under the pointer; and as a gesture ends, since nobody
 * was asked while it had the pointer. Only the Select tool points at work (`takePress`).
 */
function refreshOnWork(): void {
  const ui = useUI.getState()
  const asked = pointer.known && !active && ui.tool === 'select' && !stageBusy(ui)
  const on = asked && workUnderPointer()
  if (on === useVisuals.getState().onWork) return
  useVisuals.setState({ onWork: on })
  // Which connector is hovered depends on it (`workCovers`), and so does which shape shows its dots.
  if (enteredEdges.size > 0) publishHover()
  else refreshDotHost()
}

function workUnderPointer(): boolean {
  const probe = workProbe
  if (!probe) return false
  try {
    return probe(pointer.x, pointer.y)
  } catch (error) {
    // A probe that throws would throw again on every pointer event: it is let go of, and the error goes on to be reported.
    workProbe = null
    throw error
  }
}

/** True while the pointer is close enough to a shape to be on its way to one of its dots. */
function pointerNearDots(id: ID): boolean {
  if (!pointer.known) return false
  const doc = withShapesOnStage(getDoc())
  const node = doc.nodes[id]
  return !!node && nearDots(doc, node, { x: pointer.x, y: pointer.y })
}

/**
 * Decides which shape shows connection dots because of the pointer: the hovered one, or the one the pointer
 * just left while it is still within reach of its dots (they sit outside the shape, so the pointer has to
 * cross a gap where nothing is hovered to get to them).
 *
 * The dots are offered to a hand that points (viewAtHand.ts): a click on one adds a shape. So where the view
 * has moved under the pointer since the hand last moved it, no shape becomes the host (the view carried it
 * there: the glide after a drag is let go, a zoom, a move by a key), the host the hand appointed stays only
 * while it is still the shape under the pointer, and a lit dot or a way to one keeps nothing: the view left
 * them behind. The hand's next move judges anew (`onPointerMove`).
 */
function refreshDotHost(): void {
  const ui = useUI.getState()
  const visuals = useVisuals.getState()
  const allowed = dotsAllowed(ui)
  let host: ID | null = null
  if (allowed) {
    const previous = visuals.dotHostId
    const pointed = ui.hoveredNodeId && connectable(ui.hoveredNodeId) ? ui.hoveredNodeId : null
    const carried = viewMovedSinceHand()
    if (pointed) host = !carried || pointed === previous ? pointed : null
    else if (!carried && previous && connectable(previous) && (visuals.hotDot?.nodeId === previous || pointerNearDots(previous))) host = previous
  }
  // Dots that are not drawn cannot be under the pointer (their meshes go away without a pointer-out).
  const hotDot = allowed ? visuals.hotDot : null
  if (host !== visuals.dotHostId || hotDot !== visuals.hotDot) useVisuals.setState({ dotHostId: host, hotDot })
}

/**
 * True when the piece of work, the shape or the name of a layer under the pointer, and not that connector, would
 * take a press where the pointer is now.
 */
function covered(edgeId: ID): boolean {
  return pointer.known && (workCovers(edgeId) || shapeCovers(edgeId, pointer.x, pointer.y) || nameCovers(pointer.x, pointer.y))
}

/** True while the pointer is on the plate of the name of a shape that reacts: the plate is drawn over the shapes and the connectors, so what is behind it is not pointed at. */
function nameReacts(): boolean {
  if (enteredName === null) return false
  const doc = withShapesOnStage(getDoc())
  const node = doc.nodes[enteredName]
  return !!node && nodeReacts(doc, node)
}

function publishHover(): void {
  const ui = useUI.getState()
  let next: { nodeId: ID | null; edgeId: ID | null } = { nodeId: null, edgeId: null }
  if (hoverAllowed(ui) && nameReacts()) next = { nodeId: enteredName, edgeId: null }
  else if (hoverAllowed(ui) && enteredNodes.size + enteredEdges.size > 0) {
    // What is in front where the pointer is, is reckoned from the shapes as the stage draws them.
    const doc = withShapesOnStage(getDoc())
    for (const id of enteredNodes) if (!doc.nodes[id]) enteredNodes.delete(id)
    for (const id of enteredEdges) if (!doc.edges[id]) enteredEdges.delete(id)
    // Asked for at the first connector whose line is read: none where no connector is under the pointer. The
    // lines as they are drawn: those are what the pointer is over.
    let routes: ReturnType<typeof getRoutes> | undefined
    next = frontmostHover({
      doc,
      inert: isLayerInert,
      ray: pointer.known ? rayAt(pointer.x, pointer.y) : null,
      // What "show only" has taken off the stage is not there to be hovered, whatever the scene still reports.
      nodeIds: [...enteredNodes].filter((id) => nodeReacts(doc, doc.nodes[id])),
      // Connectors are not something the Connect tool can start from or land on. Nor is one hovered where a
      // press would go to the shape under the pointer instead (see `shapeCovers`).
      edgeIds: ui.tool === 'select' ? [...enteredEdges].filter((id) => edgeReacts(doc, doc.edges[id]) && !covered(id)) : [],
      routeOf: (id) => (routes ??= dragOfShapes.drawn(doc)).get(id)?.samples,
    })
  }
  if (ui.hoveredNodeId !== next.nodeId || ui.hoveredEdgeId !== next.edgeId) ui.setHovered(next)
  refreshDotHost()
  refreshHotEnd()
}

/* ------------------------------------------------------ connector ends */

/**
 * The end of a connector under a pointer position: its last few pixels on screen (ARCHITECTURE.md 4.14). A
 * press is answered by the router's own line; a pointer at rest (`asDrawn`) by the line as it is drawn.
 */
function endUnder(edgeId: ID, clientX: number, clientY: number, asDrawn = false): EdgeEndName | null {
  const doc = apartOnStage(getDoc())
  const route = (asDrawn ? dragOfShapes.drawn(doc) : getRoutes(doc)).get(edgeId)
  if (!route || route.points.length < 2) return null
  const source = worldToScreen(route.points[0])
  const target = worldToScreen(route.points[route.points.length - 1])
  if (!source || !target || source.behind || target.behind) return null
  // For very short connectors: the plate of the connector's text is
  // drawn over its line, so on the plate no end is under the pointer, however near the line's end the plate
  // lies. A press there is the text's and no end is lit. What is seen on top takes the press.
  const at = connectorUnder(edgeId, clientX, clientY)
  if (at && onLabel(at.drawn.edge, at.fromLabel)) return null
  return endAt(source, target, { x: clientX, y: clientY })
}

/**
 * True when the pointer is on a shape there and not on the connector, although the scene reports it within reach
 * of the connector. The scene offers a connector a generous pick area, and its ends reach further still; at a
 * low zoom that covers much of the face of the shape the connector ends on. Over a shape, and over the name
 * written under one, the connector counts only where it is drawn, and in front of the shape (pick.ts
 * `shapeKeepsPointer`, edgeBody.ts): anywhere else the press is the shape's (its body must always move it, a
 * click on its name selects it), and is let through to it.
 */
function shapeCovers(edgeId: ID, clientX: number, clientY: number): boolean {
  const at = connectorUnder(edgeId, clientX, clientY)
  if (!at) return false
  const { doc, drawn, fromLabel } = at
  return shapeKeepsPointer(
    doc,
    at.ray,
    at.line,
    (n) => nodeReacts(doc, n),
    (approach) => onDrawnConnector(drawn, approach, pixelScale(approach.point), fromLabel),
    // The name under a shape counts like its body, where the scene says the pointer is on that shape.
    (n) => enteredNodes.has(n.id),
  )
}

/**
 * True when the pointer is on the name of a layer there: on the plate of its name tab itself, with no shape in
 * front of the plate. A connector's line can run across a name on the screen (a name hangs outside its sheet,
 * over the room of the layers under it), and the scene then finds the connector's pick area a hair before the
 * plate. On the plate the press is the name's, as the hand cursor there says: a connector is not hovered, lit or
 * pressed there and lets the press through to the name. Beside the plate, in the few pixels by which a tab
 * forgives a near miss, the connector is what it is everywhere. Where a shape stands in front of the name, the
 * shape is what is seen and the name covers nothing. A name tab that takes no pointer (the Hand tool, in front
 * of a room, the flat view) says no plate (stage/sheets/tabHit.ts `nameOnRay`).
 */
function nameCovers(clientX: number, clientY: number): boolean {
  const ray = rayAt(clientX, clientY)
  const name = ray && nameOnRay(ray)
  if (!ray || !name) return false
  const doc = withShapesOnStage(getDoc())
  const front = pickNode(doc, ray, (n) => nodeReacts(doc, n))
  // A zone is a see-through backdrop: a name behind one is seen.
  if (!front || front.kind === 'zone') return true
  const met = rayHitsNode(ray, front, nodeBaseY(doc, front))
  return met === null || met >= name.distance
}

/** A connector as the rules for what covers it need it: the pointer ray, its line, and what is drawn of it. */
function connectorUnder(edgeId: ID, clientX: number, clientY: number) {
  const doc = withShapesOnStage(getDoc())
  const edge = doc.edges[edgeId]
  const ray = rayAt(clientX, clientY)
  // Where the connector is drawn: the scene found it by its drawn line, also while the routes of a drag of many
  // shapes are still worked out in parts.
  const route = dragOfShapes.drawn(doc).get(edgeId)
  if (!edge || !ray || !route || route.points.length < 2) return null
  const line = route.samples.length >= 2 ? route.samples : route.points
  const drawn = { edge, source: route.points[0], target: route.points[route.points.length - 1] }
  // Where the pointer is from the middle of the connector's label, which is part of what is drawn of it.
  const label = worldToScreen(route.labelAt)
  const scale = pixelScale(route.labelAt)
  const fromLabel = label && !label.behind ? { across: (clientX - label.x) * scale, up: (clientY - label.y) * scale } : null
  return { doc, ray, route, line, drawn, fromLabel }
}

/**
 * True when the pointer is on a piece of work of a run and not on that connector, although the scene reports it
 * within reach of the connector. Work rides on connectors and waits in line right beside them, and in the 3D
 * view the scene finds the connector's generous pick area a hair before the tile that is drawn there, on the
 * side of the tile that faces the line. So on work, as over a shape (`shapeCovers`), a connector is only as big
 * as it looks, and here with nothing to spare (edgeBody.ts `onConnectorOverWork`). Anywhere else on the tile the
 * press, the hover and the double-click go on to the work (`takePress`), and no end of the connector is lit or
 * taken hold of.
 *
 * Asked for where the pointer is: that is where the work was looked for (`refreshOnWork`).
 */
function workCovers(edgeId: ID): boolean {
  if (!pointer.known || !useVisuals.getState().onWork) return false
  const at = connectorUnder(edgeId, pointer.x, pointer.y)
  if (!at) return false
  const approach = rayToPolyline(at.ray, at.line)
  return !approach || !onConnectorOverWork(at.drawn, approach, at.fromLabel)
}

/** True when a press on that connector would take hold of one of its ends rather than just select it. */
function endsAreLive(ui: UIState, edgeId: ID): boolean {
  // A selected connector has handles on its ends, and those take the press themselves.
  return ui.tool === 'select' && !ui.selection.edgeIds.includes(edgeId)
}

/**
 * Lights the end of the hovered connector that a press would take hold of, so that it can be seen to be
 * something to grab before it is grabbed.
 */
function refreshHotEnd(): void {
  const ui = useUI.getState()
  let hot: { edgeId: ID; end: EdgeEndName } | null = null
  const edgeId = ui.hoveredEdgeId
  if (edgeId && pointer.known && connectorMarksAllowed(ui) && endsAreLive(ui, edgeId) && !covered(edgeId)) {
    const end = endUnder(edgeId, pointer.x, pointer.y, true)
    if (end) hot = { edgeId, end }
  }
  const shown = useVisuals.getState().hotEnd
  if (hot?.edgeId !== shown?.edgeId || hot?.end !== shown?.end) useVisuals.setState({ hotEnd: hot })
  refreshPull(ui, hot !== null)
}

/**
 * The pointer says beforehand what a pull on the hovered connector's line would do there (the two-way arrow
 * square to a leg that would slide, `move` where a bend point would be made): worked out for where the pointer
 * is, beyond the connector's ends and off its label's plate. Where nothing can be pulled the connector keeps the
 * cursor it has.
 */
function refreshPull(ui: UIState, onEnd: boolean): void {
  let cursor: string | null = null
  const edgeId = ui.hoveredEdgeId
  if (edgeId && !onEnd && pointer.known && connectorMarksAllowed(ui) && ui.tool === 'select' && !stageBusy(ui) && !covered(edgeId)) {
    const at = connectorUnder(edgeId, pointer.x, pointer.y)
    const edge = at?.doc.edges[edgeId]
    if (at && edge && !onLabel(edge, at.fromLabel) && !endUnder(edgeId, pointer.x, pointer.y, true) && !orbitsNow(ui)) {
      cursor = pullCursor(pullAt(at.doc, edgeId, at.ray, at.route), ui.viewMode === '2d')
    }
  }
  if (useVisuals.getState().pullCursor !== cursor) useVisuals.setState({ pullCursor: cursor })
}

/** Option held in the 3D view: a drag there is the camera's, wherever it starts. */
function orbitsNow(ui: UIState): boolean {
  return ui.viewMode === '3d' && pointer.mods.alt
}

/**
 * The scene drops its own hover records without telling us when a hovered object is removed or rebuilt.
 * Once it reports nothing under the pointer at all, anything we still hold is stale.
 */
function dropStaleHover(): void {
  if (enteredNodes.size + enteredEdges.size === 0 && enteredName === null) return
  const hovered = bridge.root?.internal.hovered
  if (!hovered || hovered.size > 0) return
  enteredNodes.clear()
  enteredEdges.clear()
  enteredName = null
  publishHover()
}

function enter(set: Set<ID>, id: ID): void {
  // Re-inserting moves it to the end: the order records what was entered last.
  set.delete(id)
  set.add(id)
  publishHover()
}

function leave(set: Set<ID>, id: ID): void {
  if (set.delete(id)) publishHover()
}

/* ------------------------------------------------------ placement ghost */

function refreshGhost(): void {
  const ui = useUI.getState()
  let ghost: Vec2 | null = null
  if (ui.tool === 'place' && ui.placing && !stageBusy(ui) && pointer.known && isOverStage(pointer.x, pointer.y)) {
    ghost = landingAt(ui.placing, ui.activeLayerId, pointer.x, pointer.y, pointer.mods)
  }
  const shown = useVisuals.getState().ghost
  if (ghost?.x !== shown?.x || ghost?.z !== shown?.z) useVisuals.setState({ ghost })
}

/**
 * The camera moved without the pointer moving (wheel zoom, a key, an animation): whatever follows the pointer
 * in world space has to be worked out again for the same pixel.
 */
export function cameraMoved(): void {
  // The view moved the loop away from under a pointer at rest.
  goDark()
  if (!pointer.known) return
  if (active) {
    if (active.pending) step((gesture) => gesture.move({ clientX: pointer.x, clientY: pointer.y, mods: pointer.mods }))
    return
  }
  refreshGhost()
  refreshOnWork()
  if (useVisuals.getState().dotHostId) refreshDotHost()
}

/* ---------------------------------------------- calls from scene objects */

function claim(e: Event): void {
  claimed = e
}

/** Option + drag orbits the 3D view wherever the press lands (see the note at the top of this file). */
function orbits(ui: UIState, e: PointerEvent): boolean {
  return ui.viewMode === '3d' && e.altKey
}

/**
 * Press on a shape.
 *
 * A press while a label is being typed is like any other: the editor has already written the text (it hears of
 * the press first, see overlay/editorSession.ts), and the press goes on to select and drag what it landed on.
 */
export function nodePointerDown(e: ThreeEvent<PointerEvent>, nodeId: ID): void {
  const native = e.nativeEvent
  if (native === claimed || !isPrimaryPress(native)) return
  const ui = useUI.getState()
  const doc = getDoc()
  const node = doc.nodes[nodeId]
  // Not ours to take: the camera pans (the Hand tool) or the press drops the armed shape wherever it lands.
  if (!node || stageBusy(ui) || ui.tool === 'hand' || ui.tool === 'place') return
  // Content that does not react (its layer is locked, out of focus or a ghost, or it is not shown) lets the
  // press through to whatever is behind it: a shape that does react, a layer's name tab, or empty space.
  if (!nodeReacts(doc, node)) return
  e.stopPropagation()
  claim(native)
  if (active) {
    if (active.pending) pressAgain(native)
    return
  }
  const press = pressOf(native)
  if (ui.tool === 'select') pressedOn = { press, click: { node: nodeId, shift: press.mods.shift } }
  /** The press as a click, where its drag is the view's: it selects like any other, a shape of a group with its group. */
  const select = (): void => {
    const now = useUI.getState()
    const here = getDoc()
    const picked = now.selection.nodeIds
    // Shift takes a selected shape off, alone; one that is not selected it adds, with its group.
    if (press.mods.shift && picked.includes(nodeId)) now.select({ nodeIds: [nodeId] }, { toggle: true })
    else now.select({ nodeIds: pressPicks(here, picked, nodeId, (id) => nodeReacts(here, here.nodes[id])) }, { additive: press.mods.shift })
    now.setActiveLayer(node.layerId)
  }
  // The camera orbits with this press; if it turns out to be a click, it selects.
  if (orbits(ui, native)) start(createTapGesture(press, ui.tool === 'select' ? select : () => {}), native)
  // With Mod held at the press the Connect tool draws a loop out of the shape, as a connection dot does.
  else if (ui.tool === 'connect') start(press.mods.mod ? createHomeLoopGesture(press, { nodeId, side: null }, abort) : createConnectGesture(press, { nodeId, side: null }), native)
  // A shape that is itself locked is ground to a drag and a shape to a tap (a left drag on empty space
  // pans, and what a person locks is meant to stand still under the hand). Where the
  // person's table gives this press's drag to the view, the view moves, and a tap selects the shape, so that it
  // can be unlocked. Where the table gives it the box, the move gesture draws the box, as it always did. A
  // finger moves the view by the camera's own touch map and is never handed over.
  else if (!isNodeEditable(doc, node) && native.pointerType !== 'touch' && handsToCamera(press)) start(createTapGesture(press, select), native)
  // In front of a room the press is taken next, on the window (src/commands/presentPointer.ts, `takePress`): this
  // move is called off there and the drag handed to the view. So the camera stays on at the press: it lets go
  // for good of a press it was switched off under, and the view would stand still under a drag begun on a shape.
  else start(alongTheStack(press, nodeId, createMoveGesture(press, nodeId, e.point ? e.point.y : null)), native, !ui.presenting)
}

/**
 * Press on a connector: selects it. On the last few pixels of a connector that is not selected yet the press
 * also takes hold of that end, so it can be dragged to another spot or another shape in the same gesture
 * (ARCHITECTURE.md 4.14); the drag itself is the handles module's, the very one its end handles start.
 *
 * Anywhere else on its line the press can pull the line, once it travels: a bend point where it was grabbed,
 * or the leg under the pointer slid (handles/edgeDrags.ts `startLinePull`). A press that does not travel is a
 * click, and two are the double click that opens its options. With a finger only a connector that is selected
 * already is pulled: on one that is not, a finger's drag pans. A press on the label's plate is the label's: it
 * is never a pull and takes hold of no end, however near the line's end the plate lies (`endUnder`: what is seen
 * on top takes the press); once it travels it slides the label along its line (handles/labelDrag.ts). Nor is a
 * press with Shift (it builds a selection) or with Option held a pull.
 */
export function edgePointerDown(e: ThreeEvent<PointerEvent>, edgeId: ID): void {
  const native = e.nativeEvent
  if (native === claimed || !isPrimaryPress(native)) return
  const ui = useUI.getState()
  const doc = getDoc()
  const edge = doc.edges[edgeId]
  if (!edge || stageBusy(ui) || ui.tool !== 'select') return
  // Not there for the pointer, or under a shape, a piece of work or the name of a layer where the pointer is: the
  // press goes on to what is behind.
  if (!edgeReacts(doc, edge) || workCovers(edgeId) || shapeCovers(edgeId, native.clientX, native.clientY) || nameCovers(native.clientX, native.clientY)) return
  e.stopPropagation()
  claim(native)
  if (active) return
  const press = pressOf(native)
  const pressed = { press, click: { edge: edgeId, shift: press.mods.shift } }
  if (orbits(ui, native)) {
    pressedOn = pressed
    start(
      createTapGesture(press, () => useUI.getState().select({ edgeIds: [edgeId] }, { toggle: press.mods.shift })),
      native,
    )
    return
  }
  // Shift builds a selection of several things, and those have no end handles to take hold of.
  const end = !native.shiftKey && endsAreLive(ui, edgeId) ? endUnder(edgeId, native.clientX, native.clientY) : null
  const before = { nodeIds: [...ui.selection.nodeIds], edgeIds: [...ui.selection.edgeIds] }
  const wasSelected = ui.selection.edgeIds.includes(edgeId)
  ui.select({ edgeIds: [edgeId] }, { toggle: native.shiftKey })
  const heldByEnd = !!end && takeEnd(e, edgeId, end)
  let heldByPull = false
  if (!heldByEnd && !native.shiftKey && !native.altKey) {
    const at = connectorUnder(edgeId, native.clientX, native.clientY)
    if (at && onLabel(edge, at.fromLabel)) {
      // The label's plate: never a pull on the line. Once the press travels it slides the label along its line
      // (handles/labelDrag.ts); let go where it went down it is the click that selects, and two are the double
      // click that types. A finger drags the label of a connector that is selected already, as it pulls a line.
      if (native.pointerType !== 'touch' || wasSelected) heldByPull = startLabelDrag(e, edgeId) === true
    } else if ((native.pointerType !== 'touch' || wasSelected) && !endUnder(edgeId, native.clientX, native.clientY)) {
      heldByPull = takePull(e, edgeId)
    }
  }
  // Let go where it went down, it is a click on the connector, whoever holds the press until then. (Noted
  // once the end's drag has taken it: taking it is a claim, and a claim calls off what was noted before.)
  pressedOn = pressed
  if (heldByEnd || heldByPull) return
  // Called off while still only a press (the first finger of what turned out to be a pinch): nothing was selected.
  start(
    createHoldGesture(press, () => useUI.getState().select(before)),
    native,
  )
}

/**
 * Hands a press on a connector's end to the handles module's end drag. True when that drag has the press: it
 * then owns the pointer until release (a press that never travels changes nothing, so a click only selects).
 */
function takeEnd(e: ThreeEvent<PointerEvent>, edgeId: ID, end: EdgeEndName): boolean {
  if (useVisuals.getState().hotEnd) useVisuals.setState({ hotEnd: null })
  const began: unknown = startEndDrag(e, edgeId, end)
  return typeof began === 'boolean' ? began : useHandleState.getState().pressed === `end:${end}`
}

/**
 * Hands a press on a connector's line to the handles module's pull. True when that drag has the press: it then
 * owns the pointer until release (a press that never travels changes nothing, so a click only selects).
 */
function takePull(e: ThreeEvent<PointerEvent>, edgeId: ID): boolean {
  if (useVisuals.getState().pullCursor) useVisuals.setState({ pullCursor: null })
  return startLinePull(e, edgeId) === true
}

/** Press on a connection dot (the dots belong to this module, so they call the controller directly). */
export function dotPointerDown(e: ThreeEvent<PointerEvent>, nodeId: ID, side: DotSide): void {
  const native = e.nativeEvent
  if (native === claimed || !isPrimaryPress(native)) return
  const ui = useUI.getState()
  if (!dotsAllowed(ui) || !connectable(nodeId)) return
  // Shift means nothing to a dot. In the 3D view it is how a shape is carried to another layer (scene/layerCarry),
  // and seen from the front a shape's dots stand over its whole face: there the press is the shape's own.
  if (native.shiftKey && ui.viewMode === '3d') return nodePointerDown(e, nodeId)
  e.stopPropagation()
  claim(native)
  // A name still open, on this shape or on another, ends here, kept as typed: its editor wrote it as the press
  // came (overlay/editorSession.ts), and the connector is pulled on a stage where nobody types.
  if (ui.editing) ui.setEditing(null)
  const press = pressOf(native)
  // With Mod held at the press the drag draws a loop out of the shape, in both views; out of a zone as out of any shape.
  const drawsLoop = press.mods.mod
  start(drawsLoop ? createHomeLoopGesture(press, { nodeId, side }, abort) : createConnectGesture(press, { nodeId, side }), native)
}

export function dotHover(nodeId: ID, side: DotSide | null): void {
  const hot = useVisuals.getState().hotDot
  if (side) {
    if (hot?.nodeId !== nodeId || hot.side !== side) useVisuals.setState({ hotDot: { nodeId, side } })
  } else if (hot?.nodeId === nodeId) {
    useVisuals.setState({ hotDot: null })
    refreshDotHost()
  }
}

/**
 * True for a double-click one of whose two presses was taken for a piece of work (`takePress`). Such a
 * double-click is nobody's: it opens no options of the shape or the connector the work stands on, explodes nothing
 * and drops no box (a press that was taken never counts as one on empty space either).
 */
function doubledOnWork(): boolean {
  return lastPresses.some((press) => press !== null && takenPresses.has(press))
}

/**
 * Cmd/Ctrl + double-click: the shape explodes into the diagram inside it, which is made the first time
 * (ARCHITECTURE.md 4.10). The transition owns the rest: the animation, the swap, and tidying the editor.
 */
function explode(nodeId: ID): void {
  goInsideByPress(nodeId).catch((error: unknown) => {
    console.error('Could not open the diagram inside the shape', error)
  })
}

/**
 * What a double press on a connector opens, as Enter does for what is selected: its options ("Options…"), or its
 * label in place ("Rename") where the name leads: in the simple UI, in Build and on a plain diagram, with that one
 * connector selected. By the command, so that what greys the command greys the double press.
 */
function openAsEnterDoes(): void {
  runCommand(nameLeads() ? RENAME : EDIT_OPTIONS)
}

/** Two clicks on a shape; `onItsName`: they went down on the plate that its name is read on, which for a zone is its title wherever it stands. */
export function nodeDoubleClick(e: ThreeEvent<MouseEvent>, nodeId: ID, onItsName = false): void {
  const native = e.nativeEvent
  if (native === claimed || doubledOnWork()) return
  const ui = useUI.getState()
  const doc = getDoc()
  const node = doc.nodes[nodeId]
  if (!node || stageBusy(ui) || ui.tool !== 'select' || !nodeReacts(doc, node)) return
  e.stopPropagation()
  claim(native)
  if (ui.editing || active) return
  // With Mod held the double-click is about the shape as a whole, whatever its kind and wherever on it the
  // pointer is: a zone explodes too, rather than taking the click for one on the space inside it.
  if (modsOf(native).mod) {
    if (!ui.selection.nodeIds.includes(nodeId)) ui.select({ nodeIds: [nodeId] })
    explode(nodeId)
    return
  }
  if (node.kind === 'zone' && !onItsName) {
    // A zone is a backdrop for what is drawn inside it. Off its title, a double-click means what it means on
    // empty space: a new box right there, on the zone's layer.
    const hit = planePoint(native.clientX, native.clientY, layerElevation(doc, node.layerId))
    if (hit && !onZoneTitle(node, { x: hit.x, z: hit.z })) {
      const at = layerPointAt(native.clientX, native.clientY, node.layerId, modsOf(native))
      if (!at) return
      ui.setActiveLayer(node.layerId)
      addBoxAt(at)
      return
    }
  }
  if (!ui.selection.nodeIds.includes(nodeId)) ui.select({ nodeIds: [nodeId] })
  // A file shape gives its file back, as a double press on a file does anywhere; one that holds a diagram inside is as any shape.
  if (isFileShape(doc, node) && !node.explodesTo) {
    void import('../../ui/fileShape/download').then(({ downloadFileOf }) => downloadFileOf(nodeId))
    return
  }
  // A text and a note are their words: the double-click goes on opening them in place (Enter opens their options,
  // or where the name leads their words too). But a sticky note opens as Markdown with how it reads beside it
  // (ui/noteDoc), by its command; the rename goes on typing in it in place.
  if (wordsAreAll(node)) {
    if (isStickyNote(node)) runCommand(NOTE_EDIT)
    else ui.setEditing({ type: 'node', id: nodeId })
    return
  }
  // Every other shape opens its options, in the simple UI too, where Enter opens its name: the dialog opens with the
  // name in hand. By the command, so that what greys the command greys the double press. A locked shape too: it
  // cannot be moved, resized, rotated or deleted (ARCHITECTURE.md 4.2), and its name and its fields are not part of that.
  runCommand(EDIT_OPTIONS)
}

export function edgeDoubleClick(e: ThreeEvent<MouseEvent>, edgeId: ID): void {
  const native = e.nativeEvent
  if (native === claimed || doubledOnWork()) return
  const ui = useUI.getState()
  const doc = getDoc()
  const edge = doc.edges[edgeId]
  if (!edge || stageBusy(ui) || ui.tool !== 'select' || !edgeReacts(doc, edge)) return
  if (workCovers(edgeId) || shapeCovers(edgeId, native.clientX, native.clientY) || nameCovers(native.clientX, native.clientY)) return
  e.stopPropagation()
  claim(native)
  if (ui.editing || active) return
  if (!ui.selection.edgeIds.includes(edgeId)) ui.select({ edgeIds: [edgeId] })
  // A connector opens what Enter opens, by the same commands: its options, or its label in place where the name leads.
  openAsEnterDoes()
}

/**
 * A handle, the gizmo, the view cube or a layer's name tab took this press: it is not a press on empty space
 * (no marquee, no clearing of the selection, no box on a double-click) and not one on a shape behind the
 * claimant, and it ends a click-then-click connection.
 *
 * Objects in the scene claim before the stage hears of the press. A claimant that hears of it only afterwards
 * is honoured all the same: whatever this module began on that very press is called off, with nothing changed.
 */
export function claimPointer(e: ThreeEvent<PointerEvent> | PointerEvent): void {
  const native = 'nativeEvent' in e ? e.nativeEvent : e
  claim(native)
  claimedOutside = native
  // Nor is it a click on the shape or the connector behind the claimant.
  pressedOn = null
  if (emptyPressEvent === native) {
    emptyPressEvent = null
    emptyPresses[1] = false
  }
  if (active && (active.pending || startedBy === native)) abort()
}

/**
 * Whoever draws the work of a run says how to tell whether a piece of work is under a pointer position (client
 * pixels), or takes that back with null. While the pointer is on work no connection dot is taken hold of, and
 * the dot within its reach is not drawn: the dots are drawn over everything and picked before everything, and
 * the work waiting at a shape's door stands just where that side's dot does, so without this a press on it would
 * pull a connector out of the shape. Nor is a connector found there beside its line (`workCovers`): the scene
 * offers it a pick area wider than a tile, and in the 3D view finds it before the tile drawn on it.
 * The probe is asked on pointer events and as a gesture ends, and must be cheap.
 */
export function setWorkProbe(probe: ((clientX: number, clientY: number) => boolean) | null): void {
  workProbe = probe
  refreshOnWork()
}

/** The drawn loop under a pointer position (client pixels): its id, the piece of its line there, in world space, and the trip that the piece is of; on a text of the loop, the place on its plate and the trip of the text. Null: none. */
export type HomeLoopProbe = (clientX: number, clientY: number) => { id: ID; piece: readonly Vec3[]; trip: HomeLoopTrip } | null

/**
 * Whoever draws the loops says which drawn loop lies under a pointer position, or takes that back with null. A
 * loop is no object of the scene: its line is found by numbers, and only by a press that nothing in the scene
 * claimed (`onStagePointerDown`).
 */
export function setHomeLoopProbe(probe: HomeLoopProbe | null): void {
  homeLoopProbe = probe
  homeLoopProbeFailed = false
}

/**
 * The loop that this press picks if it ends as a click, with the trip of its line under the press, or null. Shift keeps what is selected and Option is the
 * camera's: neither picks. In front of a room nothing is picked. A shape that takes no press (its layer is locked
 * or faint) lets the press through to the stage: where it lies in front of the loop's line, the line is not seen
 * there and is not picked through the shape. A probe that fails finds no loop, for every asker alike, and is
 * kept: the next ask asks it again, and the failure is said once for each probe that is set.
 */
function homeLoopUnder(ui: UIState, press: PointerSample): PressedLoop | null {
  if (ui.presenting || press.mods.shift || press.mods.alt) return null
  let found: ReturnType<HomeLoopProbe> | undefined
  try {
    found = homeLoopProbe?.(press.clientX, press.clientY)
  } catch (error) {
    if (!homeLoopProbeFailed) console.error('Could not find what is under the pointer', error)
    homeLoopProbeFailed = true
    return null
  }
  const ray = found && rayAt(press.clientX, press.clientY)
  if (!found || !ray) return null
  return shapeInFrontOf(getDoc(), ray, found.piece, (node) => isNodeShown(node.id)) ? null : { id: found.id, trip: found.trip }
}

/** The band of a Sankey under a pointer position (client pixels): its connector and the place where the line of sight meets it, in world space. Null: none. */
export type BandProbe = (clientX: number, clientY: number) => { id: ID; at: Vec3 } | null

/**
 * Whoever draws the bands of the Sankeys says which band lies under a pointer position, or takes that back with
 * null. A band is no object of the scene that takes a press: it is found by numbers. The stage asks at a press
 * that nothing in the scene claimed (`onStagePointerDown`) and never by itself while the pointer moves or
 * rests; `bandUnderPointer` asks for whoever calls it.
 */
export function setBandProbe(probe: BandProbe | null): void {
  bandProbe = probe
}

/**
 * The band whose connector this press picks if it ends as a click, or null. Option is the camera's and picks
 * nothing; in front of a room nothing is picked, and a band that is not there for the pointer (`edgeReacts`) is
 * passed by. A shape that takes no press and lies in front of the band where the sight meets it keeps the
 * band from the press. A probe that fails finds no band, and says so at that press.
 */
function bandUnder(ui: UIState, press: PointerSample): ID | null {
  if (ui.presenting || press.mods.alt) return null
  let found: ReturnType<BandProbe> | undefined
  try {
    found = bandProbe?.(press.clientX, press.clientY)
  } catch (error) {
    console.error('Could not find what is under the pointer', error)
    return null
  }
  const ray = found && rayAt(press.clientX, press.clientY)
  if (!found || !ray) return null
  const doc = getDoc()
  const band = doc.edges[found.id]
  if (!band || !edgeReacts(doc, band)) return null
  return shapeInFrontOf(doc, ray, [found.at, found.at], (node) => isNodeShown(node.id)) ? null : found.id
}

/** The band of a Sankey whose connector a click where the pointer is now would select, or null: the menu of the stage asks, for a right click on a band, and the view of the bands when the pointer has moved, to fade the bands that are not of its flow. */
export function bandUnderPointer(): ID | null {
  return pointer.known ? bandUnder(useUI.getState(), { clientX: pointer.x, clientY: pointer.y, mods: pointer.mods }) : null
}

/** The loop that a click where the pointer is now would pick, or null: the menu of the stage asks, for a right click on the line of a loop. */
export function homeLoopUnderPointer(): ID | null {
  return pointer.known ? (homeLoopUnder(useUI.getState(), { clientX: pointer.x, clientY: pointer.y, mods: pointer.mods })?.id ?? null) : null
}

/**
 * The light on the loop that a click would pick (`useVisuals.litHomeLoopId`). Which loop that is walks every drawn
 * loop and every text of one, so it is asked where the pointer rests and never at a move: once a rest at the most.
 * The light stands while the pointer stays within the allowance of a click of where it rested, and goes as it
 * moves on. A finger lights nothing, nor does a pointer with a button held or off the stage: the least move over
 * something that is not the stage takes the light away.
 */
function lightAfterRest(e: PointerEvent): void {
  const at = sampleOf(e)
  const stays = litAt !== null && isOnStage(e.target) && travelled(litAt, at) < dragThreshold(e.pointerType)
  if (!stays) goDark()
  if (!stays && e.pointerType !== 'touch' && e.buttons === 0 && isOnStage(e.target)) lightWait = afterRest(() => lightAtRest(at))
}

/**
 * The pointer has rested: the loop under it lights where a press would reach the stage as a click on a loop.
 * That is with the Select tool, nothing in hand and the stage not busy, and with nothing in front that takes the
 * press: a shape, a connector (its end is a part of it), a connection dot, a handle of what is selected, the small
 * 3D model of a shape, a piece of work of a run, an arrow from outside, the name of a layer.
 * `homeLoopUnder` says the rest: not in front of a room, and not with Shift or Option held.
 */
function lightAtRest(at: PointerSample): void {
  lightWait = null
  const ui = useUI.getState()
  const visuals = useVisuals.getState()
  const inFront = ui.hoveredNodeId !== null || ui.hoveredEdgeId !== null || visuals.hotDot !== null || useHandleState.getState().hovered !== null || pointerOnModel() || dotsStepAside(visuals)
  if (active || ui.tool !== 'select' || stageBusy(ui) || inFront || nameCovers(at.clientX, at.clientY)) return
  const lit = homeLoopUnder(ui, at)
  if (lit === null) return
  litAt = at
  // On the line of the picked loop the pointer says beforehand that a pull lays a point there, as over a connector.
  useVisuals.setState({ litHomeLoopId: lit.id, pullCursor: loopPullUnder(ui, lit, at)?.why === null ? 'move' : null })
}

/**
 * What the line of a loop under a pointer offers a hand that would bend it (handles/loopPoints.ts): only in the
 * flat view and only on the loop that is picked; null anywhere else, and on a text of the loop.
 */
function loopPullUnder(ui: UIState, loop: PressedLoop, at: { clientX: number; clientY: number }): LoopLinePull | null {
  return ui.viewMode === '2d' && ui.pickedHomeLoopId === loop.id ? loopLinePullAt(loop.id, loop.trip, at.clientX, at.clientY) : null
}

/** The light goes and nothing waits to ask for it: the next move of the hand judges anew. */
function goDark(): void {
  lightWait?.()
  lightWait = null
  litAt = null
  if (useVisuals.getState().litHomeLoopId !== null) useVisuals.setState({ litHomeLoopId: null, pullCursor: null })
}

/**
 * Whether a click where the pointer is now would pick a loop. A connection dot asks (view/dotTake.ts): beside
 * what is drawn of it, on the line of a loop, it takes nothing, so that the press reaches the stage and picks the
 * loop instead of adding a shape.
 */
export function loopUnderPointer(): boolean {
  return homeLoopUnderPointer() !== null
}

/**
 * Press on the text of a loop. The text is an object of the scene only to hear this: it may be drawn in front of
 * a shape, which would take the press before the stage hears of it. Where the press would pick a loop there
 * (`homeLoopUnder`: the Select tool, neither Shift nor Option held, not in front of a room, no shape in front of
 * the text), it stops here among the objects of the scene and nobody claims it: it reaches the stage as a press
 * that nothing took, and the stage does with it what it does on the line of a loop. Anywhere else the text lets
 * the press through to what is behind it.
 */
export function homeLoopTextPointerDown(e: ThreeEvent<PointerEvent>): void {
  const native = e.nativeEvent
  if (native === claimed || !isPrimaryPress(native)) return
  const ui = useUI.getState()
  if (stageBusy(ui) || ui.tool !== 'select' || homeLoopUnder(ui, pressOf(native)) === null) return
  e.stopPropagation()
}

/**
 * Two clicks on the text of a loop: where the second press went down on a loop, the double click stops here among
 * the objects of the scene, so that the stage opens the text of that trip (`onStageDoubleClick`) and the shape
 * behind the text opens nothing.
 */
export function homeLoopTextDoubleClick(e: ThreeEvent<MouseEvent>): void {
  if (e.nativeEvent === claimed || !loopPress || loopPress.event !== lastPresses[1]) return
  e.stopPropagation()
}

/**
 * Whoever draws the arrows that reach an open diagram from outside says whether the pointer is on the line of
 * one (scene/inside/RimArrows.tsx). Such an arrow ends at a side of its shape, just where that side's connection
 * dot stands: on the arrow's line no shape shows dots because the pointer is there and no dot is hit, so a press
 * takes the arrow, as the pointer says, and pulls no new connector out of the shape.
 */
export function setOnRimArrow(on: boolean): void {
  if (on === useVisuals.getState().onRimArrow) return
  useVisuals.setState({ onRimArrow: on })
  refreshDotHost()
}

/**
 * Press on something on the stage that takes clicks, cannot be dragged and is not the diagram's own: a piece of
 * work of a run (docs/design/ai-factory-core.md 5.4). Whoever draws it calls this from its pointer-down handler,
 * the way a handle calls `claimPointer`, and the press is taken: it is no press on the shape or the connector
 * behind it and none on empty space (it moves nothing, draws no connection and no marquee, selects nothing and
 * clears no selection), and the camera makes no pan of it. A double-click with such a press in it is nobody's
 * either: it opens no text on the shape behind and drops no box. `onClick` runs when the press is let go where
 * it went down; dragged, called off (Escape) or lost, it does nothing at all.
 *
 * It may hear of the press before the shapes do or after one of them has begun to act on it: what this module
 * began on that very press is called off, with nothing changed.
 *
 * Pointing at work belongs to the Select tool, as selecting a connector does. False, with nothing done, when the
 * press is not there for the taking, and the caller then leaves the event alone so that it carries on to what
 * is behind: any button but the main one, a second finger; the Hand tool (the camera pans wherever the
 * press lands); a shape armed for placing (it is dropped wherever the press lands); the Connect tool (it joins
 * the shapes the work stands on); a stage that takes no input; a press that a handle in front has claimed.
 *
 * As everywhere on the stage, Option-drag in the 3D view orbits wherever it starts, and a finger that drags pans
 * or orbits as it does on a connector (it may be the first finger of a pinch): either still counts as a click
 * when it does not travel.
 */
export function takePress(e: ThreeEvent<PointerEvent> | PointerEvent, onClick: (at: PointerSample) => void = () => {}): boolean {
  const native = 'nativeEvent' in e ? e.nativeEvent : e
  if (native === claimedOutside || !isPrimaryPress(native)) return false
  const ui = useUI.getState()
  if (stageBusy(ui) || ui.tool !== 'select') return false
  // A drag that an earlier press began still has the pointer: this press is nobody's.
  if (active && !active.pending && startedBy !== native) return false
  // Among the objects of the scene the press stops here. The event itself goes on: the page still hears of it.
  if ('nativeEvent' in e) e.stopPropagation()
  claimPointer(native)
  takenPresses.add(native)
  const press = pressOf(native)
  // In front of a room the whole canvas is an empty place: a drag moves the view as it does beside the shapes,
  // and the press is taken all the same, so nothing in the drawing changes. A finger moves the view by itself.
  const movesView = ui.presenting && native.pointerType !== 'touch' && handsToCamera(press)
  start(createTapGesture(press, onClick, !orbits(ui, native) && !movesView), native)
  return true
}

export function nodePointerEnter(nodeId: ID): void {
  enter(enteredNodes, nodeId)
}

export function nodePointerLeave(nodeId: ID): void {
  leave(enteredNodes, nodeId)
}

/**
 * The pointer came onto the plate that the name of a shape is read on. It is told apart from the body of the
 * shape, which the pointer may be on at the same time and leave at another.
 */
export function namePointerEnter(nodeId: ID): void {
  if (enteredName === nodeId) return
  enteredName = nodeId
  publishHover()
}

export function namePointerLeave(nodeId: ID): void {
  if (enteredName !== nodeId) return
  enteredName = null
  publishHover()
}

export function edgePointerEnter(edgeId: ID): void {
  enter(enteredEdges, edgeId)
}

export function edgePointerLeave(edgeId: ID): void {
  leave(enteredEdges, edgeId)
}

/* ------------------------------------------------- stage element listeners */

/**
 * The zone that is the whole selection, when the pointer is over its inside. A zone is picked by its border
 * and its title only (what is inside it must stay reachable), but once it is selected its whole body moves it,
 * as the status bar says: shapes inside it still take their own presses first. Its inside is where the stage
 * draws it.
 */
function selectedZoneUnder(ui: UIState, clientX: number, clientY: number): ID | null {
  const { nodeIds, edgeIds } = ui.selection
  if (nodeIds.length !== 1 || edgeIds.length !== 0) return null
  const doc = withShapesOnStage(getDoc())
  const zone = doc.nodes[nodeIds[0]]
  if (!zone || zone.kind !== 'zone' || !isNodeEditable(doc, zone) || !nodeReacts(doc, zone)) return null
  const hit = planePoint(clientX, clientY, nodeBaseY(doc, zone))
  return hit && pointInFootprint(zone, { x: hit.x, z: hit.z }) ? zone.id : null
}

/**
 * Runs after the scene's objects have had the same event: an unclaimed press went down on empty space.
 * That includes a press that ends a label edit (the editor has written the text by now): it clears the
 * selection like any other, and counts towards the double-click that drops the next box.
 */
function onStagePointerDown(e: PointerEvent): void {
  if (e === claimed || !isPrimaryPress(e)) return
  const ui = useUI.getState()
  if (stageBusy(ui) || ui.tool === 'hand') return
  if (active) {
    if (active.pending) pressAgain(e)
    return
  }
  const press = pressOf(e)
  if (ui.tool === 'place') return start(createPlaceGesture(press), e)
  if (ui.tool !== 'select') return
  // The line of a loop under the press: the press does what it does on empty space, and picks the loop if it
  // ends as a click. Two clicks there drop no box: they open the text of the trip under the pointer.
  const loop = homeLoopUnder(ui, press)
  // A band of a Sankey under the press, where no loop is: the press does what it does on empty space, and picks
  // the band's connector if it ends as a click, as a click on a line does. Two clicks there drop no box.
  const band = loop === null ? bandUnder(ui, press) : null
  const picking = (gesture: Gesture): Gesture => {
    if (loop !== null) return withTap(gesture, () => useUI.getState().pickHomeLoop(loop.id))
    return band === null ? gesture : withTap(gesture, () => useUI.getState().select({ edgeIds: [band] }, { toggle: press.mods.shift }))
  }
  emptyPresses[1] = loop === null && band === null
  loopPress = loop && { event: e, loop }
  bandPress = band === null ? null : { event: e, band }
  pickedLinePresses[1] = loop && ui.pickedHomeLoopId === loop.id ? loop.id : null
  emptyPressEvent = e
  // Option-drag belongs to the camera in the 3D view: it orbits.
  if (orbits(ui, e)) return
  // The line of the picked loop in the flat view: a press that travels lays a point there and drags it. A finger's drag is the camera's, as on empty space.
  const pull = loop && e.pointerType !== 'touch' ? loopPullUnder(ui, loop, e) : null
  if (loop && pull && startLoopLinePull(e, loop.id, pull)) return
  const zoneId = selectedZoneUnder(ui, e.clientX, e.clientY)
  if (zoneId) {
    // A drag moves the zone (Option: without what is in it); a click is a click on the space inside it, which
    // clears the selection, or with Shift leaves it as it is. It is not a click on the zone: that is its border.
    const clear = (): void => {
      if (!press.mods.shift) useUI.getState().clearSelection()
    }
    return start(picking(withTap(alongTheStack(press, zoneId, createMoveGesture(press, zoneId, null, { clickSelects: false })), clear)), e)
  }
  // Option-drag on empty space pans the flat view: that is the camera's too.
  if (e.altKey) return
  // What the drag of this press does is the person's table's: the box, or the view moves and the press is a
  // tap as a finger's is. A finger moves the view by the camera's own touch map and is never handed over.
  const finger = e.pointerType === 'touch'
  start(picking(createMarqueeGesture(press, { tapOnly: finger || handsToCamera(press) })), e)
}

function onStageDoubleClick(e: MouseEvent): void {
  if (e === claimed || e.button !== 0 || doubledOnWork()) return
  const ui = useUI.getState()
  if (active || stageBusy(ui) || ui.editing || ui.tool !== 'select') return
  // The second press went down on the line of a loop: the loop is picked and the text of that trip opens in place.
  if (loopPress && loopPress.event === lastPresses[1]) {
    // Both on the line of a loop that was picked before them, in the flat view, the two clicks lay a point there and open no text.
    const pull = pickedLinePresses[0] === loopPress.loop.id ? loopPullUnder(ui, loopPress.loop, e) : null
    if (pull) return layLoopPoint(loopPress.loop.id, pull)
    ui.pickHomeLoop(loopPress.loop.id)
    ui.setEditing({ type: 'loop', ...loopPress.loop })
    return
  }
  // The second press went down on a band of a Sankey: the band alone is picked and its amount opens in place.
  if (bandPress && bandPress.event === lastPresses[1]) {
    ui.select({ edgeIds: [bandPress.band] })
    ui.setEditing({ type: 'amount', id: bandPress.band })
    return
  }
  if (!emptyPresses[0] || !emptyPresses[1]) return
  const at = layerPointAt(e.clientX, e.clientY, ui.activeLayerId, modsOf(e))
  if (at) addBoxAt(at)
  else sayNoSpot(e.clientX, e.clientY, ui.activeLayerId)
}

function onStagePointerLeave(): void {
  if (useVisuals.getState().ghost) useVisuals.setState({ ghost: null })
  goDark()
}

/* ---------------------------------------------------- window listeners */

function notePointer(e: PointerEvent): void {
  pointer.x = e.clientX
  pointer.y = e.clientY
  pointer.known = true
  pointer.mods = modsOf(e)
}

function setStagePressed(pressed: boolean): void {
  if (useVisuals.getState().stagePressed !== pressed) useVisuals.setState({ stagePressed: pressed })
}

/** The press that keeps what it arms armed is over: what is armed from here on was not armed by it. */
function endKeepingPress(): void {
  keepingPress = false
  if (keepingPressEnds === null) return
  window.clearTimeout(keepingPressEnds)
  keepingPressEnds = null
}

/**
 * Ends that press once the events of its release have been delivered. Its click comes straight after the
 * pointer-up and still belongs to it, and so does the pointer-up itself: neither may find the press over.
 * The click ends it at once (`onClick`); this is for a press that has none, or whose click never reaches us.
 */
function endKeepingPressSoon(): void {
  if (!keepingPress || keepingPressEnds !== null) return
  keepingPressEnds = window.setTimeout(endKeepingPress, 0)
}

function onPointerDown(e: PointerEvent): void {
  notePointer(e)
  goDark()
  // A new press: the one before it is over, told or not (a second finger makes a pinch of the first).
  pressedOn = null
  forgetClick()
  const primary = isPrimaryPress(e)
  pressBeganOnStage = isOnStage(e.target)
  // The person is back at the stage: text they selected elsewhere on the page (an answer of the agent chat) is
  // let go, so that Mod+C copies the shapes again. Nothing on the stage can be selected as text, so the browser
  // would leave that selection where it is.
  if (pressBeganOnStage) endTextSelection()
  // Anything pressed on the stage lets the bend point in hand go; a click on its own dot takes it up again.
  if (pressBeganOnStage && primary && useHandleState.getState().inHand) useHandleState.setState({ inHand: null })
  pressBeganOnButton =
    e.target instanceof Element && e.target.closest('button, [role="button"], [role="option"], [draggable="true"]') !== null
  pressBeganAt = performance.now()
  pressIsDown = true
  endKeepingPress()
  keepingPress = pressKeepsArmed({ primary, onButton: pressBeganOnButton, shift: e.shiftKey })
  if (primary) lastPresses = [lastPresses[1], e]
  if (primary) pickedLinePresses = [pickedLinePresses[1], null]
  // Work moves while a run plays: where the pointer rests may have become a piece of work since it last moved.
  refreshOnWork()
  if (pressBeganOnStage && primary) {
    setStagePressed(true)
    emptyPresses = [emptyPresses[1], false]
    emptyPressEvent = null
  }
  if (!active) return
  if (active.pending) {
    // The second click of a connection has to be a plain press on the stage; anything else calls it off.
    if (!pressBeganOnStage || !primary) abort()
    return
  }
  // A second finger before the first has started dragging makes it a pinch, and that belongs to the camera.
  if (e.pointerId !== active.pointerId && !active.dragging) abort()
}

function onPointerMove(e: PointerEvent): void {
  notePointer(e)
  // The hand points again. Where the view moved under the pointer while it rested, the dots are judged as the
  // view left them (before the scene hears of this move: a dot left lit takes nothing) and then as the hand has them.
  const carried = viewMovedSinceHand()
  if (carried) refreshDotHost()
  handPoints()
  if (carried) refreshDotHost()
  // A press on an empty place that travels is a drag and no half of a double-click: two pans begun at one
  // place in quick succession drop no box.
  if (emptyPressEvent && e.pointerId === emptyPressEvent.pointerId && e.buttons !== 0 && !emptyPressIsClick(pressOf(emptyPressEvent), sampleOf(e))) {
    emptyPresses[1] = false
    emptyPressEvent = null
  }
  // A press that travels is a drag, whatever it drags, and no click (the allowance is the gestures' own).
  if (pressedOn && e.pointerId === pressedOn.press.pointerId) {
    if (travelled(pressedOn.press, sampleOf(e)) >= dragThreshold(pressedOn.press.pointerType)) pressedOn = null
  }
  if (active) {
    if (!active.pending) {
      if (e.pointerId !== active.pointerId) return
      // The button is up but no release arrived (it happened outside the window): finish where the pointer is.
      if (e.pointerType === 'mouse' && e.buttons === 0) return release(e)
    }
    step((gesture) => gesture.move(sampleOf(e)))
    // A finger on a shape has just started to drag it: from here on the camera must keep out of it.
    holdCameraIfOwned()
    if (useUI.getState().tool === 'place') refreshGhost()
    return
  }
  dropStaleHover()
  refreshOnWork()
  lightAfterRest(e)
  if (useUI.getState().tool === 'place') refreshGhost()
  // Within reach of a connector, whether the pointer is on the connector or on the shape it runs over changes
  // from one pixel to the next, without the scene reporting anything entered or left.
  if (enteredEdges.size > 0) return publishHover()
  if (useVisuals.getState().dotHostId) refreshDotHost()
  if (useUI.getState().hoveredEdgeId || useVisuals.getState().hotEnd) refreshHotEnd()
}

function onPointerUp(e: PointerEvent): void {
  notePointer(e)
  pressIsDown = false
  setStagePressed(false)
  endKeepingPressSoon()
  const pressed = pressedOn
  if (pressed && e.pointerId === pressed.press.pointerId) {
    pressedOn = null
    if (travelled(pressed.press, sampleOf(e)) < dragThreshold(pressed.press.pointerType)) tellClickSoon(pressed.click)
  }
  if (active) {
    if (!active.pending && e.pointerId === active.pointerId) release(e)
    return
  }
  // Dragging a shape straight out of the rail: the rail armed the place tool when the press began there,
  // and letting go over the stage drops the shape.
  const ui = useUI.getState()
  if (!cameOutOfRail(ui) || stageBusy(ui) || e.button !== 0) return
  dropArmedShape(sampleOf(e))
}

/**
 * Whether the latest press took the armed shape out of the rail: it began off the stage, on the shape's button
 * or by arming the tool. Letting go of a slider or a panel edge over the stage while a shape happens to be
 * armed is no such drag.
 */
function cameOutOfRail(ui: UIState): boolean {
  return ui.tool === 'place' && ui.placing !== null && !pressBeganOnStage && (pressBeganOnButton || armedAt >= pressBeganAt)
}

function onPointerCancel(e: PointerEvent): void {
  pressIsDown = false
  setStagePressed(false)
  // A press the browser took away has no click to come.
  endKeepingPress()
  if (active && !active.pending && e.pointerId === active.pointerId) abort()
}

/**
 * A click has been to everything on the page that wanted it (this listens on the window, after them all): the
 * press it ends is over.
 */
function onClick(e: MouseEvent): void {
  endKeepingPress()
  const click = forgetClick()
  // The second click of a double-click is not told: the double-click has a meaning of its own.
  if (click && e.detail <= 1) tellClick(click)
}

/* ------------------------------------------------- clicks on the diagram */

/**
 * Calls the listener when a press on a shape or a connector of the diagram is let go where it went down, with
 * the Select tool and nothing dragged, after the stage has done what it does with the click (it has selected
 * what was clicked, or with Shift added it to the selection or taken it out). For a view that goes by what is
 * clicked without watching the selection: the Story view records a step this way, and clears the selection
 * once the click has recorded one (it is told after the stage has selected, so what it clears stays cleared).
 *
 * Not called for a drag, a marquee, a press on empty space, a press that a handle, the view cube or a layer's
 * name tab claimed, a press on a piece of work of a run, a click on the chip of a shape with a diagram inside
 * (it opens the diagram and is no click on the shape: `forgetClick`), a press with another tool armed, a press
 * that was called off (Escape, a second finger), or the second click of a double-click. The first click of a
 * double-click is told: nobody knows yet that another is coming.
 *
 * A listener that throws keeps no other listener from hearing and breaks nothing on the stage: the error is
 * reported and that is all. Returns a function that stops the listener.
 */
export function onStageClick(listener: (click: StageClick) => void): () => void {
  clickListeners.add(listener)
  return () => {
    clickListeners.delete(listener)
  }
}

function tellClick(click: StageClick): void {
  for (const listener of [...clickListeners]) {
    try {
      listener({ ...click })
    } catch (error) {
      console.error('A listener for clicks on the stage failed', error)
    }
  }
}

/**
 * Drops the click that is waiting to be told, and returns it.
 *
 * Also for a button that is drawn on a shape and lets its press go on to the shape: the chip of a shape with a
 * diagram inside (nodes/NodeBadge.tsx). A press on it selects the shape and a drag moves it, so as far as this
 * module can know the press is the shape's; only the chip knows, when the press is let go, that the click was
 * its own. It calls this from its click handler, which the click reaches before it reaches the window, and the
 * click is then not told to `onStageClick` listeners as a click on the shape. With no click waiting (nobody
 * listens, or the press was none they would be told of: the Hand tool was in hand) it does nothing.
 */
export function forgetClick(): StageClick | null {
  const waiting = clickToTell
  clickToTell = null
  if (!waiting) return null
  window.clearTimeout(waiting.timer)
  return waiting.click
}

/**
 * A press on a shape or a connector was let go where it went down. Its listeners are told as the click of that
 * release arrives, which is straight after the pointer-up and says whether it is the second of a double-click
 * (`onClick`); and all the same when no click comes, as can happen to a finger's.
 */
function tellClickSoon(click: StageClick): void {
  forgetClick()
  if (clickListeners.size === 0) return
  const timer = window.setTimeout(() => {
    if (clickToTell?.timer !== timer) return
    clickToTell = null
    tellClick(click)
  }, 0)
  clickToTell = { click, timer }
}

/** Focus left the window: we can no longer know where the pointer is or which keys are held. */
function onBlur(): void {
  interrupt()
  goDark()
  pressIsDown = false
  setStagePressed(false)
  endKeepingPress()
}

/**
 * Escape's own letting go on the stage, by the key. Where it put an armed tool down, Escape's door is told so, as
 * the command tells of the tool it puts down itself (commands/defs/tools.ts): in the simple UI the line then says
 * it. A gesture that is called off is told to nobody, and with no door laid, in the classic UI, nothing is told.
 */
function cancelByEscape(): boolean {
  const armed = useUI.getState().tool !== 'select'
  const before = getDoc()
  const cancelled = cancelActiveGesture()
  if (armed && useUI.getState().tool === 'select') escLetGo('tool', before)
  return cancelled
}

/**
 * Keys while a gesture has the pointer down. Capturing, on the window: ahead of everything else on the page.
 */
function onKeyCapture(e: KeyboardEvent): void {
  if (isModifierKey(e)) {
    pointer.mods = modsOf(e)
    // With Shift or Option held a click picks no loop.
    if (pointer.mods.shift || pointer.mods.alt) goDark()
    if (!pointer.known) return
    // Shift, Alt and Mod change what a drag means: apply that now, without waiting for the pointer to move.
    if (active) step((gesture) => gesture.modifiers?.({ clientX: pointer.x, clientY: pointer.y, mods: pointer.mods }))
    else refreshGhost()
    return
  }
  if (e.type !== 'keydown') return
  // A shape armed from here on was armed by this key, not by the press before it.
  endKeepingPress()
  if (!active || active.pending) return
  // The gesture owns the keyboard until the pointer is released: Escape cancels it, and no shortcut may change
  // the document, the selection or the tool under it.
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape') cancelByEscape()
}

/**
 * Escape with no pointer down. Registered on the document, bubbling: a menu, a dialog or the label
 * editor gets the key first and can keep it, while the hotkey dispatcher (on the window) comes after us.
 */
function onKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented) return
  if (e.key === 'Escape') {
    if (isTextInput(e.target) || useUI.getState().dialog !== null) return
    // While presenting, Esc is presenting's own before it does anything else (the specification's 2.8): the key
    // is the shared command's (`factory.present.end`), and a tool that is armed stays armed.
    if (useUI.getState().presenting) return
    // The next shape joins the one in hand: the first Esc lets go of that shape and keeps the armed one (commands/place.ts).
    if (!letGoToDropAlone() && !cancelByEscape()) return
    // Handled: the Escape command must not go on to clear the selection as well.
    e.preventDefault()
    e.stopPropagation()
  }
}

/* ------------------------------------------------------- store changes */

function onUIChange(ui: UIState, prev: UIState): void {
  if (ui.tool !== prev.tool || ui.placing !== prev.placing) {
    if (ui.tool === 'place') {
      armedAt = performance.now()
      // "Shift keeps it armed" (ARCHITECTURE.md 4.18): what a Shift-press on a tile arms stays armed drop after drop.
      if (ui.placing && keepingPress) keepArmed(ui.placing)
    }
    if (active?.pending && ui.tool !== 'connect') abort()
    refreshGhost()
  } else if (ui.activeLayerId !== prev.activeLayerId) {
    refreshGhost()
  }
  // The stage is taken away (a capture, a diagram being swapped for another): nothing may be left half done on it.
  if (stageBusy(ui) && !stageBusy(prev)) abort()
  if (stageBusy(ui) !== stageBusy(prev)) refreshGhost()

  // What may be hovered depends on all of these. Focus and the dive change which layers are inert while the
  // pointer rests on a shape, so the shape under it starts or stops reacting without the pointer moving.
  const scopeChanged =
    ui.tool !== prev.tool ||
    ui.gesture !== prev.gesture ||
    ui.exporting !== prev.exporting ||
    ui.diagramTransition !== prev.diagramTransition ||
    ui.focusLayerIds !== prev.focusLayerIds ||
    ui.ghostLayerIds !== prev.ghostLayerIds ||
    ui.shownNodeIds !== prev.shownNodeIds
  // The light on a loop goes with whatever changes what a click there would do: the tool, a gesture, the stage
  // taken away, what is shown, the view, a room in front, or something that the scene has found in front of the line.
  if (scopeChanged || ui.viewMode !== prev.viewMode || ui.presenting !== prev.presenting || ui.hoveredNodeId !== null || ui.hoveredEdgeId !== null) goDark()
  if (scopeChanged) publishHover()
  else {
    if (ui.hoveredNodeId !== prev.hoveredNodeId) refreshDotHost()
    // Presenting begins or ends with the pointer at rest: the lit end and the pull's cursor go and come back with it.
    if (ui.hoveredEdgeId !== prev.hoveredEdgeId || ui.selection !== prev.selection || ui.presenting !== prev.presenting) refreshHotEnd()
  }
}

function onDocChange(state: DocState, prev: DocState): void {
  if (state.doc === prev.doc) return
  // Another drawing is on the stage: what is in hand was begun in the one that left, and ends as it does where
  // the window loses focus, so its release lays nothing here. A change of the same drawing ends nothing.
  if (state.doc.id !== prev.doc.id) {
    interrupt()
    // A shape on its way out of the rail was meant for the drawing that left: it is put down, as Escape puts down
    // a press with its armed shape. One that is armed with no press down stays armed.
    const ui = useUI.getState()
    if (pressIsDown && cameOutOfRail(ui)) ui.setTool('select')
  }
  // The loop that is lit may be gone or lie elsewhere, in this drawing or in another that was opened.
  goDark()
  // Hiding or locking a layer changes what reacts; grid and spacing settings move the ghost.
  if (state.doc.layers !== prev.doc.layers) publishHover()
  if (state.doc.layers !== prev.doc.layers || state.doc.settings !== prev.doc.settings) refreshGhost()
}

/* --------------------------------------------------------------- wiring */

/**
 * Starts listening. `stage` is the element the canvas fills (`[data-testid="stage"]`).
 * Returns a function that cancels whatever is in progress and removes every listener.
 */
export function attachInteraction(stage: HTMLElement): () => void {
  setStageElement(stage)
  // Without this the browser takes a finger drag for scrolling and cancels the pointer mid-gesture.
  const touchAction = stage.style.touchAction
  stage.style.touchAction = 'none'

  const capture = { capture: true }
  window.addEventListener('pointerdown', onPointerDown, capture)
  window.addEventListener('pointermove', onPointerMove, capture)
  window.addEventListener('pointerup', onPointerUp, capture)
  window.addEventListener('pointercancel', onPointerCancel, capture)
  window.addEventListener('click', onClick)
  window.addEventListener('keydown', onKeyCapture, capture)
  window.addEventListener('keyup', onKeyCapture, capture)
  window.addEventListener('blur', onBlur)
  document.addEventListener('keydown', onKeyDown)
  stage.addEventListener('pointerdown', onStagePointerDown)
  stage.addEventListener('dblclick', onStageDoubleClick)
  stage.addEventListener('pointerleave', onStagePointerLeave)
  const offUI = useUI.subscribe(onUIChange)
  const offDoc = useDoc.subscribe(onDocChange)

  return () => {
    abort()
    endKeepingPress()
    forgetClick()
    window.removeEventListener('pointerdown', onPointerDown, capture)
    window.removeEventListener('pointermove', onPointerMove, capture)
    window.removeEventListener('pointerup', onPointerUp, capture)
    window.removeEventListener('pointercancel', onPointerCancel, capture)
    window.removeEventListener('click', onClick)
    window.removeEventListener('keydown', onKeyCapture, capture)
    window.removeEventListener('keyup', onKeyCapture, capture)
    window.removeEventListener('blur', onBlur)
    document.removeEventListener('keydown', onKeyDown)
    stage.removeEventListener('pointerdown', onStagePointerDown)
    stage.removeEventListener('dblclick', onStageDoubleClick)
    stage.removeEventListener('pointerleave', onStagePointerLeave)
    offUI()
    offDoc()
    goDark()
    stage.style.touchAction = touchAction
    setStageElement(null)
    enteredNodes.clear()
    enteredEdges.clear()
    useVisuals.setState({
      marquee: null,
      ghost: null,
      connection: null,
      pulled: null,
      homeLoopDraft: null,
      dotHostId: null,
      hotDot: null,
      carriedTo: null,
      carriedOnWall: null,
      hotEnd: null,
      pullCursor: null,
      stagePressed: false,
      onWork: false,
    })
    }
}
