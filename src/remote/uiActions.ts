import { show } from '../api/fields'
import { phaseStepHanded, phaseStepped } from '../api/phases'
import { quoted } from '../api/labelSaid'
import { asksSwitch, BREAKPOINT_VERBS, DID, FACTORY_VIEW_NAMES, flatViewSaid, fliesCamera, FLOW_VERBS, GOES_WITH_PLAYING, goesToOnePage, HELD_PRESENTING, HELD_WHILE_PRESENTING, idSaid, MAX_CAMERA_FLIGHTS, MAX_TOAST, named, OF_3D_VIEW, ORBIT_END_SAID, orbitNoneSaid, PAN_WAYS, poseAsked, projectionNoneSaid, readFollow, readSlide, readSlides, refusedBecause, slideInHandSaid, TOO_MANY_CAMERA_FLIGHTS, verbPlaysNothing, wayToDiagram, workToFollow } from '../api/view'
import type { SlidesSaid, UiFactoryLens, UiFactoryView, UiFollow, UiSlide, UiViewMode, UiViewpoint, ViewState } from '../api/view'
import { commandUnavailable } from '../commands/meta'
import { duringAScriptsPick } from '../commands/presentPointer'
import { runCommand } from '../commands/registry'
import { slidesNow } from '../commands/slides'
import { isTaken } from '../extend/taking'
import { workspaceLabel } from '../extend/workspace'
import { listBegins, RUN_NOT_BEGUN_SAID } from '../factory/begunByAList'
import type { ListCount } from '../factory/begunByAList'
import { cardSentence, inLineAt, triedRows } from '../factory/bottleneck'
import { recordEnd } from '../factory/engine/measures'
import { baselineReader, graphOfRun, openScenario, phaseOfRun, pickScenario, runReader, useRun, whatIfIdleInRun } from '../factory/runStore'
import { chainOfCard, stageWaits, waitCard } from '../factory/stage'
import { chipWords, nameNow, workName } from '../factory/words'
import { FLOWS_PLAYED_ALONE, FLOWS_PLAYED_ONCE, LOOPS_PLAYED_ALONE } from '../factory/words/nothingPlays'
import { flattenToRoot } from '../model/diagrams'
import { hasLoad, scenarioIdFromOutside, scenariosOf } from '../model/factory'
import { connectorIn, shapeIn } from '../model/neighbours'
import { cleared, clearedAll, inBasicPlay, NONE_AHEAD, putBack, tooMany } from '../runDebug/words'
import { bridge } from '../scene/bridge'
import { closeDiagram, openDiagramOf } from '../scene/diagramTransition'
import { homeLoopReacts } from '../scene/interaction/reach'
import { stageShowsFrom } from '../scene/poseShows'
import { useLoopsAlone } from '../sim/loopsPlay'
import { wouldPlayAlone } from '../sim/playsAlone'
import { basicIsAway, flowStandsDown } from '../sim/runtime'
import { showExactly, useShownAlone } from '../sim/shownAlone'
import { BASIC_ONLY, clipSendsWave, endPlayingAlone, flowAtRest, linesWhileFlowing, playAlone, sourcesToShow, useSim, VIDEO_PLAYS_FLOWS, waveUnderWay, whyNoPlay } from '../sim/simStore'
import { programBegins } from './byProgram'
import { FREE_HAND, handBusySaid, waitsForHand, whenHandFree } from './hand'
import type { HandAnswer } from './hand'
import { LATER_OF_KIND_SAID, laterOfKind } from './laterOfKind'
import { applyLuck, LUCK_SAID, lucksBehindLater } from './luckAsked'
import { applyCut } from './cutAsked'
import { applyRaise } from './raiseAsked'
import { applyBurst, applyRoute, applySendOne } from './sendAsked'
import { applyRecord, recordNow } from './recordAsked'
import { applySpeed, letWorkGo } from './speedAsked'
import { applySwitch, switchesStand } from './switchAsked'
import { applyOpen } from './windowDoors'
import { WOULD_FORGET_PERSONS_TAKE, wouldForgetPersonsTake } from './takeBeganBy'
import { recordedInHand } from './recordedInHand'
import { LOOP_NOT_PICKED } from '../api/homeLoopSaid'
import { homeLoopsOf, ringOf } from '../model/homeLoop'
import { bringLayerBack, bringLayersBack, hiddenByPersonNamed, letWindowGo, orbitView, panView, setLayersAside, shapesNotAside, shapesOfArea, stepsBegin, viewSeen, withWindowKept, zoomView } from './viewReach'
import { phasesOf } from '../model/phases'
import type { ArchDocument, ID, NodeItem, SavedView } from '../model/types'
import { useDoc } from '../store/docStore'
import { askedByAgent, breakpointsNow, breakpointsToPutBack, hasBreakpoint, MOST_BREAKPOINTS, useRunDebug } from '../store/runDebug'
import { FACTORY_LENSES, FACTORY_VIEWS, isAddedView, isBuiltInView, useUI } from '../store/uiStore'
import type { AddedView, AppMode, FactoryLens, FactoryView, UIState, ViewMode, ViewPreset } from '../store/uiStore'
import { BACK_TO_BREAKPOINT, BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../ui/breakpoints/ids'
import { breakpointsSaidNow } from '../ui/breakpoints/onStop'
import type { InnerTabLanding } from '../ui/docTabs/agentTab'
import type { TabLanding } from '../ui/docTabs/linked'
import { goToView } from '../ui/inspector/views'
import { presentingKeys } from '../ui/modes/words'
import { showPhase } from '../ui/phases/actions'
import { saidAsOfPhase } from '../ui/phases/words'

/**
 * Things an agent can do to the VIEW of a diagram in an open tab, as opposed to the diagram itself
 * (docs/ARCHITECTURE.md §4.16): select things, show only some shapes, focus layers, switch between the flat
 * and the 3D view, frame something, open or close the diagram inside a shape, say something in a toast; and,
 * in the AI factory interface, go to a view and a scenario, put a part of it, a what-if and a lens on the
 * stage, present, play it, step it or go to a moment of it, follow a piece of work and pick a shape
 * (docs/design/ai-factory-spec.md, 12.3).
 *
 * The server relays these to the tabs that have the diagram open (an `ui` event on the diagram's event
 * stream); the MCP server, the CLI and the API send them. They change nothing in the document, are not saved
 * and are not undone, but for one thing: a shape that is picked on a hidden layer has its layer shown, as when
 * a person shows it. Ids that do not exist (any more) are ignored: an action never fails.
 *
 * The action types themselves live in `src/api/view.ts`, which has no browser in it, so that the server can
 * check what it relays (and turn labels into ids) with the same definitions.
 */
export type { UiAction, ViewState } from '../api/view'
export { UI_ACTION_TYPES } from '../api/view'

// The pure definitions name the view modes and viewpoints themselves; these lines fail to compile if the
// app's own names ever drift from them.
const _modes: UiViewMode extends ViewMode ? (ViewMode extends UiViewMode ? true : never) : never = true
const _viewpoints: UiViewpoint extends ViewPreset ? (ViewPreset extends UiViewpoint ? true : never) : never = true
const _factoryViews: UiFactoryView extends FactoryView ? (FactoryView extends UiFactoryView ? true : never) : never = true
const _lenses: UiFactoryLens extends FactoryLens ? (FactoryLens extends UiFactoryLens ? true : never) : never = true
void _modes
void _viewpoints
void _factoryViews
void _lenses

/** The plate Observe pins for the row that is picked, by the id that view gives it (`calloutsFor` of its stageLink.ts). */
const PICKED_ROW_PLATE = 'observe:row'

/**
 * What is in hand in the two views where a plate on the stage says it, in one line (12.3): the open finding's
 * sentence in Build, the picked row's in Observe. The plate is found by whose it is (`Callout.owner`, which
 * the store fills): Build pins one plate, the open finding's, and it is the first of Build's; Observe's first
 * plate is the picked row's when a row is picked, and the plates of a look or of a finding that is shown are
 * no pick, so nothing is said for them. Its title and its text; null in the other views and when there is none.
 */
function plateWords(): string | null {
  const { appMode, factoryView } = useUI.getState()
  if (appMode !== 'factory' || (factoryView !== 'build' && factoryView !== 'observe')) return null
  const plates = useRun.getState().callouts
  const plate = factoryView === 'build' ? plates.find((one) => one.owner === 'build') : plates.find((one) => one.owner === 'observe' && one.id === PICKED_ROW_PLATE)
  if (!plate) return null
  const title = plate.title?.replace(/\s+/g, ' ').trim() ?? ''
  // A plate's lines are facts of their own ("20 min, approved", "Lap 2"): in one line each ends as a sentence does.
  const text = plate.text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
    .reduce((said, line) => (said === '' ? line : /[.,:;!?…]$/.test(said) ? `${said} ${line}` : `${said}. ${line}`), '')
  return (title && text ? `${title}: ${text}` : title || text) || null
}

/** The most of a headline that the server keeps (`readViewState`). */
const MOST_HEADLINE = 200

/**
 * The run on the stage in one line, as the strip's chip says it (2.5): its headline, and the two rows the chip
 * has of its own for a run, a tour in the lead's part ("A tour in 8 steps: nothing travels") and a run of the
 * open inner diagram by itself ("This diagram alone: …"). Never what an edit did, which the chip says in its
 * place for six seconds; empty while there is no run. Where the run is of a phase the line ends with the phase
 * (", as of “Pilot”"), whole within what the server keeps of a headline.
 */
function headlineWords(): string {
  const { run, part, alone } = useRun.getState()
  if (!run) return ''
  const said = chipWords({ run, status: 'ready', graph: graphOfRun(), scenario: openScenario(), part, advice: [], whatIf: null, alone, lastChange: null, now: 0 }).text
  return saidAsOfPhase(said, phaseOfRun(), MOST_HEADLINE)
}

/**
 * What limits how much the load on the stage gets done, in the sentence of the Bottleneck view's card
 * (ai-factory-toc.md, T8.2), put together as the card puts its first sentence together, by the one function
 * that a run's answer is said by too (`cardSentence`). With no what-if on the stage: `sayConstraint` of the
 * bottleneck the runtime holds, with what the runs it has held since the drawing last changed have shown. With
 * a what-if on the stage: where the bottleneck is now against the run with no what-if (`sayAfter`, with the
 * trail's row of "No what-if" on the same ground, and the two counts of a line that moved where the stage holds
 * that record), once the runtime has that run; until then, and where that says nothing, `sayConstraint`'s. With
 * the what-if of "Send more work until it no longer keeps up" on the stage (its `play`): what the push came to, in Simulate's
 * sentence. Null in Basic, while no bottleneck is read, while the record on the stage
 * is not the load's (the sentence is said in that record's numbers), and where nothing is said. `whatIf` is
 * the what-if that the report speaks of (`whatIfSaid`).
 */
function bottleneckWords(whatIf: ID | null): string | null {
  const { run, constraint, tried, comparing } = useRun.getState()
  if (useUI.getState().appMode !== 'factory' || !run || run.part !== 'load' || !constraint) return null
  const graph = graphOfRun()
  const reader = runReader()
  const scenario = openScenario()
  const staged = whatIf === null ? null : ((scenario.whatIfs ?? []).find((one) => one.id === whatIf) ?? null)
  // The row everything is compared with: "No what-if" on the ground the what-if on the stage was run on.
  const ground = whatIf === null ? undefined : ([...tried].reverse().find((row) => row.whatIf === whatIf) ?? tried.at(-1))?.ground
  const was = whatIf === null ? undefined : [...tried].reverse().find((row) => row.whatIf === null && (ground === undefined || row.ground === ground))
  // The pieces of work in line at the end of each run, at the shape work waited at for longest in this one.
  const longest = run.totals.bottleneck
  const other = comparing?.what === 'noWhatIf' ? comparing.run : null
  const otherReader = baselineReader()
  const lines = was?.constraint && other && longest !== null && reader && otherReader ? { now: inLineAt(run, graph, reader, longest, run.ended), was: inLineAt(other, graph, otherReader, longest, other.ended) } : undefined
  const said = cardSentence({
    run,
    graph,
    reader,
    scenario,
    // A what-if on the stage that the scenario no longer has is said as one with no thing to try of its own.
    whatIf: whatIf === null ? null : (staged ?? { id: whatIf, name: '', changes: [] }),
    constraint,
    was: was ? { constraint: was.constraint, totals: was.summary.totals } : null,
    ...(lines === undefined ? {} : { lines }),
    tried: triedRows(scenario, tried),
  })
  return said.replace(/\s+/g, ' ').trim() || null
}

/** What work waits for at the playhead, as the legend's plate says it in one sentence (`stageWaits`); null in Basic and where nothing says so. */
function waitingWords(): string | null {
  if (useUI.getState().appMode !== 'factory') return null
  return stageWaits().says?.replace(/\s+/g, ' ').trim() || null
}

/**
 * How the data flow of this page stands: whether it is playing, paused or stopped, and the labels of the rows of
 * its colour legend that are shown alone, each on one line. Null in AI factory, where the data flow stands down,
 * but while the flows of the drawing play alone there: then it is playing.
 */
function flowWords(): NonNullable<ViewState['flow']> | null {
  if (flowStandsDown()) return null
  const { picked } = useShownAlone.getState()
  const alone = picked.length === 0 ? [] : linesWhileFlowing().filter((line) => picked.includes(line.color))
  const only = alone.map((line) => line.name.replace(/\s+/g, ' ').trim() || (line.shapeId ?? '')).filter((name) => name !== '')
  return { state: useSim.getState().playing ? 'playing' : flowAtRest() ? 'stopped' : 'paused', only: [...new Set(only)] }
}

/** What a tab says of a recorded run on its stage, in place of its headline: that there is one, and nothing of it. */
const RECORDED_RUN = 'A recorded run'

/** True while a recorded run is on the stage: somebody's real system, of which no word and no number leaves the machine. */
const recordedOnStage = (): boolean => useRun.getState().run?.source === 'recorded'

/**
 * True while a recorded run is open on this page: on the stage, or in hand while another view or Basic is open,
 * from where Observe puts it on the stage again (./recordedInHand.ts).
 */
const recordedOpen = (): boolean => recordedOnStage() || recordedInHand()

/**
 * What this tab says of its slides while it presents, by the slides' one rule (src/commands/slides.ts) and
 * cleaned as the server reads it. Of a recorded run: that its steps are the slides, with no count. The slide
 * that closes the walk of the phases stands one past the count there, and is said by its own word here.
 */
function slidesWords(): SlidesSaid | undefined {
  const { word, at, count, name } = slidesNow()
  return readSlides(word === 'step' && recordedOnStage() ? { word, at: 0, count: 0 } : { word, at, count, name, closing: at > count })
}

/**
 * The what-if that a report speaks of: the one on the stage, and none where that one changes nothing in the run
 * of a phase, which is then a run with no what-if. The name and the sentence of the bottleneck both ask here.
 */
function whatIfSaid(): ID | null {
  const { whatIf } = useRun.getState()
  return whatIf === null || whatIfIdleInRun() ? null : whatIf
}

/**
 * The phase in hand, where the drawing has it, and beside it that the stage shows every phase all the same:
 * asked of the one place that says where a phase holds the stage. A phase is of the drawing, so it is said
 * beside a recorded run too.
 */
function phaseInHandNow(ui: Pick<UIState, 'phaseAt' | 'phaseHolds'>, doc: ArchDocument): Pick<ViewState, 'phase' | 'everyPhaseDrawn'> {
  const { phaseAt } = ui
  if (phaseAt === null || !phasesOf(doc).some((phase) => phase.id === phaseAt)) return {}
  return { phase: phaseAt, ...(ui.phaseHolds === null ? { everyPhaseDrawn: true } : {}) }
}

/** What this tab shows right now, as it is reported to the server (and through it to an agent). */
export function currentViewState(): ViewState {
  const ui = useUI.getState()
  const doc = useDoc.getState().doc
  const run = useRun.getState()
  // A recorded run is somebody's real system: nothing of it leaves the machine (the owner's feature "traces").
  // While one is on the stage the tab says that there is one and no word or number of it.
  const recorded = run.run?.source === 'recorded'
  const whatIf = whatIfSaid()
  const bottleneck = recorded ? null : bottleneckWords(whatIf)
  const waiting = recorded ? null : waitingWords()
  const flow = flowWords()
  const record = recordNow()
  const slides = ui.presenting ? slidesWords() : undefined
  const view: ViewState = {
    selection: { shapes: [...ui.selection.nodeIds], connectors: [...ui.selection.edgeIds], ...(ui.pickedHomeLoopId === null ? {} : { loops: [ui.pickedHomeLoopId] }) },
    shown: ui.shownNodeIds ? [...ui.shownNodeIds] : null,
    focusLayers: [...ui.focusLayerIds],
    activeLayer: ui.activeLayerId || null,
    openDiagram: doc.openDiagramId ?? null,
    viewMode: ui.viewMode,
    appMode: ui.appMode,
    // A view that was added is reported as itself, by its id: the API's list of views is open to it.
    factoryView: ui.factoryView,
    scenario: ui.scenarioId,
    // Of a recorded run not whether it plays either: where it pauses by itself is where its work arrives.
    playing: recorded ? false : run.playing,
    // To the tenth of a second: finer than anyone asks, and coarse enough that a report says the same twice.
    time: recorded ? 0 : Math.round(run.time * 10) / 10,
    beat: recorded ? -1 : run.beat,
    steps: recorded ? 0 : run.beats,
    run: { status: run.status, headline: recorded ? RECORDED_RUN : headlineWords() },
    part: run.part,
    whatIf: whatIf === null ? null : (openScenario().whatIfs?.find((one) => one.id === whatIf)?.name ?? null),
    lens: ui.lens[ui.factoryView],
    presenting: ui.presenting,
    following: !recorded && run.run && run.followCase !== null ? workName(doc, run.run, run.followCase) : null,
    picked: recorded ? null : plateWords(),
    toFix: run.advice.filter((finding) => finding.level !== 'hint').length,
    switches: switchesStand(ui),
    ...(bottleneck === null ? {} : { bottleneck }),
    ...(waiting === null ? {} : { waiting }),
    ...(flow === null ? {} : { flow }),
    ...(record === null ? {} : { record }),
    ...(slides === undefined ? {} : { slides }),
    ...breakpointsSaidNow(recorded),
    ...viewSeen(),
    ...phaseInHandNow(ui, doc),
  }
  // Of a recorded run not where the stage went at a breakpoint's stop either: the window is said as it stood before (./viewReach.ts).
  return withWindowKept(view, recorded)
}

/** Resolves after this many frames have been drawn (at once where there are no frames, as in a test). */
function frames(count: number): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return Promise.resolve()
  return new Promise((resolve) => {
    const next = (left: number): void => {
      if (left <= 0) resolve()
      else requestAnimationFrame(() => next(left - 1))
    }
    next(count)
  })
}

/** How long a wait for the stage to draw lasts at the most, in milliseconds: a tab nobody is looking at draws nothing. */
const DRAWN_WAIT_MS = 2000

/** Resolves once the stage has drawn this many frames, or after `DRAWN_WAIT_MS` where it draws none: an action never hangs. */
function drawn(count: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, DRAWN_WAIT_MS)
    void frames(count).then(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

/**
 * Takes the stage to a diagram of the document that is open: the main one (null) or a sub-diagram by id. Inner
 * diagrams are closed as far as the way there needs, then the shapes that lead down to it are opened.
 * True when the stage shows that diagram afterwards (at once when it already does); false when nothing in the
 * document leads to it.
 */
export async function showDiagram(diagram: ID | null): Promise<boolean> {
  const open = (): ID | null => useDoc.getState().doc.openDiagramId ?? null
  if (open() === diagram) return true
  const doc = useDoc.getState().doc
  const way = wayToDiagram(doc, diagram)
  if (!way) return false
  const here = (doc.trail ?? []).map((frame) => frame.viaNodeId)
  let shared = 0
  while (shared < here.length && shared < way.length && here[shared] === way[shared]) shared++
  for (let i = here.length; i > shared; i--) await closeDiagram()
  for (const shape of way.slice(shared)) {
    if (!useDoc.getState().doc.nodes[shape]?.explodesTo) return false
    await openDiagramOf(shape)
  }
  return open() === diagram
}

function ids(value: unknown): ID[] {
  return Array.isArray(value) ? value.filter((v): v is ID => typeof v === 'string') : []
}

/**
 * What a view that was added is called on its tab. Nothing under src/remote reads the shell, so the app's start
 * says through this door who knows (src/app/boot.ts: the list of views); until it has, a view is said by its id.
 */
let addedViewName = (view: AddedView): string => view

/** Says who names a view that was added, for the toast of 5.6. */
export function nameAddedViewsBy(namer: (view: AddedView) => string): void {
  addedViewName = namer
}

/**
 * Reads the workspace's shelf and takes in what it holds. Nothing under src/remote reads the app's start, which
 * reads the shell, so the start says through this door who does (src/app/boot.ts: `readTheWorkspace` of
 * src/extend/start.ts, the one way a tab reads that shelf); until it has, nothing is read.
 */
let readTheShelf: () => Promise<unknown> = () => Promise.resolve()

/** Says who reads the workspace's shelf, for an action that names a view this tab has not taken in. */
export function readTheShelfBy(reader: () => Promise<unknown>): void {
  readTheShelf = reader
}

/**
 * Brings another diagram of the workspace to the stage, among the tabs. The tabs read the link to the server,
 * which reads this file, so the start says through this door who does (src/app/boot.ts: `showInTab` of
 * src/ui/docTabs/linked.ts, the road of a link); until it has, no diagram is brought.
 */
let showInTab: (id: string) => Promise<TabLanding> = () => Promise.resolve('not')

/** Says who brings a diagram of the workspace to the stage, for an action that names one. */
export function openDrawingsBy(opener: (id: string) => Promise<TabLanding>): void {
  showInTab = opener
}

/**
 * Gives the diagram inside a shape of the open diagram a tab of its own on the strip of open diagrams. The tabs
 * are reached through a door for the reason that `showInTab` has one (src/app/boot.ts: `tabForAgent` of
 * src/ui/docTabs/agentTab.ts); until the start has handed it over, no tab is given.
 */
let tabOfInside: (shape: ID) => InnerTabLanding | 'not' = () => 'not'

/** Says who gives the diagram inside a shape its tab, for an action that asks one. */
export function innerTabsBy(giver: (shape: ID) => InnerTabLanding | 'not'): void {
  tabOfInside = giver
}

/**
 * Whether this tab can open a view that was added. The server let its id through because the view is added and
 * on, so a tab that has not taken it in (the news of it is still on its way, or the workspace's folder was
 * changed with no word to the tab) reads the workspace's shelf first. A view that still did not come is not
 * opened: the shell would give way to Build, and the person would be taken from where they are for nothing.
 * With no workspace behind the page the list of views judges alone.
 */
async function addedViewCame(view: AddedView): Promise<boolean> {
  if (isTaken(view) || workspaceLabel() === null) return true
  await readTheShelf()
  return isTaken(view)
}

/** What a person has open, as the toast of 5.6 speaks of it: the interface, the view and the scenario in hand. */
interface Opened {
  mode: AppMode
  view: string
  scenario: ID
}

function openedNow(): Opened {
  const ui = useUI.getState()
  return { mode: ui.appMode, view: ui.factoryView, scenario: openScenario().id }
}

/**
 * Says that the scenario in hand or the open view is another than it was (5.6): the one case in which the
 * scenario in hand changes without the person. Once for what was sent together (one action, or the list of one
 * request), of what is open after the last of it; and nothing when neither changed or the tab is in Basic,
 * where neither shows.
 */
function sayOpened(before: Opened): void {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory') return
  const scenario = openScenario()
  if (before.mode === 'factory' && before.view === ui.factoryView && before.scenario === scenario.id) return
  ui.toast(`The agent opened ${scenario.name.replace(/\s+/g, ' ').trim()} in ${isBuiltInView(ui.factoryView) ? FACTORY_VIEW_NAMES[ui.factoryView] : addedViewName(ui.factoryView)}.`.slice(0, MAX_TOAST))
}

/** How long an action waits for a run that is being worked out, in milliseconds, before it goes on with as much of it as there is. */
const RUN_WAIT_MS = 20_000

/** The piece of work a `follow` names in the run on the stage, by the id of the item that entered; null when the run has none such, or there is no run. */
function workNamed(follow: UiFollow): number | null {
  const { run } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return null
  return workToFollow(reader.cases(), follow, recordEnd(run))?.case ?? null
}

/**
 * Resolves when the run on the stage can say which piece of work a `follow` names: at once when it is whole,
 * or when none could be made; while it is being worked out, for the lead and for a number as soon as that
 * piece of work has entered (the first of an order is known only of the whole run); and after `RUN_WAIT_MS`
 * whatever there is by then. A run that is old (another part, another what-if, an edit a moment ago) is not
 * asked: the one that replaces it is.
 */
function runCanSay(follow: UiFollow): Promise<void> {
  const can = (): boolean => {
    const { status } = useRun.getState()
    if (status === 'ready' || status === 'none') return true
    return status === 'working' && (follow === 'lead' || typeof follow === 'number') && workNamed(follow) !== null
  }
  if (can()) return Promise.resolve()
  return new Promise((resolve) => {
    const done = (): void => {
      stop()
      clearTimeout(timer)
      resolve()
    }
    const stop = useRun.subscribe(() => {
      if (can()) done()
    })
    const timer = setTimeout(done, RUN_WAIT_MS)
  })
}

/** The shape of one diagram that a reference names: by its id, else by what is written on it when one shape says that. */
function shapeNamed(nodes: Record<ID, NodeItem>, reference: string): NodeItem | null {
  if (Object.hasOwn(nodes, reference)) return nodes[reference]
  const all = Object.values(nodes)
  const said = (label: string): string => label.replace(/\s+/g, ' ').trim().toLowerCase()
  const exact = all.filter((node) => node.label === reference)
  const found = exact.length > 0 ? exact : all.filter((node) => said(node.label) !== '' && said(node.label) === said(reference))
  return found.length === 1 ? found[0] : null
}

/**
 * Selects a shape and brings it into view (12.3, `pick`): the diagram it is in comes onto the stage, its layer
 * is shown, a "show only" takes it in (whoever holds the set goes on holding it), it is selected and framed,
 * and the camera is no longer held on a piece of work that is followed. In Observe the first row at it is then
 * picked, which is that view's own command: it refuses quietly when no row is there; in the other views what
 * waits for the shape is lit, where it carries a sign of that (ai-factory-toc.md, T8.2), and the camera frames
 * that chain with the shape. While the tab is presenting the shape is not left
 * selected (2.8) and the camera's hold is kept (lead-addenda 31 d): the shape stays framed until the
 * presenter's next step, which the camera follows again (6.7); beside a piece of work that is followed in time
 * the hold is down until that step, so that the frame stands (`holdAtNextStep`). By its id, as the server sends it; what is
 * written on it is accepted too, for whoever sends actions by hand. A shape that is not in the document is
 * ignored.
 *
 * Answers the name of the shape's layer where the person had hidden that layer on this page themselves and the
 * pick brought it back, and no name otherwise: whoever picked is told so (`backSaid`).
 *
 * `ofRun` false: the shape alone, selected and in the window at the zoom the person has. No row of Observe is
 * picked and nothing is lit, so the run stays where it stands: for an action that is about the shape and not
 * about its work.
 */
async function pickShape(reference: string, ofRun = true): Promise<string[]> {
  // Presenting holds the editor with nothing selected: the shape is this pick's own for as long as the pick lasts.
  return duringAScriptsPick(() => selectAndFrame(reference, ofRun))
}

async function selectAndFrame(reference: string, ofRun: boolean): Promise<string[]> {
  const open = useDoc.getState().doc
  const here = open.openDiagramId ?? null
  let where: { diagram: ID | null; id: ID } | null = null
  const onStage = shapeNamed(open.nodes, reference)
  if (onStage) where = { diagram: here, id: onStage.id }
  else {
    const whole = flattenToRoot(open)
    const others: Array<{ diagram: ID | null; nodes: Record<ID, NodeItem> }> = [{ diagram: null, nodes: whole.nodes }, ...Object.values(whole.diagrams ?? {}).map((sub) => ({ diagram: sub.id as ID | null, nodes: sub.nodes }))]
    for (const other of others) {
      const found = other.diagram === here ? null : shapeNamed(other.nodes, reference)
      if (found) {
        where = { diagram: other.diagram, id: found.id }
        break
      }
    }
  }
  if (!where || !(await showDiagram(where.diagram))) return []
  const docStore = useDoc.getState()
  const node = docStore.doc.nodes[where.id]
  if (!node) return []
  const layer = docStore.doc.layers.find((one) => one.id === node.layerId)
  if (layer && !layer.visible) docStore.updateLayer(layer.id, { visible: true })
  // And a layer hidden on this page comes back for the shape that is picked on it, whoever hid it: one that the
  // person had hidden themselves is named to whoever picked.
  const theirs = hiddenByPersonNamed([node.layerId])
  bringLayerBack(node.layerId)
  const ui = useUI.getState()
  if (ui.shownNodeIds !== null && !ui.shownNodeIds.includes(node.id)) ui.showOnly([...ui.shownNodeIds, node.id], ui.shownBy ?? undefined)
  ui.select({ nodeIds: [node.id], edgeIds: [] })
  // A camera that is held on the work that is followed would take the shape out of view again: it is let go,
  // as when a person moves it (6.7). While the tab is presenting the hold is what keeps each step of the telling
  // in view, and it is kept (lead-addenda 31 d): it is only put down for this one move. The stage's driver
  // (`keepInView` in src/factory/stage.ts) has to see it down before the camera moves, or a step that began with
  // this action is framed over the shape; and it has to be asked for afresh once the camera is on its way, or
  // the move is taken for a person's and the hold is gone for good. The presenter's next step is then followed.
  // A hold that waits for the presenter's next step since the pick before (`holdAtNextStep`) is kept as one that is on.
  const kept = useUI.getState().presenting && (useRun.getState().cameraHeld || endPickHold !== null)
  endPickHold?.()
  useRun.getState().holdCamera(false)
  if (kept) await drawn(2)
  // What waits for it is lit (ai-factory-toc.md, T8.2), where the shape carries a sign: its card's chain is what
  // the stage lights first, as when a person points at it. Not in Observe, where the row that was picked lights
  // its own path; and nothing where no sign is there (no run, the signs off, a shape nothing waits for).
  const observing = useUI.getState().factoryView === 'observe'
  const lights = ofRun && !observing && useUI.getState().appMode === 'factory' && waitCard({ node: node.id }) !== null
  // Lit before the camera moves: the camera frames the chain that is lit and not the one shape (the lead's ruling
  // 120 b 1), and the stage says the chain of the card that is wanted (`chainOfCard`).
  if (lights) lightWaitsFor(node.id)
  // The shape alone comes into the window by the least move, at the zoom the person has: their view stays theirs.
  bridge.camera?.fit(framedFor(node.id, lights), ofRun ? { animate: true } : { animate: true, least: true })
  if (kept && useUI.getState().presenting) {
    const { followCase, motion } = useRun.getState()
    // In a view that moves in time a held camera stays on the piece of work that is followed (`keepWorkInView` in
    // src/factory/stage.ts) and would take the shape out of view before the fit is over: there the hold is taken
    // up at the presenter's next step. Not in Observe, where the row that is picked next follows its own work.
    if (followCase !== null && motion === 'time' && !observing) holdAtNextStep()
    else {
      // Afresh, whoever took it up meanwhile: only a hold that is asked for anew goes on from a camera that is moving.
      useRun.getState().holdCamera(false)
      useRun.getState().holdCamera(true)
    }
  }
  if (ofRun && observing) runCommand('observe.pick.selected')
  // While the tab is presenting nothing stays selected, as when presenting starts (2.8): with a shape selected
  // the keys that step the telling are the selection's, and Backspace would delete what the agent picked. The
  // shape is in view, and in Observe its row is picked and says so on the stage.
  if (useUI.getState().presenting) {
    useUI.getState().clearSelection()
    // Letting the selection go ended what the pick had lit: it is lit again, for what is on screen now.
    if (lights) lightWaitsFor(node.id)
  }
  return theirs
}

/**
 * What the camera frames for a shape that was picked: the shapes of the chain that is lit for it (what waits, the
 * way and what holds it up, as far as they are on the stage: `chainOfCard`, asked while the shape's card is the
 * one wanted), the shape itself always among them; the one shape where nothing is lit for it.
 */
function framedFor(id: ID, lit: boolean): readonly ID[] {
  const chain = lit ? chainOfCard() : null
  if (chain === null) return [id]
  return chain.nodes.includes(id) ? chain.nodes : [id, ...chain.nodes]
}

/** Ends the wait for the presenter's next step with nothing done: set while a pick has left the camera's hold down for it. */
let endPickHold: (() => void) | null = null

/**
 * Takes the camera's hold up again at the presenter's next step (lead-addenda 31 d: "the presenter's next step is
 * followed again"), after a pick that was framed while the tab is presenting and a piece of work is followed in
 * time. A held camera stays on that work there, paused or playing, so a hold taken up at once would take the
 * picked shape out of view before anybody saw it: it is left down until the playhead moves, the scenario plays or
 * pauses, the way the run moves changes or another piece of work is taken in hand, and then asked for afresh, so
 * the camera goes back to the work from where the pick left it. The wait ends with nothing done when the hold is
 * asked for meanwhile (the presenter's own key), when presenting ends, and at the next pick, which keeps it.
 */
function holdAtNextStep(): void {
  endPickHold?.()
  const { time, playing, motion, followCase } = useRun.getState()
  const end = (): void => {
    endPickHold = null
    stopRun()
    stopUi()
  }
  const stopRun = useRun.subscribe((now) => {
    if (now.cameraHeld) return end()
    if (now.time === time && now.playing === playing && now.motion === motion && now.followCase === followCase) return
    end()
    if (useUI.getState().presenting) useRun.getState().holdCamera(true)
  })
  const stopUi = useUI.subscribe((now) => {
    if (!now.presenting) end()
  })
  endPickHold = end
}

/** Takes back what the last pick lit, when it is still lit: set while a pick's light is on. */
let endPickLight: (() => void) | null = null

/**
 * Lights what waits for a shape that was picked: says that the card of its wait is wanted (`useUI.waitCard`, which
 * is what the stage lights a chain for), as the scene says it while a person points at a sign. The scene takes
 * its own back when its card goes; nobody points here, so this one ends with what the pick left on screen: when
 * the selection changes, when another view or the other interface opens, when presenting starts or ends, or at
 * the next pick. Whatever the scene has said meanwhile (a person pointed at another sign) is the scene's and is
 * left alone.
 */
function lightWaitsFor(id: ID): void {
  endPickLight?.()
  const { selection, factoryView, appMode, presenting } = useUI.getState()
  const mine = (): boolean => {
    const card = useUI.getState().waitCard
    return card !== null && 'node' in card && card.node === id
  }
  const stop = useUI.subscribe((now) => {
    if (now.selection === selection && now.factoryView === factoryView && now.appMode === appMode && now.presenting === presenting) return
    endPickLight?.()
  })
  endPickLight = () => {
    endPickLight = null
    stop()
    if (mine()) useUI.getState().setWaitCard(null)
  }
  useUI.getState().setWaitCard({ node: id })
}

/**
 * Applies the actions of one request to this tab, one after another, as they were sent. What they opened is
 * said once, after the last of them (5.6): a list that goes to a view and then takes a scenario in hand says
 * one toast, of that scenario in that view, and one that ends where it began says none. For each action, false
 * when it was not understood.
 */
export async function applyUiActions(actions: readonly unknown[]): Promise<boolean[]> {
  return (await applyAndTell(actions)).map((one) => one.understood)
}

/** What became of one action on this tab: whether it was understood, and what an agent is told of it (`DID`, or a sentence). */
export interface Applied {
  understood: boolean
  did: string
}

/** What a page says of an action that it did not understand. */
const NOT_UNDERSTOOD = 'not understood'

/**
 * What one action came to, read as words: a branch that has something to say of its own says it. A sentence
 * that begins with the words for an action that was not understood is of such an action, and of what it did
 * all the same.
 */
function told(result: boolean | string, waited: boolean): Applied {
  if (typeof result === 'string') return { understood: !result.startsWith(NOT_UNDERSTOOD), did: result }
  if (!result) return { understood: false, did: NOT_UNDERSTOOD }
  return { understood: true, did: waited ? DID.waited : DID.done }
}

/** What an action that changes no camera leaves of the page's state, for "did it change anything". */
function stateNow(): string {
  const ui = useUI.getState()
  const run = useRun.getState()
  return JSON.stringify([ui.selection, ui.shownNodeIds, ui.focusLayerIds, ui.asideLayerIds, ui.layerCutId, ui.viewMode, ui.appMode, ui.factoryView, ui.scenarioId, ui.lens, ui.presenting, useDoc.getState().doc.openDiagramId ?? null, run.playing, run.time, run.beat, run.part, run.whatIf, run.followCase, flowWords(), ui.pickedHomeLoopId, ui.phaseAt])
}

/** True for an action that moves the camera or says something: it is done whatever the stores hold afterwards. */
function alwaysDoes(action: unknown): boolean {
  if (typeof action !== 'object' || action === null) return false
  const a = action as Record<string, unknown>
  if (a.type === 'toast' || a.type === 'playback') return true
  return a.type === 'view' && ['preset', 'fit', 'layers', 'saved', 'pose', 'zoom', 'pan', 'orbit', 'projection'].some((field) => a[field] !== undefined)
}

/** True for an action that asks nothing of the window: a message, the data flow, a breakpoint, a take of Record, a window of the app and a switch of the page, which move no camera, and a playback that names no shape and no piece of work to go to. */
function leavesWindow(action: unknown): boolean {
  if (typeof action !== 'object' || action === null) return true
  const a = action as Record<string, unknown>
  return a.type === 'toast' || a.type === 'flow' || a.type === 'breakpoint' || a.type === 'record' || a.type === 'open' || asksSwitch(a) || (a.type === 'playback' && a.pick === undefined && a.follow === undefined)
}

/** True for an action that turns a slide and names nothing of what is said as opened: no interface, no view and no scenario. */
function turnsASlideAlone(action: unknown): boolean {
  if (typeof action !== 'object' || action === null) return false
  const a = action as Record<string, unknown>
  return a.type === 'factory' && a.slide !== undefined && a.mode === undefined && a.view === undefined && a.scenario === undefined
}

/**
 * True while this page presents for a list with an action that changes the person's view and does not say
 * `evenPresenting`: the room's screen is the presenter's, and such an action is held back and said.
 */
export function heldForTalk(actions: readonly unknown[]): boolean {
  if (!useUI.getState().presenting) return false
  return actions.some((action) => {
    if (typeof action !== 'object' || action === null) return false
    const { type, evenPresenting } = action as { type?: unknown; evenPresenting?: unknown }
    // What goes to one page is no part of a talk: it is held back whatever it says.
    // A switch of the page answers a talk in its own sentence, where it is obeyed (./switchAsked.ts).
    return (HELD_WHILE_PRESENTING as readonly unknown[]).includes(type) && !asksSwitch(action) && (goesToOnePage(action) || evenPresenting !== true)
  })
}

/**
 * True while this page presents for a list that names a diagram the stage does not show, unless one of its
 * actions says `evenPresenting`: the stage keeps the diagram the presenter shows.
 */
export function stageHeldForTalk(diagram: ID | null, actions: readonly unknown[]): boolean {
  if (!useUI.getState().presenting || (useDoc.getState().doc.openDiagramId ?? null) === diagram) return false
  return !actions.some((action) => typeof action === 'object' && action !== null && (action as { evenPresenting?: unknown }).evenPresenting === true)
}

/** What is said of an action that was dropped because the person's hand stayed busy through the wait. */
const droppedByHand = (hand: HandAnswer): Applied => ({ understood: true, did: `${DID.busy}. ${handBusySaid(hand.was)}` })

/** What is said of an action that would forget a take that the person began. */
const FORGETS_TAKE: Applied = { understood: true, did: refusedBecause(WOULD_FORGET_PERSONS_TAKE) }

/** What is said of an action whose run was not begun: refused where nothing of it was done, done where something else of it was. */
const runNotBegun = (nothingDone: boolean): Applied => ({ understood: true, did: nothingDone ? refusedBecause(RUN_NOT_BEGUN_SAID) : `${DID.done}; ${RUN_NOT_BEGUN_SAID}` })

/**
 * Applies the actions of one request and says what became of each. `hand`: what ./hand.ts answered where the
 * list was first taken up; a caller that did not ask has it asked here. A list that waited for the person's hand
 * and found it busy still is dropped whole: nothing is changed, and each action says so. One list has the page
 * begin a bounded number of runs (../factory/begunByAList.ts): an action whose run was not begun says so.
 */
export async function applyAndTell(actions: readonly unknown[], hand?: HandAnswer): Promise<Applied[]> {
  // Each flight of the camera is waited for: a list that asks for more than a few is refused whole before anything moves.
  if (actions.filter(fliesCamera).length > MAX_CAMERA_FLIGHTS) return actions.map(() => ({ understood: true, did: refusedBecause(TOO_MANY_CAMERA_FLIGHTS) }))
  const held = hand ?? (waitsForHand(actions) ? await whenHandFree() : FREE_HAND)
  if (!held.free) return actions.map(() => droppedByHand(held))
  // A take that the person began is theirs to forget: a list that would leave Record under it is dropped whole too.
  if (wouldForgetPersonsTake(actions)) return actions.map(() => FORGETS_TAKE)
  // An action that asks something of the window: whatever was kept of it, the reports say the window as it is from here.
  if (!actions.every(leavesWindow)) letWindowGo()
  stepsBegin()
  // What a program selects is not a person's doing: whoever tells the two apart asks ./byProgram.ts.
  const done = programBegins()
  // The runs that the actions of this list ask of the store in their own turn are counted for this list alone.
  const begun = listBegins()
  let before = openedNow()
  const behindLaterLuck = lucksBehindLater(actions)
  // Of the actions that set one thing of the page one behind another the last is carried out: the page is read as each comes to its turn.
  const behindLaterOfKind = laterOfKind(actions, () => ({ whatIf: useRun.getState().whatIf, whatIfs: openScenario().whatIfs ?? [], compares: useRun.getState().comparing !== null }))
  const applied: Applied[] = []
  try {
    for (const [at, action] of actions.entries()) {
      if (heldForTalk([action])) {
        applied.push({ understood: true, did: HELD_PRESENTING })
        continue
      }
      // The person may begin a take while the list is on its way: an action that would forget it is refused where it comes, and the others are judged each by itself.
      if (wouldForgetPersonsTake([action])) {
        applied.push(FORGETS_TAKE)
        continue
      }
      if (behindLaterLuck(at)) {
        applied.push({ understood: true, did: LUCK_SAID.later })
        continue
      }
      if (behindLaterOfKind(at)) {
        applied.push({ understood: true, did: LATER_OF_KIND_SAID })
        continue
      }
      // The person may take the stage while a flight is waited for: the hand is asked again before each, and a flight that finds it busy still is dropped by itself.
      const again = fliesCamera(action) ? await whenHandFree() : FREE_HAND
      if (!again.free) {
        applied.push(droppedByHand(again))
        continue
      }
      const was = stateNow()
      const result = await applyOne(action, begun)
      // A slide that turned is the presentation's own move, as after the person's key: where it shows the scenario of another phase, that is not said as opened by the agent.
      if (turnsASlideAlone(action)) before = openedNow()
      const nothingDone = (): boolean => stateNow() === was
      const asToday = result === true && !alwaysDoes(action) && nothingDone() ? { understood: true, did: DID.nothing } : told(result, held.was !== 'free' || again.was !== 'free')
      applied.push(begun.refusedSinceAsked() && asToday.understood ? runNotBegun(nothingDone()) : asToday)
    }
  } finally {
    // Also when an action could not be applied: what the ones before it opened is open.
    sayOpened(before)
    done()
  }
  return applied
}

/**
 * Applies one action to this tab. Tolerant of anything: what arrives here came over the network.
 * Returns false when the action was not understood.
 */
export async function applyUiAction(action: unknown): Promise<boolean> {
  const [understood] = await applyUiActions([action])
  return understood
}

/**
 * Picks the loop that a `select` names, where a click of the person could: a loop of the diagram on the stage
 * with no shape of its ring on a layer put away here, that reacts to the pointer (`homeLoopReacts`, the rule
 * the stage asks), while the person holds the tool that selects. Else nothing is picked, what was selected
 * stays, and the answer says why.
 */
function pickLoop(doc: ArchDocument, id: ID): true | string {
  const loop = homeLoopsOf(doc).find((one) => one.id === id)
  if (!loop) return refusedBecause(LOOP_NOT_PICKED.gone(idSaid(id)))
  const ui = useUI.getState()
  if (ui.presenting) return refusedBecause(LOOP_NOT_PICKED.presenting)
  const { leftOut } = shapesNotAside(doc, ringOf(loop))
  if (leftOut.length > 0) return refusedBecause(LOOP_NOT_PICKED.aside(leftOut.join('; ')))
  // A press picks a loop with the tool that selects alone: every other tool starts a gesture of its own, or none.
  if (ui.tool !== 'select') return refusedBecause(LOOP_NOT_PICKED.otherTool)
  if (!homeLoopReacts(doc, loop)) return refusedBecause(ui.standOut === null ? LOOP_NOT_PICKED.outOfReach : LOOP_NOT_PICKED.heldBack)
  ui.pickHomeLoop(id)
  return true
}

/** What a branch answers that was done but for what it left out: said, where there is any. */
function doneBut(leftOut: readonly string[]): true | string {
  return leftOut.length > 0 ? `${DID.done}; ${leftOutSaid(leftOut)}` : true
}

/** What was left out of an action, as one part of its answer. */
function leftOutSaid(leftOut: readonly string[]): string {
  return `left out: ${leftOut.join('; ')}`
}

/** What a branch answers that has more to say than whether it changed anything since `was`: that, then each thing said. */
function didAnd(was: string, more: readonly string[]): true | string {
  return more.length > 0 ? [stateNow() === was ? DID.nothing : DID.done, ...more].join('; ') : true
}

/**
 * What an agent is told of layers in one sentence: their names as an answer says a name, twelve at the most and
 * how many more, then what holds of the one or of the several. None where there is no layer.
 */
function layersSaid(names: readonly string[], ofOne: string, ofSeveral: string): string[] {
  return names.length === 0 ? [] : [`${named(names.map((name) => quoted(name)))} ${names.length === 1 ? ofOne : ofSeveral}`]
}

/** What an agent is told of layers that it brought back and that the person had hidden themselves: one sentence, or none where no layer was theirs. */
function backSaid(names: readonly string[]): string[] {
  return layersSaid(names, 'is back: the person had hidden it', 'are back: the person had hidden them')
}

/** Takes the camera of this tab where a `view` action says: the phase in hand, the 2D or the 3D view, a saved view or a whole pose, a viewpoint, a framing, a zoom, a pan, a step round and the projection, in that order. */
async function applyView(a: Record<string, unknown>, doc: ArchDocument, ui: UIState): Promise<true | string> {
  // The whole action is judged before any of it is taken: one that is dropped changes nothing, also not the 2D or the 3D view.
  // What was sent as "saved" is said as every text that was sent (`show`); a view that is there, by its own id.
  const saved = a.saved
  if (saved !== undefined && typeof saved !== 'string') return `dropped: "saved" is ${show(saved)}, not the id of a saved view`
  const view = doc.views.find((one) => one.id === saved)
  if (saved !== undefined && !view) return `dropped: the saved view ${show(saved)} is not there`
  // A view that would empty the person's stage is not gone to: the camera stays, and the answer says why.
  if (view && !stageShowsFrom(view.pose)) return `dropped: the saved view ${saved} would show nothing of this diagram`
  // A whole pose is judged by the reader that the server judged it by, and is held to the same: it empties no stage.
  const pose = a.pose === undefined ? undefined : poseAsked(a.pose)
  if (typeof pose === 'string') return `dropped: ${pose}`
  if (pose && !stageShowsFrom(pose)) return 'dropped: the pose would show nothing of this diagram'
  // The phase in hand, by its id: null is every phase again. A step is of the phase that this page has in hand.
  const phases = phasesOf(doc)
  const step = phaseStepHanded(a.phase)
  const stepped = step === undefined ? undefined : phaseStepped(phases, ui.phaseAt, step)
  if (step !== undefined && !stepped) return 'dropped: this drawing has no phases'
  const phase = stepped ? phases[stepped.to].id : a.phase === null ? null : phases.find((one) => one.id === a.phase)?.id
  if (a.phase !== undefined && phase === undefined) return `dropped: the phase ${show(a.phase)} is not there`
  // A step round and the projection are of the 3D view, as the person's own commands: in the flat view nothing is taken.
  const of3d = OF_3D_VIEW.find((word) => a[word] !== undefined)
  if (of3d && (a.mode ?? ui.viewMode) !== '3d') return flatViewSaid(of3d)
  // A word that is none of those a step round or the projection takes turns nothing: said, as the server says it.
  const orbit = PAN_WAYS.find((way) => way === a.orbit)
  if (a.orbit !== undefined && !orbit) return refusedBecause(orbitNoneSaid(a.orbit))
  const projection = a.projection === 'perspective' || a.projection === 'orthographic' ? a.projection : undefined
  if (a.projection !== undefined && !projection) return refusedBecause(projectionNoneSaid(a.projection))
  const preset = a.preset === 'top' || a.preset === 'front' || a.preset === 'side' || a.preset === 'iso' ? a.preset : undefined
  // As a press on the phase bar: the tab, the interface and a presentation are left as they are. A step that stays at an end takes nothing in hand again.
  if (phase !== undefined && stepped?.moved !== false) showPhase(phase)
  let switched = false
  if ((a.mode === '2d' || a.mode === '3d') && a.mode !== ui.viewMode) {
    ui.setViewMode(a.mode)
    switched = true
    // The camera of the other view takes over within a frame or two; a viewpoint or a frame asked for in
    // the same action is meant for that one.
    if (['preset', 'fit', 'layers', 'zoom', 'pan', 'orbit'].some((field) => a[field] !== undefined)) await frames(3)
  }
  // A saved view, as the person's own press on it goes there: in the view it was saved in, and landed before a zoom or a step.
  // A whole pose is gone to as a saved view that was never kept: it has no id and no name.
  const flown: SavedView | undefined = view ?? (pose ? { id: '', name: '', pose } : undefined)
  if (flown) await goToView(flown)
  // A step round after another camera took over, or after the camera was sent somewhere, is counted from there: from the viewpoint that this action names, else from where the camera stands.
  if (flown || preset || switched) stepsBegin(preset)
  // A zoom to a percent is measured from where the framing ends: the framing before it is not animated.
  const toPercent = typeof a.zoom === 'number'
  const animate = !toPercent
  if (preset) bridge.camera?.setView(preset, { animate })
  let leftOut: string[] = []
  if (a.fit === 'all' || a.fit === 'selection') bridge.camera?.fit(a.fit, { animate })
  else if (Array.isArray(a.fit) || Array.isArray(a.layers)) {
    const area = shapesOfArea(doc, ids(a.fit), ids(a.layers))
    leftOut = area.leftOut
    if (area.shapes.length > 0) bridge.camera?.fit(area.shapes, { animate, least: a.keepZoom === true })
  }
  if (toPercent && (a.preset !== undefined || a.fit !== undefined || a.layers !== undefined)) await frames(3)
  if (a.zoom === 'in' || a.zoom === 'out' || typeof a.zoom === 'number') zoomView(a.zoom)
  const pan = PAN_WAYS.find((way) => way === a.pan)
  if (pan) panView(pan)
  const atEnd = orbit ? orbitView(orbit) : null
  if (projection) ui.setProjection(projection)
  if (atEnd === null && !stepped) return doneBut(leftOut)
  // A step that stayed, round the diagram or of the phases: "nothing to do" where the action asked for the step alone, else what else it did is done.
  // Beside a step of the phases, a flight of the camera and a step round that turned are done too.
  const more = ['mode', 'preset', 'fit', 'layers', 'zoom', 'pan', 'projection'].some((field) => a[field] !== undefined) || (stepped !== undefined && (stepped.moved || flown !== undefined || (orbit !== undefined && atEnd === null)))
  return [more ? DID.done : DID.nothing, ...(stepped ? [stepped.said] : []), ...(atEnd === null ? [] : [ORBIT_END_SAID[atEnd]]), ...(leftOut.length > 0 ? [leftOutSaid(leftOut)] : [])].join('; ')
}

const NO_PRESENTATION = 'No presentation runs on this tab, so no slide was turned. "present": true starts one.'
const NO_SAVED_VIEW = 'This drawing has no saved view, so the presentation has no slide. Each saved view is one: the operation saveView makes it.'
const NO_STEP = 'The run on the stage has no step, so there is no slide to turn.'
const NO_SLIDE_BEFORE = 'This is the first slide: there is none before it. Nothing was turned.'
const NOT_NUMBERED = 'No slide has a number here: this run counts no steps. "next" and "back" still turn it.'

/**
 * Turns the slide of this tab's presentation as the person's own key does, by the slides' one rule
 * (src/commands/slides.ts). Null when it turned; else why nothing moved, in a sentence that names what exists.
 * "next" on the last slide is asked of the slides themselves, not of the command of the key: the line on the
 * stage says "the last" for the person's own press alone.
 */
function turnSlide(slide: UiSlide): string | null {
  if (!useUI.getState().presenting) return NO_PRESENTATION
  const slides = slidesNow()
  const said = slidesWords()
  if (slides.empty) return slides.word === 'view' ? NO_SAVED_VIEW : NO_STEP
  if (slide === 'next') {
    const inHand = said && slideInHandSaid(said)
    return slides.next() ? null : `This is the last slide${inHand ? ` (${inHand})` : ''}: nothing was turned. "slide": "first" goes back to the start.`
  }
  if (slide === 'back') {
    if (!slides.canGoBack) return NO_SLIDE_BEFORE
    slides.back()
    return null
  }
  if (slide === 'first') {
    slides.first()
    return null
  }
  if (!said || said.count === 0) return NOT_NUMBERED
  return slides.to(slide) ? null : `There is no ${said.word} ${slide}: this presentation has ${said.count} (1 to ${said.count}). Nothing was turned.`
}

/**
 * What an agent is told of a `factory` action that started presenting or was asked to turn a slide: the keys by
 * which the person walks it, as the stage says them when presenting starts, the slide in hand, and why a slide
 * did not turn.
 */
function presentingAnswer(started: boolean, notTurned: string | null): string {
  if (!started && notTurned !== null) return refusedBecause(notTurned)
  const said = slidesWords()
  const inHand = said && slideInHandSaid(said)
  return [`${DID.done}.`, ...(started ? [presentingKeys(slidesNow().word)] : []), ...(inHand ? [`Slide in hand: ${inHand}.`] : []), ...(notTurned === null ? [] : [`The slide was not turned: ${notTurned}`])].join(' ')
}

/**
 * Puts on this tab what a `factory` action names: the interface, the view, the scenario, the part, the what-if,
 * the lens, presenting and the slide, in that order. The slide is turned in the own turn of the list's count
 * `begun`: the run that it asks of the store is counted as the run of a step is.
 */
async function applyFactory(a: Record<string, unknown>, doc: ArchDocument, ui: UIState, begun: ListCount): Promise<true | string> {
  if (a.mode === 'factory' || a.mode === 'basic') ui.setAppMode(a.mode)
  // One of the five, or a view that was added: the server let its id through only while it is added and on.
  const view = FACTORY_VIEWS.find((id) => id === a.view) ?? (isAddedView(a.view) ? a.view : undefined)
  if (view && (!isAddedView(view) || (await addedViewCame(view)))) useUI.getState().setFactoryView(view)
  if (typeof a.scenario === 'string') {
    // By id, as the server sends it; a name is accepted too, for whoever sends actions by hand.
    const all = scenariosOf(doc)
    const wanted = a.scenario.trim().toLowerCase()
    const id = scenarioIdFromOutside(a.scenario)
    const found = all.find((s) => s.id === id) ?? all.find((s) => s.name.trim().toLowerCase() === wanted)
    if (found) pickScenario(found.id)
  }
  // After the view and the scenario: a view that opens and a scenario that is taken in hand say what plays
  // (2.3), and what the action asks for is asked last. A load the scenario in hand does not have is not put on.
  if (a.part === 'lead' || (a.part === 'load' && hasLoad(openScenario()))) useRun.getState().setPart(a.part)
  if (a.whatIf === null) useRun.getState().setWhatIf(null)
  else if (typeof a.whatIf === 'string') {
    // By id, by name, or by a name the app gave it before. One the scenario in hand does not have leaves the stage as it is.
    const whatIfs = openScenario().whatIfs ?? []
    const called = (name: string) => whatIfs.find((one) => one.name.trim().toLowerCase() === name.trim().toLowerCase())
    const found = whatIfs.find((one) => one.id === a.whatIf) ?? called(a.whatIf) ?? called(nameNow(a.whatIf))
    if (found) useRun.getState().setWhatIf(found.id)
  }
  // `overlay` is the lens by the name it had before (12.3): an action written against the tools as built still reads.
  const lens = FACTORY_LENSES.find((id) => id === (a.lens ?? a.overlay))
  if (lens) useUI.getState().setLens(lens)
  // Presenting has one way in and one way out (2.8), the command: it is run only to change what is so.
  const turns = typeof a.present === 'boolean' && a.present !== useUI.getState().presenting
  if (turns) runCommand('factory.present')
  const started = turns && useUI.getState().presenting
  const slide = readSlide(a.slide)
  if (!started && slide === undefined) return true
  return presentingAnswer(started, slide === undefined ? null : begun.ownTurn(() => turnSlide(slide)))
}

/** The verbs of a `playback` action that make a run where none stands; to pause and to go back to the start make none. */
const MAKES_A_RUN: readonly unknown[] = ['play', 'step', 'back']

/**
 * Plays what a person's press of Play plays where it makes no run (../sim/playsAlone.ts): the flows and the loops
 * of the drawing, alone. Flows that play already play on, a wave to its own end; where none plays, because a
 * wave has ended or none was sent yet, they are sent, also beside loops that travel on. The sentence that says
 * what plays (../factory/words/nothingPlays.ts), or null where a run is to be played: one is on the stage, a
 * piece of work would take a step, or nothing would move alone. It is asked of the drawing as it is now, also
 * while something plays alone: where a piece of work would take a step since, the run is played, and the dots
 * leave as it comes.
 */
function playedAlone(): string | null {
  if (!wouldPlayAlone()) return null
  if (!useLoopsAlone.getState().flows && playAlone() !== null) return null
  if (!useLoopsAlone.getState().flows) return LOOPS_PLAYED_ALONE
  return waveUnderWay() ? FLOWS_PLAYED_ONCE : FLOWS_PLAYED_ALONE
}

/**
 * What a `playback` asks of the store of the run behind what it follows: the step or the moment first, then the
 * verb. `bare`: no piece of work is named. `understood`: false for a verb that is not one. `alone`: what a bare
 * `play` says where the flows or the loops played in the place of a run.
 */
function seekAndDo(verb: unknown, beat: number | null, time: number | null, bare: boolean): { understood: boolean; alone: string | null } {
  const run = useRun.getState()
  // A step or a moment that comes with the verb is where it starts from: "play from step 3", "pause at 10 min".
  // A step past the last one is the last one: what the tab reports says where the playhead is.
  if (beat !== null) run.seekBeat(beat)
  else if (time !== null) run.seek(time)
  let understood = true
  let alone: string | null = null
  switch (verb) {
    case 'play':
      // What is named is of a run, which is then on the stage: only a bare `play` can find that none is to be made.
      alone = bare && beat === null && time === null ? playedAlone() : null
      if (alone === null) useRun.getState().play()
      break
    case 'pause':
      endPlayingAlone()
      useRun.getState().pause()
      break
    case 'restart':
      endPlayingAlone()
      useRun.getState().restart()
      break
    case 'step':
      useRun.getState().stepForward()
      break
    case 'back':
      useRun.getState().stepBack()
      break
    case 'seek':
      break
    default:
      understood = false
  }
  return { understood, alone }
}

/**
 * Plays a `playback` action on the run of this tab: the piece of work to follow, the step or the moment, the verb
 * and, last, the shape picked. False for a verb that is not one. A `play` that names no piece of work, step or
 * moment plays what a person's press of Play plays: where that makes no run the flows and the loops play alone
 * and the answer says so after its word (`playedAlone`); `pause` and `restart` end them,
 * but for a `pause` of a wave that a clip films, which is refused with its sentence until the clip is made.
 * Where the pick brought back a layer that the person had hidden themselves, the answer says so too, as `show`
 * says it. The verbs `speed` and `allWork` play nothing and answer a sentence of their own (./speedAsked.ts),
 * and so do `sendOne`, `route` and `stepOnly` (./sendAsked.ts) and `luck` (./luckAsked.ts). What may ask the
 * store for a run is asked in the own turn of the action, for the count of its list (`begun`), never across a wait.
 */
async function applyPlayback(a: Record<string, unknown>, begun: ListCount): Promise<boolean | string> {
  const nothingPlayed = nothingPlayedDone(a, begun)
  if (nothingPlayed !== undefined) return nothingPlayed
  // Playback belongs to the AI factory interface: in Basic there is no run to play.
  if (useUI.getState().appMode !== 'factory') return true
  const pick = typeof a.pick === 'string' && a.pick.trim() !== '' ? a.pick : null
  // `'first'` is the lead by the name it had before (12.3).
  const follow = readFollow(a.follow)
  const beat = typeof a.beat === 'number' && Number.isInteger(a.beat) && a.beat >= 0 ? a.beat : null
  const time = typeof a.time === 'number' && Number.isFinite(a.time) && a.time >= 0 ? a.time : null
  const makesRun = follow !== undefined || beat !== null || time !== null || MAKES_A_RUN.includes(a.do)
  // A clip that films the wave would send it again before its next frame: nothing of the action is done, and the answer says why.
  if (a.do === 'pause' && !makesRun && clipSendsWave()) return refusedBecause(VIDEO_PLAYS_FLOWS)
  if (follow !== undefined) {
    // The piece of work is found in the run: one that is not there yet is made first, and waited for.
    begun.ownTurn(() => useRun.getState().ensure())
    await runCanSay(follow)
    const found = workNamed(follow)
    // With the camera, unless a shape is picked as well: then that shape is what is framed. While the tab
    // is presenting the camera stays held whatever is picked (lead-addenda 31 d).
    if (found !== null) useRun.getState().follow(found, { camera: pick === null || useUI.getState().presenting })
    // A tour has no lead: nothing is followed then.
    else if (follow === 'lead') useRun.getState().follow(null)
  }
  const { understood, alone } = begun.ownTurn(() => seekAndDo(a.do, beat, time, follow === undefined))
  // Last, so that the row Observe picks for the shape is what stays in hand.
  const more = [...(alone === null ? [] : [alone]), ...(pick === null ? [] : backSaid(await pickShape(pick)))]
  return more.length === 0 ? understood : [understood ? DID.done : NOT_UNDERSTOOD, ...more].join('; ')
}

/**
 * What a `playback` action came to without playing: false (not understood) where its words do not fit or a
 * verb that plays nothing stands beside a field that goes with playing, here as at the reader; the answer of
 * such a verb alone, done by its own function; undefined for a verb that plays. It waits for nothing.
 */
function nothingPlayedDone(a: Record<string, unknown>, begun: ListCount): boolean | string | undefined {
  const playsNothing = verbPlaysNothing(a.do)
  const wordsFit = (a.do === 'speed') === (a.speed !== undefined) && (a.do === 'luck') === (a.luck !== undefined)
  if (!wordsFit || (playsNothing && GOES_WITH_PLAYING.some((field) => a[field] !== undefined))) return false
  if (!playsNothing) return undefined
  if (a.do === 'speed') return applySpeed(a.speed)
  if (a.do === 'allWork') return letWorkGo()
  if (a.do === 'sendOne') return begun.ownTurn(applySendOne)
  if (a.do === 'route' || a.do === 'stepOnly') return applyRoute(a.do === 'route')
  if (a.do === 'luck') return begun.ownTurn(() => applyLuck(a.luck))
  // A verb that plays nothing and has no line here is not understood: it never goes on to the verbs that play.
  return false
}

/**
 * Obeys a `flow` action on the data flow of Basic, as the buttons of its bar and a press on its list of colours
 * do: the verb first, then the sources shown alone. Where a part of it cannot be done nothing of it is, and the
 * answer is the refusal with its sentence; nothing is shown to the person. False for a form that is none. Outside
 * Basic it is refused, also while the flows of the drawing play alone in AI factory: a `playback` ends those.
 * A burst alone goes by the command of the person (./sendAsked.ts), which says to them what it says after their
 * own key.
 */
function applyFlow(a: Record<string, unknown>): boolean | string {
  const verb = FLOW_VERBS.find((one) => one === a.do)
  const names = Array.isArray(a.only) ? a.only.filter((name): name is string => typeof name === 'string') : null
  if ((a.do !== undefined && verb === undefined) || (a.only !== undefined && names === null) || (verb === undefined && names === null)) return false
  if (verb === 'burst') return a.only === undefined ? applyBurst() : false
  if (basicIsAway()) return refusedBecause(BASIC_ONLY)
  const sim = useSim.getState()
  const sources = names === null ? null : sourcesToShow(names, verb === 'play' || (verb !== 'stop' && !flowAtRest()))
  if (sources !== null && 'refused' in sources) return refusedBecause(sources.refused)
  const nothingPlays = verb === 'play' && !sim.playing ? whyNoPlay() : null
  if (nothingPlays !== null) return refusedBecause(nothingPlays)
  if (verb !== undefined) sim[verb]()
  if (sources !== null) showExactly(sources.colours)
  return true
}

/**
 * What a `breakpoint` action says of its own. Where the drawing stands as asked already, the person's command, which
 * turns with what stands, would do the other thing: it is not run, and the answer says what stands. While a
 * recorded run is open on the page none of the verbs is done, in whatever view the page stands, and one sentence
 * says so whatever stands.
 */
export const BREAKPOINT_SAID = {
  hasOne: 'That shape has a breakpoint already.',
  hasNone: 'That shape has no breakpoint.',
  gone: 'That shape is not in the drawing on this page.',
  noneSet: 'No breakpoint is set. "putBack" brings back the ones that were cleared.',
  someSet: 'Breakpoints are set, so none was put back.',
  noneToPutBack: 'There is none to put back: "putBack" brings back what the last "clearAll" took, until a breakpoint is set or cleared.',
  recorded: 'A recorded run is open on this page: while it is, only the person sets, clears or jumps to a breakpoint.',
} as const

/**
 * Obeys a `breakpoint` action by the command that the person's own key runs (../ui/breakpoints/ids.ts) and by no
 * other road, so that every bound and every refusal of the person holds here: the breakpoints are read, never
 * written. The answer says what the screen then says, without the key that a sentence of the screen names. For
 * `set` and `clear` the shape comes into view and is selected as a pick brings one (`pickShape`: its diagram on
 * the stage, its layer back), with nothing of the run picked, and stays selected. The command runs as asked by an
 * agent (`askedByAgent`): the page knows which breakpoints no person set. False for a form that is none.
 */
async function applyBreakpoint(a: Record<string, unknown>): Promise<boolean | string> {
  const verb = BREAKPOINT_VERBS.find((one) => one === a.do)
  if (verb === undefined) return false
  // Asked before anything of the drawing or of the run: where the work of a recorded run arrives must not be read
  // from an answer, nor from a run that then pauses where the breakpoint was set, also one set from another view.
  if (recordedOpen()) return refusedBecause(BREAKPOINT_SAID.recorded)
  const nothing = (sentence: string): string => `${DID.nothing}; ${sentence}`
  /** Runs a command; where it is greyed, the refusal with the reason that the command gives. */
  const press = (id: string): boolean | string => {
    if (askedByAgent(() => runCommand(id))) return true
    const why = commandUnavailable(id)
    return why === undefined ? false : refusedBecause(why)
  }
  const howMany = (): number => breakpointsNow(useDoc.getState().doc).size
  switch (verb) {
    case 'set':
    case 'clear': {
      const { shape } = a
      if (typeof shape !== 'string') return false
      const back = backSaid(await pickShape(shape, false))
      const selected = useUI.getState().selection.nodeIds
      if (selected.length !== 1 || selected[0] !== shape) return refusedBecause(BREAKPOINT_SAID.gone)
      const has = hasBreakpoint(useDoc.getState().doc, shape)
      if (has === (verb === 'set')) return nothing(has ? BREAKPOINT_SAID.hasOne : BREAKPOINT_SAID.hasNone)
      const pressed = press(BREAKPOINT)
      if (pressed !== true) return pressed
      // The one past the most a drawing takes: the command said so on the page, and set none.
      if (verb === 'set' && !hasBreakpoint(useDoc.getState().doc, shape)) return refusedBecause(tooMany(MOST_BREAKPOINTS))
      return [DID.done, ...(verb === 'clear' ? [cleared(1)] : []), ...back].join('; ')
    }
    case 'clearAll':
    case 'putBack': {
      const count = howMany()
      const toPutBack = count === 0 ? breakpointsToPutBack(useDoc.getState().doc) : 0
      if (verb === 'clearAll' && toPutBack > 0) return nothing(BREAKPOINT_SAID.noneSet)
      if (verb === 'putBack' && count > 0) return nothing(BREAKPOINT_SAID.someSet)
      if (verb === 'putBack' && toPutBack === 0) return refusedBecause(BREAKPOINT_SAID.noneToPutBack)
      const pressed = press(CLEAR_ALL)
      if (pressed !== true) return pressed
      return `${DID.done}; ${verb === 'clearAll' ? clearedAll(count, undefined) : putBack(howMany())}`
    }
    default: {
      // Basic's data flow keeps no record to jump in: it is played to the next breakpoint.
      if (useUI.getState().appMode !== 'factory') return refusedBecause(inBasicPlay(undefined))
      if (verb === 'back') {
        const went = press(BACK_TO_BREAKPOINT)
        return went === true ? DID.done : went
      }
      const stood = useRunDebug.getState().stopped
      const pressed = press(TO_BREAKPOINT)
      if (pressed !== true) return pressed
      // The command writes the stop where work arrives at a breakpoint after this moment, and says that none does where it wrote none.
      return useRunDebug.getState().stopped === stood ? nothing(NONE_AHEAD) : DID.done
    }
  }
}

/** What an `openDrawing` action says of where the diagram came to on this page (../ui/docTabs/linked.ts); where no tab can be made, it is refused with the sentence of "New tab". */
export const OPEN_DRAWING_SAID: Record<Exclude<TabLanding, object>, string> = {
  here: `${DID.nothing}; that diagram is on the stage already.`,
  front: `${DID.done}; the tab of that diagram came to the front.`,
  opened: `${DID.done}; the diagram opened in a tab of its own, in front.`,
  not: refusedBecause('The diagram could not be opened on this page.'),
}

/** What an `openDiagram` action that asks a tab says of the tab on this page (../ui/docTabs/agentTab.ts); where there can be none, it is refused with the sentence of the greyed command. */
export const INNER_TAB_SAID: Record<Exclude<InnerTabLanding, object> | 'not', string> = {
  opened: `${DID.done}; the diagram inside has a tab of its own now.`,
  there: `${DID.done}; the tab of the diagram inside is there already.`,
  not: refusedBecause('A tab could not be given on this page.'),
}

/** True when it was done, false when it was not understood, and a sentence where the action has something of its own to say. */
async function applyOne(action: unknown, begun: ListCount): Promise<boolean | string> {
  if (typeof action !== 'object' || action === null) return false
  const a = action as Record<string, unknown>
  const doc = useDoc.getState().doc
  const ui = useUI.getState()
  switch (a.type) {
    case 'select': {
      const { loops } = a
      const [loop] = ids(loops)
      if (loop !== undefined) return pickLoop(doc, loop)
      const named = shapesNotAside(doc, ids(a.shapes))
      ui.select({ nodeIds: named.shapes, edgeIds: ids(a.connectors).filter((id) => connectorIn(doc.edges, id)) })
      return doneBut(named.leftOut)
    }
    case 'showOnly': {
      ui.showOnly(ids(a.shapes).filter((id) => shapeIn(doc.nodes, id)))
      return true
    }
    case 'showAll': {
      const was = stateNow()
      const theirs = hiddenByPersonNamed()
      ui.showOnly(null)
      // Everything: a layer set aside on this page comes back too, whoever hid it.
      ui.setLayersAside([])
      return didAnd(was, backSaid(theirs))
    }
    case 'focusLayers': {
      // The cut stands alone in its action: the focus and what is hidden here are left as they are.
      if (a.cut !== undefined) return applyCut(a.cut)
      const was = stateNow()
      // With `hide` or `show` alone the focus is left as it is.
      if ((a.hide === undefined && a.show === undefined) || a.layers !== undefined) ui.setFocusLayers(ids(a.layers).filter((id) => doc.layers.some((l) => l.id === id)))
      const theirs = hiddenByPersonNamed(ids(a.show))
      if (a.hide !== undefined) setLayersAside(ids(a.hide))
      const closed = bringLayersBack(ids(a.show))
      // Read after the layers of `show` are back: a layer that this action brought back does not stay hidden.
      const stay = a.hide === undefined ? [] : hiddenByPersonNamed()
      return didAnd(was, [
        ...layersSaid(stay, 'stays hidden here: the person hid it', 'stay hidden here: the person hid them'),
        ...backSaid(theirs),
        ...layersSaid(closed, 'is hidden in the diagram itself: the operation updateLayer with "visible": true shows it', 'are hidden in the diagram itself: the operation updateLayer with "visible": true shows each'),
      ])
    }
    case 'raiseLayer':
      return applyRaise(a, backSaid)
    case 'view':
      return asksSwitch(a) ? applySwitch(a) : applyView(a, doc, ui)
    case 'openDiagram': {
      if (typeof a.shape !== 'string' || !shapeIn(doc.nodes, a.shape)?.explodesTo) return true
      // The tab is laid first, as the person's command lays it: where there can be none, nothing of the action is done.
      const tab = a.tab === true ? tabOfInside(a.shape) : undefined
      if (typeof tab === 'object') return refusedBecause(tab.why)
      if (tab !== 'not') await openDiagramOf(a.shape)
      return tab === undefined ? true : INNER_TAB_SAID[tab]
    }
    case 'closeDiagram':
      await closeDiagram()
      return true
    case 'openDrawing': {
      if (typeof a.drawing !== 'string' || a.drawing === '') return false
      const landing = await showInTab(a.drawing)
      return typeof landing === 'object' ? refusedBecause(landing.why) : OPEN_DRAWING_SAID[landing]
    }
    case 'toast': {
      if (typeof a.message === 'string' && a.message.trim()) {
        const tone = a.tone === 'success' || a.tone === 'error' ? a.tone : 'info'
        ui.toast(a.message.slice(0, MAX_TOAST), tone)
      }
      return true
    }
    case 'factory':
      return applyFactory(a, doc, ui, begun)
    case 'playback':
      return applyPlayback(a, begun)
    case 'breakpoint':
      return applyBreakpoint(a)
    case 'flow':
      return applyFlow(a)
    case 'record':
      return applyRecord(a)
    case 'open':
      return applyOpen(a)
    default:
      return false
  }
}
