import { useRun } from '../../factory/runStore'
import type { RunPart } from '../../factory/runStore'
import { phasesFixture } from '../../model/phasesFixture'
import { PNG } from '../../model/testing/pictures'
import { useRemote } from '../../remote/status'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { freshTabs, useDocTabs } from '../../ui/docTabs/store'
import { setEndInside } from '../../ui/inside/setEndInside'
import { TEXT_STEPS } from '../../ui/settings/textSizeChoice'
import { chooseTextSize, resetTextSize } from '../../ui/settings/textSizeChoices'
import { putWindowAway, showWindow } from '../../ui/phases/windowKept'
import { useWatchWindow } from '../../ui/runWatch/windowKept'
import { voice } from '../../ui/voice/voice'
import { GRADIENT_COMMAND } from '../defs/gradientWords'
import { FIND_A_COMMAND } from '../defs/help'
import { resetApp, select } from '../defs/testkit'
import { allCommands, runCommand } from '../registry'
import type { Command } from '../registry'
import type { ListState } from './firstRows'

/**
 * The states of ./firstRows.ts on the real registry, for the tests that ask the list there (the table's and the
 * walk's): the example “Ticket to merged pull request” on the stage, and how each state is reached from it.
 */

/**
 * Opens a view as the app does (the views' lifecycle, src/ui/factory/lifecycle.ts): the part of a run the view
 * plays, and that run on the stage, so that the view's own commands can run as they can on the page.
 */
function openView(view: FactoryView, part: RunPart): void {
  useUI.getState().setFactoryView(view)
  useRun.getState().wantPart(part)
  useRun.getState().ensure()
}

/**
 * Goes inside a diagram as the store does (the stage's travel there is the scene's, and takes time). The example
 * has no diagram inside a shape: one is made in its first shape, empty, and opened.
 */
function insideADiagram(): void {
  const [first] = Object.keys(useDoc.getState().doc.nodes)
  useDoc.getState().createSubDiagram(first)
  useDoc.getState().enterDiagram(first)
}

/**
 * A drawing with phases (the model's own fixture, “Ticket to pull request in three phases”) in AI factory, in a view, with some of its shapes selected. The commands
 * of a shape's two fields of phases can run where the drawing has phases and something is selected, in every view: that is how the list knows such a drawing.
 */
function aDrawingWithPhases(view: FactoryView, selected: string[]): void {
  resetApp(phasesFixture())
  useDocTabs.setState(freshTabs())
  useUI.setState({ appMode: 'factory', factoryView: view })
  select(selected)
}

/**
 * Inside a diagram that has a way out: one is made in the shape the connector “passed” leaves, one shape is put in it, and the connector says that shape as the one
 * it leaves from. A way that is said has its arrow at the edge in both interfaces (what the app chooses is read from the runtime's graph, which no test of the list
 * holds). Nothing is selected.
 */
function insideWithAWayOut(): void {
  const passed = 'e_ci_to_reviewer_agent'
  const through = useDoc.getState().doc.edges[passed].source.nodeId
  useDoc.getState().createSubDiagram(through)
  useDoc.getState().enterDiagram(through)
  const inside = useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId, x: 0, z: 0, label: 'Tests' })
  setEndInside(passed, 'source', inside, 'above')
  select([])
}

/** The one change of the state U, taken back: a step to redo and none to undo. */
function aStepToRedo(): void {
  useDoc.getState().renameDocument('Another name')
  runCommand('edit.undo')
}

/** The shape of the example that the one piece of work arrives at: where the table sets its breakpoint. */
const STOPS_AT = 'n_reviewer_agent'

/** A breakpoint on a selected shape, set as a person sets one: by its command. The command is then the one that clears it. */
function aBreakpoint(): void {
  select([STOPS_AT])
  runCommand('debug.breakpoint')
}

/**
 * A RUN AT A STOP, made in this one place for every test that asks the list there, with no mock: Observe, the breakpoint, and the run put at the next arrival there
 * (“Jump to the next breakpoint”). The watch window is away, as in a fresh tab: “Watch this stop” can run.
 */
function atAStop(): void {
  openView('observe', 'lead')
  aBreakpoint()
  runCommand('debug.toBreakpoint')
}

/** A box added to the layer in hand and selected: a plain shape, where every shape of the example is an icon. With `runs`, the command of the gradient is pressed on it. */
function aPlainShape(runs: boolean): void {
  const box = useDoc.getState().addNode({ kind: 'box', layerId: useUI.getState().activeLayerId, x: 0, z: 600, label: 'Ledger' })
  select([box])
  if (runs) runCommand(GRADIENT_COMMAND)
}

/** The example's first shape selected, its explanation one picture: the command that shows the picture of an explanation large can run. */
function aShapeExplainedByAPicture(): void {
  const [shape] = Object.keys(useDoc.getState().doc.nodes)
  useDoc.getState().explain([shape], [], { id: 'x_picture', blocks: [{ block: 'picture', src: PNG, alt: 'The gate' }] })
  select([shape])
}

/** How each state of the table is reached from the example as it opens: Build, nothing selected, the lowest layer in hand. */
const ENTER: Record<ListState, () => void> = {
  SET: aBreakpoint,
  SET_BASIC: () => {
    aBreakpoint()
    useUI.getState().setAppMode('basic')
  },
  STOP: atAStop,
  STOP_SEEN: () => {
    atAStop()
    runCommand('debug.watch')
  },
  // The run plays on from its stop: for its first frames the playhead still stands there, and neither of the watch window's two can run.
  PLAYS: () => {
    atAStop()
    useRun.setState({ playing: true })
  },
  // “Clear all breakpoints” at the stop: what it took can be put back, and until a breakpoint is next set or cleared its command is the one that does.
  CLEARED: () => {
    atAStop()
    runCommand('debug.breakpoints.clearAll')
  },
  // Inside a diagram that has a way out (`insideWithAWayOut`), nothing selected; and the same in Basic.
  IN_WAY: insideWithAWayOut,
  IN_WAY_BASIC: () => {
    insideWithAWayOut()
    useUI.getState().setAppMode('basic')
  },
  // A message box to talk into (the Agent tab shows one for a document the server stores): the microphone's command can run. BOX: the microphone off. MIC: on, the
  // command ticked.
  BOX: () => useRemote.setState({ documentId: 'stored' }),
  MIC: () => {
    useRemote.setState({ documentId: 'stored' })
    voice.store.setState({ mic: 'on' })
  },
  // A drawing with phases in the view “Phases” (`aDrawingWithPhases`), nothing selected: its window in sight; and put away.
  PHW_IN: () => aDrawingWithPhases('phases', []),
  PHW_AWAY: () => {
    aDrawingWithPhases('phases', [])
    putWindowAway()
  },
  // A drawing with phases (`aDrawingWithPhases`): in Build with nothing selected, in Build with one shape selected, in Simulate with one shape selected.
  PH0: () => aDrawingWithPhases('build', []),
  PH1: () => aDrawingWithPhases('build', ['n_reviewer_agent']),
  PH_SIM1: () => aDrawingWithPhases('simulate', ['n_reviewer_agent']),
  // The interface's text at the two steps between the usual size and the largest, nothing selected: the command that makes it smaller can run, and the one that makes it larger too.
  TEXT115: () => chooseTextSize(TEXT_STEPS[1].step),
  TEXT130: () => chooseTextSize(TEXT_STEPS[2].step),
  B0: () => {},
  MID: () => void runCommand('layer.up'),
  TOP: () => {
    runCommand('layer.up')
    runCommand('layer.up')
  },
  B1: () => select([Object.keys(useDoc.getState().doc.nodes)[0]]),
  B2: () => select(Object.keys(useDoc.getState().doc.nodes).slice(0, 2)),
  // The connector “passed”, from CI pipeline to Reviewer agent.
  C1: () => select([], ['e_ci_to_reviewer_agent']),
  // The same connector selected on a plain diagram: a connector's own commands can run, and no row of AI factory stands above them.
  C1_BASIC: () => {
    select([], ['e_ci_to_reviewer_agent'])
    useUI.getState().setAppMode('basic')
  },
  // A loop on the example's first shape, as a pull out of its right dot leaves it: selected.
  L1: () => {
    const [first] = Object.keys(useDoc.getState().doc.nodes)
    const loop = useDoc.getState().addEdge({ source: first, target: first, sourceSide: 'e' })
    select([], loop ? [loop] : [])
  },
  // A loop from the example's first shape out to its second and back, as “Add a loop” leaves it: picked, with nothing selected.
  HL1: () => {
    const [home, end] = Object.keys(useDoc.getState().doc.nodes)
    const loop = useDoc.getState().addHomeLoop({ home, end })
    if (loop) useUI.getState().pickHomeLoop(loop)
  },
  ALL: () => void runCommand('select.all'),
  U: () => useDoc.getState().renameDocument('Another name'),
  SV: () => void runCommand('view.startView'),
  SIM: () => openView('simulate', 'load'),
  STORY: () => openView('story', 'lead'),
  // Observe plays the part of the view it was opened from: Build's.
  OBSERVE: () => openView('observe', 'lead'),
  BOTTLENECK: () => openView('bottleneck', 'load'),
  BASIC: () => useUI.getState().setAppMode('basic'),
  IN: insideADiagram,
  IN_BASIC: () => {
    insideADiagram()
    useUI.getState().setAppMode('basic')
  },
  REDO: aStepToRedo,
  REDO_BASIC: () => {
    aStepToRedo()
    useUI.getState().setAppMode('basic')
  },
  // The interface's text at its largest (150 per cent), nothing selected: the command that makes it smaller can run, the one that makes it larger cannot.
  TEXT150: () => chooseTextSize(TEXT_STEPS[TEXT_STEPS.length - 1].step),
  PLAIN: () => aPlainShape(false),
  PLAIN_BASIC: () => {
    aPlainShape(false)
    useUI.getState().setAppMode('basic')
  },
  RUNS: () => aPlainShape(true),
  RUNS_BASIC: () => {
    aPlainShape(true)
    useUI.getState().setAppMode('basic')
  },
  PIC1: aShapeExplainedByAPicture,
  PIC1_BASIC: () => {
    aShapeExplainedByAPicture()
    useUI.getState().setAppMode('basic')
  },
}

/** The commands the dialog offers: every one but the command that opens it (as `listedCommands` of src/ui/CommandPalette.tsx). */
export const offered = (): Command[] => allCommands().filter((command) => command.id !== FIND_A_COMMAND)

/** Puts the example on the stage as it opens and reaches a state of the table from there. */
export function enter(state: ListState): void {
  resetApp(loadSample('ticket-to-pull-request')!)
  // The interface's text is at its usual size in every state but the one that says otherwise: a choice outlives `resetApp`.
  resetTextSize()
  // The microphone is off and the document is not one the server stores in every state but the two that say otherwise: both outlive `resetApp`.
  voice.store.setState({ mic: 'off' })
  useRemote.setState({ documentId: null })
  // The phases' window is in sight in every state but the one that says otherwise: where it is kept outlives `resetApp`.
  showWindow()
  // No breakpoint is set, no run stands at a stop and the watch window is away and whole, as in a fresh tab, in every state but those that say otherwise: they outlive `resetApp`.
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
  useWatchWindow.setState({ away: true, at: null, folded: false })
  // One diagram is open in every state: the tabs follow each diagram that is put on the stage, and would else stand there from the state before.
  useDocTabs.setState(freshTabs())
  // Build plays one piece of work. Said for every row: the part a view asked for outlives `resetApp`.
  useRun.getState().wantPart('lead')
  ENTER[state]()
}
