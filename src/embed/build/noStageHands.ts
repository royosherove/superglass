/**
 * Stands in the viewer for the controller of the stage (src/scene/interaction/controller.ts): what happens in
 * the editor when a person points at the things of a drawing. A still stage never listens as the editor does:
 * no press begins a gesture and nobody says where the pointer is. Of the controller it asks this much:
 *
 * - the claim: a press and a double press of a reader are claimed before the things of the drawing hear them
 *   (src/embed/viewer/readerPress.ts), and a claimed press is nobody's;
 * - the click of a press that a thing which is not the drawing's own hands on (`takePress`): it is run where
 *   the press ends without having travelled, and nothing else is done with the press;
 * - the click on a shape that holds a diagram: it goes inside, as a click on the mark in its corner does. A reader has
 *   nothing else to do with a shape, and the mark alone is small for a finger;
 * - the hover: of the shapes and connectors that the pointer entered, the one in front, by the rule of the
 *   app (`frontmostHover`) and the app's word on what reacts;
 * - the probes of whoever draws work, loops and bands: nothing asks them here, so none is kept, and no loop
 *   and no band is under a pointer that nobody follows.
 *
 * A press that was not claimed says so where it arrives, and so does a door that only the editor opens. A row
 * runs this file and the controller side by side on the same drawings and holds them to the same answers.
 */
import type { ThreeEvent } from '@react-three/fiber'
import { dragOfShapes } from '../../geometry/routing'
import { canEnter } from '../../model/diagrams'
import type { ID } from '../../model/types'
import { stillAClick } from '../../pointer/gestures'
import type * as App from '../../scene/interaction/controller'
import { frontmostHover } from '../../scene/interaction/pick'
import { isPrimaryPress, sampleOf, travelled } from '../../scene/interaction/pointer'
import type { PointerSample } from '../../scene/interaction/pointer'
import { edgeReacts, nodeReacts } from '../../scene/interaction/reach'
import { getDoc } from '../../store/docStore'
import { isLayerInert } from '../../store/selectors'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { goInsideByPress } from '../../ui/linked/goInside'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('take a thing of the drawing in hand')

/** The press or the double press that the reader claimed last. */
let claimed: Event | null = null
/** The press whose end is waited for, to run its click: `abort` ends the wait. */
let awaited: AbortController | null = null
const enteredNodes = new Set<ID>()
const enteredEdges = new Set<ID>()
/** The shape on the plate of whose name the pointer is. */
let enteredName: ID | null = null

export const claimPointer: typeof App.claimPointer = (e) => {
  claimed = 'nativeEvent' in e ? e.nativeEvent : e
  // A press whose end was never heard (it was let go outside the page) is over by the next one.
  awaited?.abort()
}

/** A press or a double press that a thing of the drawing forwards: the claim of the reader ended it. */
const endedByTheClaim = (e: ThreeEvent<PointerEvent | MouseEvent>): void => {
  if (e.nativeEvent !== claimed) cannot()
}

export const nodePointerDown: typeof App.nodePointerDown = (e, id) => {
  endedByTheClaim(e)
  const press = e.nativeEvent
  if (!isPrimaryPress(press) || !canEnter(getDoc(), id)) return
  clickOf(press, () => {
    // The second click of a double one is not one more way in.
    if (useUI.getState().diagramTransition === null) void goInsideByPress(id)
  })
}
export const edgePointerDown: typeof App.edgePointerDown = endedByTheClaim
export const nodeDoubleClick: typeof App.nodeDoubleClick = endedByTheClaim
export const edgeDoubleClick: typeof App.edgeDoubleClick = endedByTheClaim
export const homeLoopTextPointerDown: typeof App.homeLoopTextPointerDown = endedByTheClaim
export const homeLoopTextDoubleClick: typeof App.homeLoopTextDoubleClick = endedByTheClaim

/**
 * Runs `click` where a press ends without having travelled: let go, with no move between, no further from
 * where it went down than a click of a mouse may be (`stillAClick`). The wait ends with the press, let go or
 * called off, and with the next claim. Nothing else is heard and no event is stopped.
 */
function clickOf(press: PointerEvent, click: (at: PointerSample) => void): void {
  const wait = new AbortController()
  awaited = wait
  let still = true
  const hear = (type: 'pointermove' | 'pointerup' | 'pointercancel', then: (e: PointerEvent) => void): void =>
    window.addEventListener(type, (e) => void (e.pointerId === press.pointerId && then(e)), { capture: true, signal: wait.signal })
  hear('pointermove', (e) => void (still &&= stillAClick(travelled(press, e))))
  hear('pointercancel', () => wait.abort())
  hear('pointerup', (e) => {
    wait.abort()
    if (still && stillAClick(travelled(press, e))) click(sampleOf(e))
  })
}

/**
 * A press on what is not the drawing's own (a miniature, the far half of a connector) is not there for the
 * taking once it is claimed: whatever asked goes as for a press elsewhere, and the camera has the drag. Of the
 * main button's press the click alone is run.
 */
export const takePress: typeof App.takePress = (e, onClick) => {
  const press = 'nativeEvent' in e ? e.nativeEvent : e
  if (press !== claimed) cannot()
  if (onClick && isPrimaryPress(press)) clickOf(press, onClick)
  return false
}

/** Says which shape or connector is hovered: the one in front of those that the pointer entered and that react. */
function publishHover(): void {
  const ui = useUI.getState()
  let next: { nodeId: ID | null; edgeId: ID | null } = { nodeId: null, edgeId: null }
  const allowed = ui.gesture === null && !ui.exporting && ui.diagramTransition === null && (ui.tool === 'select' || ui.tool === 'connect')
  const named = enteredName === null ? undefined : getDoc().nodes[enteredName]
  if (allowed && named && nodeReacts(getDoc(), named)) next = { nodeId: named.id, edgeId: null }
  else if (allowed && enteredNodes.size + enteredEdges.size > 0) {
    const doc = withShapesOnStage(getDoc())
    for (const id of enteredNodes) if (!doc.nodes[id]) enteredNodes.delete(id)
    for (const id of enteredEdges) if (!doc.edges[id]) enteredEdges.delete(id)
    next = frontmostHover({
      doc,
      inert: isLayerInert,
      ray: null,
      nodeIds: [...enteredNodes].filter((id) => nodeReacts(doc, doc.nodes[id])),
      edgeIds: ui.tool === 'select' ? [...enteredEdges].filter((id) => edgeReacts(doc, doc.edges[id])) : [],
      routeOf: (id) => dragOfShapes.drawn(doc).get(id)?.samples,
    })
  }
  // Over a shape that a click goes into, the hand says so. It is set on the page: the canvas is the mark's own to set.
  // A connector in front of it is lit, and lets the click through.
  document.body.style.cursor = allowed && [...enteredNodes, ...(enteredName === null ? [] : [enteredName])].some((id) => canEnter(getDoc(), id)) ? 'pointer' : ''
  if (ui.hoveredNodeId !== next.nodeId || ui.hoveredEdgeId !== next.edgeId) ui.setHovered(next)
}

/** Entered again, a thing moves to the end: the order says what was entered last. */
function enter(entered: Set<ID>, id: ID): void {
  entered.delete(id)
  entered.add(id)
  publishHover()
}

function leave(entered: Set<ID>, id: ID): void {
  if (entered.delete(id)) publishHover()
}

export const nodePointerEnter: typeof App.nodePointerEnter = (id) => enter(enteredNodes, id)
export const nodePointerLeave: typeof App.nodePointerLeave = (id) => leave(enteredNodes, id)
export const namePointerEnter: typeof App.namePointerEnter = (id) => {
  if (enteredName === id) return
  enteredName = id
  publishHover()
}
export const namePointerLeave: typeof App.namePointerLeave = (id) => {
  if (enteredName !== id) return
  enteredName = null
  publishHover()
}
export const edgePointerEnter: typeof App.edgePointerEnter = (id) => enter(enteredEdges, id)
export const edgePointerLeave: typeof App.edgePointerLeave = (id) => leave(enteredEdges, id)

export const setWorkProbe: typeof App.setWorkProbe = () => {}
export const setHomeLoopProbe: typeof App.setHomeLoopProbe = () => {}
export const setBandProbe: typeof App.setBandProbe = () => {}
export const bandUnderPointer: typeof App.bandUnderPointer = () => null
export const homeLoopUnderPointer: typeof App.homeLoopUnderPointer = () => null
/** No click waits to be told: nobody listens for one on a still stage. */
export const forgetClick: typeof App.forgetClick = () => null

// The doors that only the editor opens: its listeners on a stage, its gestures, its connection dots and the marks of its handles.
export const attachInteraction: typeof App.attachInteraction = cannot
export const cancelActiveGesture: typeof App.cancelActiveGesture = cannot
export const cameraMoved: typeof App.cameraMoved = cannot
export const onStageClick: typeof App.onStageClick = cannot
export const dotPointerDown: typeof App.dotPointerDown = cannot
export const dotHover: typeof App.dotHover = cannot
export const loopUnderPointer: typeof App.loopUnderPointer = cannot
export const setOnRimArrow: typeof App.setOnRimArrow = cannot
