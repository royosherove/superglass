import { reachableEdges, reachableNodes } from '../../commands/context'
import { selectionIsTheStorys } from '../../commands/storySelection'
import type { DiagramContent, ID } from '../../model/types'
import { aProgramActs } from '../../remote/byProgram'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { edgeResponds, nodeResponds } from '../../scene/interaction/rules'
import { isOnStage } from '../../scene/interaction/stage'
import { historyStep, useDoc } from '../../store/docStore'
import { isLayerOutOfFocus } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { drawingRenamed, NOWHERE, visit } from '../../visited/history'
import type { Place } from '../../visited/history'
import { itemsLeft, openWay } from '../../visited/standing'
import type { Dimmed, Reach } from '../../visited/standing'
import { saidOf } from '../../visited/words'
import { wasDimmed } from './dimming'
import { asItLeft, copyThatLeft, drawingsRecentOpens, noteDrawing, noteDrawingLeft, sameDrawing } from './drawing'
import { useVisited } from './store'

/**
 * Who makes a visit, and when it is taken.
 *
 * The selection is one field that a person, an agent, a tutorial and the stage itself write alike, and nothing
 * tells the store who asks. So the keeper listens to the stores from outside and asks ONE question the moment
 * the selection changes: whose change was that (`whose`)? A person's is a visit, by every door (a click, a
 * marquee, Tab, a finding, the shape a diagram was left through, a press on a shape that another hand had
 * highlighted). The arrows' own going, Undo and Redo, a
 * program through the server, a tutorial, presenting and a capture are none.
 *
 * A visit is taken AT REST, one task later: a press on a shape selects it before it is known whether it is a
 * click, a marquee writes the selection at every move, and a run that leaves a diagram takes the stage's own
 * selection back in the very turn in which the stage turns steady.
 */

type Whose = 'person' | 'arrows' | 'history' | 'program' | 'tutorial' | 'presenting' | 'capture'

/** True from an Undo or Redo that put another diagram on the stage until the stage has rested and been read: what the stage selects on landing is the step's. */
let stepOwnsStage = false

/** Whether a tutorial has the drawing: its lessons select by themselves, and the pair rests. */
export function inTutorial(): boolean {
  const { phase } = useTutorial.getState()
  return phase === 'opening' || phase === 'task'
}

/** Whose hand is changing the selection right now. */
export function whose(): Whose {
  if (useVisited.getState().going) return 'arrows'
  if (historyStep() !== null || stepOwnsStage) return 'history'
  if (aProgramActs()) return 'program'
  if (inTutorial()) return 'tutorial'
  const ui = useUI.getState()
  if (ui.presenting) return 'presenting'
  return ui.exporting ? 'capture' : 'person'
}

/**
 * Whether a hand will reach an item of a diagram that is not on the stage once it is: the stage's own rule of
 * what answers the pointer (src/scene/interaction/rules.ts), asked of that diagram's layers as its drawing keeps
 * them, with those dimmed that were when it left the stage.
 */
function reachedOnceOpen(content: DiagramContent, id: ID, dimmed: Dimmed): boolean {
  const asOpen = { ...useDoc.getState().doc, ...content }
  const node = content.nodes[id]
  if (node) return nodeResponds(asOpen, dimmed, node)
  const edge = content.edges[id]
  return edge !== undefined && edgeResponds(asOpen, dimmed, edge)
}

/**
 * What a hand reaches right now, by the app's one rule (`reachableNodes`, `reachableEdges`), what it will reach
 * in a diagram that is not open, which layers are dimmed (and were, where a diagram left the stage), which other
 * drawings can be opened again and how each was when it left. The ids are asked for once, and only when a place
 * of the open diagram is come to.
 */
export function reachNow(): Reach {
  let ids: Set<ID> | null = null
  return {
    item: (id) => (ids ??= new Set([...reachableNodes(), ...reachableEdges()].map((item) => item.id))).has(id),
    itemOf: reachedOnceOpen,
    dimmed: isLayerOutOfFocus,
    dimmedWhenLeft: (drawing, diagram) => (layerId) => wasDimmed(drawing, diagram, layerId),
    drawing: (id) => useVisited.getState().recent.has(id),
    asItLeft,
  }
}

/** Reads again which drawings File, Recent diagrams opens: the arrows say where a place of another drawing can be had. */
export function askRecentRows(): void {
  useVisited.setState({ recent: drawingsRecentOpens() })
}

let pointerDown = false
/** Whether the press in hand went down on a highlighted item of the stage. */
let pressedWhatIsLit = false
let lastChange: Whose = 'person'
let readingAsked = false

function atRest(): boolean {
  return !pointerDown && useUI.getState().gesture === null && useDiagramTransition.getState().steady
}

/** Takes what is selected as a visit, where the stage is at rest and the last change of the selection was a person's. */
function read(): void {
  readingAsked = false
  if (!atRest()) return
  stepOwnsStage = false
  const { doc } = useDoc.getState()
  const items = itemsLeft(useUI.getState().selection, doc)
  if (items.nodeIds.length + items.edgeIds.length === 0 || lastChange !== 'person' || selectionIsTheStorys()) return
  addVisit({ drawing: doc.id, way: openWay(doc), ...items, said: saidOf(doc, items) })
}

/** A person highlighted `place`, in the drawing on the stage: the list follows by the one rule (`visit`), and the drawing is noted by its name. */
export function addVisit(place: Place): void {
  const { visited } = useVisited.getState()
  const next = visit(visited, place, reachNow().item)
  if (next === visited) return
  noteDrawing(useDoc.getState().doc)
  useVisited.setState({ visited: next })
}

/** Asks for one reading a task later; never two wait. */
function readSoon(): void {
  if (readingAsked) return
  readingAsked = true
  setTimeout(read, 0)
}

/** Whether the pointer is on a shape or a connector that is highlighted, as the scene last said. */
function onWhatIsLit(): boolean {
  const { hoveredNodeId, hoveredEdgeId, selection } = useUI.getState()
  return (hoveredNodeId !== null && selection.nodeIds.includes(hoveredNodeId)) || (hoveredEdgeId !== null && selection.edgeIds.includes(hoveredEdgeId))
}

function pointerPressed(event: Event): void {
  pointerDown = true
  pressedWhatIsLit = isOnStage(event.target) && onWhatIsLit()
}

function pointerUp(): void {
  if (!pointerDown) return
  pointerDown = false
  // A press on what another hand highlighted changes nothing in the store, and the person is there all the same.
  if (pressedWhatIsLit && whose() === 'person') lastChange = 'person'
  pressedWhatIsLit = false
  readSoon()
}

/**
 * Listens from the moment this module is loaded, as the story's own selection does (src/commands/storySelection.ts):
 * the commands load it, and both interfaces register the commands.
 */
function listen(): void {
  useUI.subscribe((state, prev) => {
    if (state.selection !== prev.selection) {
      lastChange = whose()
      readSoon()
    } else if (state.gesture === null && prev.gesture !== null) readSoon()
  })
  useDiagramTransition.subscribe((state, prev) => {
    if (state.steady && !prev.steady) readSoon()
  })
  useDoc.subscribe((state, prev) => {
    if (state.doc.id !== prev.doc.id) {
      noteDrawingLeft(prev.doc)
      const left = copyThatLeft(state.doc)
      if (left) {
        sameDrawing(left, state.doc.id)
        useVisited.setState({ visited: drawingRenamed(useVisited.getState().visited, left, state.doc.id) })
      }
      // A task later: the drawing that left is put away, and has its row, only after the new one stands.
      setTimeout(askRecentRows, 0)
    } else if (historyStep() !== null && (state.doc.openDiagramId ?? null) !== (prev.doc.openDiagramId ?? null)) stepOwnsStage = true
  })
  // A tutorial begins a new list: its practice drawing is not the person's own.
  useTutorial.subscribe((state, prev) => {
    if (state.phase === 'opening' && prev.phase !== 'opening') useVisited.setState({ visited: NOWHERE })
  })
  if (typeof window === 'undefined') return
  // Which pointer is down is the keeper's own to know: a press selects before the stage says a gesture began.
  window.addEventListener('pointerdown', pointerPressed, true)
  window.addEventListener('pointerup', pointerUp, true)
  window.addEventListener('pointercancel', pointerUp, true)
  window.addEventListener('pointermove', (event) => void (event.buttons === 0 && pointerUp()), true)
  window.addEventListener('blur', pointerUp)
}

listen()
