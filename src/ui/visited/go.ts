import { revealNodes, selectFromKeyboard, selectWhereTheyStand, toast } from '../../commands/context'
import { releaseSelection } from '../../commands/hold'
import type { ID } from '../../model/types'
import { showWay } from '../../scene/diagramWay'
import { useDiagramTransition, whenDiagramSteady } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { landed, sameWay, standsOn, step } from '../../visited/history'
import type { By, Place, Stage, Standing, Step } from '../../visited/history'
import { diagramAt, itemsLeft, openWay, standingOf } from '../../visited/standing'
import { cannotHighlight, DURING_TUTORIAL, goesTo, landsNowhere, passedOver, saidOf } from '../../visited/words'
import { dimAsItLeft } from './dimming'
import { drawingName, openDrawing } from './drawing'
import { addVisit, askRecentRows, inTutorial, reachNow, whose } from './keeper'
import { useVisited } from './store'

/**
 * Where a press of "Go back" or "Go forward" would land, and the going itself.
 *
 * Going to a place puts its diagram on the stage by the way the person took into it, lights the place alone
 * and brings it into view by the camera's least move. It writes nothing to the drawing and adds no Undo step.
 * A place of another drawing has that drawing opened first, as File, Recent diagrams opens it: until then the
 * place is held as that drawing was when it left the stage (src/visited/standing.ts).
 */

/** What an arrow would do now: whether a press lands, and what the arrow says (where it goes, or why it is greyed). */
interface Outlook {
  lit: boolean
  says: string
  step: Step
  standing: (place: Place) => Standing
}

const NO_STEP: Step = { to: null, passed: [] }

/** Where the stage stands to the present place. While the arrows' own going travels it counts as on the place asked for last. */
function stageNow(present: Place | undefined, reaches: (id: ID) => boolean): Stage {
  if (useVisited.getState().going) return 'on'
  const { doc } = useDoc.getState()
  if (!present) return 'off'
  return standsOn(present, { drawing: doc.id, way: openWay(doc), ...useUI.getState().selection }, reaches) ? 'on' : 'off'
}

function look(by: By): Outlook {
  const { visited } = useVisited.getState()
  const { doc } = useDoc.getState()
  const reach = reachNow()
  const standing = (place: Place): Standing => standingOf(place, doc, reach)
  if (inTutorial()) return { lit: false, says: DURING_TUTORIAL, step: NO_STEP, standing }
  const found = step(visited, by, standing, stageNow(visited.places[visited.at], reach.item))
  if (found.to !== null) return { lit: true, says: goesTo(by, visited.places[found.to], doc, drawingName), step: found, standing }
  return { lit: false, says: landsNowhere(by, found, visited.places.length > 0, doc, standing), step: found, standing }
}

let lookedAt: { key: readonly unknown[]; back: Outlook; forward: Outlook } | null = null

/**
 * What an arrow would do now. It is asked at every draw of a button, a menu's row and a row of the list of
 * commands, so one answer serves for as long as nothing it reads has changed.
 */
export function outlook(by: By): Outlook {
  const key = [useVisited.getState(), useDoc.getState().doc, useUI.getState(), inTutorial()]
  if (!lookedAt || key.some((part, index) => part !== lookedAt?.key[index])) lookedAt = { key, back: look('back'), forward: look('forward') }
  return lookedAt[by]
}

/** Whether the place asked for last was asked for by an arrow ("Go back", "Go forward"), and not found by a door (`goToItems`). */
let askedByArrow = false

/** Whether going to a place opens the diagram it is in: that one comes onto the stage in the view it was last left in (`showWay`). */
function opensItsDiagram(place: Place): boolean {
  const { doc } = useDoc.getState()
  const open = place.drawing === doc.id ? openWay(doc) : []
  return place.way.some((id, depth) => id !== open[depth])
}

/**
 * Lights a place of the open diagram alone, as a walk by keys arrives at a shape: its layer in hand, brought into
 * view. `asLeft`, where an arrow has opened the place's diagram as it was left: lit where it stands, in sight or
 * not, as it was when the person left. The view that was left wins: a second move, a moment after the diagram
 * has come, would take what the person reaches for from under their hand.
 */
function light(place: Place, asLeft: boolean): void {
  const { doc } = useDoc.getState()
  const reach = reachNow()
  const left = itemsLeft(place, doc)
  const nodeIds = left.nodeIds.filter(reach.item)
  const edgeIds = left.edgeIds.filter(reach.item)
  if (nodeIds.length + edgeIds.length === 0) {
    // Known on arrival alone, of a diagram that was not open: a dimming the window puts back there, a solid sheet over the place.
    useUI.getState().clearSelection()
    toast(cannotHighlight(place, doc, standingOf(place, doc, reach)))
    return
  }
  // The keyboard's hold would ADD one shape to what is held: it ends, as at a click.
  releaseSelection()
  if (asLeft) {
    selectWhereTheyStand(nodeIds, edgeIds)
    return
  }
  selectFromKeyboard(nodeIds, edgeIds)
  // That road brings shapes into view: a place of connectors alone is shown by their ends.
  if (nodeIds.length === 0) revealNodes(edgeIds.flatMap((id) => [doc.edges[id].source.nodeId, doc.edges[id].target.nodeId]))
}

/**
 * Puts the diagram at a way on the stage; where a step could not be taken, once more when the stage has come to
 * rest. `mayMove` is asked before each move (`showWay`): after a no nothing is tried again.
 */
async function travelTo(way: readonly ID[], mayMove?: () => boolean): Promise<boolean> {
  if (await showWay(way, mayMove)) return true
  if (mayMove?.() === false) return false
  await whenDiagramSteady()
  return showWay(way, mayMove)
}

/**
 * Takes the stage to the diagram at a way of the open drawing, for a door that leaves no place visited behind
 * (a tab of a diagram inside a shape): once the stage rests, with nothing of the diagram that is left lit on
 * the way, and the diagram that comes dimmed as it was when it left the stage. Where the stage goes out of a
 * diagram, the shape that opens it is selected when it has come out, as after Esc, and stays so. `mayMove` is
 * asked before each move of the walk, out and in through each shape: at a no the stage stays where it has come
 * to. Where the stage shows the diagram already once it rests, nothing moves and nothing lit is touched. Writes
 * nothing to the drawing. False where the stage did not get there.
 */
export async function goToDiagramAt(way: readonly ID[], mayMove: () => boolean): Promise<boolean> {
  if (!useDiagramTransition.getState().steady) await whenDiagramSteady()
  if (!mayMove()) return false
  if (sameWay(openWay(useDoc.getState().doc), way)) return true
  useUI.getState().clearSelection()
  if (!(await travelTo(way, mayMove))) return false
  dimAsItLeft()
  return true
}

/** Where the place asked for stands in the list: a press moves it, and nothing else does while the arrows have the stage. */
const askedAt = (): number => useVisited.getState().visited.at

const placeAt = (at: number): Place | undefined => useVisited.getState().visited.places[at]

/** Whether the diagram a place is in is the one on the stage. */
function isOpen(place: Place): boolean {
  const { doc } = useDoc.getState()
  return place.drawing === doc.id && sameWay(openWay(doc), place.way)
}

/**
 * Puts the diagram of the place at `at` on the stage: its drawing first, where another is open, then its
 * diagram by the way the person took, dimmed as it was when it left the stage. Answers the place as it is known
 * then, or null where the stage did not get there (the app has said why).
 */
async function bring(at: number): Promise<Place | null> {
  const drawingOnStage = (): ID => useDoc.getState().doc.id
  const asked = placeAt(at)
  if (asked && asked.drawing !== drawingOnStage()) await openDrawing(asked.drawing)
  // Read anew: an example nobody changed comes back under another id, and the keeper hands its places to that copy.
  const place = placeAt(at)
  if (place?.drawing !== drawingOnStage()) return null
  if (!isOpen(place)) {
    // Nothing of the diagram that is left stays lit on the way.
    useUI.getState().clearSelection()
    if (!(await travelTo(place.way))) return null
  }
  dimAsItLeft()
  return place
}

/**
 * Takes the stage to the place asked for LAST: a press made while it travels only moves the place asked for,
 * and when a step of the travel ends the runner goes on to that one. A place of the open diagram is lit within
 * the press itself, with no task between, where the stage is at rest.
 */
async function goToThePlaceAsked(): Promise<void> {
  try {
    for (let arrived = -1; ; ) {
      const asked = askedAt()
      const place = placeAt(asked)
      if (!place || asked === arrived) return
      // Another hand's travel has the stage (a diagram the person opened is still coming): the place is gone to once it rests.
      if (!useDiagramTransition.getState().steady) await whenDiagramSteady()
      if (askedAt() !== asked) continue
      arrived = asked
      const asLeft = askedByArrow && opensItsDiagram(place)
      const there = isOpen(place) ? place : await bring(asked)
      if (there && askedAt() === asked) light(there, asLeft)
    }
  } finally {
    // Within the press itself where nothing was waited for: the next press finds the runner free.
    useVisited.setState({ going: false })
  }
}

/** A press of "Go back" or "Go forward": the place asked for moves at once, and one runner takes the stage there. */
export function press(by: By): void {
  askRecentRows()
  const { step: found, standing } = look(by)
  if (found.to === null) return
  if (found.passed.length > 0) toast(passedOver(found.passed, useDoc.getState().doc, standing))
  const { visited, going } = useVisited.getState()
  askedByArrow = true
  useVisited.setState({ visited: landed(visited, found.to), going: true })
  if (!going) void goToThePlaceAsked()
}

/** Items of one diagram of the drawing on the stage, by the shapes that open that diagram from the top one down. */
export interface Items {
  way: readonly ID[]
  nodeIds: readonly ID[]
  edgeIds: readonly ID[]
}

/**
 * A person's door that found items in ANY diagram of the drawing (a search) goes to them: they are ONE place
 * visited, taken at once, and the one runner takes the stage there as it does after a press of an arrow: into
 * their diagram by the way, lit alone, brought into view; nothing on the way is a place, so one "Go back"
 * returns to where the person was. False, and nothing happens, where the way leads to no diagram that holds
 * any of them, and in front of a room or during a capture, where nothing is highlighted.
 */
export function goToItems(items: Items): boolean {
  const hand = whose()
  if (hand === 'presenting' || hand === 'capture') return false
  const { doc } = useDoc.getState()
  const diagram = diagramAt(doc, items.way)
  const left = diagram && itemsLeft(items, diagram.content)
  if (!diagram || !left || left.nodeIds.length + left.edgeIds.length === 0) return false
  addVisit({ drawing: doc.id, way: [...items.way], ...left, said: saidOf(diagram.content, left) })
  askedByArrow = false
  const { going } = useVisited.getState()
  useVisited.setState({ going: true })
  if (!going) void goToThePlaceAsked()
  return true
}
