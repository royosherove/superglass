// @vitest-environment jsdom
import { seenOnItsOwn } from '../../model/backgroundOf'
import { isInsideSubDiagram } from '../../model/diagrams'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { artworkFor } from '../../art'
import { isFull, isPinned, TABS_WITH_A_KEY } from '../../docTabs/tabs'
import { factoryGraph, openScenario, RUN_SPEEDS, runReader, stageLeast, stageMoment, stageScope, useRun } from '../../factory'
import { useLucks } from '../../factory/lucks/live'
import { waitingAt } from '../../factory/waits'
import { NO_LOAD_TO_PLAY } from '../../factory/words/loadTitles'
import { IS_CLASSIC, IS_SIMPLE, TUTORIAL_IS_CLASSIC } from '../../factory/words/shellSwitch'
import { byHand, freehandLoad, freehandPlan, linesOf } from '../../freehand/on'
import { lessMotionHolds } from '../../sim/loopsPlay'
import { lookGround, shapeOutOfLook } from '../../look/palette'
import { decisionsOf } from '../../model/decisions'
import { explanationOf } from '../../model/explanation'
import { everyContent, factoryOf, hasLoad, isTour } from '../../model/factory'
import { shapeFillRun, withFillRun } from '../../model/fillRun'
import { offersFor } from '../../model/goesWith'
import { blocksOf, group, isOneGroup, matesOf } from '../../model/group'
import { isStickyNote } from '../../model/noteDoc'
import { phasesOf } from '../../model/phases'
import { wearsPicture } from '../../model/pictureFill'
import { isNodeEditable, layerById } from '../../model/layers'
import { roomThatShows } from '../../model/layerRoom'
import { addressLinkedBy } from '../../model/linkedDiagram'
import { isBand, sankeyOf } from '../../model/sankey'
import { withSankeyOf } from '../../model/testing/sankeys'
import { asDrawn } from '../../model/shapeColours'
import { LIMITS } from '../../model/validate'
import { GAP_MAX } from '../../model/stageGaps'
import type { EdgeItem, NodeItem } from '../../model/types'
import { inPractice } from '../../persistence/practice'
import { useRemote } from '../../remote/status'
import { isLayerInert, isNodeShown } from '../../store/selectors'
import { leanInUse } from '../../store/shellChoice'
import { useDoc } from '../../store/docStore'
import { BACK_NOTHING } from '../../lanes/words'
import { takeIsShown, useTake } from '../../record/takeSession'
import { reachShownBy } from '../../scene/reach/shownReach'
import { workCanBeShown } from '../../ui/agentSign/tail'
import { memoryId, placesFor } from '../../ui/lanes/memory'
import { NEEDS_WORKSPACE } from '../../ui/insideCopy/insideCopyWords'
import { copyInFront } from '../../ui/linked/opened'
import { flagsOf } from '../../store/flags'
import { breakpointsNow, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { RECORD_TAKE_IN_HAND, RECORD_TAKE_SHOWN, RECORD_TAKE_WITH_RECORD } from '../../ui/modes/words'
import { isBoundary } from '../../threats/boundaries'
import { isBoundaryLine } from '../../threats/lines'
import { hiddenHomeLoopTrip, homeLoopsOf, homeLoopWide } from '../../model/homeLoop'
import { told } from '../../tutorials/running'
import { NO_PHASES } from '../../ui/phases/words'
import { runStandsAtStop } from '../../factory/breakStop'
import { watchInSight } from '../../ui/runWatch/windowKept'
import { agent } from '../../ui/agent/agent'
import { canReadAloud, servicesHanded } from '../../ui/voice/voice'
import { ANSWER_NOT_SENT, NO_BOX, NO_VOICE_HERE, notHanded, SPEECH_SERVICES } from '../../ui/voice/words'
import { isUsual, larger } from '../../ui/settings/textSizeChoice'
import { textSizeInUse } from '../../ui/settings/textSizeChoices'
import { NO_DECISIONS } from '../../ui/decisions/words'
import { useDocTabs } from '../../ui/docTabs/store'
import { factoryViewParts } from '../../ui/factory/slots'
import { tickedIds } from '../../ui/layers/ticks'
import { useVisited } from '../../ui/visited/store'
import { sources } from '../../ui/workMark/sources'
import { canMakeSankey, canPasteAsText } from '../clipboard'
import { reachableEdges, reachableNodes } from '../context'
import { commandUnavailable } from '../meta'
import { isArmed } from '../place'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { selectionIsTheStorys } from '../storySelection'
import { heldConnectorLook, heldShapeStyle, holdStyle } from '../styleOps'
import { registerViewCommands } from './factory'
import { ONE_BOUNDARY_FIRST } from './crossesWords'
import { NO_END, PICK_LOOP_FIRST, PLAIN_ALREADY, SELECT_FIRST } from './homeLoopWords'
import { registerAllCommands } from './index'
import { BARS_OF_SEVERAL, NO_BAND_PICKED, NO_ONE_BAND_PICKED, NO_PASTED_SANKEY, NO_SANKEY_PICKED, NO_TABLE_AS_TEXT, NOT_A_BAR, PLACE_FIRST } from './sankeyWords'
import { doc, edge, node, resetApp, select, stageSelects, ui } from './testkit'
import { ADD_A_BOUNDARY_FIRST } from './threatsWords'
import { TOO_LARGE_FOR_WIRES } from './wireframeWords'
import { SYSTEM_REDUCES_MOTION } from './motionHeldWords'
import { NO_LINE_TO_LIST } from './legendOfLinesWords'
import { hasOwnPicture, hasStandingPicture } from './standPicture'
import { STANDS_NOT } from './standPictureWords'
import { NO_BRAND_ON, NO_WORKSPACE } from './brandWords'
import { NOTHING_TO_WRITE } from './writeAsWords'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveAs: vi.fn(),
  reopenPrevious: vi.fn(),
  canReopenPrevious: vi.fn(() => false),
  recentDiagrams: vi.fn(() => []),
  openRecent: vi.fn(),
  hasSetAside: vi.fn(() => false),
  setAsideKind: vi.fn(() => null),
  downloadSetAside: vi.fn(),
  hasRepairs: vi.fn(() => false),
  downloadRepairs: vi.fn(),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))
vi.mock('../../ui/agent/actions', () => ({
  toggleAgentChat: vi.fn(),
  stopAgent: vi.fn(),
  newAgentChat: vi.fn(),
  agentIsWorking: vi.fn(() => false),
}))

beforeAll(() => {
  registerAllCommands()
  // A command of a view's own, as the views will register theirs: greyed wherever Story is not the open view.
  registerViewCommands('story', [{ id: 'story.testOnly', title: 'A command of the Story view', run: () => {} }])
})
beforeEach(() => {
  resetApp()
  ui().showOnly(null)
  useRun.getState().restart()
  useRun.setState({ speed: 1 })
})

/** What a greyed row says: the reason of a command that cannot run right now, or null when it can. */
function reason(id: string): string | null | undefined {
  const command = getCommand(id)
  expect(command, id).toBeDefined()
  return isEnabled(command!) ? null : commandUnavailable(id)
}

const shapes = (): NodeItem[] => ui().selection.nodeIds.map((id) => doc().nodes[id])
const connectors = (): EdgeItem[] => ui().selection.edgeIds.map((id) => doc().edges[id])
/** The shapes and connectors in hand: the selected ones, and with nothing selected the one the pointer is on. */
const inHand = (): Array<NodeItem | EdgeItem | undefined> =>
  shapes().length + connectors().length > 0 ? [...shapes(), ...connectors()] : [doc().nodes[ui().hoveredNodeId ?? ''] ?? doc().edges[ui().hoveredEdgeId ?? '']]
/** True for an item whose explanation holds a picture that is there. */
const showsPicture = (item: NodeItem | EdgeItem | undefined): boolean =>
  explanationOf(doc(), item?.explainedBy)?.blocks.some((block) => block.block === 'picture' && block.src !== undefined) === true
const editable = (): NodeItem[] => shapes().filter((n) => isNodeEditable(doc(), n))
/** True for a shape the app paints as a picture: a tile of a shape theme, a maker's picture, a picture of one's own. */
const drawnAsIcon = (node: NodeItem): boolean => node.kind === 'art' && artworkFor(node) !== null
const pinned = (e: EdgeItem) => [e.source, e.target].some((end) => end.side !== 'auto' || end.offset !== undefined)
const layerOf = (n: NodeItem) => layerById(doc(), n.layerId)
const inFactory = () => ui().appMode === 'factory'
const inSimulate = () => inFactory() && ui().factoryView === 'simulate'
/** True when a shape of the drawing takes part in a run. */
const somethingTakesPart = () => [...factoryGraph().stations.values()].some((station) => station.role !== 'none')
/** True when the scenario in hand is one of the two that are always there, not the diagram's own. */
const builtInScenario = () => !factoryOf(doc()).scenarios.some((scenario) => scenario.id === openScenario().id)
/** The layers of the diagram, the ones that are ticked in the layers pane, and where the active one stands. */
const layersNow = () => doc().layers
const tickedNow = () => layersNow().filter((layer) => tickedIds().includes(layer.id))
const activeAt = () => layersNow().findIndex((layer) => layer.id === ui().activeLayerId)
/** The shapes of the active layer, and whether a shape can be moved: it is on the stage, not locked, and its layer can be worked on. */
const onActiveLayer = (): NodeItem[] => Object.values(doc().nodes).filter((n) => n.layerId === ui().activeLayerId)
const canMove = (n: NodeItem) => !n.locked && !!layerOf(n)?.visible && !layerOf(n)?.locked && !isLayerInert(n.layerId) && isNodeShown(n.id)
/** The room under a layer that shows on the stage; 0 where it has none of its own, and where the layers lie together. */
const roomUnder = (layerId: string) => roomThatShows(doc())[layerId] ?? 0

/**
 * Every sentence a greyed row can show, with what must be true of the app for the sentence to be true. A reason
 * that is not listed here fails the test: whoever writes one says here when it holds.
 */
const TRUE_WHEN: Array<[sentence: RegExp, holds: () => boolean]> = [
  [/^There is nothing to undo yet$/, () => useDoc.getState().past.length === 0],
  // "Play all the work from the start" is offered from the first paint, and says why it cannot run.
  [new RegExp(`^${NO_LOAD_TO_PLAY}$`), () => !hasLoad(openScenario())],
  [/^There is nothing to redo$/, () => useDoc.getState().future.length === 0],
  // The commands about a copy inside a shape: their diagrams are in the workspace of the local server.
  [new RegExp(`^${NEEDS_WORKSPACE}$`), () => !useRemote.getState().connected],
  // "Only this diagram" and what waits for it: the main diagram is open; a look colours the drawing; the diagram has a colour of its own.
  [/^Go into the diagram inside a shape first$/, () => !isInsideSubDiagram(useDoc.getState().doc)],
  [/^The look (Dark|Neon) colours every diagram: choose As drawn first$/, () => useDoc.getState().doc.settings.palette !== undefined],
  [/^Only this diagram is on: turn it off first$/, () => seenOnItsOwn(useDoc.getState().doc)],
  [new RegExp(`^${NO_PASTED_SANKEY}$`), () => !canPasteAsText()],
  [new RegExp(`^${NO_TABLE_AS_TEXT}$`), () => !canMakeSankey()],
  // The commands of a picked Sankey (./sankey.ts): no picked shape is a bar and no picked connector a band.
  [new RegExp(`^${NO_SANKEY_PICKED}$`), () => [...useUI.getState().selection.nodeIds, ...useUI.getState().selection.edgeIds].every((id) => sankeyOf(useDoc.getState().doc, id) === undefined)],
  // No picked connector is a band of a Sankey; and not one connector alone is picked, or it is no band.
  [new RegExp(`^${NO_BAND_PICKED}$`), () => useUI.getState().selection.edgeIds.every((id) => useDoc.getState().doc.edges[id]?.sankey === undefined)],
  [
    new RegExp(`^${NO_ONE_BAND_PICKED}$`),
    () => {
      const { edgeIds } = useUI.getState().selection
      return edgeIds.length !== 1 || useDoc.getState().doc.edges[edgeIds[0]]?.sankey === undefined
    },
  ],
  // "Sankey: edit the amounts" while something of a Sankey is picked: every picked shape is a bar, of more than one Sankey; a picked shape is no bar; a shape waits to be placed.
  [new RegExp(`^${BARS_OF_SEVERAL}$`), () => shapes().every((bar) => sankeyOf(doc(), bar.id) !== undefined) && new Set(shapes().map((bar) => sankeyOf(doc(), bar.id))).size > 1],
  [new RegExp(`^${NOT_A_BAR}$`), () => shapes().some((shape) => sankeyOf(doc(), shape.id) === undefined)],
  [new RegExp(`^${PLACE_FIRST}$`), () => isArmed()],
  // "Put the shapes back as before the lanes" (src/ui/lanes/commands.ts): greyed while no places are kept for the open diagram.
  [new RegExp(`^${BACK_NOTHING}$`), () => placesFor(memoryId(doc(), stageScope())) === null],
  [/^Select a shape or a connector first$/, () => shapes().length === 0 && connectors().length === 0],
  // "Go back" and "Go forward" between the places visited (src/ui/visited/commands.ts): nothing is visited yet, or the present place is the last.
  [/^Nowhere to go back to yet$/, () => useVisited.getState().visited.places.length === 0],
  [/^Nothing to go forward to until you go back$/, () => useVisited.getState().visited.at === useVisited.getState().visited.places.length - 1],
  // The diagrams' tabs (src/ui/docTabs/commands.ts): going to another tab or closing one takes a second diagram open, "Go to tab {n}" a tab of that number; a new tab a free place; a practice drawing has no tabs.
  [/^Only one diagram is open$/, () => useDocTabs.getState().strip.tabs.length < 2],
  [/^No tab to the right can be closed$/, () => useDocTabs.getState().strip.tabs.at(-1)?.key === useDocTabs.getState().strip.front],
  [/^The other tabs are pinned$/, () => useDocTabs.getState().strip.tabs.every((tab) => tab.pinned || tab.key === useDocTabs.getState().strip.front)],
  [/^This tab is pinned already$/, () => isPinned(useDocTabs.getState().strip, useDocTabs.getState().strip.front)],
  [/^This tab is not pinned$/, () => !isPinned(useDocTabs.getState().strip, useDocTabs.getState().strip.front)],
  [/^There is no tab \d$/, () => useDocTabs.getState().strip.tabs.length < TABS_WITH_A_KEY],
  [/^\d+ tabs are open, the most there can be: close one first$/, () => isFull(useDocTabs.getState().strip, useDocTabs.getState().places.length)],
  [/^A practice drawing has no tabs$/, () => inPractice()],
  // An explanation's rows (src/ui/explain/commands.ts): taking one off, and using one shape's for the shapes like it.
  // A sticky note as Markdown (src/ui/noteDoc/noteDocCommands.ts): one sticky note and nothing else.
  [/^Select one sticky note first$/, () => !(shapes().length === 1 && connectors().length === 0 && isStickyNote(shapes()[0]))],
  [/^Nothing selected shows an explanation$/, () => [...shapes(), ...connectors()].every((item) => item.explainedBy === undefined)],
  [/^Select one shape that shows an explanation$/, () => !(shapes().length === 1 && connectors().length === 0 && shapes()[0].explainedBy !== undefined)],
  [/^No other shape (of the same (type|shape|colour)|with the same text) is left$/, () => shapes().length === 1 && shapes()[0].explainedBy !== undefined],
  // "Show the explanation's picture large": for what is selected, and with nothing selected for what the pointer is on.
  [/^Select or point at an item explained with a picture$/, () => !inHand().some(showsPicture)],
  // The phases' commands on a drawing that has none (src/ui/phases/commands.ts): only "Add phases to this drawing" runs there.
  [new RegExp(`^${NO_PHASES}$`), () => phasesOf(doc()).length === 0],
  // "Talk to the agent" (src/ui/voice/commands.ts): greyed where the drawing on the stage is in no workspace, so has no chat to talk into.
  [new RegExp(`^${NO_BOX.localOnly}$`), () => useRemote.getState().documentId === null && !inPractice()],
  // "Read the agent's answers aloud" (src/ui/voice/commands.ts): greyed where the browser has no voice made on this computer.
  [new RegExp(`^${NO_VOICE_HERE}$`), () => !canReadAloud()],
  // The rows that have a speech service read the last answer (src/ui/voice/commands.ts): each greyed where the server was not handed its service,
  // and else where the chat of the drawing on the stage has no answer, and while a talk is presented.
  ...SPEECH_SERVICES.map((service): [RegExp, () => boolean] => [new RegExp(`^${notHanded(service)}$`), () => !servicesHanded.told(service.id)]),
  [new RegExp(`^${ANSWER_NOT_SENT.none}$`), () => (agent.store.getState().chats[useRemote.getState().documentId ?? '']?.turns.length ?? 0) === 0],
  [new RegExp(`^${ANSWER_NOT_SENT.presenting}$`), () => useUI.getState().presenting],
  // "Copy the decisions as text" (src/ui/decisions/commands.ts): nothing to copy until the drawing has a decision.
  [new RegExp(`^${NO_DECISIONS}$`), () => decisionsOf(doc()).length === 0],
  // A mark's commands (src/ui/workMark/commands.ts): a colour for every source at once, and every mark taken away.
  [/^No shape of this drawing is marked$/, () => !Object.values(doc().nodes).some((n) => n.mark !== undefined)],
  [/^No shape of this diagram starts anything$/, () => sources().length === 0],
  [/^Every source of this diagram has a mark already$/, () => sources().every((id) => doc().nodes[id]?.mark !== undefined)],
  // …"Mark what leaves this shape…" in Basic, whose properties show a shape's data flow for shapes alone…
  [/^Select shapes alone first: with a connector selected too, the properties do not show their data flow$/, () => !inFactory() && shapes().length > 0 && connectors().length > 0],
  // …and "Mark what leaves this shape…" in AI factory: nothing leaves a shape that takes no part in a run.
  [
    /^((This shape takes no part in a run, so nothing leaves it\. Let it|These shapes take no part in a run, so nothing leaves them\. Let them) take part first|A budget watches what a run spends: no work passes through it, so nothing leaves it|No work passes through these shapes, so nothing leaves them)$/,
    () => inFactory() && shapes().length > 0 && shapes().every((n) => (factoryGraph().stations.get(n.id)?.role ?? 'none') === 'none'),
  ],
  // A breakpoint's commands (src/ui/breakpoints/commands.ts): on the selected shapes alone; with none set there is none to clear or to go on to.
  [/^Select a shape first, or right click one$/, () => shapes().length === 0],
  // A start point's and an end point's (src/ui/startEnd/commands.ts): on every selected shape but a text and a note.
  [/^A (text|note|text or a note) is not a place in a run: mark a shape$/, () => shapes().length > 0 && shapes().every((n) => n.kind === 'text' || n.kind === 'note')],
  [/^A zone, a text and a note take no breakpoint$/, () => shapes().length > 0 && shapes().every((n) => n.kind === 'zone' || n.kind === 'text' || n.kind === 'note')],
  [/^No breakpoint is set$/, () => breakpointsNow(doc()).size === 0],
  [/^Set a breakpoint first: right click a shape$/, () => breakpointsNow(doc()).size === 0],
  // The way back to a breakpoint that a run left: none is held for the run on the stage as it goes now; the run stands at it; its breakpoint is cleared; a story with other steps.
  [/^The run has not stopped at a breakpoint$/, () => !stopOfThisRun() || ui().exporting],
  [/^The run stands at the breakpoint$/, () => stopOfThisRun() && runStandsAtStop()],
  [/^The breakpoint that the run stopped at is cleared$/, () => stopOfThisRun() && !breakpointsNow(doc()).has(useRunDebug.getState().stopped!.shape)],
  [/^The steps changed since the stop: follow the piece of work, or stop following, as it was then$/, () => stopOfThisRun() && useRun.getState().motion === 'beats'],
  // The flags on what others changed (src/ui/flags/commands.ts): with none there is none to go to or to clear.
  [/^Nothing is flagged$/, () => flagsOf(doc().id).length === 0],
  // A debugger's steps for the piece of work in hand (src/ui/runDebug/step.ts): no run yet; no piece to take in hand; nothing to step
  // out of on the main diagram; nowhere to go back to from the first stop; nothing after the last, of a piece that is done or is still open where the record stops.
  [/^Play a run first(: press .+)?$/, () => inFactory() && useRun.getState().run === null],
  [/^The stepping card stays away while a tutorial is in hand$/, () => told() !== null],
  [/^No piece of work is on the stage yet$/, () => useRun.getState().run !== null && (runReader()?.cases().length ?? 0) === 0],
  [/^The stage is on the main diagram: there is nothing to step out of$/, () => useRun.getState().run !== null && stageScope() === ''],
  [/^This is where .+ begins$/, () => useRun.getState().run !== null && useRun.getState().beat <= 0],
  [/^.+ is done: nothing more happens to it$/, () => (runReader()?.cases() ?? []).some((work) => work.ended !== null)],
  [/^The run ends here: .+ is still at .+$/, () => (runReader()?.cases() ?? []).some((work) => work.ended === null)],
  [/^This story does not tell what happens inside .+\. Step into goes in from Build or Simulate$/, () => ui().factoryView === 'story'],
  [/^In Basic (press .+: the data flow|play the data flow: it) pauses at the next breakpoint$/, () => ui().appMode === 'basic'],
  // The watch window's two (src/ui/runWatch/commands.ts): the first waits for a run that stands at a stop, the second for the window to be in sight.
  [/^Pause a run at a breakpoint first$/, () => !runStandsAtStop()],
  [/^The watch window is not in sight$/, () => !watchInSight()],
  [/^Select a shape that is not locked first$/, () => editable().length === 0],
  [/^Select a shape first$/, () => shapes().length === 0],
  // The two commands of the monospace font (src/ui/look/commands.ts) wait for a shape or a connector that is no band of a Sankey among what is selected.
  [/^A band of a Sankey bears no label$/, () => shapes().length === 0 && connectors().length > 0 && connectors().every((edge) => isBand(doc(), edge))],
  // The two commands of the prompt (src/ui/look/commands.ts) wait for a text shape or a note in the monospace font among what is selected.
  [/^Select a text or a note in the monospace font first$/, () => shapes().length > 0 && !shapes().some((node) => (node.kind === 'text' || node.kind === 'note') && node.style.font === 'mono')],
  // The six commands that draw icons in one colour, as outlines and as they were made (src/ui/look/commands.ts): the three of the selection wait for a shape
  // that is drawn as an icon among what is selected, the three of the whole drawing for one in any diagram of the drawing.
  [/^Select a shape that is drawn as an icon first$/, () => shapes().length > 0 && !shapes().some(drawnAsIcon)],
  // The row that gives every shape back to the setting Labels rests while no shape of any diagram says a way of its own.
  [/^Every shape follows “Labels” already$/, () => ![doc(), ...Object.values(doc().diagrams ?? {}), ...(doc().trail ?? [])].some((diagram) => Object.values(diagram.nodes).some((node) => node.style.labelMode !== undefined))],
  [/^This drawing has no shape that is drawn as an icon$/, () => ![doc(), ...Object.values(doc().diagrams ?? {}), ...(doc().trail ?? [])].some((diagram) => Object.values(diagram.nodes).some(drawnAsIcon))],
  [/^Select one shape or one connector first$/, () => shapes().length + connectors().length !== 1],
  [/^Select shapes, or one connector, first$/, () => shapes().length === 0 && connectors().length === 0],
  [/^Options open for one connector at a time$/, () => shapes().length === 0 && connectors().length > 1],
  [/^No shape is locked$/, () => !Object.values(doc().nodes).some((n) => n.locked)],
  [/^Nothing is selected$/, () => shapes().length === 0 && connectors().length === 0],
  [/^The diagram has no shapes yet$/, () => Object.keys(doc().nodes).length === 0],
  [
    /^There is no connector here to tidy$/,
    () => {
      const { nodeIds, edgeIds } = ui().selection
      const all = nodeIds.length + edgeIds.length === 0
      return !reachableEdges().some((e) => all || edgeIds.includes(e.id) || nodeIds.includes(e.source.nodeId) || nodeIds.includes(e.target.nodeId))
    },
  ],
  [/^Select two shapes or more, or nothing to arrange everything$/, () => shapes().filter((n) => n.kind !== 'zone').length < 2 && shapes().length + connectors().length > 0],
  [
    /^Every shape is hidden, locked or dimmed$/,
    () => {
      const all = Object.values(doc().nodes)
      return all.length > 0 && !all.some(canMove)
    },
  ],
  // "Arrange this layer" (src/ui/connectors/arrange/commands.ts): the layer in hand needs one shape that can move.
  [/^This layer has no shapes yet$/, () => onActiveLayer().length === 0],
  [/^Every shape of this layer is hidden, locked or dimmed$/, () => onActiveLayer().length > 0 && !onActiveLayer().some(canMove)],
  [
    /^The active layer is hidden, locked or dimmed$/,
    () => {
      const layer = layerById(doc(), ui().activeLayerId)
      return !layer || !layer.visible || layer.locked || isLayerInert(layer.id)
    },
  ],
  [/^Select two shapes or more first$/, () => shapes().length < 2],
  // "Group" and "Ungroup" (src/ui/groups/commands.ts): Group takes two shapes or more of one layer that are not one group already; Ungroup a shape of a group.
  [/^Select two or more shapes$/, () => shapes().length < 2],
  [/^These shapes are already a group$/, () => isOneGroup(doc(), ui().selection.nodeIds)],
  [/^These shapes are on \d+ layers\. Put them on one layer first$/, () => new Set(shapes().map((n) => n.layerId)).size >= 2],
  [/^Select a group first$/, () => ui().selection.nodeIds.every((id) => matesOf(doc(), id).length === 0)],
  // Align, Space evenly and Make the same size (./arrange.ts) rest while the selected shapes are one whole group.
  [/^Ungroup first to line up the shapes of a group$/, () => isOneGroup(doc(), ui().selection.nodeIds)],
  // Space evenly over two blocks of which one is a group that is selected whole.
  [/^A group counts as one shape\. Select three shapes or more first, or ungroup$/, () => blocksOf(doc(), ui().selection.nodeIds).length === 2 && shapes().length > 2],
  // The three about the copy that the workspace keeps of a linked diagram (./diagrams.ts): they speak of the web address that the one selected Diagram shape links to, or of the kept copy that stands in front.
  [/^Select a Diagram shape with a web address first$/, () => addressLinkedBy(shapes().length === 1 ? shapes()[0] : undefined) === undefined && copyInFront() === undefined],
  [/^Select one shape that has a diagram inside first$/, () => !(shapes().length === 1 && Object.keys(doc().diagrams?.[shapes()[0]?.explodesTo ?? '']?.nodes ?? {}).length > 0)],
  [/^Select three shapes or more first$/, () => shapes().length < 3],
  [/^Select a shape that is lifted off its layer first$/, () => !shapes().some((n) => n.lift > 0)],
  // A shape the stage left selected when a story came back out of the diagram inside it (../storySelection.ts).
  [/^The scenario left this shape selected\. Click it first$/, () => inFactory() && shapes().length === 1 && selectionIsTheStorys()],
  [/^Select a shape that is turned first$/, () => shapes().length === 0],
  [/^The selected shape is not turned$/, () => shapes().length === 1 && shapes()[0].rotation === 0],
  [/^None of the selected shapes is turned$/, () => shapes().length > 1 && shapes().every((n) => n.rotation === 0)],
  [/^Text lies flat: it has no height to change$/, () => shapes().length > 0 && shapes().every((n) => n.kind === 'text')],
  [/^Select a connector first$/, () => connectors().length === 0],
  [/^Select a zone first$/, () => !shapes().some((n) => n.kind === 'zone')],
  // "Loop: while … is true" and its two (./loop.ts): they lay on the selected loops, the connectors from a shape back to itself.
  [/^Select a connector from a shape back to itself first$/, () => !connectors().some((e) => e.source.nodeId === e.target.nodeId)],
  // "Reverse connector direction" (../reverseConnectors.ts): with no connector selected it takes those between the selected shapes.
  [/^Select a connector, or two shapes that a connector joins$/, () => connectors().length === 0 && !Object.values(doc().edges).some((e) => [e.source.nodeId, e.target.nodeId].every((end) => shapes().some((n) => n.id === end)))],
  [/^(This connector has|These connectors have) no bend points$/, () => connectors().length > 0 && !connectors().some((e) => e.waypoints?.length)],
  [/^Both ends choose their own side already$/, () => connectors().length > 0 && !connectors().some(pinned)],
  [/^No style has been copied yet\. Copy one( \(.+\))? first$/, () => heldShapeStyle() === null && heldConnectorLook() === null],
  [/^The copied style is for shapes\. Select a shape first$/, () => heldShapeStyle() !== null && heldConnectorLook() === null && shapes().length === 0],
  [
    /^The copied style is for connectors\. Select a connector first$/,
    () => heldConnectorLook() !== null && heldShapeStyle() === null && connectors().length === 0,
  ],
  [/^The selected shape is locked\. Unlock it( \(.+\))? first$/, () => shapes().length === 1 && shapes()[0].locked === true],
  [/^The selected shapes are locked\. Unlock them( \(.+\))? first$/, () => shapes().length > 1 && shapes().every((n) => n.locked)],
  [
    /^The selected shape is on a hidden or locked layer$/,
    () => shapes().length === 1 && !shapes()[0].locked && (!layerOf(shapes()[0])?.visible || !!layerOf(shapes()[0])?.locked),
  ],
  [/^The selected shapes are locked, or on a hidden or locked layer$/, () => shapes().length > 1 && editable().length === 0],
  // "Background and text colours…" (ui/shapeColours) opens from the chip on the bar over the selection: shapes that may be changed are selected and that bar is away.
  [/^The bar over the selection is hidden$/, () => editable().length > 0],
  // "Colours as drawn" (ui/shapeColours) gives an icon back the colours it was drawn in: it rests where no selected shape is such an icon, and where none of them wears a colour someone chose.
  [/^No selected shape is an icon: only an icon has colours it was drawn in$/, () => shapes().length > 0 && shapes().every((n) => asDrawn(n) === null)],
  [/^Every selected icon is in the colours it was drawn in$/, () => shapes().some((n) => asDrawn(n) !== null) && shapes().every((n) => asDrawn(n) === null || n.style.markColor === undefined)],
  // "Add a gradient to the fill" (./gradientCommand.ts) rests where no selected shape is of a kind that draws one: laid on any of them, a gradient is not drawn.
  [/^No selected shape takes a gradient: a plain shape, such as a box or an ellipse, does$/, () => shapes().length > 0 && shapes().every((n) => shapeFillRun({ kind: n.kind, style: withFillRun(n.style, { from: '#000000', to: '#ffffff' }) }) === undefined)],
  // "Fill with a picture…" (./pictureFillCommand.ts) rests where no selected shape is of a kind that draws a picture: on its top, or on its floor as a zone does.
  [/^No selected shape takes a picture: a plain shape or a zone does$/, () => shapes().length > 0 && !shapes().some((n) => wearsPicture(n.kind))],
  // The same command waits where the look of the drawing coloured the fill of a selected shape that draws a gradient: out of the look, that shape has another fill.
  [/^The look (Dark|Neon) coloured this fill: choose "Drawing look: As drawn" first, then add the gradient$/, () => shapes().some((n) => shapeFillRun({ kind: n.kind, style: withFillRun(n.style, { from: '#000000', to: '#ffffff' }) }) !== undefined && shapeOutOfLook(n, useDoc.getState().doc.settings).style.fill !== n.style.fill)],
  // "Add a gradient to the canvas" (./canvasGradientCommand.ts) waits where the drawing is in a look and its canvas has the colour of that look.
  [/^The look (Dark|Neon) colours the canvas: choose As drawn first$/, () => (['dark', 'neon'] as const).some((look) => doc().settings.palette === look && doc().settings.background.toLowerCase() === lookGround(look).toLowerCase())],
  [/^The selected shape holds no picture$/, () => editable().length === 1 && !editable()[0].imageSrc],
  [/^Not every selected shape holds a picture$/, () => editable().length > 1 && editable().some((n) => !n.imageSrc)],
  [/^Select one shape first$/, () => !(shapes().length === 1 && connectors().length === 0)],
  // The reach of a shape in a threat model (defs/threatReach.ts): of one shape that is no zone, in a drawing that holds a trust boundary.
  [/^Select one shape that is no zone first$/, () => shapes().length === 1 && connectors().length === 0 && shapes()[0].kind === 'zone'],
  [/^For a drawing with a trust boundary$/, () => shapes().length === 1 && connectors().length === 0 && shapes()[0].kind !== 'zone' && !Object.values(doc().nodes).some(isBoundary)],
  // The steps of a reach that is shown (defs/threatReach.ts): while none is shown, and while the one shown has no second step.
  [/^Ask what can be reached from a shape first$/, () => reachShownBy(ui().standOut) === undefined],
  [/^For a reach of two steps or more$/, () => (reachShownBy(ui().standOut)?.steps ?? 2) < 2],
  // The shapes a person brought in as files (defs/custom.ts). No state of this test drops an SVG or keeps a shape.
  [/^For an SVG that just lost something as it became a shape$/, () => true],
  [/^Select one drawing, figure, picture, 3D model or file of yours, not kept yet$/, () => !(shapes().length === 1 && connectors().length === 0 && Boolean(shapes()[0].kind === 'art' ? shapes()[0].artSvg || shapes()[0].parts || shapes()[0].file !== undefined : shapes()[0].kind === 'image' && (shapes()[0].imageSrc || shapes()[0].file)))],
  [/^Select one shape that is kept in my shapes$/, () => true],
  // "Stand it up in 3D" and "Lay it flat" (./standPicture.ts): one shape drawn from an SVG picture of its own, and one whose picture stands.
  [new RegExp(`^${STANDS_NOT.none}$`), () => !(shapes().length === 1 && hasOwnPicture(shapes()[0]))],
  [new RegExp(`^${STANDS_NOT.empty}$`), () => shapes().length === 1 && hasOwnPicture(shapes()[0])],
  [new RegExp(`^${STANDS_NOT.readyMade}$`), () => shapes().length === 1 && shapes()[0].artSvg !== undefined && shapes()[0].concept !== undefined],
  [new RegExp(`^${STANDS_NOT.noFigure}$`), () => !(shapes().length === 1 && hasStandingPicture(shapes()[0]))],
  [/^Select one shape that holds a file$/, () => true],
  // "What is this shape?" (ui/whatIs): the one selected item has no card: no sentence of its kind, no diagram inside and no explanation.
  [/^This shape has nothing to say$/, () => shapes().length === 1 && connectors().length === 0 && !shapes()[0].explainedBy && !shapes()[0].explodesTo],
  [/^This connector has nothing to say$/, () => shapes().length === 0 && connectors().length === 1 && !connectors()[0].explainedBy],
  // "Select the flows that cross this boundary" (./crosses.ts): one zone or one boundary line, and nothing else.
  [new RegExp(`^${ONE_BOUNDARY_FIRST}$`), () => connectors().length > 0 || shapes().length !== 1 || (shapes()[0].kind !== 'zone' && !isBoundaryLine(shapes()[0]))],
  // "Show the flows that cross a boundary" (./threats.ts): the drawing holds a trust boundary.
  [new RegExp(`^${ADD_A_BOUNDARY_FIRST}$`), () => !Object.values(doc().nodes).some(isBoundary)],
  // "Add a loop" (./homeLoop.ts): one or two shapes that the keyboard reaches and nothing else, zones among them or not; with one, a shape to go to.
  [new RegExp(`^${SELECT_FIRST}$`), () => connectors().length > 0 || ![1, 2].includes(shapes().length) || shapes().some((shape) => !reachableNodes().some((reached) => reached.id === shape.id))],
  [
    new RegExp(`^${NO_END}$`),
    () =>
      shapes().length === 1 &&
      reachableNodes().every((other) => other.id === shapes()[0].id || homeLoopsOf(doc()).some((loop) => loop.home === shapes()[0].id && loop.end === other.id)),
  ],
  // "Hide the arch of the loop" and "Hide the shadow of the loop" (./homeLoop.ts): a loop is picked, and it does not hide the other of the two.
  [new RegExp(`^${PICK_LOOP_FIRST}$`), () => ui().pickedHomeLoopId === null],
  // "Put the loop back to its plain shape" (./homeLoopShape.ts): the picked loop says no width of its own.
  [new RegExp(`^${PLAIN_ALREADY}$`), () => homeLoopsOf(doc()).some((loop) => loop.id === ui().pickedHomeLoopId && homeLoopWide(loop) === undefined)],
  [/^The (?:arch|shadow) is hidden: a loop shows at least one of the two\.$/, () => homeLoopsOf(doc()).some((loop) => loop.id === ui().pickedHomeLoopId && hiddenHomeLoopTrip(loop) !== undefined)],
  // "Connect this shape to…" (ui/connectTo) names the command that finds the one shape by its name.
  [/^Select one shape first: “Go to anything on this drawing…” finds it$/, () => !(shapes().length === 1 && connectors().length === 0)],
  // "Connect this shape to…" (ui/connectTo): a connector leads from the one shape to every other the keyboard can reach.
  [
    /^There is no other shape to connect to$/,
    () =>
      shapes().length === 1 &&
      reachableNodes().every((other) => other.id === shapes()[0].id || Object.values(doc().edges).some((e) => e.source.nodeId === shapes()[0].id && e.target.nodeId === other.id)),
  ],
  // "Add what goes with this shape…" (ui/suggest): the table of what goes with a shape has no row for what the one shape in hand runs as.
  [/^Nothing usually goes with “.+”$/, () => shapes().length === 1 && connectors().length === 0 && offersFor(doc(), shapes()[0]).length === 0],
  // "Put in…" (ui/putIn): the selected shapes stand on more than one layer, or their one layer cannot be worked on.
  [/^These shapes stand on \d+ layers: select shapes of one layer$/, () => new Set(shapes().map((n) => n.layerId)).size > 1],
  [/^.+ is (hidden: show|locked: unlock) it to put its shapes in a zone$/, () => shapes().length > 0 && (!layerOf(shapes()[0])?.visible || !!layerOf(shapes()[0])?.locked)],
  [
    /^The layer of the selected shape is hidden or locked$/,
    () => shapes().length === 1 && connectors().length === 0 && (!layerOf(shapes()[0])?.visible || !!layerOf(shapes()[0])?.locked),
  ],
  [/^This is the top layer$/, () => doc().layers.at(-1)?.id === ui().activeLayerId],
  [/^This is the bottom layer$/, () => doc().layers[0]?.id === ui().activeLayerId],
  [/^The diagram has only one layer$/, () => doc().layers.length === 1],
  [/^Every layer is showing$/, () => doc().layers.every((l) => l.visible)],
  [/^The layers are as far apart as they go$/, () => doc().settings.layerSpacing >= 600],
  [/^The layers are as close together as they go$/, () => doc().settings.layerSpacing <= 0],
  // layer.raise and layer.letDown: the layer in hand in the 3D view, and the room under layers that shows.
  [/^The bottom layer stays where it is\. Raise a layer above it$/, () => activeAt() === 0 && doc().layers.length > 1],
  [/^This layer is as high as it goes$/, () => roomUnder(ui().activeLayerId) >= GAP_MAX],
  [/^This layer is not raised$/, () => layersNow().slice(0, activeAt() + 1).every((layer) => roomUnder(layer.id) === 0)],
  [/^“.+” rests on “.+”\. Let that layer down$/, () => roomUnder(ui().activeLayerId) === 0 && layersNow().slice(0, Math.max(0, activeAt())).some((layer) => roomUnder(layer.id) > 0)],
  // layer.putAllBack: a layer of the drawing that is raised, or hidden in this window.
  [/^No layer is raised or hidden here$/, () => layersNow().every((layer) => roomUnder(layer.id) === 0 && !ui().asideLayerIds.includes(layer.id))],
  // layer.hideHere: the layer in hand is hidden in this window; and while someone presents the list on the stage, which is the way back, is not drawn.
  [/^This layer is hidden here already$/, () => ui().asideLayerIds.includes(ui().activeLayerId)],
  [/^Stop presenting( \(.+\))? first$/, () => ui().presenting],
  // layer.sheetsSeeThrough: no layer's sheet is solid in any measure (`Layer.solid`).
  [/^Every sheet is see-through already$/, () => doc().layers.every((l) => !((l.solid ?? 0) > 0))],
  // layer.sheetsNoGlow: no layer's sheet has a glowing edge (`Layer.sheetGlow`).
  [/^No sheet has a glowing edge$/, () => doc().layers.every((l) => !((l.sheetGlow ?? 0) > 0))],
  [/^No diagram inside a shape is open$/, () => (doc().trail?.length ?? 0) === 0],
  // diagram.openInTab: at the top of the drawing it wants the one shape whose diagram gets the tab.
  [/^Select one shape: the diagram inside it gets the tab$/, () => (doc().trail?.length ?? 0) === 0 && !(shapes().length === 1 && connectors().length === 0)],
  [/^This shape has no diagram inside$/, () => shapes().length === 1 && connectors().length === 0 && !shapes()[0].explodesTo],
  [/^Select one shape that has no diagram inside yet$/, () => !(shapes().length === 1 && connectors().length === 0 && !shapes()[0].explodesTo)],
  [/^Select a shape that has a diagram inside first$/, () => !shapes().some((n) => !!n.explodesTo)],
  [/^Select the shapes to keep on the stage first$/, () => shapes().length === 0 && connectors().length === 0 && ui().shownNodeIds === null],
  [/^Everything is showing$/, () => ui().shownNodeIds === null],
  // "Show everything" while a phase holds the stage alone (`phaseShowsAll` of src/ui/phases/hold.ts): the phase's own two sentences.
  [/^Everything of “.+” is showing$/, () => ui().shownBy === 'phase' && (ui().shownNodeIds?.length ?? 0) > 0],
  [/^Nothing is there yet in “.+”$/, () => ui().shownBy === 'phase' && ui().shownNodeIds?.length === 0],
  [/^Switch to the 3D view first$/, () => ui().viewMode !== '3d'],
  [/^With a shape selected the arrows nudge it instead$/, () => shapes().length > 0],
  [/^No view has been saved in this place yet$/, () => doc().views.length < 9],
  // Each diagram has its own start view (./canvas.ts): the command that removes it says which has none.
  [/^This drawing has no start view$/, () => (doc().trail?.length ?? 0) === 0 && !doc().views.some((view) => view.start)],
  [/^This diagram has no start view$/, () => (doc().trail?.length ?? 0) > 0 && !doc().views.some((view) => view.start)],
  // “Open with a slow turn” (./slowTurnSwitch.ts) is for a 3D start view of the drawing itself: its row says which of the three is missing.
  [/^This drawing has no start view: “Set this view as the start view” makes one$/, () => (doc().trail?.length ?? 0) === 0 && !doc().views.some((view) => view.start)],
  [/^A flat view does not turn: use “Set this view as the start view” in 3D$/, () => (doc().trail?.length ?? 0) === 0 && doc().views.some((view) => view.start && view.pose.projection === 'orthographic')],
  [/^Only the drawing itself opens with a slow turn, not a diagram inside a shape$/, () => (doc().trail?.length ?? 0) > 0],
  // “Wireframe in 3D” (./wireframeSwitch.ts) turns where the shapes of the drawing wear pen edges in 3D: its row says which of the two is missing.
  [/^Choose (?:the icon set .+|an icon set that is drawn by hand) first$/, () => linesOf(doc().settings) === 'exact'],
  [new RegExp(`^${TOO_LARGE_FOR_WIRES}$`), () => linesOf(doc().settings) === 'freehand' && !byHand(freehandPlan(doc().settings, freehandLoad(doc())), 'edges', 'box')],
  // “Stop pulsing and moving” (./motionHeldSwitch.ts) turns where lines may move on this computer.
  [new RegExp(`^${SYSTEM_REDUCES_MOTION}$`), () => lessMotionHolds()],
  // A brand by hand (./brandCommands.ts): none to take off where the drawing wears none, and one is kept only in a workspace.
  [new RegExp(`^${NO_BRAND_ON}$`), () => doc().settings.brand === undefined],
  [new RegExp(`^${NO_WORKSPACE}$`), () => !useRemote.getState().connected],
  // The commands that write the drawing in another notation (./writeAs.ts), asked of every diagram.
  [new RegExp(`^${NOTHING_TO_WRITE.already}$`), () => everyContent(doc()).some(({ nodes }) => Object.keys(nodes).length > 0)],
  [/^No shape here turns: /, () => everyContent(doc()).some(({ nodes }) => Object.keys(nodes).length > 0)],
  [new RegExp(`^${NOTHING_TO_WRITE.noShapes}$`), () => everyContent(doc()).every(({ nodes }) => Object.keys(nodes).length === 0)],
  [new RegExp(`^${NOTHING_TO_WRITE.noTurned}$`), () => everyContent(doc()).every(({ nodes }) => Object.values(nodes).every((node) => node.was === undefined))],
  // “Add a legend of the lines” (./legendOfLines.ts) lists the connectors of the open diagram that no Sankey paints: its row says which of the two is missing.
  [new RegExp(`^${NO_LINE_TO_LIST.none}$`), () => Object.keys(doc().edges).length === 0],
  [new RegExp(`^${NO_LINE_TO_LIST.bands}$`), () => Object.keys(doc().edges).length > 0 && Object.values(doc().edges).every((line) => sankeyOf(doc(), line.id) !== undefined)],
  [/^The data flow is at its fastest$/, () => !inFactory() && doc().settings.sim.speed >= 4],
  [/^The data flow is at its slowest$/, () => !inFactory() && doc().settings.sim.speed <= 0.25],
  // The two interfaces (ai-factory-core.md, 1.5 and 7.1): each side's commands say whose they are on the other.
  [/^Data flow belongs to the Basic interface$/, inFactory],
  [/^Record belongs to the Basic interface$/, inFactory],
  [/^Turn Record on to see its recordings$/, () => !useUI.getState().record],
  [/^Recordings are kept when .+ runs from its own server on this computer$/, () => useUI.getState().record],
  // “Start or stop recording” (./modes.ts) where Record is on in Basic or could be: the tab is off, a take rests in hand, or the take is played or its video is made.
  [new RegExp(`^${RECORD_TAKE_WITH_RECORD}$`), () => !useUI.getState().record],
  [new RegExp(`^${RECORD_TAKE_IN_HAND}$`), () => useTake.getState().phase === 'taken'],
  [new RegExp(`^${RECORD_TAKE_SHOWN}$`), takeIsShown],
  [/^This belongs to the AI factory interface$/, () => !inFactory()],
  [/^Go to Story first( \(.+\))?$/, () => inFactory() && ui().factoryView !== 'story'],
  [/^This is the fastest a scenario plays$/, () => inFactory() && useRun.getState().speed === RUN_SPEEDS.at(-1)],
  [/^This is the slowest a scenario plays$/, () => inFactory() && useRun.getState().speed === RUN_SPEEDS[0]],
  [/^There is no run yet\. Play the scenario first( \(.+\))?$/, () => inFactory() && useRun.getState().run === null],
  [/^The run is still being worked out$/, () => inFactory() && useRun.getState().status === 'working'],
  // In both interfaces: layer.hideHere says it too, where the list on the stage is hidden with the rest.
  [/^Show the interface first( \(.+\))?$/, () => !ui().showUI],
  // A view that has put nothing in the dock has no dock (src/ui/factory/slots.ts); the sentence names the open view.
  [
    /^(Build|Story|Simulate|Observe) has no panel under the drawing$/,
    () => inFactory() && factoryViewParts(ui().factoryView).Dock === undefined && commandUnavailable('factory.dock')?.toLowerCase().startsWith(ui().factoryView) === true,
  ],
  [/^A built-in scenario cannot be renamed\. Duplicate it first$/, () => inFactory() && builtInScenario()],
  [/^A built-in scenario cannot be deleted$/, () => inFactory() && builtInScenario()],
  // `scenario.fromHere` (the specification's 2.4), with something selected…
  [/^Nothing that is selected takes part in a run$/, () => inFactory() && shapes().length + connectors().length > 0],
  [/^No scenario can be told along this selection yet$/, () => inFactory() && shapes().length + connectors().length > 0],
  // …and with nothing selected: the path the run took.
  [/^This scenario is a tour: nothing travels, so there is no path to keep$/, () => inFactory() && isTour(openScenario())],
  [/^A path inside a shape cannot be kept\. Leave this diagram first$/, () => inFactory() && useRun.getState().alone],
  [/^Nothing travels in this scenario, so there is no path to keep$/, () => inFactory() && useRun.getState().run !== null],
  [/^This piece of work goes nowhere, so there is no path to keep$/, () => inFactory() && useRun.getState().run !== null],
  [/^There is no path to keep yet$/, () => inFactory() && useRun.getState().run !== null],
  [/^This path has \d+ steps\. A story holds 400 at most$/, () => inFactory() && useRun.getState().run !== null],
  [/^A diagram holds 100 scenarios at most\. Delete one first$/, () => inFactory() && factoryOf(doc()).scenarios.length >= 100],
  // `run.again` (4.3), `run.compare` (5.3), a lens that reads a run (2.7).
  [/^One piece of work goes the main way: chance plays no part$/, () => inFactory() && (useRun.getState().part === 'lead' || !hasLoad(openScenario()))],
  // …and of a tour, in which nothing travels (2.3), while nothing was sent into it by hand.
  [/^This scenario is a tour: chance plays no part$/, () => inFactory() && isTour(openScenario())],
  // Which of the forty runs is on the stage (the owner's feature "lucks"): `run.luck.worst`, `.typical`, `.best` and `.own`.
  // With no count in, in another view…
  [/^The 40 runs are worked out in Simulate: open it first$/, () => inFactory() && !inSimulate() && (useLucks.getState().state !== 'in' || useLucks.getState().tally === null)],
  // …and in Simulate itself: where nothing on the screen shows a count though the card and the tab could, while
  // a count is on its way, and where one is refused (the card's own words for the two).
  [/^Press More on the card or open the Simulate tab first$/, () => inSimulate() && ui().showUI && somethingTakesPart() && useLucks.getState().state === 'none' && useLucks.getState().why === null],
  [/^\d+ of 40 runs worked out$/, () => inSimulate() && useLucks.getState().state === 'filling'],
  [/^Not counted over 40 runs: .+[^.]$/, () => inSimulate() && useLucks.getState().why !== null],
  [/^Every run comes out the same: nothing is left to chance$/, () => inFactory() && useLucks.getState().tally?.same === true],
  [/^The scenario’s own run is shown$/, () => inFactory() && useRun.getState().run?.seed === openScenario().clock.seed],
  [
    /^This scenario changes nothing, so there is nothing to compare with$/,
    () => inFactory() && openScenario().changes.length === 0 && useRun.getState().whatIf === null && useRun.getState().comparing === null,
  ],
  [/^This is read from a run\. Play the scenario first( \(.+\))?$/, () => inFactory() && useRun.getState().run === null],
  // A run that was handed in is on the stage (a recorded run: the owner's feature "traces"). What changes a
  // simulated run says the runtime's own reason for it (`HANDED_REFUSALS`: `run.again`, a what-if, `run.sendOne`,
  // `run.keep`, `run.compare`), and the path of such a run is not kept as a scenario's steps (`scenario.fromHere`).
  [/^A recorded run happened once: it cannot be run again$/, () => inFactory() && useRun.getState().handed],
  [/^A what-if changes a simulated run: close the recorded run first$/, () => inFactory() && useRun.getState().handed],
  [/^Work cannot be sent into a recorded run$/, () => inFactory() && useRun.getState().handed],
  [/^A recorded run is kept as a file: Save this run as a file$/, () => inFactory() && useRun.getState().handed],
  [/^A recorded run is not worked out, so there is no other run of it to compare with$/, () => inFactory() && useRun.getState().handed],
  [/^A recorded run is not told in steps, so there is no path to keep$/, () => inFactory() && useRun.getState().handed],
  // What work waits for (ai-factory-toc.md, T7.1): `factory.waits.next` and `.previous`, where nothing was played
  // yet (no run on the stage, or a run in steps before its first step: the stage has no moment to ask
  // about), and where the one reader names nothing that holds work up at the moment the stage shows.
  [/^Play a scenario first( \(.+\))?$/, () => inFactory() && heldUpNow() === -1],
  [/^Nothing waits at this moment$/, () => inFactory() && heldUpNow() === 0],
  // The ticked layers of the layers pane (lead-addenda 17: layer.showOnlyTicked, .showTicked, .hideTicked,
  // .lockTicked, .deleteTicked). The sentences are the pane's own (src/ui/layers).
  [/^Tick one or more layers first$/, () => tickedNow().length === 0],
  [/^This is the only layer of the diagram$/, () => layersNow().length < 2],
  [/^The ticked layers are showing already$/, () => tickedNow().length > 0 && tickedNow().every((layer) => layer.visible)],
  [/^The ticked layers are hidden already$/, () => tickedNow().length > 0 && tickedNow().every((layer) => !layer.visible)],
  [/^A diagram always has at least one layer: untick one to delete the others$/, () => tickedNow().length >= layersNow().length],
  // layer.tickAll, layer.tickNone.
  [/^Every layer is ticked already$/, () => tickedNow().length === layersNow().length],
  [/^No layer is ticked$/, () => tickedNow().length === 0],
  // layer.merge, and where a ticked layer is locked; layer.mergeDown, where the active layer is.
  [/^Tick two or more layers to merge them$/, () => tickedNow().length < 2],
  [/^.+ is locked: unlock it to merge it$/, () => tickedNow().some((layer) => layer.locked) || !!layersNow()[activeAt()]?.locked],
  // layer.mergeDown.
  [/^.+ is locked: unlock it to merge into it$/, () => !!layersNow()[activeAt() - 1]?.locked],
  [/^.+ is the bottom layer: there is no layer below to merge it into$/, () => activeAt() === 0],
  [/^Untick the layers to merge one layer down, or merge the ticked layers$/, () => tickedNow().length > 0],
  [/^There is no layer to merge down$/, () => activeAt() < 0],
  // layer.split: the layer in hand is locked, every shape of it is selected, or no layer is in hand.
  [/^“.+” is locked: unlock it to split it$/, () => !!layersNow()[activeAt()]?.locked],
  [/^A diagram holds \d+ layers at the most: remove or merge one to split “.+”$/, () => layersNow().length >= LIMITS.layers],
  [
    /^Every shape on “.+” is selected: leave one out, or drag the layer by its name to move it whole$/,
    () => {
      const onLayer = Object.values(doc().nodes).filter((node) => node.layerId === ui().activeLayerId)
      return onLayer.length > 0 && onLayer.every((node) => ui().selection.nodeIds.includes(node.id))
    },
  ],
  [/^There is no layer to split$/, () => activeAt() < 0],
  [/^An export is still being made$/, () => ui().exporting],
  [/^No agent is working on this diagram$/, () => true],
  // "Show what the agent is doing": greyed where no sign of an agent whose card unfolds is over the diagram.
  [/^No “Agent at work” sign to open on this diagram$/, () => !workCanBeShown()],
  [/^No other diagram has been open here yet$/, () => true],
  [/^There is no diagram that far back$/, () => true],
  [/^This browser opened every diagram it kept$/, () => true],
  [/^It was restored without repairs$/, () => true],
  [/^This diagram opened without repairs$/, () => true],
  // "Ask the agent about this tutorial": the card's button, which is there only while a task is in hand.
  [/^Start a tutorial first$/, () => told()?.task == null],
  // The interface text's size (ui/settings/textSizeCommands.ts): its steps end at the largest and at the usual one.
  [/^This is the largest size\. For more, use your browser’s own zoom$/, () => larger(textSizeInUse()) === null],
  [/^This is the usual size: there is none smaller$/, () => isUsual(textSizeInUse())],
  [/^The interface text is at its usual size$/, () => isUsual(textSizeInUse())],
  // The switch between the classic UI and the simple one (../shellSwitch.ts): the command that goes to the interface in use cannot run, and neither can in a tutorial.
  [new RegExp(`^${IS_CLASSIC}$`), () => !leanInUse()],
  [new RegExp(`^${IS_SIMPLE}$`), () => leanInUse()],
  [new RegExp(`^${TUTORIAL_IS_CLASSIC}$`), () => inPractice()],
]

/** The selections and states a person is commonly in when a row is greyed. Each starts from the sample document. */
const STATES: Record<string, () => void> = {
  'nothing selected': () => {},
  'one plain shape': () => select(['a']),
  'one locked shape': () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a'])
  },
  'two locked shapes': () => {
    useDoc.getState().updateNodes(['a', 'b'], { locked: true })
    select(['a', 'b'])
  },
  'one turned shape': () => {
    useDoc.getState().updateNode('a', { rotation: 30 })
    select(['a'])
  },
  'one lifted shape': () => {
    useDoc.getState().updateNode('a', { lift: 40 })
    select(['a'])
  },
  'one piece of text': () => {
    useDoc.getState().addNode({ id: 't', layerId: 'base', kind: 'text', x: 0, z: 300 })
    select(['t'])
  },
  'one shape that holds a picture': () => {
    useDoc.getState().updateNode('a', { imageSrc: 'data:image/png;base64,AAAA' })
    select(['a'])
  },
  'two shapes': () => select(['a', 'b']),
  'three shapes': () => select(['a', 'b', 'c']),
  'one connector': () => select([], ['ab']),
  'one connector attached to a side': () => {
    useDoc.getState().updateEdges(['ab'], { source: { side: 'e', offset: 0.5 } })
    select([], ['ab'])
  },
  'a shape and a connector': () => select(['a'], ['bc']),
  'one shape, a shape style copied': () => {
    holdStyle(node('b').style, null)
    select(['a'])
  },
  'one connector, a shape style copied': () => {
    holdStyle(node('b').style, null)
    select([], ['ab'])
  },
  'one shape, a connector style copied': () => {
    holdStyle(null, { style: edge('ab').style, routing: edge('ab').routing })
    select(['a'])
  },
  'nothing selected, both styles copied': () => holdStyle(node('b').style, { style: edge('ab').style, routing: edge('ab').routing }),
  // Selections that undo or the API can leave behind: the panel itself lets go of them.
  'one shape on a locked layer': () => {
    useDoc.getState().updateLayer('base', { locked: true })
    select(['a'])
  },
  'one shape on a hidden layer': () => {
    useDoc.getState().updateLayer('base', { visible: false })
    select(['a'])
  },
  'two shapes, one locked and one on a locked layer': () => {
    useDoc.getState().updateNode('a', { locked: true })
    useDoc.getState().updateLayer('mid', { locked: true })
    select(['a', 'm'])
  },
  'one shape with a diagram inside': () => {
    select(['a'])
    expect(runCommand('diagram.create')).toBe(true)
  },
  'one shape that shows an explanation': () => {
    select(['a'])
    useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Writes the change.' }] }] })
  },
  'the 3D view, one shape': () => {
    ui().setViewMode('3d')
    select(['a'])
  },
  'show only on': () => {
    ui().showOnly(['a', 'b'])
    select(['a'])
  },
  'the top layer active': () => ui().setActiveLayer('top'),
  'the 3D view, the middle layer active': () => {
    ui().setViewMode('3d')
    ui().setActiveLayer('mid')
  },
  'the 3D view, the middle layer raised as high as it goes': () => {
    ui().setViewMode('3d')
    ui().setActiveLayer('mid')
    useDoc.getState().setLayerGap('mid', GAP_MAX)
  },
  'the 3D view, the top layer active over a raised middle layer': () => {
    ui().setViewMode('3d')
    ui().setActiveLayer('top')
    useDoc.getState().setLayerGap('mid', 240)
  },
  'the 3D view, a raised layer and the layers closed up': () => {
    ui().setViewMode('3d')
    ui().setActiveLayer('mid')
    useDoc.getState().setLayerGap('mid', 240)
    useDoc.getState().apply((draft) => void (draft.settings.layerSpacing = 0), { history: false })
  },
  'after an edit and an undo': () => {
    useDoc.getState().updateNode('a', { label: 'Changed' })
    useDoc.getState().undo()
  },
  'an empty diagram': () => useDoc.getState().removeItems(Object.keys(doc().nodes), Object.keys(doc().edges)),
  'every layer hidden': () => {
    for (const layer of doc().layers) useDoc.getState().updateLayer(layer.id, { visible: false })
  },
  'every shape locked': () => useDoc.getState().updateNodes(Object.keys(doc().nodes), { locked: true }),
  // The two interfaces, and what the AI factory's commands wait for.
  'the Basic interface': () => useUI.setState({ appMode: 'basic' }),
  'the Basic interface, one shape': () => {
    useUI.setState({ appMode: 'basic' })
    select(['a'])
  },
  'the Basic interface, the data flow at its fastest': () => {
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().apply((draft) => void (draft.settings.sim.speed = 4), { history: false })
  },
  'the Story view': () => useUI.setState({ factoryView: 'story' }),
  'a scenario of the diagram’s own in hand': () => ui().setScenario(useDoc.getState().addScenario({ name: 'Ticket to merge' })),
  // A tour tells the drawing and nothing travels (2.3): what reads a run, or a piece of work, says so there.
  'a tour in hand': () => {
    ui().setScenario(useDoc.getState().addScenario({ name: 'Part by part', steps: [{ id: 't1', hops: [], say: 'Work comes in here.', at: { node: 'a' } }] }))
  },
  'the interface hidden': () => ui().setShowUI(false),
  'the interface hidden, a scenario of the diagram’s own in hand': () => {
    ui().setScenario(useDoc.getState().addScenario({ name: 'Ticket to merge' }))
    ui().setShowUI(false)
  },
  'a run on the stage': () => {
    useRun.getState().stepForward()
    expect(useRun.getState().run).not.toBeNull()
  },
  'a shape the story left selected on its way out of the diagram inside it': () => {
    select(['a'])
    expect(runCommand('diagram.create')).toBe(true)
    useDoc.getState().updateNode('a', { lift: 40 })
    useRun.getState().stepForward()
    expect(useRun.getState().beat).toBe(0)
    stageSelects('a')
    expect(selectionIsTheStorys()).toBe(true)
  },
  'the scenario playing as fast as it goes': () => useRun.getState().setSpeed(16),
  'the scenario playing as slowly as it goes': () => useRun.getState().setSpeed(0.25),
  // A run that was handed in (a recorded run: the owner's feature "traces"): the scenario's own record, handed
  // back as one from outside. `load` reads a record and does not judge it; what greys the rows is `handed`. It
  // goes with its document, so the next `resetApp()` takes it off the stage. These two states meet five of the
  // six sentences for a handed run in TRUE_WHEN; the what-if's is a toast of the runtime (`useRun.setWhatIf`),
  // which no row of the registry says.
  'a recorded run on the stage': () => {
    useRun.getState().stepForward()
    const worked = useRun.getState().run
    expect(worked).not.toBeNull()
    expect(useRun.getState().load({ ...worked!, source: 'recorded' })).toBe(true)
    expect(useRun.getState().handed).toBe(true)
  },
  'a recorded run on the stage, one shape': () => {
    useRun.getState().stepForward()
    expect(useRun.getState().load({ ...useRun.getState().run!, source: 'recorded' })).toBe(true)
    select(['a'])
  },
  'a whole group': () => {
    useDoc.getState().apply((draft) => void group(draft, ['a', 'b', 'c'], 'u_test'))
    select(['a', 'b', 'c'])
    expect(reason('arrange.alignLeft')).toBe('Ungroup first to line up the shapes of a group')
  },
  'a group and a loose shape': () => {
    useDoc.getState().apply((draft) => void group(draft, ['a', 'b'], 'u_test'))
    select(['a', 'b', 'c'])
    expect(reason('arrange.distributeX')).toBe('A group counts as one shape. Select three shapes or more first, or ungroup')
  },
  'bars of two Sankeys': () => {
    useDoc.getState().apply((draft) => void withSankeyOf(withSankeyOf(draft, [['Hive', 'Jar', 5]], 'honey'), [['Loom', 'Cloth', 7]], 'weave'))
    select(['Jar', 'Cloth'])
    expect(reason('sankey.amounts')).toBe(BARS_OF_SEVERAL)
  },
  'a bar of a Sankey beside a plain shape': () => {
    useDoc.getState().apply((draft) => void withSankeyOf(draft, [['Hive', 'Jar', 5]], 'honey'))
    select(['Jar', 'a'])
    expect(reason('sankey.amounts')).toBe(NOT_A_BAR)
  },
}

/**
 * How many shapes the one reader says hold work up at the moment the signs on the stage are of. -1 where nothing
 * was played yet: no run on the stage, or a run in steps before its first step. 0 also for a step in hand at
 * which nothing has arrived anywhere yet (the stage has no moment there, and nothing to ask the reader about).
 */
function heldUpNow(): number {
  const { run, beat, motion, followCase } = useRun.getState()
  const reader = runReader()
  const moment = stageMoment()
  if (run === null || (moment === null && beat < 0)) return -1
  if (reader === null || moment === null) return 0
  // Asked as the command asks it, which is as the stage
  // asks it for its signs: with its bar and at its moment.
  const asked = { scope: stageScope(), least: stageLeast(), orVisit: motion === 'beats', ...(followCase === null ? {} : { follow: followCase }) }
  return waitingAt(run, factoryGraph(), reader, moment, asked).stops.length
}

/** True where the store holds a stop that a breakpoint made in the run on the stage, as that run goes now: in time, or in steps. */
function stopOfThisRun(): boolean {
  const { stopped } = useRunDebug.getState()
  const { run, motion } = useRun.getState()
  return stopped?.why === 'breakpoint' && stopped.run === run && (stopped.beat === null) === (motion === 'time')
}

describe('what a greyed row says (keyboard-18)', () => {
  it.each(Object.keys(STATES))('is true of the app with %s', (state) => {
    STATES[state]()
    const greyed = allCommands().filter((command) => !command.hidden && !isEnabled(command))
    expect(greyed.length).toBeGreaterThan(10)
    // Every sentence is looked at before anything fails, so that one run names all that are missing.
    const unknown: string[] = []
    const untrue: string[] = []
    for (const command of greyed) {
      const said = commandUnavailable(command.id)
      if (said === undefined) continue
      const known = TRUE_WHEN.filter(([sentence]) => sentence.test(said))
      if (known.length !== 1) unknown.push(`${command.id} says “${said}” (${known.length} rows of TRUE_WHEN know it: one must)`)
      else if (!known[0][1]()) untrue.push(`${command.id} says “${said}”`)
    }
    expect(unknown, 'sentences this test does not know: add each to TRUE_WHEN').toEqual([])
    expect(untrue, `sentences that are not true with ${state}`).toEqual([])
  })

  it('leaves no row greyed without a word, apart from the ones whose description says why', () => {
    const silent = new Set<string>()
    for (const state of Object.keys(STATES)) {
      resetApp()
      ui().showOnly(null)
      STATES[state]()
      for (const command of allCommands()) {
        if (!command.hidden && !isEnabled(command) && commandUnavailable(command.id) === undefined) silent.add(command.id)
      }
    }
    // Their hint is written for the state: "Select a shape that has a diagram inside", "No other shape … is left".
    expect([...silent].sort()).toEqual(['colour', 'shape', 'text', 'type'].map((by) => `diagram.applySimilar.${by}`))
  })

  it('names what stops Straighten, Paste style and a change of shape when a shape is selected', () => {
    select(['a'])
    expect(reason('arrange.resetRotation')).toBe('The selected shape is not turned')
    expect(reason('style.paste')).toMatch(/^No style has been copied yet\. Copy one \(.+\) first$/)
    expect(reason('style.shape.image')).toBe('The selected shape holds no picture')
    expect(reason('style.shape.diamond')).toBeNull()
    select(['a', 'b'])
    expect(reason('arrange.resetRotation')).toBe('None of the selected shapes is turned')
    expect(reason('style.shape.image')).toBe('Not every selected shape holds a picture')
    useDoc.getState().updateNode('b', { rotation: 15 })
    expect(reason('arrange.resetRotation')).toBeNull()
  })

  it('says a locked shape is locked, and how to unlock it', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a'])
    expect(reason('style.shape.diamond')).toMatch(/^The selected shape is locked\. Unlock it \(.+\) first$/)
    expect(reason('style.shape.image')).toMatch(/^The selected shape is locked/)
    expect(reason('edit.cut')).toBe('Select a shape that is not locked first')
    useDoc.getState().updateNode('a', { locked: false })
    useDoc.getState().updateLayer('base', { locked: true })
    select(['a'])
    expect(reason('style.shape.diamond')).toBe('The selected shape is on a hidden or locked layer')
    expect(reason('insert.connected.east')).toBe('The layer of the selected shape is hidden or locked')
  })

  it('asks for a selection only when there is none', () => {
    for (const id of ['arrange.resetRotation', 'style.shape.diamond', 'style.shape.image', 'arrange.taller', 'insert.connected.east']) {
      expect(reason(id), id).toMatch(/^Select (a|one) shape/)
    }
    expect(reason('edge.endsAuto')).toBe('Select a connector first')
    select([], ['ab'])
    expect(reason('edge.endsAuto')).toBe('Both ends choose their own side already')
    // Nothing has been copied: selecting something else would not help.
    expect(reason('style.paste')).toMatch(/^No style has been copied yet/)
  })

  it('says which kind of thing a copied style is for', () => {
    holdStyle(node('b').style, null)
    expect(reason('style.paste')).toBe('The copied style is for shapes. Select a shape first')
    select([], ['ab'])
    expect(reason('style.paste')).toBe('The copied style is for shapes. Select a shape first')
    select(['a'])
    expect(reason('style.paste')).toBeNull()
    resetApp()
    holdStyle(null, { style: edge('ab').style, routing: edge('ab').routing })
    select(['a'])
    expect(reason('style.paste')).toBe('The copied style is for connectors. Select a connector first')
    holdStyle(node('b').style, null)
    select([])
    expect(reason('style.paste')).toBe('Select a shape or a connector first')
  })

  it('says text has no height rather than asking for a shape', () => {
    useDoc.getState().addNode({ id: 't', layerId: 'base', kind: 'text', x: 0, z: 300 })
    select(['t'])
    expect(reason('arrange.taller')).toBe('Text lies flat: it has no height to change')
    expect(reason('arrange.shorter')).toBe('Text lies flat: it has no height to change')
    select(['t', 'a'])
    expect(reason('arrange.taller')).toBeNull()
  })
})
