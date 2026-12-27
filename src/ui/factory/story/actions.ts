import { commandUnavailable } from '../../../commands/meta'
import { getCommand, isEnabled, runCommand, shortcutLabel } from '../../../commands/registry'
import { editableScenario, engine, factoryGraph, openScenario, pickScenario, runReader, useRun } from '../../../factory'
import type { Beat, FactoryGraph, Station, WayOn } from '../../../factory/engine/types'
import { buildStoryboard, storyScript } from '../../../factory/story'
import { itemOf, kindAt, leadOf, sentenceFor } from '../../../factory/story/captions'
import { looksAt } from '../../../factory/story/looksAt'
import { cutAfter, insertSteps, linkOfHop, moveStep as stepMoved, noteStep, removeSteps, stepsOf, withWorkName } from '../../../factory/story/path'
import type { StepContext } from '../../../factory/story/path'
import { stepAlong, stepsFromRun } from '../../../factory/story/steps'
import { otherWays, samePlace } from '../../../factory/story/ways'
import { PLAY_KEY } from '../../../factory/words/playKey'
import { factoryOf, isTour, kindsOf, scenariosOf } from '../../../model/factory'
import { isHexColor } from '../../../model/colors'
import { newId } from '../../../model/ids'
import { cutTo } from '../../../model/line'
import { connectorIn, shapeIn } from '../../../model/neighbours'
import { emptyName, lookWritten } from '../../../model/shapeDiffers'
import { sameName } from '../../../model/shapeFilter'
import type { ID, NodeRef, Scenario, ScenarioStart, ScenarioStep, StepLight, StepLook, WorkKindId } from '../../../model/types'
import { cleanText, FACTORY_LIMITS, LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { stateTyped } from '../../inspector/edits'
import { stopRenamingScenario } from '../shell'
import { KEEP_PATH_TITLE } from '../shellWords'
import { nextStepNow } from './nextStepNow'
import { cameraAngle, onStage, runBeats, useStory, waysOnNow } from './store'
import type { StoryState } from './store'

/**
 * One function for everything a person can do in the Story view (docs/design/ai-factory-spec.md, 9.3 and 9.7;
 * what the view keeps beyond them). The commands, the tab, the dock and the stage card call
 * these and nothing else: an action changes the document (one undo step), `useRun` and `useStory`, and what
 * follows from the change (the stage dressed, clicks heard) is done by the pieces that watch the stores.
 *
 * Every edit goes the same way (`edit`): the document's own copy of the scenario first, the change through the
 * list functions of src/factory/story/path.ts, then the run again and the playhead to where the person now is.
 * Story writes a scenario's `name`, `about`, `starts[0]`, `clock.day` and `.hour` and `steps`, and nothing else.
 *
 * What every view does one way is not done here a second time: a scenario is made by the shared `scenario.new`,
 * a path becomes steps by the shared `scenario.fromHere` (2.4), presenting is the shared `factory.present` (2.8).
 * `newStory` and `keepPath` run the first two; Story has no presenting of its own.
 *
 * An action that cannot run now does nothing and says why (`whyNot`), so a button and a command give the same
 * answer.
 */

/* ------------------------------------------------------------------------ the words */

/*
 * What a person types or pastes is cleaned as a file cleans it (`cleanText` of src/model/validate.ts: one kind
 * of line break, nothing a file takes out), so that what Story writes reads back from a file with nothing
 * "repaired"; its length is held here.
 */

/** One line, as a file keeps a name or a title. */
function oneLine(text: string, limit: number = LIMITS.name): string {
  return cutTo(cleanText(text, 'line').trim(), limit)
}

/** A caption, notes for the presenter or what a story shows, as a file keeps it: its line breaks stay. */
function wording(text: string): string {
  return cutTo(cleanText(text, 'label').trim(), FACTORY_LIMITS.text)
}

function count(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`
}

function say(message: string, tone: 'info' | 'error' = 'info'): void {
  useUI.getState().toast(message, tone)
}

/* ------------------------------------------------------------- what is on the stage */

/**
 * The step in hand and its place in the story: the first step the stop on the stage tells, or the one a person
 * picked among those it tells (`onStage().step`). `last`: the place of the last step that stop tells, which is
 * where the story has got to once the stop has played (the same place, unless steps are told together).
 */
function stepOnStage(): { scenario: Scenario; step: ScenarioStep; at: number; last: number } | null {
  const { scenario, step, steps } = onStage()
  if (!step) return null
  const at = scenario.steps.findIndex((one) => one.id === step.id)
  if (at < 0) return null
  const end = steps[steps.length - 1]
  const last = scenario.steps.findIndex((one) => one.id === end.id)
  return { scenario, step, at, last: Math.max(at, last) }
}

/** The shape of the graph a scenario names; undefined when the drawing has none such. */
function stationAt(ref: NodeRef): Station | undefined {
  for (const station of factoryGraph().stations.values()) {
    if (station.nodeId === ref.node && station.diagram === (ref.diagram ?? null)) return station
  }
  return undefined
}

/** The diagram has a shape, in the main diagram or in one inside a shape: Record has something to be clicked on. */
function hasShape(): boolean {
  return factoryGraph().stations.size > 0
}

const working = new WeakMap<FactoryGraph, boolean>()

/** A shape of the diagram takes part in a run: work can start there. (A zone, a note and a title do not.) */
function takesPart(): boolean {
  const graph = factoryGraph()
  let known = working.get(graph)
  if (known === undefined) {
    known = false
    for (const station of graph.stations.values()) {
      if (station.role !== 'none') {
        known = true
        break
      }
    }
    working.set(graph, known)
  }
  return known
}

/**
 * There is something to run or to tell: the diagram has a place where work starts, the scenario says where and a
 * shape can take it, or the scenario is a tour, whose captions are told whatever the drawing holds.
 */
function somethingToRun(): boolean {
  const scenario = openScenario()
  return factoryGraph().entries.length > 0 || isTour(scenario) || (scenario.starts.length > 0 && takesPart())
}

/** The scenario has a run with something to step through. (A run of a diagram where nothing starts has no beats.) */
function hasRun(): boolean {
  const { run, beats } = useRun.getState()
  return run !== null && beats > 0
}

/** The steps of the scenario in hand that cannot happen, in the story's order. */
function impossible(scenario: Scenario): ID[] {
  const rejected = new Set<ID>()
  for (const { at } of useRun.getState().advice) {
    if ('scenario' in at && at.scenario === scenario.id && at.step !== undefined) rejected.add(at.step)
  }
  return rejected.size === 0 ? [] : scenario.steps.filter((step) => rejected.has(step.id)).map((step) => step.id)
}

let ways: { scenarios: readonly Scenario[]; scenario: Scenario; found: Array<{ scenario: Scenario; at: number }> } | null = null

/** The other ways the scenario in hand goes, worked out once for as long as the scenarios hold still. */
function otherWaysNow(): Array<{ scenario: Scenario; at: number }> {
  const { doc } = useDoc.getState()
  const scenarios = factoryOf(doc).scenarios
  const scenario = openScenario()
  if (!ways || ways.scenarios !== scenarios || ways.scenario !== scenario) {
    ways = { scenarios, scenario, found: otherWays(doc, scenario) }
  }
  return ways.found
}

/** The beat that shows a step of the scenario in hand; -1 when none does. */
function beatOf(stepId: ID): number {
  const scenario = openScenario()
  const beats = runBeats()
  for (let i = 0; i < beats.length; i++) {
    if (stepsOf(scenario, beats[i]).some((step) => step.id === stepId)) return i
  }
  return -1
}

/** A shape of the diagram on the stage, as a scenario names it. */
function shapeOnStage(node: ID): NodeRef {
  const diagram = useDoc.getState().doc.openDiagramId
  return diagram ? { node, diagram } : { node }
}

/**
 * The shape the lead is at once the stop on the stage has played, as the engine says where told work stands
 * (`toldAt`, 4.2): after the last step that stop tells; before the first step, where the lead starts. A story
 * that stays outside a shape with a diagram inside is at that shape, though the work runs the inside by itself
 * (T7). Undefined when the lead is nowhere: a tour, a start at a shape that is gone.
 */
function workIsAt(): NodeRef | undefined {
  const here = stepOnStage()
  const graph = factoryGraph()
  const [first] = engine.toldAt(graph, openScenario(), here ? here.last + 1 : 0)
  const station = first === undefined ? undefined : graph.stations.get(first)
  if (!station) return undefined
  return station.diagram ? { node: station.nodeId, diagram: station.diagram } : { node: station.nodeId }
}

/* ----------------------------------------------------------------- the playhead */

/**
 * A run that is up to date: the one on the stage while it still holds (the runtime marks it old the moment an
 * edit changes what it depends on), else one worked out now, when there is anything to run.
 */
function runNow(): void {
  const { status } = useRun.getState()
  if (status !== 'ready' && status !== 'working' && somethingToRun()) useRun.getState().rerun()
}

/** Puts the playhead on the beat that shows a step of the scenario in hand; null is the start. */
function goTo(stepId: ID | null): void {
  const playback = useRun.getState()
  if (stepId === null) {
    // Back to the start, without working a run out where there is none to work out.
    playback.restart()
    return
  }
  // A told story is its own follow: its beats are its steps only while no other piece of work is followed.
  if (playback.followCase !== null && openScenario().steps.length > 0) playback.follow(null)
  const index = beatOf(stepId)
  if (index < 0) return
  useRun.getState().seekBeat(index)
  // A step told together with the one before it is not the first its stop tells: it is then the one in hand.
  const { steps } = onStage()
  const picked = steps.length > 1 && steps[0].id !== stepId && steps.some((step) => step.id === stepId) ? stepId : null
  if (useStory.getState().picked !== picked) useStory.setState({ picked })
}

/** After an edit: the run again, and the playhead where the person now is. */
function landOn(stepId: ID | null): void {
  runNow()
  goTo(stepId)
}

/**
 * After a change that moves no step (a name, a caption, when it starts): where a run is on the stage and the
 * change made it old, it is worked out again at once, and the playhead stays. Words alone leave a run as it is.
 */
function settle(): void {
  if (useRun.getState().run) runNow()
}

/**
 * After a step's caption was emptied or written again: the step is told with the one before it, or is a stop of
 * its own again (4.6), so the stops are other stops, though no run is old for it: words make no run old (5.3).
 * The store reads the stops and their count anew by itself when the words change, whoever changed them, so no
 * run is asked for here. The playhead goes to the stop that tells that step, with the step in hand; null leaves
 * the playhead to the store.
 */
function landOnRetold(stepId: ID | null): void {
  settle()
  if (stepId !== null) goTo(stepId)
}

/** A step is told in the stop of the step before it: it moves something and has no caption (4.6). */
function isFolded(step: ScenarioStep | undefined): boolean {
  return step !== undefined && step.hops.length > 0 && step.say.trim() === ''
}

/** The Story tab, in front and on the screen. */
function showTab(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.sidePanel !== 'view') ui.setSidePanel('view')
}

/* ------------------------------------------------------------ the shared commands */

/**
 * Why a shared command cannot run now, in its own words; undefined when it can. A command the registry does not
 * have is not held against it here: `runCommand` is then the one to say that nothing ran.
 */
function sharedReason(id: string): string | undefined {
  const command = getCommand(id)
  if (!command || isEnabled(command)) return undefined
  return commandUnavailable(id) ?? `“${command.title}” cannot be done now`
}

/** Runs a command every view shares. When it cannot run now, says why in its own words. True when it ran. */
function runShared(id: string): boolean {
  if (runCommand(id)) return true
  const why = sharedReason(id)
  if (why !== undefined) say(`${why}.`)
  return false
}

/* ------------------------------------------------------------------------ an edit */

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a === b || (a.length === b.length && a.every((item, i) => item === b[i]))
}

function isOwn(id: ID): boolean {
  return factoryOf(useDoc.getState().doc).scenarios.some((scenario) => scenario.id === id)
}

function roomForScenario(): boolean {
  if (factoryOf(useDoc.getState().doc).scenarios.length < FACTORY_LIMITS.scenarios) return true
  say(`A diagram holds ${FACTORY_LIMITS.scenarios} scenarios at most. Delete one first.`)
  return false
}

/** Where the playhead is: the beat it is in, and the piece of work that is followed. */
interface Place {
  beat: number
  followCase: number | null
  cameraHeld: boolean
}

const AT_START: Readonly<Place> = Object.freeze({ beat: -1, followCase: null, cameraHeld: false })

function placeNow(): Place {
  const { beat, followCase, cameraHeld } = useRun.getState()
  return { beat, followCase, cameraHeld }
}

/**
 * Puts the playhead back where it was, after these actions changed the scenario in hand. The runtime starts a
 * scenario it has not had on the stage at its beginning, with nothing followed, which is right for a scenario
 * the person chose and wrong for one they were in the middle of: the copy of a built-in scenario that its first
 * edit makes, and the scenario an undo or a redo takes them back to. The run is worked out at once, so the beat
 * is a beat of the scenario now in hand; a beat it does not have is its last.
 */
function putBack(place: Place): void {
  if ((place.beat < 0 && place.followCase === null) || !somethingToRun()) return
  runNow()
  const playback = useRun.getState()
  if (place.followCase !== null && playback.followCase === null && playback.run?.items.some((item) => item.case === place.followCase)) {
    playback.follow(place.followCase, { camera: place.cameraHeld })
  }
  if (place.beat >= 0) useRun.getState().seekBeat(place.beat)
}

/** A scenario these actions put in hand in place of another one. */
interface Made {
  /** The scenario that was in hand before it, and where the playhead was in that one. */
  from: ID
  was: Place
  /** Where the playhead last was in the new one, while it was in hand. */
  now: Place
  /**
   * Not null: an undo took it away while it was in hand, and the person has stayed where that put them. A redo
   * brings them back to this place in it.
   */
  back: Place | null
}

/**
 * The scenarios these actions put in hand in place of another one: the copy of a built-in scenario that its
 * first edit makes, a new story, another way; and, while Story is open, the scenarios the shared commands made
 * and took in hand (`arrived`, below). By the new one's id. An undo that takes the new one out of the
 * document while it is in hand puts the person back on the scenario they came from, at the step they were on;
 * a redo of that undo puts them on the new one again, where they were in it. Nothing else moves the scenario in
 * hand: one of these that the person left, or deleted, stays out of hand when it comes back (story-cut.md, owner
 * judge 7.2).
 *
 * The shell does the same for every scenario that leaves the document while it is in hand and comes back
 * (src/ui/factory/shell.ts), and is told of a change before or after this file, as the modules happen to load:
 * where it has put the scenario back in hand already, only the playhead is left to put back.
 */
const cameFrom = new Map<ID, Made>()

/** True while these actions change the scenario in hand for an undo or a redo: not the person's choice. */
let moving = false

/** Story is the open view. */
function storyOpen(): boolean {
  const { appMode, factoryView } = useUI.getState()
  return appMode === 'factory' && factoryView === 'story'
}

/**
 * The scenarios that came into the document a moment ago, while Story was open, with the scenario that was in
 * hand then and where the playhead was in it. For one turn only: a command that makes a scenario takes it in
 * hand in the same turn.
 */
let arrived: { ids: readonly ID[]; from: ID; was: Place } | null = null

/*
 * The shared commands make scenarios too, and take what they made in hand without these actions hearing of it:
 * Shift+7 with the keyboard on the stage (`scenario.fromHere`), "New" and "Duplicate" in the scenario picker
 * (2.4). 9.3 gives the key and the tab's button for one thing, so the two end alike: while Story is open, a
 * scenario that comes into the document and is taken in hand in that same turn is noted in `cameFrom` as one of
 * these actions' own is. The command that made it puts the person back where they came from on an undo; what
 * the note adds is the redo, which brings them back to where they were in the new one. A scenario that came by
 * another hand (the agent's `set_scenario`, another tab) and is taken in hand later is the person's choice, and
 * is not noted.
 */
useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  arrived = null
  if (state.doc.id !== prev.doc.id || !storyOpen()) return
  const now = factoryOf(state.doc).scenarios
  const had = factoryOf(prev.doc).scenarios
  if (now === had) return
  const inHand = useUI.getState().scenarioId
  // One that is in hand already came back by a redo, and whoever follows it has taken it in hand again.
  const ids = now.filter((scenario) => scenario.id !== inHand && !cameFrom.has(scenario.id) && !had.some((one) => one.id === scenario.id)).map((scenario) => scenario.id)
  if (ids.length === 0) return
  // The scenario that was in hand before this change, read as `openScenario` reads it.
  const all = scenariosOf(prev.doc)
  const from = (inHand === null ? undefined : all.find((scenario) => scenario.id === inHand)) ?? all[0]
  if (!from) return
  const noted = { ids, from: from.id, was: placeNow() }
  arrived = noted
  queueMicrotask(() => {
    if (arrived === noted) arrived = null
  })
})

useUI.subscribe((state, prev) => {
  if (arrived === null || state.scenarioId === prev.scenarioId) return
  const { ids, from, was } = arrived
  arrived = null
  const made = state.scenarioId
  if (moving || made === null || made === from || !ids.includes(made) || cameFrom.has(made)) return
  cameFrom.set(made, { from, was, now: { ...AT_START }, back: null })
})

/** An undo took a scenario these actions made out of the document while it was in hand: back to the one it came from. */
function goBack(entry: Made): void {
  if (!scenariosOf(useDoc.getState().doc).some((scenario) => scenario.id === entry.from)) return
  // Where the person was in it: the runtime has gone to the start of another by now, the last reading has not.
  const back = { ...entry.now }
  moving = true
  try {
    pickScenario(entry.from)
    putBack(entry.was)
  } finally {
    moving = false
  }
  entry.back = back
}

/**
 * One edit of the scenario in hand, as one undo step: a built-in scenario is copied into the document first and
 * the copy is then the one in hand, with the playhead where it was. `change` is given the scenario and returns
 * it changed, or as it is for nothing to do. True when the document changed.
 */
function edit(change: (scenario: Scenario) => Scenario): boolean {
  const before = openScenario()
  const was = placeNow()
  const after = change(before)
  const patch: Partial<Omit<Scenario, 'id'>> = {}
  if (after.name !== before.name) patch.name = after.name
  if (after.about !== before.about) patch.about = after.about
  if (!sameList(after.starts, before.starts)) patch.starts = after.starts
  if (!sameList(after.steps, before.steps)) patch.steps = after.steps
  if (after.clock.day !== before.clock.day || after.clock.hour !== before.clock.hour) {
    patch.clock = { ...before.clock, day: after.clock.day, hour: after.clock.hour }
  }
  if (Object.keys(patch).length === 0) return false
  if (after.steps.length > FACTORY_LIMITS.steps) {
    say(`A story holds ${FACTORY_LIMITS.steps} steps at most.`)
    return false
  }
  const own = isOwn(before.id)
  if (!own && !roomForScenario()) return false
  const store = useDoc.getState()
  const outer = store.inGesture()
  let copied = false
  if (!outer) store.begin()
  try {
    const id = editableScenario(before.id)
    if (id !== before.id) {
      copied = true
      cameFrom.set(id, { from: before.id, was, now: { ...AT_START }, back: null })
    }
    useDoc.getState().updateScenario(id, patch)
  } finally {
    if (!outer) useDoc.getState().commit()
  }
  // The copy is another scenario to the runtime once it says something else (when it starts, where), and it
  // would begin at its start. An edit of the steps lands on a step by itself.
  if (copied && patch.steps === undefined) putBack(was)
  return true
}

useDoc.subscribe((state, prev) => {
  if (cameFrom.size === 0 || state.doc === prev.doc) return
  if (state.doc.id !== prev.doc.id) {
    cameFrom.clear()
    return
  }
  const now = factoryOf(state.doc).scenarios
  const was = factoryOf(prev.doc).scenarios
  if (now === was) return
  for (const [made, entry] of cameFrom) {
    const is = now.some((scenario) => scenario.id === made)
    const had = was.some((scenario) => scenario.id === made)
    if (had === is) continue
    const inHand = useUI.getState().scenarioId
    if (!is) {
      // Taken out of the document. By an undo while it was in hand: back to where the person came from. While
      // the person was elsewhere (they left it, or deleted it from the picker), nothing moves.
      if (inHand === made) goBack(entry)
      continue
    }
    // Back in the document. By the redo of that undo, with the person still where it put them: on it again,
    // where they were in it. However else it comes back (the undo of a delete, a redo after the person went
    // elsewhere), it stays out of hand.
    const to = entry.back
    entry.back = null
    if (to === null || (inHand !== entry.from && inHand !== made)) continue
    moving = true
    try {
      // The shell may have taken it in hand again already: then only the playhead is to put back.
      if (inHand !== made) pickScenario(made)
      putBack(to)
    } finally {
      moving = false
    }
  }
})

useUI.subscribe((state, prev) => {
  if (cameFrom.size === 0 || moving || state.scenarioId === prev.scenarioId) return
  const gone = prev.scenarioId === null ? undefined : cameFrom.get(prev.scenarioId)
  if (gone && prev.scenarioId !== null && !isOwn(prev.scenarioId)) {
    // The stores put "the first" in hand when the scenario in hand is gone (store/sync.ts). For one of these that
    // an undo took back, the scenario to go back to is the one the person came from.
    if (state.scenarioId === null) {
      goBack(gone)
      return
    }
    // The shared command that made it (`scenario.new`, `scenario.fromHere`) has put the person back on the
    // scenario it came from already, where they were in that one: what is left is to know where they were in the
    // one the undo took away, for a redo to bring them back to.
    if (state.scenarioId === gone.from) {
      for (const entry of cameFrom.values()) entry.back = null
      gone.back = { ...gone.now }
      return
    }
  }
  // One of these that an undo took away is in hand again: a redo has brought it back and the shell has put it
  // in hand. Nobody chose anything, and its place is put back when this file hears of the document.
  if (state.scenarioId !== null && cameFrom.get(state.scenarioId)?.back) return
  // The person took another scenario in hand: a redo no longer moves them.
  for (const entry of cameFrom.values()) entry.back = null
})

useRun.subscribe((state, prev) => {
  if (cameFrom.size === 0 || (state.beat === prev.beat && state.followCase === prev.followCase && state.cameraHeld === prev.cameraHeld)) return
  // Where the person is in a scenario these actions made, for a redo to come back to. Not once it is out of the
  // document: the runtime is then on its way to the start of another.
  const inHand = useUI.getState().scenarioId
  const entry = inHand === null ? undefined : cameFrom.get(inHand)
  if (entry && inHand !== null && isOwn(inHand)) entry.now = { beat: state.beat, followCase: state.followCase, cameraHeld: state.cameraHeld }
})

/* --------------------------------------------------------- what can be done, and why not */

/* Each reason is an instruction or a plain statement with no full stop, as the palette shows them on a greyed row. */
const NOTHING_TO_RUN = 'Draw a factory first: there is nothing to tell yet'
const NO_SHAPE = 'Draw a shape first: a story follows work from shape to shape'
const NO_STEP = "Go to a step first: press ' for the first one"
const NO_STORY = `${KEEP_PATH_TITLE} first`
const NO_RUN = `Press ' or ${PLAY_KEY} first: this scenario has not been worked out yet`
const GOES_NOWHERE = 'Connect the shapes first: the work goes nowhere yet'
const OTHER_WORK = "Follow the story's own work first: this is another piece of work"
const NO_OTHER_WAY = 'No other story starts with the same steps as this one'
const ALL_CAN_HAPPEN = 'Every step of this story can happen'
const NO_LEAD = 'A tour has no lead: nothing travels in it'
const ONE_SHAPE = 'Select one shape first'
const SHAPE_OR_CONNECTOR = 'Select a shape or a connector first'

const always = (): undefined => undefined
const nothingToRun = (): string | undefined => (somethingToRun() ? undefined : NOTHING_TO_RUN)
const noShape = (): string | undefined => (hasShape() ? undefined : NO_SHAPE)
/** A tour tells the drawing in captions: it has no lead, so no connector leads on and there is nothing to name (2.3). */
const noLead = (): string | undefined => (isTour(openScenario()) ? NO_LEAD : undefined)

/** A run is on the stage and has nothing to step through: the work enters and no connector takes it on. */
function goesNowhere(): boolean {
  const { run, beats } = useRun.getState()
  return run !== null && beats === 0 && somethingToRun()
}

/** No step is on the stage: the playhead is before the first, or the work goes nowhere and there is none to go to. */
const noStep = (): string | undefined => (onStage().beat ? undefined : goesNowhere() ? GOES_NOWHERE : NO_STEP)

/** The scenario has no run to step through: none worked out yet, or one in which the work goes nowhere. */
function noRun(): string | undefined {
  if (hasRun()) return undefined
  if (!somethingToRun()) return NOTHING_TO_RUN
  return useRun.getState().run === null ? NO_RUN : GOES_NOWHERE
}
const noOtherWay = (): string | undefined => (otherWaysNow().length > 0 ? undefined : NO_OTHER_WAY)
/** No step of the story is wrong. Where the scenario has no steps there is no story to say that of: it is kept first, as for every step command. */
function allCanHappen(): string | undefined {
  const scenario = openScenario()
  if (scenario.steps.length === 0) return NO_STORY
  return impossible(scenario).length > 0 ? undefined : ALL_CAN_HAPPEN
}

/**
 * No step of the document is on the stage: the scenario has no story of its own, the playhead is before step 1,
 * or the beat on the stage is of another piece of work than the one the story tells (it is followed).
 */
function noOwnStep(): string | undefined {
  const { steps, told, beat } = onStage()
  if (steps.length > 0) return undefined
  if (!told) return NO_STORY
  return beat !== null && useRun.getState().followCase !== null ? OTHER_WORK : NO_STEP
}

function noNeighbour(by: -1 | 1): string | undefined {
  const here = stepOnStage()
  if (!here) return noOwnStep() ?? NO_STEP
  if (by < 0) return here.at > 0 ? undefined : 'This is the first step'
  return here.at < here.scenario.steps.length - 1 ? undefined : 'This is the last step'
}

/**
 * The first way on, for "Add the next step along the main path" (9.7): the first of the ways that lead on from the shape the
 * lead is at, which is the main way while a hand-off leads on. The ways that leave another shape (a call passed
 * on by a shape the last step called, a call picked up from where it waits, a new piece of work out of a
 * source) are a person's to choose in the list: at the end of the line the first of them is a second piece of
 * work, and the key pressed again and again walks the main path and then stops.
 */
function firstWayOn(): WayOn | undefined {
  const [first] = waysOnNow().ways
  return first?.kind === 'next' ? first : undefined
}

/** "No connector leads on from Inbox", as the palette shows it on a greyed row; "from here" where the lead is nowhere. */
function noWayOn(): string | undefined {
  return firstWayOn() ? undefined : `No connector leads on from ${waysOnNow().from || 'here'}`
}

/**
 * Why the path the lead finds by itself cannot be kept as a story now: there is nothing to run, or the shared
 * command that keeps it (`scenario.fromHere`, 2.4) says why. That command speaks of the selection while there
 * is one, and `keepPath` clears it first: so it is asked only with nothing selected.
 */
function cannotKeep(): string | undefined {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nothingToRun() ?? (nodeIds.length + edgeIds.length === 0 ? sharedReason('scenario.fromHere') : undefined)
}

/** Why a press on "Add a step" would add nothing now: no connector leads on and there is no step to say something after. */
function cannotAdd(): string | undefined {
  const { press } = nextStepNow()
  return press.does === 'nothing' ? press.why : undefined
}

/** Why the step in hand cannot be told together with the step before it, or be given its sentence back. */
function cannotFold(): string | undefined {
  const here = stepOnStage()
  if (!here) return noOwnStep() ?? NO_STEP
  const { scenario, step, at } = here
  // A caption with nothing moving never folds (4.6), and there is no sentence to write back for it.
  if (step.hops.length === 0) return 'A caption with nothing moving is a stop of its own'
  // It has no caption: it is told together already, and its sentence can be written back.
  if (step.say.trim() === '') return undefined
  return at === scenario.steps.findIndex((one) => one.hops.length > 0) ? 'This is the first step that moves: no step before it can tell it' : undefined
}

/**
 * Why each command of the view cannot run now; undefined when it can. The eighteen of the specification's 9.7,
 * in its order, then the nine the view keeps, by what comes after `story.` in their ids.
 */
const REASONS: Record<string, () => string | undefined> = {
  // On a scenario with no steps the path is kept first: then whatever stops that stops this.
  caption: () => (openScenario().steps.length > 0 ? noOwnStep() : cannotKeep()),
  // While Record is on the selection is the recorder's, and a click may give a tour its first hop.
  addStep: () => noShape() ?? (useStory.getState().recording ? undefined : (noLead() ?? cannotAdd())),
  'wayOn.first': () => noShape() ?? noLead() ?? noWayOn(),
  'problem.next': allCanHappen,
  note: () => (openScenario().steps.length > 0 ? undefined : NO_STORY),
  shows: noOwnStep,
  fold: cannotFold,
  deleteStep: noOwnStep,
  stepEarlier: () => noNeighbour(-1),
  stepLater: () => noNeighbour(1),
  removeImpossible: allCanHappen,
  // Where there is nothing to tell the tab has no "One piece of work" for the cursor to go to (9.4, "A new diagram"),
  // and no shape for a lead to start at.
  nameWork: () => nothingToRun() ?? noLead(),
  new: always,
  steps: noRun,
  end: noRun,
  dim: always,
  nameTag: always,
  copy: nothingToRun,

  record: noShape,
  otherWay: noOtherWay,
  route: noStep,
  // What `branch` copies: the story up to its step on the stage, or the path so far of a scenario with no story.
  branch: () => (onStage().told ? noOwnStep() : noStep()),
  retell: () => {
    const here = stepOnStage()
    if (!here) return noOwnStep() ?? NO_STEP
    return here.last < here.scenario.steps.length - 1 ? undefined : 'This is the last step: nothing comes after it'
  },
  camera: always,
  export: nothingToRun,
  look: () => noOwnStep() ?? (selectedShape() === undefined ? ONE_SHAPE : undefined),
  lights: () => noOwnStep() ?? (selectedLights().length === 0 ? SHAPE_OR_CONNECTOR : undefined),

  // `otherWay(-1)` asks under this name; no command has it.
  previousWay: noOtherWay,
}

/**
 * Why a command of the view cannot run now, as the palette shows it on a greyed row (no full stop); undefined
 * when it can run. `story.<command>`, or the name without the prefix.
 */
export function whyNot(command: string): string | undefined {
  const name = command.startsWith('story.') ? command.slice('story.'.length) : command
  return Object.hasOwn(REASONS, name) ? REASONS[name]() : 'Story has no such command'
}

/** Whether a command of the view can run now: `story.<command>`, or the name without the prefix. */
export function can(command: string): boolean {
  return whyNot(command) === undefined
}

/** True, and the reason said, when a command cannot run now. */
function refused(command: string): boolean {
  const why = whyNot(command)
  if (why === undefined) return false
  say(`${why}.`)
  return true
}

/* ------------------------------------------------------------------------- telling */

/** Lights everything told so far; again: only the step. */
export function toggleRoute(): void {
  const { route } = useStory.getState()
  if (!route && refused('route')) return
  useStory.setState({ route: !route })
}

/**
 * Zoom in on each step, the directed camera: on gives it the camera from the angle the camera has now,
 * and takes the core's hold off it, so that one driver moves the camera (6.7); off gives the camera back to the
 * person (8 gives it to the core's follow again).
 */
export function followStory(on?: boolean): void {
  const state = useStory.getState()
  const next = on ?? state.angle === null
  state.set({ closeIn: next })
  if (next) useRun.getState().holdCamera(false)
  useStory.setState({ angle: next ? cameraAngle() : null })
}

/** Goes to a step: the index of its beat, from 0, as the cards and the rows count them; -1 is the start. At rest: what plays pauses. */
export function goToStep(index: number): void {
  if (!Number.isFinite(index) || !somethingToRun()) return
  const playback = useRun.getState()
  playback.pause()
  playback.seekBeat(index)
}

/**
 * Goes to the stop that tells a step of the scenario in hand and takes that step in hand: a step told together
 * with the one before it is then the one the tab edits and "this step" acts on (`useStory.picked`). At rest.
 */
export function pickStep(stepId: ID): void {
  if (!openScenario().steps.some((step) => step.id === stepId) || !somethingToRun()) return
  useRun.getState().pause()
  runNow()
  goTo(stepId)
}

/** Shows the Story tab and puts the keyboard in its list of steps. */
export function goToSteps(): void {
  if (refused('steps')) return
  showTab()
  useStory.setState({ focus: 'steps' })
}

/** Goes to the next step after the one in hand that cannot happen, going round, and shows "Problems" in the Story tab. */
export function nextProblem(): void {
  if (refused('problem.next')) return
  const scenario = openScenario()
  const rejected = new Set(impossible(scenario))
  const here = stepOnStage()?.at ?? -1
  const steps = scenario.steps
  for (let k = 1; k <= steps.length; k++) {
    const step = steps[(here + k) % steps.length]
    if (!rejected.has(step.id)) continue
    useRun.getState().pause()
    runNow()
    goTo(step.id)
    showTab()
    // The tab unfolds "Problems" and brings it into view, as a field takes the cursor.
    useStory.setState({ focus: 'problems' })
    return
  }
}

/* ---------------------------------------------------------------------- other ways */

/** Takes another scenario in hand at the place this one is at, measured in hops. */
export function goToWay(scenarioId: ID): void {
  const from = openScenario()
  const to = scenariosOf(useDoc.getState().doc).find((scenario) => scenario.id === scenarioId)
  if (!to || to.id === from.id) return
  const here = stepOnStage()
  const place = here ? samePlace(from, here.last, to) : -1
  pickScenario(to.id)
  const step = Number.isInteger(place) && place >= 0 ? openScenario().steps[Math.min(place, to.steps.length - 1)] : undefined
  landOn(step ? step.id : null)
}

/** Goes over to the next (or the previous) of the ways this story goes, at the same place: going round, this story among them. */
export function otherWay(by: 1 | -1 = 1): void {
  if (refused(by < 0 ? 'previousWay' : 'otherWay')) return
  const scenario = openScenario()
  const family = new Set<ID>([scenario.id, ...otherWaysNow().map((way) => way.scenario.id)])
  const ring = scenariosOf(useDoc.getState().doc).filter((one) => family.has(one.id))
  const at = ring.findIndex((one) => one.id === scenario.id)
  const next = ring[(at + (by < 0 ? -1 : 1) + ring.length) % ring.length]
  if (next && next.id !== scenario.id) goToWay(next.id)
}

/* ----------------------------------------------------------------------- recording */

let recorder: { addSelection(): void } | null = null

/** The recording piece says how a step is added from the selection; null when it stands down. */
export function setRecorder(next: { addSelection(): void } | null): void {
  recorder = next
}

/** Turns Record on: what plays pauses and the stage goes to the last step (the start, with no steps yet). Again, or `false`: off. */
export function record(on?: boolean): void {
  const state = useStory.getState()
  const next = on ?? !state.recording
  if (!next) {
    if (state.recording || state.asking) useStory.setState({ recording: false, asking: null })
    return
  }
  if (refused('record')) return
  const playback = useRun.getState()
  playback.pause()
  const { steps } = openScenario()
  if (steps.length === 0) {
    playback.restart()
  } else {
    runNow()
    goTo(steps[steps.length - 1].id)
  }
  useStory.setState({ recording: true, asking: null })
}

/* ---------------------------------------------------------------------- ways on */

/**
 * What is known beyond the drawing about the step a way on would add, for its sentence (9.6): that it is the
 * first step that moves; and, with a run of the story so far on the stage, what the lead is once the last stop
 * has played and whether it has been at the shape the way leads to. That is said only of a hop the lead itself
 * makes, out of the shape it is at: a way on of another piece of told work (a second ticket, sent by a row of new
 * work, 4.2) is no hop of the lead's. The rest the pure half reads from the drawing.
 */
function knownOf(scenario: Scenario, way: WayOn): Partial<StepContext> {
  const known: Partial<StepContext> = {}
  if (!scenario.steps.some((step) => step.hops.length > 0)) known.first = true
  const { run, status, followCase } = useRun.getState()
  // A run of a scenario with no steps is the path the lead finds by itself, not the story so far (it has none);
  // and the beats of a followed piece of work are not the story's.
  if (!run || status !== 'ready' || run.scenario.id !== scenario.id || scenario.steps.length === 0 || followCase !== null) return known
  const graph = factoryGraph()
  const link = linkOfHop(graph, way.hop)
  const [leadAt] = engine.toldAt(graph, scenario)
  if (!link || leadAt === undefined || (way.hop.back === true ? link.to : link.from) !== leadAt) return known
  const beats = runBeats()
  const lead = itemOf(run, leadOf(run, runReader()))
  if (!lead || beats.length === 0) return known
  known.before = kindAt(lead, beats[beats.length - 1].end)
  const to = stationAt(way.to)
  known.been = to !== undefined && run.spans.some((span) => span.case === lead.case && span.kind !== 'move' && span.at === to.id)
  return known
}

/**
 * Adds the step along a way on after the last step of the story, with its sentence as its caption (9.4): one
 * undo step, and a built-in scenario is copied into the document first. Then the stage shows it arrive: the
 * run again, the playhead on the step before, and one step forward.
 */
export function takeWay(way: WayOn): void {
  if (refused('addStep')) return
  const before = openScenario()
  const step = stepAlong(useDoc.getState().doc, factoryGraph(), way, knownOf(before, way))
  const last: ScenarioStep | undefined = before.steps[before.steps.length - 1]
  useRun.getState().pause()
  if (!edit((scenario) => insertSteps(scenario, scenario.steps.length - 1, [step]))) return
  landOn(last ? last.id : null)
  if (hasRun()) useRun.getState().stepForward()
}

/** Adds the step along the first way on: pressed again and again it walks the main path. */
export function takeFirstWay(): void {
  if (refused('wayOn.first')) return
  const first = firstWayOn()
  if (first) takeWay(first)
}

/** A step that is only a caption after the last step, where the work then is, with the cursor in its caption. */
function addWordsAtTheEnd(): void {
  const graph = factoryGraph()
  const [first] = engine.toldAt(graph, openScenario())
  const station = first === undefined ? undefined : graph.stations.get(first)
  const note = noteStep(station && (station.diagram ? { node: station.nodeId, diagram: station.diagram } : { node: station.nodeId }))
  if (!edit((scenario) => insertSteps(scenario, scenario.steps.length - 1, [note]))) return
  useRun.getState().pause()
  landOn(note.id)
  useStory.setState({ focus: 'caption' })
}

/**
 * Adds a step after the last step (Shift+6), as `nextStep` says a press does now: along the way that leads to
 * the one selected thing, else along the only way that counts; where several count, the rows under the button
 * take the keyboard and the status bar says the question; at the end of the line, a step that is only a caption.
 * The Story tab comes to the front.
 * While Record is on, the selection is the recorder's, as a click is. It never turns Record on.
 */
export function addStep(): void {
  if (refused('addStep')) return
  const next = nextStepNow()
  const { press } = next
  if (press.does === 'record') {
    const { nodeIds, edgeIds } = useUI.getState().selection
    if (nodeIds.length + edgeIds.length === 1 && recorder) {
      recorder.addSelection()
      return
    }
  }
  showTab()
  if (press.does === 'way') takeWay(press.way)
  else if (press.does === 'words') addWordsAtTheEnd()
  else {
    useRun.getState().pause()
    // The press added nothing and asks what the rows ask (./question.ts); asked anew, the ring is on their first row.
    useStory.setState({ focus: 'waysOn', asked: press.does === 'choose' ? next : null, ringed: null })
  }
}

/* ------------------------------------------------------------------- making stories */

/** A name no scenario of the document has, for a copy: the name, then "… 2", "… 3". */
function freeName(base: string): string {
  const taken = new Set(scenariosOf(useDoc.getState().doc).map((scenario) => scenario.name.trim().toLowerCase()))
  if (!taken.has(base.toLowerCase())) return base
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`
    if (!taken.has(name.toLowerCase())) return name
  }
}

/**
 * A new story: the shared `scenario.new` makes the scenario and takes it in hand (2.4: Story makes no scenario
 * of its own), then the Story tab comes to the front with the name ready for typing. An undo takes the person
 * back to the scenario and the step they came from. Record stays as it is. On a diagram with nothing drawn the
 * name is typed in the strip: the tab has no field for it there.
 */
export function newStory(): void {
  if (!roomForScenario()) return
  const from = openScenario().id
  const was = placeNow()
  if (!runShared('scenario.new')) return
  const id = openScenario().id
  if (id === from || !isOwn(id)) return
  cameFrom.set(id, { from, was, now: { ...AT_START }, back: null })
  runNow()
  // With nothing drawn the tab says "Nothing to tell yet" and has no field for the name (9.4, "A new diagram"):
  // the name stays ready to type over in the strip, where the shared command left it, and no wish is left that
  // no field on the screen can take.
  if (!hasShape()) return
  // The shared command leaves the name ready to type over in the strip. In Story it is typed in the tab (9.7):
  // one field for one name, or the two take the cursor from each other and neither keeps it.
  stopRenamingScenario()
  showTab()
  useStory.setState({ focus: 'name' })
}

/**
 * The steps of a path with which a story can be told. The engine is the judge of that: `checkScenario` tells
 * the story and names every step it had to pass over. A path it tells whole is returned as it is. Otherwise the
 * steps are taken one at a time, in order, and a step is left out when the story so far cannot be told with it
 * (itself, or a step before it, would be passed over): the step that strands others goes, not the steps it
 * strands. What `stepsFromRun` writes and what the engine tells are two readings of one run; another way is
 * begun only from steps on which the two agree.
 */
function tellable(steps: ScenarioStep[]): ScenarioStep[] {
  const graph = factoryGraph()
  const scenario = openScenario()
  const passesOver = (list: ScenarioStep[]): boolean =>
    engine.checkScenario(graph, { ...scenario, steps: list }).some((problem) => 'scenario' in problem.at && problem.at.step !== undefined)
  if (!passesOver(steps)) return steps
  const kept: ScenarioStep[] = []
  for (const step of steps) {
    kept.push(step)
    if (passesOver(kept)) kept.pop()
  }
  return kept
}

/**
 * The path on the stage as steps, each with the sentence Story writes (the product's one way from a path to
 * steps, `stepsFromRun`, 9.6): of the piece of work whose hops the stage counts, the one that is followed, else
 * the lead. Kept from outside the shapes, and only what the story can tell. Empty when there is no run to read.
 */
function pathAsSteps(): ScenarioStep[] {
  runNow()
  const { run, followCase } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return []
  return tellable(stepsFromRun(useDoc.getState().doc, factoryGraph(), run, reader, followCase ?? undefined))
}

/**
 * How far a path kept as steps has got at a beat of the path as the work walks it: the step that makes the hop
 * the beat shows (the nth step along a connector for the nth beat along it). A beat the steps do not tell (what
 * happens in the diagram inside a shape, a call made again) is where the beat before it had got to. -1 for the
 * start and for no steps.
 */
function keptStepAt(beats: readonly Beat[], index: number, steps: readonly ScenarioStep[]): number {
  for (let at = Math.min(index, beats.length - 1); at >= 0; at--) {
    const edge = beats[at].edges[0]
    if (edge === undefined) continue
    let nth = 0
    for (let i = 0; i <= at; i++) if (beats[i].edges[0] === edge) nth++
    for (let i = 0; i < steps.length; i++) {
      if (steps[i].hops[0]?.edge === edge && --nth === 0) return i
    }
  }
  return -1
}

/**
 * Keeps the path the lead finds by itself as a story: the shared `scenario.fromHere` (2.4, 9.6), which writes
 * the steps, copies a built-in scenario first and says what it made. With shapes selected that command makes a
 * scenario from them instead, so the selection is cleared first: this is "Keep this path as a story".
 */
export function keepPath(): void {
  const from = openScenario().id
  const was = placeNow()
  useUI.getState().clearSelection()
  if (!runShared('scenario.fromHere')) return
  // A built-in scenario was copied, or the path became a scenario of its own: an undo takes the person back
  // to the scenario and the step they came from.
  const id = openScenario().id
  if (id !== from && isOwn(id)) cameFrom.set(id, { from, was, now: placeNow(), back: null })
}

/** A copy of the scenario up to the step on the stage, "<name>: another way", in hand, Record on. */
export function branch(): void {
  if (refused('branch') || !roomForScenario()) return
  const source = openScenario()
  const was = placeNow()
  const here = stepOnStage()
  let so: readonly ScenarioStep[]
  if (here) {
    // Up to the stop on the stage, whole: steps told together stay together.
    so = cutAfter(source, here.last).steps
  } else if (source.steps.length > 0) {
    // No step of the story is on the stage, so there is no "so far" to copy: `whyNot` has said why.
    return
  } else {
    // A path the work finds by itself: what it has done so far, as steps.
    const { beats, index } = onStage()
    const path = pathAsSteps()
    so = path.slice(0, keptStepAt(beats, index, path) + 1)
  }
  const steps = so.map((step) => ({ ...step, hops: step.hops.map((hop) => ({ ...hop })), id: newId('st') }))
  const { id: _id, ...rest } = source
  const suffix = ': another way'
  const name = freeName(`${cutTo(source.name.trim(), LIMITS.name - suffix.length - 4)}${suffix}`)
  const own = factoryOf(useDoc.getState().doc).scenarios
  const place = own.findIndex((scenario) => scenario.id === source.id)
  const id = useDoc.getState().addScenario({ ...rest, name, steps }, place >= 0 ? place + 1 : undefined)
  cameFrom.set(id, { from: source.id, was, now: { ...AT_START }, back: null })
  pickScenario(id)
  const last = steps[steps.length - 1]
  landOn(last ? last.id : null)
  record(true)
}

/**
 * Keeps the steps up to that one, removes those after it, and turns Record on there. `index`: the place of the
 * last step that is kept, from 0; -1 keeps none. A place the story does not have does nothing.
 */
export function recordFrom(index: number): void {
  const { steps } = openScenario()
  if (!Number.isInteger(index) || index < -1 || index >= steps.length) return
  const kept = steps[index]
  endDraftOf(steps.slice(index + 1).map((step) => step.id))
  edit((scenario) => cutAfter(scenario, index))
  landOn(kept ? kept.id : null)
  record(true)
}

/** Removes the steps after the stop on the stage; Record on. */
export function retell(): void {
  if (refused('retell')) return
  const here = stepOnStage()
  if (here) recordFrom(here.last)
}

/* ------------------------------------------------------------------ changing steps */

/** Changes one step of a scenario; the same scenario when the step is not in it or `change` returns it as it is. */
function withStep(scenario: Scenario, stepId: ID, change: (step: ScenarioStep) => ScenarioStep): Scenario {
  const at = scenario.steps.findIndex((step) => step.id === stepId)
  if (at < 0) return scenario
  const changed = change(scenario.steps[at])
  if (changed === scenario.steps[at]) return scenario
  const steps = [...scenario.steps]
  steps[at] = changed
  return { ...scenario, steps }
}

/** Adds a caption with nothing moving after the step on the stage, pointing at the selected shape, with the cursor in its caption. */
export function addNote(): void {
  if (refused('note')) return
  const { nodeIds, edgeIds } = useUI.getState().selection
  const here = stepOnStage()
  const at = nodeIds.length === 1 && edgeIds.length === 0 ? shapeOnStage(nodeIds[0]) : workIsAt()
  const note = noteStep(at)
  // After the step a person picked; else after everything the stop tells, so that what is told together stays so.
  const after = here ? (useStory.getState().picked === here.step.id ? here.at : here.last) : -1
  if (!edit((scenario) => insertSteps(scenario, after, [note]))) return
  useRun.getState().pause()
  landOn(note.id)
  showTab()
  useStory.setState({ focus: 'caption' })
}

/**
 * The number the stop on the stage wears, on its row of the list and in "Step n of m": the beats counted from 1,
 * as `rowsOf` numbers them (src/factory/story/facts.ts). Not the step's place among the stored steps, which is
 * higher after every step that is told with the one before it.
 */
const numberOnStage = (): number => onStage().index + 1

/** Removes the step in hand, alone, and says which row went; the stage goes to the step that takes its place. */
export function deleteStep(): void {
  if (refused('deleteStep')) return
  const here = stepOnStage()
  if (!here) return
  const number = numberOnStage()
  endDraftOf([here.step.id])
  if (!edit((scenario) => removeSteps(scenario, [here.step.id]))) return
  const left = openScenario().steps
  const next = left[Math.min(here.at, left.length - 1)]
  landOn(next ? next.id : null)
  say(`Deleted step ${number}. ${shortcutLabel('edit.undo') ?? 'Undo'} brings it back.`)
}

/** Moves the step in hand one place earlier (-1) or later (1); the stage stays with it. */
export function moveStep(by: -1 | 1): void {
  if (refused(by < 0 ? 'stepEarlier' : 'stepLater')) return
  const here = stepOnStage()
  if (!here) return
  if (edit((scenario) => stepMoved(scenario, here.step.id, by < 0 ? -1 : 1))) landOn(here.step.id)
}

/**
 * The shapes that come onto the stage with the step in hand (`ScenarioStep.shows`, 6.6): 200 at most, each
 * once; null or none takes the field away. One undo step. The run is not worked out again: what a step shows
 * moves no work.
 */
export function setShows(shapes: readonly NodeRef[] | null): void {
  if (refused('shows')) return
  const here = stepOnStage()
  if (!here) return
  const seen = new Set<string>()
  const shows: NodeRef[] = []
  for (const shape of shapes ?? []) {
    const key = `${shape.diagram ?? ''}/${shape.node}`
    if (seen.has(key) || shows.length >= FACTORY_LIMITS.shows) continue
    seen.add(key)
    shows.push(shape.diagram === undefined ? { node: shape.node } : { node: shape.node, diagram: shape.diagram })
  }
  const same = (a: readonly NodeRef[], b: readonly NodeRef[]): boolean =>
    a.length === b.length && a.every((ref, i) => ref.node === b[i].node && (ref.diagram ?? null) === (b[i].diagram ?? null))
  const changed = edit((scenario) =>
    withStep(scenario, here.step.id, (step) => {
      if (shows.length === 0) {
        if (step.shows === undefined) return step
        const { shows: _shows, ...rest } = step
        return rest
      }
      return step.shows !== undefined && same(step.shows, shows) ? step : { ...step, shows }
    }),
  )
  if (changed) settle()
}

/* --------------------------------------------------------------- how a shape looks */

/**
 * The one shape that is selected in the diagram on the stage, with no connector beside it; undefined otherwise,
 * and where the selected id is no shape of that diagram.
 */
export function selectedShape(): ID | undefined {
  const { nodeIds, edgeIds } = useUI.getState().selection
  return nodeIds.length === 1 && edgeIds.length === 0 && shapeIn(useDoc.getState().doc.nodes, nodeIds[0]) ? nodeIds[0] : undefined
}

const sameShape = (a: NodeRef, b: NodeRef): boolean => a.node === b.node && (a.diagram ?? null) === (b.diagram ?? null)

/** The looks that a step holds, each as a file can hold it. */
function looksOf(step: ScenarioStep): StepLook[] {
  return Array.isArray(step.looks) ? step.looks.flatMap((held) => lookWritten(held) ?? []) : []
}

/**
 * What the shapes of one diagram wear by these steps at the stop on the stage, which is the one that tells the
 * step in hand: asked of `looksAt`, and reckoned nowhere else.
 */
function wornBy(steps: readonly ScenarioStep[], diagram: ID | null): ReturnType<typeof looksAt> {
  const { scenario, beats, index } = onStage()
  return looksAt({ ...scenario, steps: [...steps] }, beats, index, diagram)
}

/**
 * The shapes that look different at the step in hand: those of which the step itself holds a look, each once
 * in the order of its list (a look that puts a shape back as drawn counts), then the shapes of the diagram on
 * the stage that wear a look of an earlier step.
 */
export function looksAtStep(): { fromThis: NodeRef[]; fromEarlier: NodeRef[] } {
  const here = stepOnStage()
  if (!here) return { fromThis: [], fromEarlier: [] }
  const fromThis: NodeRef[] = []
  for (const { node, diagram } of looksOf(here.step)) {
    const ref = diagram === undefined ? { node } : { node, diagram }
    if (!fromThis.some((one) => sameShape(one, ref))) fromThis.push(ref)
  }
  const open = useDoc.getState().doc.openDiagramId ?? null
  const fromEarlier = [...wornBy(here.scenario.steps, open).keys()].map(shapeOnStage).filter((ref) => !fromThis.some((one) => sameShape(one, ref)))
  return { fromThis, fromEarlier }
}

/**
 * Whether a shape that looks different at the step in hand wears a look that stays there: one that an earlier
 * step gave it, or one that the step itself gives it, and not only looks for one step (`forThisStep`), which
 * go with their step.
 */
export function looksStayAtStep(): boolean {
  const here = stepOnStage()
  const { fromThis, fromEarlier } = looksAtStep()
  if (!here || fromThis.length + fromEarlier.length === 0) return false
  const staying = here.scenario.steps.map((one) => (Array.isArray(one.looks) ? { ...one, looks: looksOf(one).filter((look) => !look.forThisStep) } : one))
  const worn = new Map<ID | null, ReturnType<typeof looksAt>>()
  return [...fromThis, ...fromEarlier].some(({ node, diagram = null }) => {
    const inDiagram = worn.get(diagram) ?? wornBy(staying, diagram)
    worn.set(diagram, inDiagram)
    return inDiagram.has(node)
  })
}

/** What a shape of the diagram on the stage would wear at the step in hand if that step gave it no look. */
function wornWithout({ scenario, step }: { scenario: Scenario; step: ScenarioStep }, ref: NodeRef): ReturnType<ReturnType<typeof looksAt>['get']> {
  const others = looksOf(step).filter((look) => !sameShape(look, ref))
  return wornBy(
    scenario.steps.map((one) => (one.id === step.id ? { ...one, looks: others } : one)),
    ref.diagram ?? null,
  ).get(ref.node)
}

/**
 * The name, the state and the fill colour that a shape of the diagram on the stage wears at the step in hand,
 * over the shape of the drawing where it wears none, and whether it wears anything; `stateWithout` is the state
 * that it would wear without this step. Undefined where no step of a story is in hand, and for a shape that is
 * not there.
 */
export function lookAtStep(node: ID): { name: string; fill: string; state: string | undefined; stateWithout: string | undefined; worn: boolean } | undefined {
  const here = stepOnStage()
  const shape = shapeIn(useDoc.getState().doc.nodes, node)
  if (!here || !shape) return undefined
  const ref = shapeOnStage(node)
  const worn = wornBy(here.scenario.steps, ref.diagram ?? null).get(node)
  return {
    name: worn?.label ?? shape.label,
    fill: worn?.style?.fill ?? shape.style.fill,
    state: worn?.state ?? shape.state,
    stateWithout: wornWithout(here, ref)?.state ?? shape.state,
    worn: worn !== undefined,
  }
}

/**
 * Whether the look that the step in hand itself gives a shape of the diagram on the stage holds at this step
 * alone (`forThisStep`); of several looks of the shape in the step the last one says. Undefined where the
 * step gives the shape no look that says a name, a state or a colour, and where no step is in hand.
 */
export function lookForThisStep(node: ID): boolean | undefined {
  const here = stepOnStage()
  if (!here || !shapeIn(useDoc.getState().doc.nodes, node)) return undefined
  const ref = shapeOnStage(node)
  const last = looksOf(here.step).findLast((look) => sameShape(look, ref))
  return last === undefined || last.asDrawn ? undefined : last.forThisStep === true
}

/** How many looks the steps of the document's own scenarios hold. */
function looksInAll(): number {
  return scenariosOf(useDoc.getState().doc).reduce((sum, scenario) => sum + scenario.steps.reduce((held, step) => held + (Array.isArray(step.looks) ? step.looks.length : 0), 0), 0)
}

/** What a person changes of how a shape looks from the step in hand on; `once`: whether the look holds at that step alone. */
export type LookChange = { name: string } | { state: string } | { fill: string } | { once: boolean } | { asDrawn: true }

/**
 * How one shape of the diagram on the stage looks from the step in hand on (`ScenarioStep.looks`): a name, a
 * state, a fill colour, or as the drawing has it again. The step then holds one look of that shape at the most, where
 * the first one stood or at the end of its list; every other look, and every other step, stays as it is. One
 * undo step; the drawing is not written.
 *
 * A name is kept as a file keeps the name of a shape, and a state as a drawing keeps one (`stateTyped`: a
 * longer one is not written). A name, a state or a colour that the shape would wear without this step, an
 * empty name, and a state typed as nothing or as the word "None", are not said: a look left saying nothing
 * goes. A state that this step gives the shape stays as it is beside a name or a colour that changes, and
 * alone. A look that holds at this step alone (`once`, written `forThisStep`) stays so through every other
 * change, until `once` says otherwise; where the step gives the shape no look there is nothing to hold. As
 * drawn takes the looks of this step off the shape, its state too, and says `asDrawn` where an earlier step
 * still dresses it.
 */
export function setLook(node: ID, change: LookChange): void {
  if (refused('look')) return
  const here = stepOnStage()
  const shape = shapeIn(useDoc.getState().doc.nodes, node)
  if (!here || !shape) return
  const ref = shapeOnStage(node)
  const { step } = here
  const held = looksOf(step)
  const others = held.filter((look) => !sameShape(look, ref))
  const mine = wornBy([step], ref.diagram ?? null).get(node)
  const without = wornWithout(here, ref)

  let look: StepLook | undefined
  if ('asDrawn' in change) {
    look = without ? { ...ref, asDrawn: true } : undefined
  } else {
    const name = 'name' in change ? cutTo(cleanText(change.name, 'label').trim(), LIMITS.label) : mine?.label
    const fill = 'fill' in change ? change.fill.trim().toLowerCase() : mine?.style?.fill
    if (fill !== undefined && !isHexColor(fill)) return
    const typed = 'state' in change ? stateTyped(change.state) : undefined
    if ('state' in change && typed === undefined) return
    const before = without?.state ?? shape.state
    const state = typed === undefined ? mine?.state : typed.state !== undefined && before !== undefined && sameName(typed.state, before) ? undefined : typed.state
    const label = name === undefined || emptyName(name) || name === (without?.label ?? shape.label) ? undefined : name
    const style = fill === undefined || fill === (without?.style?.fill ?? shape.style.fill).toLowerCase() ? undefined : { fill }
    const once = 'once' in change ? change.once : lookForThisStep(node) === true
    look = lookWritten({ ...ref, ...(label === undefined ? {} : { label }), ...(state === undefined ? {} : { state }), ...(style === undefined ? {} : { style }), ...(once ? { forThisStep: true } : {}) })
  }

  const first = held.findIndex((one) => sameShape(one, ref))
  const looks = look === undefined ? others : first < 0 ? [...others, look] : held.flatMap((one, at) => (at === first ? [look] : sameShape(one, ref) ? [] : [one]))
  if (JSON.stringify(looks) === JSON.stringify(held)) return
  if (looks.length > held.length) {
    const past = looks.length > FACTORY_LIMITS.looks ? `A step holds ${FACTORY_LIMITS.looks} looks of shapes at most.` : looksInAll() >= FACTORY_LIMITS.looksInAll ? `A drawing holds ${FACTORY_LIMITS.looksInAll.toLocaleString('en-US')} looks of shapes at most.` : undefined
    if (past !== undefined) return say(past)
  }
  const changed = edit((told) =>
    withStep(told, step.id, (one) => {
      if (looks.length > 0) return { ...one, looks }
      const { looks: _looks, ...rest } = one
      return rest
    }),
  )
  if (changed) settle()
}

/**
 * Shows the Story tab and puts the cursor in the name that the selected shape wears from the step in hand on,
 * beside its state, its fill colour and "As drawn".
 */
export function editLook(): void {
  if (refused('look')) return
  useRun.getState().pause()
  showTab()
  useStory.setState({ focus: 'look' })
}

/** Brings the shapes selected in the diagram on the stage onto the stage with the step in hand; with nothing selected, nothing. */
export function showSelection(): void {
  setShows(useUI.getState().selection.nodeIds.map(shapeOnStage))
}

/* ------------------------------------------------------- what else a step lights */

/** The lights that a step holds; none where it holds no list. */
const lightsHeld = (step: ScenarioStep): readonly StepLight[] => (Array.isArray(step.lights) ? step.lights : [])

/**
 * What is selected of the diagram on the stage, as a step names a light: the shapes and then the connectors
 * that this diagram holds, each once, in the order selected. An id that the diagram does not hold is passed over.
 */
function selectedLights(): StepLight[] {
  const { nodes, edges, openDiagramId } = useDoc.getState().doc
  const { nodeIds, edgeIds } = useUI.getState().selection
  const inDiagram = openDiagramId ? { diagram: openDiagramId } : {}
  const shapes = [...new Set(nodeIds)].filter((id) => shapeIn(nodes, id)).map((node): StepLight => ({ node, ...inDiagram }))
  const connectors = [...new Set(edgeIds)].filter((id) => connectorIn(edges, id)).map((edge): StepLight => ({ edge, ...inDiagram }))
  return [...shapes, ...connectors]
}

/** How many lights the steps of the document's own scenarios hold. */
function lightsInAll(): number {
  return scenariosOf(useDoc.getState().doc).reduce((sum, scenario) => sum + scenario.steps.reduce((held, step) => held + lightsHeld(step).length, 0), 0)
}

/**
 * Writes what the step in hand lights beside the work (`ScenarioStep.lights`): `change` is given the lights
 * that the step holds and returns those it is to hold; a list with no entry takes the field away. One undo
 * step, and none where nothing changes. The drawing is not written and the run is not worked out again: a
 * light moves no work. A list that would pass what a step or a drawing may hold is not written, and one
 * sentence says so: nothing is cut.
 */
function layLights(change: (held: readonly StepLight[]) => readonly StepLight[]): void {
  const here = stepOnStage()
  if (!here) return
  const held = lightsHeld(here.step)
  const lights = change(held)
  if (lights.length > held.length) {
    const past =
      lights.length > FACTORY_LIMITS.lights
        ? `A step lights ${FACTORY_LIMITS.lights} shapes and connectors at most.`
        : lightsInAll() - held.length + lights.length > FACTORY_LIMITS.lightsInAll
          ? `A drawing holds ${FACTORY_LIMITS.lightsInAll.toLocaleString('en-US')} lights at most.`
          : undefined
    if (past !== undefined) return say(past)
  }
  if (JSON.stringify(lights) === JSON.stringify(held)) return
  const changed = edit((scenario) =>
    withStep(scenario, here.step.id, (step) => {
      if (lights.length > 0) return { ...step, lights: [...lights] }
      const { lights: _lights, ...rest } = step
      return rest
    }),
  )
  if (changed) settle()
}

/**
 * Lights what is selected in the diagram on the stage at the step in hand, and at no other step: the selection
 * becomes the lights of that diagram, after the lights of other diagrams that the step holds, which stay as
 * they are. Shows the Story tab; a story that plays goes on. With nothing selected, nothing: no light is taken off.
 */
export function lightSelection(): void {
  if (refused('lights')) return
  showTab()
  const open = useDoc.getState().doc.openDiagramId ?? null
  layLights((held) => [...held.filter((light) => (light.diagram ?? null) !== open), ...selectedLights()])
}

/** Takes every light off the step in hand, of whichever diagram. One undo step. */
export function lightsOff(): void {
  layLights(() => [])
}

/**
 * Tells the step in hand together with the step before it: its caption is emptied, and the engine tells it in
 * the stop of the step before (4.6). Again, on a step that has no caption: the sentence Story writes for it is
 * written back, and it is a stop of its own. One undo step; the playhead lands on the stop that tells the step.
 */
export function fold(): void {
  if (refused('fold')) return
  const here = stepOnStage()
  if (!here) return
  const { step } = here
  let words = ''
  if (step.say.trim() === '') {
    runNow()
    const { run } = useRun.getState()
    const reader = runReader()
    if (run && reader) words = sentenceFor(useDoc.getState().doc, factoryGraph(), run, reader, openScenario(), step.id).trim()
    if (words === '') {
      say('There is no sentence to write for this step: its connector is not in the diagram any more.')
      return
    }
  }
  endDraftOf([step.id])
  useRun.getState().pause()
  if (edit((now) => withStep(now, step.id, (one) => ({ ...one, say: words })))) landOnRetold(step.id)
}

/** Removes every step that cannot happen; the stage stays with its step, or goes to the last one before it that is left. */
export function removeImpossible(): void {
  if (refused('removeImpossible')) return
  const before = openScenario()
  const rejected = impossible(before)
  const here = stepOnStage()
  endDraftOf(rejected)
  if (!edit((scenario) => removeSteps(scenario, rejected))) return
  const gone = new Set(rejected)
  let stay: ScenarioStep | undefined
  for (let i = here ? here.at : -1; i >= 0 && !stay; i--) {
    if (!gone.has(before.steps[i].id)) stay = before.steps[i]
  }
  landOn(stay ? stay.id : null)
  say(`Removed ${count(rejected.length, 'step')} that could not happen.`)
}

/* ----------------------------------------------------------------------- the words */

/**
 * Shows the Story tab and puts the cursor in the Caption field of the step in hand. On a scenario with no steps
 * the path the lead finds by itself is kept as a story first (9.7), and the cursor goes to the caption of the
 * step the stage is on, the first where it is on none.
 */
export function editCaption(): void {
  if (refused('caption')) return
  if (openScenario().steps.length === 0) {
    keepPath()
    const kept = openScenario().steps
    if (kept.length === 0) {
      // Not kept yet: the shared command has said why, or it waits for a run that is still being worked out.
      if (useRun.getState().status === 'working') captionOnceKept()
      return
    }
    if (!onStage().step) landOn(kept[0].id)
  }
  useRun.getState().pause()
  showTab()
  useStory.setState({ focus: 'caption' })
}

/**
 * The shared command keeps a path once its run is worked out, which can be a moment after it was asked. When
 * the scenario that was in hand then has steps, the caption of its step on the stage takes the cursor, as
 * `editCaption` would have had it at once. Waits for that run and no longer.
 */
function captionOnceKept(): void {
  const docId = useDoc.getState().doc.id
  const stop = useRun.subscribe((state) => {
    if (state.status === 'working') return
    stop()
    // The command hears of the run before or after this, as the stores happen to tell: so at the end of the turn.
    queueMicrotask(() => {
      const { appMode, factoryView } = useUI.getState()
      if (useDoc.getState().doc.id !== docId || appMode !== 'factory' || factoryView !== 'story') return
      const kept = openScenario().steps
      if (kept.length === 0) return
      if (!onStage().step) landOn(kept[0].id)
      editCaption()
    })
  })
}

/** Shows the Story tab and puts the cursor in "One piece of work". */
export function nameWork(): void {
  if (refused('nameWork')) return
  useRun.getState().pause()
  showTab()
  useStory.setState({ focus: 'work' })
}

/** Ends what is being typed for one of these steps, without a word: the person asked for the step to go. */
function endDraftOf(ids: readonly ID[]): void {
  const { draft } = useStory.getState()
  if (draft && ids.includes(draft.step)) useStory.setState({ draft: null })
}

/** The step with what was typed for it written in; the same step when that changes nothing. */
function withDraft(step: ScenarioStep, draft: NonNullable<StoryState['draft']>): ScenarioStep {
  const caption = draft.say === undefined ? step.say : wording(draft.say)
  const title = draft.title === undefined ? step.title : oneLine(draft.title) || undefined
  const notes = draft.notes === undefined ? step.notes : wording(draft.notes) || undefined
  if (caption === step.say && title === step.title && notes === step.notes) return step
  // A title or notes that were emptied: the field goes.
  const { title: _title, notes: _notes, ...rest } = step
  return { ...rest, say: caption, ...(title === undefined ? {} : { title }), ...(notes === undefined ? {} : { notes }) }
}

/**
 * Writes the caption, the title and the notes being typed (`useStory.draft`) to the document, once, as one undo
 * step, and ends the draft (5.6). Notes are for the presenter: 2,000 characters at most, as a file keeps them.
 *
 * The words go to the step they were typed for. That is a step of the scenario in hand, unless something else
 * put another scenario in hand while the field had the cursor: then they are written to that step where the
 * document holds it. Only a step that is in no scenario any more loses them, and the document's watch has said so.
 */
export function commitDraft(): void {
  const { draft } = useStory.getState()
  if (!draft) return
  useStory.setState({ draft: null })
  const before = openScenario().steps.find((step) => step.id === draft.step)
  if (before) {
    const inHand = onStage().step?.id ?? null
    if (!edit((scenario) => withStep(scenario, draft.step, (step) => withDraft(step, draft)))) return
    const after = openScenario().steps.find((step) => step.id === draft.step)
    // A caption that was emptied, or written where there was none, changes the stops: the person stays with their step.
    if (isFolded(before) !== isFolded(after)) landOnRetold(inHand)
    else settle()
    return
  }
  const elsewhere = factoryOf(useDoc.getState().doc).scenarios.find((scenario) => scenario.steps.some((step) => step.id === draft.step))
  if (!elsewhere) return
  const steps = withStep(elsewhere, draft.step, (step) => withDraft(step, draft)).steps
  if (steps !== elsewhere.steps) useDoc.getState().updateScenario(elsewhere.id, { steps })
}

/* Someone else's change (the agent's `set_scenario`, an undo, another tab) can take away the step a person is typing for (5.6). */
useDoc.subscribe((state, prev) => {
  const { draft } = useStory.getState()
  if (!draft || state.doc === prev.doc) return
  const now = factoryOf(state.doc).scenarios
  if (now === factoryOf(prev.doc).scenarios || now.some((scenario) => scenario.steps.some((step) => step.id === draft.step))) return
  useStory.setState({ draft: null })
  // Another document on the stage is not a change to this one: its fields are gone with it.
  if (state.doc.id === prev.doc.id) say('The step you were writing was removed by another change.')
})

/** The story's name and what it shows. A name that is empty is not taken. */
export function setStory(change: { name?: string; about?: string }): void {
  const changed = edit((scenario) => {
    const name = change.name === undefined ? scenario.name : oneLine(change.name) || scenario.name
    const about = change.about === undefined ? scenario.about : wording(change.about)
    return name === scenario.name && about === scenario.about ? scenario : { ...scenario, name, about }
  })
  if (changed) settle()
}

/**
 * What the lead is called: kept on its start (K7), so it can be named before the first step. A tour has no lead
 * to name, and where there is nothing to tell there is no shape for one to start at: both say so.
 */
export function setWorkName(name: string): void {
  if (refused('nameWork')) return
  if (edit((scenario) => withWorkName(scenario, oneLine(name, FACTORY_LIMITS.startLabel), factoryGraph()))) settle()
}

/** Where the work starts, and as what: `kind` absent is what the shape makes. A shape or a kind the diagram does not have is not taken. */
export function setStart(at: NodeRef, kind?: WorkKindId): void {
  const { doc } = useDoc.getState()
  let known = false
  for (const station of factoryGraph().stations.values()) {
    if (station.nodeId === at.node && station.diagram === (at.diagram ?? null)) {
      known = true
      break
    }
  }
  if (!known) return
  const as = kind !== undefined && kindsOf(doc).some((one) => one.id === kind) ? kind : undefined
  const changed = edit((scenario) => {
    const first: ScenarioStart | undefined = scenario.starts[0]
    if (first && first.at.node === at.node && (first.at.diagram ?? null) === (at.diagram ?? null) && first.kind === as) return scenario
    const { kind: _kind, ...rest } = first ?? { at, when: 0 }
    const where: NodeRef = at.diagram ? { node: at.node, diagram: at.diagram } : { node: at.node }
    const start: ScenarioStart = as === undefined ? { ...rest, at: where } : { ...rest, at: where, kind: as }
    return { ...scenario, starts: [start, ...scenario.starts.slice(1)] }
  })
  if (changed) runNow()
}

/** When it starts: the day of the week (0 = Monday … 6 = Sunday) and the hour of that day (0 to 24). */
export function setWhen(day: number, hour: number): void {
  if (!Number.isFinite(day) || !Number.isFinite(hour)) return
  const onDay = Math.min(6, Math.max(0, Math.round(day)))
  const atHour = Math.min(24, Math.max(0, hour))
  const changed = edit((scenario) =>
    scenario.clock.day === onDay && scenario.clock.hour === atHour ? scenario : { ...scenario, clock: { ...scenario.clock, day: onDay, hour: atHour } },
  )
  if (changed) settle()
}

/* ------------------------------------------------------------------ taking it away */

/** Opens the one export dialog (13): from Story it offers the story, as a video, as slides and as text. */
export function exportStory(): void {
  if (refused('export')) return
  runCommand('file.export')
}

/** The story as text (9.9): a numbered list in Markdown, written from the one list of frames, to the clipboard. */
export async function copyStory(): Promise<void> {
  if (refused('copy')) return
  runNow()
  const { run } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return
  const board = buildStoryboard(useDoc.getState().doc, factoryGraph(), run, reader, runBeats())
  const text = storyScript(board)
  if (text.trim() === '') {
    say('The story could not be written as text.', 'error')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    say(`The story is on the clipboard as text: ${count(board.frames.filter((frame) => frame.kind === 'step').length, 'step')}.`)
  } catch {
    say('The story could not be copied: this browser does not let a page write to the clipboard.', 'error')
  }
}
