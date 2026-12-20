import { editableScenario, engine, factoryGraph, openScenario, outcomeWords, pickScenario, RUN_SPEEDS, runBeats, runReader, stageLeast, stageMoment, stageScope, useRun } from '../../factory'
import type { RunPart } from '../../factory'
import { HANDED_REFUSALS } from '../../factory'
import { playable } from '../../factory/playable'
import type { Beat, CaseSummary } from '../../factory/engine'
import { LENSES } from '../../factory/lenses'
import { NO_LUCK, NO_LUCK_IN_A_TOUR } from '../../factory/lucks'
import { stepsFromRun, stepsFromSelection } from '../../factory/story'
import { waitingAt } from '../../factory/waits'
import type { Stop } from '../../factory/waits'
import { PLAY_KEY } from '../../factory/words/playKey'
import { factoryOf, hasLoad, isTour, scenariosOf } from '../../model/factory'
import { scenariosListed } from '../../model/scenarioNamed'
import type { FactoryRun, ID, Scenario, ScenarioChange, ScenarioStart, ScenarioStep, Selection, StationId } from '../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../model/validate'
import { saveRunToFile } from '../../persistence'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { clipFilmsWave, endClipOfWave, endPlayingAlone, playAlone } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { FACTORY_LENSES, FACTORY_VIEWS, isBuiltInView, useUI } from '../../store/uiStore'
import type { AnyView, FactoryLens, FactoryView } from '../../store/uiStore'
import { shownSideTab, sideViewTab } from '../../ui/agent/sideTabs'
import { sidePanelOnScreen, toggleSidePanel } from '../../ui/sidePanel/away'
import { legendTitle } from '../../ui/factory/legendContent'
import { playFirstOrInStory, playStartsNoRunHere, sayOfPicture, unlessFirstRunOfPicture } from '../../ui/factory/picture/actions'
import { PLAY_STARTS_NO_RUN } from '../../ui/factory/picture/words'
import { isImeKey } from '../../ui/kit/chord'
import { isBuiltInScenario, openScenarioPicker, renameScenarioInHand } from '../../ui/factory/shell'
import { NO_LOAD_TO_PLAY, PLAY_ALL_TITLE } from '../../factory/words/loadTitles'
import { VIDEO_ENDS_HERE, VIDEO_GOES_ON } from '../../factory/words/midClip'
import { LESS_MOTION_HOLDS_LOOPS } from '../../factory/words/nothingPlays'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { stopWords } from '../../factory/words/stops'
import { ALL_THE_WORK, ARRIVING_FOR_A_DAY, ARRIVING_FOR_A_WEEK, COMPARE_AS_DRAWN_TITLE, DOCK_TITLE, FOLLOW_TITLE, FROM_PATH_TITLE, FROM_SELECTION_TITLE, inSentence, KEEP_PATH_TITLE, newScenarioTitle, RUN_AGAIN_TITLE, shapesShow, WAITS_TITLE } from '../../ui/factory/shellWords'
import { factoryViewParts, onFactoryViewsChanged } from '../../ui/factory/slots'
import { allViews, onViewRowsChanged, viewCommandId, viewRow } from '../../ui/factory/viewList'
import { FACTORY_VIEW_INFO, viewHasTab, viewName } from '../../ui/factory/views'
import { whatIfActions } from '../../ui/factory/whatIfActions'
import { leanTakes, partAwayBecause, partShown } from '../../ui/modes/parts'
import { walksPhases } from '../../ui/phases/walk'
import { NAME_ROOM_ALONE, shortName } from '../../ui/phases/words'
import { currentDoc, keyHint, toast } from '../context'
import { FACTORY_ONLY, inFactory, onlyIn } from '../interface'
import { commandUnavailable, forgetCommandMeta, splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { pointedWork } from '../pointedWork'
import { presentCommands, startPresenting } from '../present'
import {
  canonicalChord,
  chordsFromEvent,
  commandsForChord,
  getCommand,
  inputHeld,
  isEnabled,
  isSingleKey,
  isTextInput,
  registerCommands,
  singleKeysEnabled,
  unregisterCommands,
} from '../registry'
import { onStorySelectionTaken, selectionIsTheStorys } from '../storySelection'
import { SHOW_INTERFACE } from './reasons'

/**
 * The AI factory interface (docs/design/ai-factory-core.md, 7.1): the two interfaces and AI factory's views, what
 * the shapes show, the playback of a scenario, and the scenarios themselves.
 *
 * All of them run only in AI factory, except the ones that go there (`factory.interface.*` and
 * `factory.view.*` work from Basic too) and presenting, which runs in both interfaces: `factory.present` and
 * the commands that are heard first while it lasts (../present.ts). The playback has the keys Basic's data flow has (P, Shift+P, E, the
 * full stop, the comma): the data flow commands run only in Basic (./flow.ts), these only in AI factory, so one
 * key never has two commands that can both run.
 *
 * A view's own commands (`build.*`, `story.*`, `simulate.*`, `observe.*`, `bottleneck.*`) come in through
 * `registerViewCommands`, from the view's own folder.
 *
 * ONE GRAMMAR FOR THE KEYS (docs/design/ai-factory-spec.md, 2.6): eight chords mean the same in every view.
 * Two of them are shared commands, here: Shift+5 presents (`factory.present`) and Shift+7 makes a scenario from
 * what is here (`scenario.fromHere`). The other six are the views' (`VIEW_CHORDS`).
 *
 * BASIC KEEPS ITS KEYBOARD. A chord that is bound is swallowed even while its command is disabled, and a key
 * that types a bound character is read by that character: the 3 and 4 keys of a French keyboard type " and ',
 * which are "Next scenario" and "Next step" here. So the commands that run only in AI factory have their keys
 * only in AI factory (`boundHere`): AT REST no key of Basic does anything it did not do before there was an AI
 * factory, on any keyboard, but for Shift+5, which presents there too. The commands that go to AI factory keep
 * theirs everywhere, and so do the clicker's keys of presenting, which can run only while someone presents.
 */

/**
 * The views' names, from the one table of names (`FACTORY_VIEW_INFO` in ../../ui/factory/views.ts: the word on
 * each tab). A view that is renamed there is renamed in every title, hint and reason here: its id stays.
 */
const VIEW_NAMES = Object.fromEntries(FACTORY_VIEWS.map((view) => [view, FACTORY_VIEW_INFO[view].name])) as Record<FactoryView, string>

const VIEW_HINTS: Record<FactoryView, string> = {
  build: 'Draw the factory and say what each part does in a run',
  story: 'Tell one scenario step by step; the drawing stays the same',
  simulate: 'Send work through and see where it waits and what it costs',
  observe: 'Read a run as a record, every piece of work on a timeline',
  bottleneck: 'Find the bottleneck and try the playbook on it',
  movie: 'Make a movie of a story: set how the camera moves, and play it',
  phases: 'See the drawing itself change phase by phase, and every phase side by side',
}

/**
 * The chord that opens each view. Read from this table and not counted from a view's place in the list: Shift+5
 * presents, so the fifth view is on the fifth digit with Alt+Shift, which goes by the key's place on every keyboard.
 * Movie has no chord: Alt+Shift with the sixth digit is how a French keyboard types "Alt+6", its one way to saved
 * view 6 (Alt with that key alone is Alt+hyphen there: ../digitRow.test.ts). Phases
 * has none either (no new chord before every chord is tried on each keyboard).
 */
const VIEW_KEYS: Partial<Record<FactoryView, string>> = { build: 'Shift+1', story: 'Shift+2', simulate: 'Shift+3', observe: 'Shift+4', bottleneck: 'Alt+Shift+5' }

/** The words a view is also found by in the palette, beside its name. */
const VIEW_WORDS: Partial<Record<FactoryView, string>> = {
  bottleneck: 'toc theory of constraints constraint throughput blocked blocking improve optimize',
  movie: 'film camera path video tab clip animation cinematic',
  phases: 'stages milestones',
}

/**
 * What a view is asked for by, beside the name on its tab: typed out whole in the palette it stands for the view
 * as its name does, so the view's command leads the list and Enter opens it. The view began as "a special TOC
 * view", so "toc" heads the view's search words (ai-factory-toc.md, T3.1): a keyword alone ranks under every
 * command whose title merely has t, o and c as the initials of its words ("this … of … colour"). A word to
 * search by, printed nowhere: on screen the view is "Bottleneck".
 */
const VIEW_ALSO_NAMED: Partial<Record<FactoryView, readonly string[]>> = {
  bottleneck: ['TOC'],
}

/**
 * Whether each view was on the strip when its commands were last made (`viewHasTab` in ../../ui/factory/views.ts:
 * a view that waits for its card is offered from the moment it has one). Read when a view registers or takes back
 * its parts, to make the commands of a view whose answer changed again.
 */
const wasOnStrip = new Map<AnyView, boolean>()

/** The open view's name: one of the five by the table above, a view that was added by its row. */
const nameOfView = (view: AnyView): string => (isBuiltInView(view) ? VIEW_NAMES[view] : viewName(view))

/**
 * A lens as a command's title and its second line say it after "Shapes show:" (the specification's 2.7):
 * "memory and context". The names, what each is about and which need a run are the one list of
 * src/factory/lenses (`LENSES`); a lens that list does not know yet is said by its id.
 */
function lensWords(lens: FactoryLens): string {
  const name = LENSES.find((one) => one.id === lens)?.name ?? lens
  return name.charAt(0).toLowerCase() + name.slice(1)
}

/** What the palette says after a lens's title: what it is about, as a hint is written (no full stop at its end). */
function lensHint(lens: FactoryLens): string | undefined {
  return LENSES.find((one) => one.id === lens)?.about.replace(/\.$/, '')
}

/** True for a lens that has nothing to show until a run is on the stage (waiting, how busy, cost, time, outcomes). */
function lensNeedsRun(lens: FactoryLens): boolean {
  return LENSES.find((one) => one.id === lens)?.needsRun ?? false
}

/* ---------------------------------------------------------------- interface */

function goToView(view: AnyView): void {
  const ui = useUI.getState()
  // The view first: coming from Basic, the interface then opens on the view that was asked for, not on the one
  // that was open last for a moment.
  ui.setFactoryView(view)
  ui.setAppMode('factory')
}

function viewIsOpen(view: AnyView): boolean {
  const ui = useUI.getState()
  return ui.appMode === 'factory' && ui.factoryView === view
}

/**
 * True while the open view's own tab is what the side panel shows. Build has no tab of its own, nor has a view
 * that put no panel in its place: asked for there, "the view's panel" is Design (`shownSideTab`).
 */
function viewPanelIsOpen(): boolean {
  return useUI.getState().showUI && shownSideTab() === 'view'
}

function toggleViewPanel(): void {
  const ui = useUI.getState()
  if (viewPanelIsOpen()) {
    ui.setSidePanel('design')
    return
  }
  // Where the view has no tab of its own and Design is in front already, there is nothing to change: say so.
  const nothingToShow = ui.showUI && sideViewTab() === null && shownSideTab() === 'design'
  // The panel is part of the interface: asking for it brings the interface back.
  if (!ui.showUI) ui.setShowUI(true)
  ui.setSidePanel('view')
  // Design with neither of its parts open is no panel at all: asked for, the view's panel comes there too.
  if (!sidePanelOnScreen()) toggleSidePanel()
  if (nothingToShow) toast(`Design is the ${nameOfView(ui.factoryView)} view’s panel.`)
}

/** A view that has put nothing in the dock has no dock (src/ui/factory/slots.ts): there is nothing to show or hide. */
function viewHasDock(): boolean {
  return factoryViewParts(useUI.getState().factoryView).Dock !== undefined
}

function dockIsOpen(): boolean {
  const ui = useUI.getState()
  return viewHasDock() && ui.dock[ui.factoryView].open
}

function toggleDock(): void {
  const ui = useUI.getState()
  ui.setDock({ open: !ui.dock[ui.factoryView].open })
}

/* --------------------------------------------------------------- presenting */

/** Starts presenting, and again ends it: ending is one thing only, `useUI.presenting` turns false (../present.ts). */
function togglePresenting(): void {
  const ui = useUI.getState()
  if (ui.presenting) ui.setPresenting(false)
  else startPresenting()
}

/* --------------------------------------------------------------------- lens */

function lensInUse(): FactoryLens {
  const ui = useUI.getState()
  return ui.lens[ui.factoryView]
}

/** The next lens of the list, going round. One that needs a run is passed over while no run is on the stage (2.7). */
function lensAfter(lens: FactoryLens): FactoryLens {
  const run = useRun.getState().run !== null
  for (let step = 1; step <= FACTORY_LENSES.length; step++) {
    const next = FACTORY_LENSES[(FACTORY_LENSES.indexOf(lens) + step) % FACTORY_LENSES.length]
    if (run || !lensNeedsRun(next)) return next
  }
  return lens
}

const nextStep = unlessFirstRunOfPicture(() => useRun.getState().stepForward())
const previousStep = unlessFirstRunOfPicture(() => useRun.getState().stepBack())

/** How a person gets a run where a command waits for one: the key of Play, or on a picture where its stories play. */
function playTheScenarioFirst(): string {
  return playFirstOrInStory(`Play the scenario first${keyHint('run.toggle')}`)
}

/**
 * Why a lens cannot be chosen right now (2.7): it reads a run and none is on the stage. Undefined when it can.
 * The Factory menu and the legend grey their rows with the same sentence, which they read from the command.
 */
function lensWaitsFor(lens: FactoryLens): string | undefined {
  if (!lensNeedsRun(lens) || useRun.getState().run !== null) return undefined
  return `This is read from a run. ${playTheScenarioFirst()}`
}

/**
 * True while the legend, which names the lens in use, is on screen, or its plate in the scene is (2.7): with
 * the interface showing and no mode that has the legend off the screen, while presenting and while a picture or
 * a video is captured. A step through the lenses then says nothing more.
 */
function legendOnScreen(): boolean {
  const ui = useUI.getState()
  return partShown('legend') || ui.presenting || ui.exporting
}

/** The toast of the latest step through the lenses, while it may still be on screen. */
let said: number | null = null

/**
 * Says something that is said several times in a row (stepping through the lenses, or through the scenarios):
 * each message takes the place of the one before, so what is on screen is always the latest.
 */
function say(message: string): void {
  const ui = useUI.getState()
  if (said !== null) ui.dismissToast(said)
  ui.toast(message)
  said = useUI.getState().toasts.at(-1)?.id ?? null
}

/* ----------------------------------------------------------------- playback */

function speed(): number {
  return useRun.getState().speed
}

function changeSpeed(direction: 1 | -1): void {
  const run = useRun.getState()
  if (direction > 0) run.faster()
  else run.slower()
  // The playback bar shows the speed; without it, say what it is now.
  if (!partShown('playbackBar')) say(`Playing at ${speed()}×`)
}

/**
 * True while the person has selected nothing: nothing is selected at all, or only the shape that the stage
 * itself left selected when a story came back out of the diagram inside it (../storySelection.ts).
 */
function nothingSelected(): boolean {
  const { selection } = useUI.getState()
  return (selection.nodeIds.length === 0 && selection.edgeIds.length === 0) || selectionIsTheStorys()
}

/** The first piece of work of the run on the stage: the first thing that entered the factory. */
function firstWork(): number | null {
  return useRun.getState().run?.items.find((item) => !item.call && item.parent === null)?.case ?? null
}

/** The scenario's lead in the run on the stage (2.3): the piece of work the reader marks; null in a tour and with no run. */
function leadWork(): CaseSummary | null {
  return runReader()?.cases().find((one) => one.lead) ?? null
}

/**
 * The views in which a piece of work that is followed is in the view's hand: Observe reads its trace, and lets
 * go of it by its own means ("All work"). There key 8 moves only the camera (observe-core-requests.md, 7).
 */
const READS_FOLLOWED_WORK: readonly AnyView[] = ['observe']

/** The piece of work the open view has in hand, or null: in such a view, the one that is followed. */
function workInHand(): number | null {
  const ui = useUI.getState()
  return ui.appMode === 'factory' && READS_FOLLOWED_WORK.includes(ui.factoryView) ? useRun.getState().followCase : null
}

/**
 * The work that was sent by hand (E) into the run on the stage. The record's own copy of the scenario lists it
 * after the scenario's own starts, of which the lead's part keeps the first.
 */
function sentByHand(): ScenarioStart[] {
  const { part, run } = useRun.getState()
  if (!run) return []
  const listed = openScenario().starts.length
  return run.scenario.starts.slice(part === 'lead' ? Math.min(listed, 1) : listed)
}

/**
 * True where one piece of work is on the stage and there is nothing to choose (2.3, 6.7): the lead's part, which
 * Build and Story play and Simulate keeps for a scenario with no load. Not once more work was sent into it by
 * hand, and not in Observe, which reads a piece of work that is followed and keeps the key as it has it.
 */
function leadIsAlone(): boolean {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || READS_FOLLOWED_WORK.includes(ui.factoryView)) return false
  return useRun.getState().part === 'lead' && sentByHand().length === 0
}

/**
 * What key 8 does where it is pressed. `follow`: a piece of work is taken in hand with the camera, and again
 * let go. `holdWork`: the open view has one in hand, and the key only holds the camera on it. `holdLead`: the
 * lead is alone on the stage, and the key only holds the camera on its step.
 */
type FollowMeans = 'follow' | 'holdWork' | 'holdLead'

function followMeans(): FollowMeans {
  if (workInHand() !== null) return 'holdWork'
  return leadIsAlone() ? 'holdLead' : 'follow'
}

/**
 * Follows the piece of work the pointer is over; with the pointer over none, the lead (the first piece of work
 * of a record that marks none). Again, with nothing new to follow, stops following, and the camera is let go
 * with it.
 *
 * While the open view has a piece of work in hand, and where the lead is alone on the stage, the key holds the
 * camera (`useRun.holdCamera`), and again lets it go. What is followed stays as it is, whatever the pointer is
 * over.
 */
function toggleFollow(): void {
  const run = useRun.getState()
  if (followMeans() !== 'follow') {
    run.holdCamera()
    return
  }
  const pointed = pointedWork()
  if (pointed !== null && pointed !== run.followCase) run.follow(pointed)
  else if (run.followCase !== null) run.follow(null)
  else run.follow(leadWork()?.case ?? firstWork())
  sayFollowed(run.followCase)
}

/**
 * Says something of the run that the run bar would show, where the simple UI's Build has that bar off the
 * drawing: with the bar in sight, and in the classic UI, the bar says it.
 */
function sayWhereBarIsAway(message: string): void {
  if (leanTakes('playbackBar')) say(message)
}

/** What following did to the run, where `before` was followed: its steps are now those of one piece of work, or of all of it again. */
function sayFollowed(before: number | null): void {
  const { run, followCase, beats } = useRun.getState()
  if (!run || followCase === before) return
  const stop = stopWords(run.scenario)
  const steps = `${beats} ${beats === 1 ? stop.one : stop.many}`
  sayWhereBarIsAway(followCase === null ? `Stopped following: ${steps}.` : `Following one piece of work: ${steps}.`)
}

/**
 * Sends one piece of work now, and says so where Build's bar is away: the run is old from that moment, and
 * where it could not be sent the run's store has said why.
 */
function sendOne(): void {
  const told = useUI.getState().toasts.length
  useRun.getState().sendOne()
  if (useRun.getState().status === 'old' && useUI.getState().toasts.length === told) sayWhereBarIsAway('One piece of work was sent.')
}

/** Whether `run.follow` is on: a piece of work is followed, or, where the key only holds the camera, the camera is held. */
function following(): boolean {
  const run = useRun.getState()
  return followMeans() === 'follow' ? run.followCase !== null : run.cameraHeld
}

/**
 * What `run.follow` is called where the key only holds the camera: on the piece of work the open view has in
 * hand, or on the one piece of work the stage shows alone (until 25 November 2026 "… on the lead": the owner's
 * row 60 took that word out of what a person reads).
 */
const HOLD_TITLES = { holdWork: 'Hold the camera on this piece of work', holdLead: 'Hold the camera on the piece of work' } as const

/**
 * What a press of `run.follow` does right now, for a control that runs it (the playback bar's button): a view
 * that has a piece of work in hand, and a stage with the lead alone on it, change what the key means.
 */
export function followSays(): string {
  const { cameraHeld, followCase } = useRun.getState()
  const means = followMeans()
  if (means === 'follow') return followCase !== null ? 'Stop following' : 'Follow a piece of work'
  if (cameraHeld) return 'Let the camera go'
  return HOLD_TITLES[means]
}

/** What `run.follow` is called right now: the title of the core's table where the key follows a piece of work, and where it only holds the camera a title that says so. */
function followTitle(): string {
  const means = followMeans()
  return means === 'follow' ? FOLLOW_TITLE : HOLD_TITLES[means]
}

/** What the palette says after the title of `run.follow`: what the press does, or what a second press does. */
function followHint(): string {
  const means = followMeans()
  if (means === 'follow') return 'Again: stop following'
  if (useRun.getState().cameraHeld) return 'Again: let the camera go'
  return means === 'holdLead' ? 'The camera keeps the step it is at in view' : 'The camera keeps it in view'
}

/**
 * A command's title is a fixed text in the registry, and what key 8 and Shift+M do is not the same everywhere.
 * So such a command is registered again, in its place and with everything else as it was, whenever what its key
 * means changes: the palette, the cheat sheet and whatever else reads the registry then say what the press does.
 */
function retitle(id: string, title: string): void {
  const registered = getCommand(id)
  if (!registered || registered.title === title) return
  // The copy the keys are bound and unbound from (see the end of this file) says the same.
  sharedCommands = sharedCommands.map((def) => (def.id === id ? { ...def, title } : def))
  registerCommands([{ ...registered, title }])
}

function retitleFollow(): void {
  retitle('run.follow', followTitle())
}

/** What Shift+M says while there is nothing to set the run beside (5.3). */
const NOTHING_TO_COMPARE = 'This scenario changes nothing, so there is nothing to compare with'

/**
 * True when the run on the stage is the factory as drawn already: the scenario has no changes of its own, and
 * none was dropped in while watching (the record's own copy of the scenario lists those after the scenario's).
 */
function changesNothing(): boolean {
  if (openScenario().changes.length > 0) return false
  const { run, status } = useRun.getState()
  // A record that an edit or another what-if made old says nothing of the run that is being made in its place.
  return run === null || status === 'old' || run.scenario.changes.length === 0
}

/** Why Shift+M has nothing to do right now; undefined when it has. */
function compareWaitsFor(): string | undefined {
  const { comparing, whatIf } = useRun.getState()
  // A run that was handed in (a recorded run) is not worked out, so there is no other run of it: the runtime's own reason. What stands beside it can still be let go.
  if (useRun.getState().handed && comparing === null) return HANDED_REFUSALS.compare
  // Comparing, with whatever it is: the press stops it. A what-if on the stage: there is the run without it.
  if (comparing !== null || whatIf !== null) return undefined
  return changesNothing() ? NOTHING_TO_COMPARE : undefined
}

/**
 * Sets another run beside the run on the stage, and again stops comparing, in every view (5.3). With a what-if
 * on the stage the other run is the same scenario with no what-if: what the what-if changed is the question.
 * With none it is the factory as drawn, without the scenario's own changes.
 */
function toggleCompare(): void {
  const run = useRun.getState()
  if (run.comparing) run.compare(null)
  else setBeside()
}

/** Sets the other run beside: it asks for a run where none stands, so on a picture it makes none and says where its stories play. */
const setBeside = unlessFirstRunOfPicture(() => {
  const run = useRun.getState()
  run.compare(run.whatIf !== null ? 'noWhatIf' : 'asDrawn')
})

/** What `run.compare` is called with a what-if on the stage, where the key turns the comparison with "No what-if" off and on (5.3); else `COMPARE_AS_DRAWN_TITLE`. */
const COMPARE_NO_WHAT_IF = 'Compare with no what-if'

/**
 * What `run.compare` is called right now: what the run is set beside while one of the key's own two comparisons
 * is on, else what a press would set it beside. (Beside anything else, a kept run or another what-if, the press
 * only stops comparing, and the hint names what that is.)
 */
function compareTitle(): string {
  const { comparing, whatIf } = useRun.getState()
  const own = comparing !== null && (comparing.what === 'asDrawn' || comparing.what === 'noWhatIf') ? comparing.what : null
  return (own ?? (whatIf !== null ? 'noWhatIf' : 'asDrawn')) === 'noWhatIf' ? COMPARE_NO_WHAT_IF : COMPARE_AS_DRAWN_TITLE
}

/** What the palette says after the title of `run.compare`: what a second press does, and what the run is beside when the title does not say. */
function compareHint(): string {
  const { comparing } = useRun.getState()
  const other = comparing !== null && comparing.what !== 'asDrawn' && comparing.what !== 'noWhatIf'
  return other ? `Now beside “${clip(comparing.name, 60)}”. Again: stop comparing` : 'Again: stop comparing'
}

function retitleCompare(): void {
  retitle('run.compare', compareTitle())
}

/**
 * True when the run on the stage is of a single piece of work (4.3, the engine's one test): the lead's part, or
 * a scenario with no load into which nothing was sent by hand. Nothing in such a run is drawn by chance, so
 * another seed gives the same run.
 */
function luckPlaysNoPart(): boolean {
  // A run that was handed in (a recorded run) happened once, whatever part the runtime notes for the next
  // simulated run: the row is greyed with the runtime's own reason (`noLuckBecause`), never with a lead's.
  if (useRun.getState().handed) return true
  return engine.isSingle(openScenario(), { part: useRun.getState().part, extra: { starts: sentByHand() } })
}

/**
 * Why `run.again` has nothing to offer, in the sentences the count of the forty runs says too (`sayNoLuck` of
 * src/factory/lucks/say.ts): a tour says its own, unless work was sent into it by hand.
 */
function noLuckBecause(): string {
  if (useRun.getState().handed) return HANDED_REFUSALS.again
  return isTour(openScenario()) && sentByHand().length === 0 ? NO_LUCK_IN_A_TOUR : NO_LUCK
}

function keepRun(): void {
  const before = factoryOf(currentDoc()).kept
  useRun.getState().keep()
  const after = factoryOf(currentDoc()).kept
  const kept = after.at(-1)
  if (kept && after !== before) toast(`Kept as “${shortName(kept.name, NAME_ROOM_ALONE)}”, to compare with later.`, 'success')
}

/** Saves the run on the stage as a file of its own. The persistence module says how it went. */
async function saveRun(): Promise<void> {
  const { run } = useRun.getState()
  if (run) await saveRunToFile(run)
}

/** No run is on the stage, and how a person gets one. */
const noRunYet = (): string => `There is no run yet. ${playTheScenarioFirst()}`

/**
 * Why a run that was handed in (a recorded run) is not kept with the diagram, and why no work is sent into it:
 * the runtime's own reasons (`HANDED_REFUSALS`), before each row's own. Undefined with no run handed in.
 */
function handedSays(what: 'keep' | 'send'): string | undefined {
  return useRun.getState().handed ? HANDED_REFUSALS[what] : undefined
}

/** Why there is nothing to keep or to save right now; undefined when there is. */
function noWholeRun(): string | undefined {
  const { run, status } = useRun.getState()
  if (!run) return noRunYet()
  return status === 'working' ? 'The run is still being worked out' : undefined
}

/* ---------------------------------------------------------------- scenarios */

function scenarioIsBuiltIn(): boolean {
  return isBuiltInScenario(currentDoc(), openScenario().id)
}

/** Why the strip cannot be asked for something: it is hidden with the rest of the interface, or a mode has it off the screen. */
export function stripHidden(): string | undefined {
  return useUI.getState().showUI ? partAwayBecause('strip') : `${SHOW_INTERFACE}${keyHint('view.ui')}`
}

/** Takes the scenario after (1) or before (-1) the one in hand: the document's own, then the built-in ones, going round. */
function stepScenario(direction: 1 | -1): void {
  const all = scenariosListed(currentDoc(), openScenario().id)
  const at = all.findIndex((scenario) => scenario.id === openScenario().id)
  const next = all[(Math.max(at, 0) + direction + all.length) % all.length]
  pickScenario(next.id)
  // The strip names the scenario in hand; without it, say which one it is now.
  if (!partShown('strip')) say(`Scenario: ${next.name}`)
}

/** "Scenario 3": the first number that no scenario of the document has yet, counting from how many there are. */
function newScenarioName(): string {
  const own = factoryOf(currentDoc()).scenarios
  const taken = new Set(own.map((scenario) => scenario.name))
  let n = own.length + 1
  while (taken.has(`Scenario ${n}`)) n++
  return `Scenario ${n}`
}

function newScenario(): void {
  const from = openScenario().id
  const { beat, part } = useRun.getState()
  const id = useDoc.getState().addScenario({ name: newScenarioName() })
  tookInHand(id, from, beat, part)
  pickScenario(id)
  // Its name is ready to type over where it stands in the strip, when the strip is there.
  renameScenarioInHand()
}

function duplicateScenario(): void {
  const from = openScenario().id
  const { beat, part } = useRun.getState()
  const copy = useDoc.getState().duplicateScenario(from)
  if (copy === null) return
  tookInHand(copy, from, beat, part)
  pickScenario(copy)
}

/** How long a scenario with a load lasts (2.4): a working day of eight hours, a working week of five days. */
const WORKING_DAY = 8 * 3600
const WORKING_WEEK = 5 * 86_400

/**
 * A copy of the scenario in hand with a load (2.4): its sources send work (`load: 'stream'`) for that long. It
 * is the diagram's own, comes after the one it was copied from (after the last one when that is a built-in
 * scenario) and is taken in hand. One undo step. It is named after the one it was copied from and its length,
 * "Ticket to merge, a working week"; a scenario that is called by that length already keeps its name.
 */
function newScenarioWithLoad(lasts: number, words: string): void {
  const { id, ...source } = openScenario()
  const own = factoryOf(currentDoc()).scenarios
  const at = own.findIndex((scenario) => scenario.id === id)
  const taken = new Set(own.map((scenario) => scenario.name))
  const base = source.name.toLowerCase() === words ? source.name : `${source.name}, ${words}`
  let name = base
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`
  const { beat, part } = useRun.getState()
  const copy = useDoc.getState().addScenario({ ...source, name, load: 'stream', clock: { ...source.clock, lasts } }, at >= 0 ? at + 1 : undefined)
  tookInHand(copy, id, beat, part)
  pickScenario(copy)
}

function deleteScenario(): void {
  const scenario = openScenario()
  const own = factoryOf(currentDoc()).scenarios
  const at = own.findIndex((one) => one.id === scenario.id)
  if (at < 0) return
  // The one after it comes to hand, the one before it when it was the last; with none left, the first built-in one.
  const next = own[at + 1] ?? own[at - 1] ?? null
  // Deleted, not undone: its neighbour comes to hand, not the scenario it was once made from.
  cameFrom.delete(scenario.id)
  useDoc.getState().removeScenario(scenario.id)
  pickScenario(next ? next.id : null)
  toast(`Deleted the scenario “${shortName(scenario.name, NAME_ROOM_ALONE)}”. Undo${keyHint('edit.undo')} brings it back.`)
}

/* ------------------------------------------- a scenario from what is here (2.4) */

/*
 * Shift+7 in every view. With shapes or connectors selected: a scenario told along them. With nothing selected:
 * the path the followed piece of work took in the run on the stage (the lead when none is followed), as steps.
 * The steps and their sentences are Story's, the one way from a path to steps in the product (9.6:
 * `stepsFromSelection` and `stepsFromRun` of src/factory/story); this file decides which scenario gets them,
 * says what was made, and keeps each a single undo step.
 */

function count(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`
}

/** A name no scenario of the document or built-in has yet: the name, or the name with the first free number from 2. */
function freeScenarioName(name: string): string {
  const taken = new Set(scenariosOf(currentDoc()).map((scenario) => scenario.name))
  if (!taken.has(name)) return name
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`
}

/** Why the document cannot take one more scenario; undefined when it can. */
function noRoomForScenario(): string | undefined {
  if (factoryOf(currentDoc()).scenarios.length < FACTORY_LIMITS.scenarios) return undefined
  return `A diagram holds ${FACTORY_LIMITS.scenarios} scenarios at most. Delete one first`
}

/**
 * The scenarios a command of this file put in hand in place of another one (made from what is here, new, a
 * duplicate, a copy with a load), each with the one it came from, the part of it that was on the stage and the
 * beat the playhead was on there. Which scenario is in hand is this browser's and no part of an undo step: an
 * undo that takes the new scenario out of the document while it is in hand would leave the document's first one
 * in hand. So the person is put back on the scenario they came from, where they were in it.
 */
const cameFrom = new Map<ID, { from: ID; beat: number; part: RunPart }>()

/** Notes that a scenario a command made is in hand in place of the one that was, of which that part was on the stage. */
function tookInHand(made: ID, from: ID, beat: number, part: RunPart): void {
  if (made !== from) cameFrom.set(made, { from, beat, part })
}

/**
 * The scenario an undo took out of the person's hand, for as long as they stay on the one they were put back on:
 * a redo that brings it back gives it back. Whichever scenario the person takes in hand themselves ends that: the
 * scenario in hand changes only on the person's command, and a scenario they left stays out of hand.
 */
let takenAway: ID | null = null
/** True while this file puts the person back on the scenario they came from: that is no choice of theirs. */
let puttingBack = false

useUI.subscribe((state, prev) => {
  if (state.scenarioId !== prev.scenarioId && !puttingBack) takenAway = null
})

useDoc.subscribe((state, prev) => {
  if (cameFrom.size === 0 || state.doc === prev.doc) return
  if (state.doc.id !== prev.doc.id) {
    cameFrom.clear()
    return
  }
  const own = factoryOf(state.doc).scenarios
  const were = factoryOf(prev.doc).scenarios
  // An edit that leaves the list of scenarios as it was (a drag, a number) is none of this.
  if (own === were) return
  const inHand = useUI.getState().scenarioId
  const entry = inHand === null ? undefined : cameFrom.get(inHand)
  if (inHand === null || !entry || own.some((scenario) => scenario.id === inHand)) {
    // The scenario an undo took out of the person's hand is back in the document (a redo), and they are still on
    // the one they were put back on: it is in hand again, as when it was made.
    const back = takenAway === null ? undefined : own.find((scenario) => scenario.id === takenAway)
    if (back && !were.some((one) => one.id === back.id) && cameFrom.get(back.id)?.from === openScenario().id) pickScenario(back.id)
    return
  }
  // The scenario in hand left the document (an undo): back to the one it was made from, when that is still there.
  if (!scenariosOf(state.doc).some((scenario) => scenario.id === entry.from)) return
  puttingBack = true
  try {
    pickScenario(entry.from)
  } finally {
    puttingBack = false
  }
  takenAway = inHand
  if (!inFactory()) return
  // A view that reads whichever part was on the stage last (Observe) is on the part the new scenario had, which
  // may have had no load: back on the part that was read. The other views say what they play themselves.
  const keepsPart = factoryViewParts(useUI.getState().factoryView).part === 'keep'
  if (keepsPart && useRun.getState().part !== entry.part) useRun.getState().setPart(entry.part)
  const playback = useRun.getState()
  // Going to the step asks for a run where none stands: on a picture none is made, and the undo did what was asked.
  if (entry.beat >= 0 && playback.motion === 'beats' && !playStartsNoRunHere()) playback.seekBeat(entry.beat)
})

/** What Story makes of a selection: a scenario told along it, and how many of its steps cannot happen as drawn. */
interface Told {
  scenario: Scenario
  cannotHappen: number
}

/**
 * The answer for the selection as it is. A control that shows the command asks whether it can run at every
 * change of the document, the interface and the run (a drag, the pointer over a shape, a playhead that moves),
 * so the answer is kept for as long as what the walk depends on is the same: what a run depends on (the
 * graph's basis), the diagram on the stage and the selection. Its sentences may be older than the drawing's
 * names: the press asks anew (`fresh`).
 */
let toldAlong: { basis: string; open: ID | null; selection: Selection; told: Told | null } | null = null

/** A scenario told along what is selected in the diagram on the stage; null when Story makes none of it. */
function fromSelection(fresh = false): Told | null {
  const doc = currentDoc()
  const graph = factoryGraph()
  const open = doc.openDiagramId ?? null
  const { selection } = useUI.getState()
  if (fresh || !toldAlong || toldAlong.basis !== graph.basis || toldAlong.open !== open || toldAlong.selection !== selection) {
    let told: Told | null = null
    try {
      told = stepsFromSelection(doc, graph, { nodes: [...selection.nodeIds], edges: [...selection.edgeIds] })
    } catch {
      told = null
    }
    toldAlong = { basis: graph.basis, open, selection, told }
  }
  return toldAlong.told
}

/** True when a selected shape takes part in a run, or a selected connector carries work. */
function selectionTakesPart(): boolean {
  const graph = factoryGraph()
  const scope = stageScope()
  const here = (id: ID): string => (scope === '' ? id : `${scope}/${id}`)
  const { selection } = useUI.getState()
  const shape = selection.nodeIds.some((id) => {
    const station = graph.stations.get(here(id))
    return station !== undefined && station.role !== 'none'
  })
  if (shape) return true
  return selection.edgeIds.some((id) => {
    const role = graph.links.get(here(id))?.role
    return role === 'flow' || role === 'call'
  })
}

/** Why no scenario can be made from the selection; undefined when one can. */
function selectionWaitsFor(): string | undefined {
  if (fromSelection() !== null) return noRoomForScenario()
  return selectionTakesPart() ? 'No scenario can be told along this selection yet' : 'Nothing that is selected takes part in a run'
}

/** Adds the scenario told along the selection to the document and takes it in hand: one undo step. */
function scenarioFromSelection(): void {
  // Asked anew: the sentences are of the drawing as it is, and the steps have ids of their own.
  const told = fromSelection(true)
  toldAlong = null
  if (!told) return
  const { id: _id, ...scenario } = told.scenario
  const name = freeScenarioName(scenario.name)
  const from = openScenario().id
  const { beat, part } = useRun.getState()
  const id = useDoc.getState().addScenario({ ...scenario, name })
  tookInHand(id, from, beat, part)
  pickScenario(id)
  const steps = scenario.steps.length
  if (steps === 0) {
    toast(`Made the scenario “${shortName(name, NAME_ROOM_ALONE)}”. It has no steps: the work finds its own way.`, 'success')
    return
  }
  const cannot = told.cannotHappen
  const cannotHappen = cannot <= 0 ? '' : steps === 1 ? ' It cannot happen as drawn.' : ` ${cannot} of them cannot happen as drawn.`
  toast(`Made the scenario “${shortName(name, NAME_ROOM_ALONE)}”, told in ${count(steps, 'step')}.${cannotHappen}`, 'success')
}

/** The piece of work whose path is kept (2.4): the one that is followed, else the lead. Null when the run has neither. */
function workToTell(): CaseSummary | null {
  const cases = runReader()?.cases() ?? []
  const { followCase } = useRun.getState()
  const followed = followCase === null ? undefined : cases.find((one) => one.case === followCase)
  return followed ?? cases.find((one) => one.lead) ?? null
}

/**
 * The steps of one piece of work's path, kept while the record and the piece of work are the same: a record
 * that stands whole does not change, and a new one is made whenever what a run depends on changes. As for the
 * selection, the sentences may be older than the drawing's names, and the press asks anew (`fresh`).
 */
let pathTold: { run: FactoryRun; work: number; steps: ScenarioStep[] | null } | null = null

/** The path that piece of work took in the run on the stage, as Story's steps; null when Story gives none. */
function pathOf(work: CaseSummary, fresh = false): ScenarioStep[] | null {
  const { run } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return null
  if (fresh || !pathTold || pathTold.run !== run || pathTold.work !== work.case) {
    let steps: ScenarioStep[] | null = null
    try {
      steps = stepsFromRun(currentDoc(), factoryGraph(), run, reader, work.case)
    } catch {
      steps = null
    }
    pathTold = { run, work: work.case, steps: steps && steps.length > 0 ? steps : null }
  }
  return pathTold.steps
}

/** True when the piece of work, or a call it made, travelled a connector. */
function wentSomewhere(work: CaseSummary): boolean {
  return runReader()?.caseOf(work.case).spans.some((span) => span.kind === 'move') ?? false
}

/** True when the path goes into the scenario in hand: it is its lead's, and the scenario has no steps of its own (2.4). */
function keepsInScenario(work: CaseSummary): boolean {
  return work.lead && openScenario().steps.length === 0
}

const NOTHING_TRAVELS = 'Nothing travels in this scenario, so there is no path to keep'

/**
 * Why the path the run took cannot be kept right now; undefined when it can, and when that is not known yet:
 * with no run on the stage, or one that an edit made old, the press makes the run first (5.3).
 */
function pathWaitsFor(): string | undefined {
  if (isTour(openScenario())) return 'This scenario is a tour: nothing travels, so there is no path to keep'
  const { run, status, alone } = useRun.getState()
  // The path of a run that was handed in (a recorded run) is not written into the diagram: nothing of a trace is, but the names a person keeps.
  if (useRun.getState().handed) return 'A recorded run is not told in steps, so there is no path to keep'
  if (run === null || status === 'old') return undefined
  if (status === 'working') return 'The run is still being worked out'
  // A run of the open inner diagram alone (I7): a story inside a shape is not told in this wave (9.6).
  if (alone) return 'A path inside a shape cannot be kept. Leave this diagram first'
  const work = workToTell()
  if (!work) return NOTHING_TRAVELS
  if (!wentSomewhere(work)) return 'This piece of work goes nowhere, so there is no path to keep'
  const steps = pathOf(work)
  if (!steps) return 'There is no path to keep yet'
  if (steps.length > FACTORY_LIMITS.steps) return `This path has ${steps.length} steps. A story holds ${FACTORY_LIMITS.steps} at most`
  // A scenario of the document's own takes the steps as it is; anything else adds one to the document.
  const own = factoryOf(currentDoc()).scenarios.some((scenario) => scenario.id === openScenario().id)
  return keepsInScenario(work) && own ? undefined : noRoomForScenario()
}

/**
 * The step of a kept path that makes the hop a beat of the path shows: the nth step along a connector for the
 * nth beat along it. Where the path has no such step (a beat that is only calls the path tells once), the step
 * at the beat's own place in the list, as far as the list goes. -1 before the first beat.
 */
function keptStepAt(beats: readonly Beat[], index: number, steps: readonly ScenarioStep[]): number {
  if (index < 0 || steps.length === 0) return -1
  const edge = beats[index]?.edges[0]
  if (edge !== undefined) {
    let nth = 0
    for (let i = 0; i <= index && i < beats.length; i++) if (beats[i].edges[0] === edge) nth++
    for (let i = 0; i < steps.length; i++) {
      if (steps[i].hops[0]?.edge === edge && --nth === 0) return i
    }
  }
  return Math.min(index, steps.length - 1)
}

/**
 * Writes the lead's path into the scenario in hand as its steps ("Keep this path as a story", 9.6): one undo
 * step. A built-in scenario is copied into the document first, and the steps go into the copy, which is then
 * the one in hand. The playhead stays with the work: on the step that makes the hop that was on the stage
 * (in steps), or at its moment (in time).
 */
function keepAsStory(steps: ScenarioStep[]): void {
  const before = useRun.getState()
  const at = before.motion === 'beats' ? keptStepAt(runBeats(), before.beat, steps) : -1
  const store = useDoc.getState()
  const outer = store.inGesture()
  if (!outer) store.begin()
  try {
    const from = openScenario().id
    const id = editableScenario(from)
    tookInHand(id, from, before.beat, before.part)
    useDoc.getState().updateScenario(id, { steps })
  } finally {
    if (!outer) useDoc.getState().commit()
  }
  // The document holds the steps now: the next path is read anew.
  pathTold = null
  // The run again, told this time, and the playhead where it was in the path.
  const playback = useRun.getState()
  playback.rerun()
  if (before.motion === 'beats') {
    const index = at < 0 ? -1 : runBeats().findIndex((beat) => beat.steps.includes(steps[at].id))
    if (index >= 0) useRun.getState().seekBeat(index)
  } else if (before.time > 0) {
    useRun.getState().seek(before.time)
  }
  toast(`This path is now a story of ${count(steps.length, 'step')}. Empty a caption to tell that step with the one before it.`, 'success')
}

/** A line of at most that many characters, cut at its end. */
function clip(text: string, most: number): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line
}

const AS_IT_WENT = ', as it went'

/** How the lead of a scenario ends when the scenario is told: the engine's answer for the lead alone; null when it gives none. */
function leadEnds(scenario: Omit<Scenario, 'id'>): CaseSummary | null {
  try {
    const graph = factoryGraph()
    const run = engine.simulate(graph, { ...scenario, id: 'as-it-went' }, { part: 'lead' })
    return engine.readRun(run, graph).cases().find((one) => one.lead) ?? null
  } catch {
    return null
  }
}

/** True when the lead ends as that piece of work ended: with the same outcome, at the same shape. */
function endsAs(work: CaseSummary, lead: CaseSummary | null): boolean {
  return lead !== null && lead.fate === work.fate && lead.at === work.at && lead.outcome === work.outcome
}

/** How a piece of work ended, as the strip says it of a lead (2.5): "failed at CI pipeline", "dropped at Filter". */
function endingWords(work: CaseSummary): string {
  const graph = factoryGraph()
  // The shape of the diagram the run is of: work that ended inside a shape is said to have ended at that shape.
  let station = graph.stations.get(work.at)
  while (station && station.parent !== null) station = graph.stations.get(station.parent)
  const label = station?.label.replace(/\s+/g, ' ').trim() ?? ''
  return label === '' ? outcomeWords(work.outcome) : `${outcomeWords(work.outcome)} at ${clip(label, 60)}`
}

/**
 * The change that makes a story end as its piece of work did (2.4: "as it went"). Told again, the lead takes
 * the first listed outcome at the shape where its steps end (4.6): work that failed or was dropped there, where
 * no connector leads on, would be told as done. The change makes the outcome it ended with the only one that
 * shape has, for this scenario. Null where that outcome is none of the shape's own (it gave up, a budget ran
 * out, it was turned away), or the scenario has no room for one more change.
 */
function endAsItDid(work: CaseSummary, changes: readonly ScenarioChange[]): ScenarioChange | null {
  const station = factoryGraph().stations.get(work.at)
  if (!station || !Object.hasOwn(station.outcomes ?? {}, work.outcome) || changes.length >= FACTORY_LIMITS.changes) return null
  return {
    target: station.diagram ? { node: station.nodeId, diagram: station.diagram } : { node: station.nodeId },
    set: { outcomes: { [work.outcome]: 1 } },
    say: clip(`Ends as ${outcomeWords(work.outcome)}, as ${work.name} did`, 200),
  }
}

/**
 * A new scenario "<the piece of work>, as it went" (2.4): its lead starts where that piece of work entered, at
 * the weekday and hour it did, and carries its name; its steps are the path. It comes after the scenario it was
 * told from and is taken in hand. One undo step.
 *
 * IT ENDS AS THAT WORK ENDED. Steps are hand-offs and calls (9.6): none says how the last visit ended, and the
 * lead ends it with the shape's first listed outcome (4.6). So for work that failed or was dropped the engine
 * is asked how the lead of the new scenario ends, before it is added. Where that is not how the work ended, the
 * scenario gets the one change of `endAsItDid`, when the engine then ends the lead as the work ended; the toast
 * and the scenario's "about" say how it ended. Where no change of this file's can make it so, the toast says
 * that the story ends another way. Work that was done is told as it went, with nothing added, and work that was
 * still in the factory when the run stopped is told as far as it got.
 */
function tellAsItWent(work: CaseSummary, steps: ScenarioStep[]): void {
  const from = openScenario()
  const source = factoryGraph().stations.get(work.source)
  const starts: ScenarioStart[] = []
  if (source) {
    const start: ScenarioStart = { at: source.diagram ? { node: source.nodeId, diagram: source.diagram } : { node: source.nodeId }, when: 0, label: work.name }
    // Sent as what it entered as, where that is not what the shape makes anyway.
    if (source.makes !== work.kind) start.kind = work.kind
    starts.push(start)
  }
  // The story begins when that piece of work entered, so that office hours fall on it as they did. A clock that
  // names no day or no hour is a Monday, 09:00, as the engine reads it.
  const entered = ((from.clock.day ?? 0) * 24 + (from.clock.hour ?? 9)) * 3600 + Math.max(0, work.born)
  const clock = { ...from.clock, day: Math.floor(entered / 86_400) % 7, hour: Math.round(((entered % 86_400) / 3600) * 100) / 100, lasts: 0 }
  const name = freeScenarioName(`${clip(work.name, LIMITS.name - AS_IT_WENT.length - 6)}${AS_IT_WENT}`)
  const own = factoryOf(currentDoc()).scenarios
  const place = own.findIndex((scenario) => scenario.id === from.id)
  const told: Omit<Scenario, 'id' | 'about'> = { name, load: 'one', starts, steps, changes: from.changes, expects: [], clock }
  // How the story ends, beside how the work ended, when that was not well.
  const endedBadly = work.fate === 'failed' || work.fate === 'dropped'
  let ending = ''
  const lead = endedBadly ? leadEnds({ ...told, about: '' }) : null
  if (lead !== null && !endsAs(work, lead)) {
    const change = endAsItDid(work, from.changes)
    const changes = change === null ? null : [...from.changes, change]
    if (changes !== null && endsAs(work, leadEnds({ ...told, about: '', changes }))) {
      told.changes = changes
      ending = ` It ends as it did: ${endingWords(work)}.`
    } else {
      ending = ` Told again it does not end as it did: ${endingWords(work)}.`
    }
  }
  // Work that did not end well says so where the scenario is listed, too.
  const how = endedBadly ? `: ${endingWords(work)}` : ''
  const about = clip(`The path ${work.name} took in “${from.name}”${how}.`, 400)
  const { beat, part } = useRun.getState()
  const id = useDoc.getState().addScenario({ ...told, about }, place >= 0 ? place + 1 : undefined)
  pathTold = null
  tookInHand(id, from.id, beat, part)
  pickScenario(id)
  toast(`Made the scenario “${shortName(name, NAME_ROOM_ALONE)}”, told in ${count(steps.length, 'step')}.${ending}`, 'success')
}

/** Keeps the path of the run on the stage, which is whole; says why when there is none to keep after all. */
function keepPath(): void {
  const why = pathWaitsFor()
  if (why !== undefined) {
    toast(`${why}.`)
    return
  }
  const work = workToTell()
  // Asked anew: the sentences are of the drawing as it is.
  const steps = work ? pathOf(work, true) : null
  if (!work || !steps) return
  if (keepsInScenario(work)) keepAsStory(steps)
  else tellAsItWent(work, steps)
}

/**
 * The path the run took, as a scenario's steps. A path needs a run (5.3): with none on the stage (Build, before
 * the first Play) the press makes it first, and one that an edit made old is worked out again. A run that takes
 * more than its first slice is waited for, as long as the same document and scenario are in hand.
 */
function scenarioFromPath(): void {
  const playback = useRun.getState()
  if (playback.run === null) playback.ensure()
  else if (playback.status === 'old') playback.rerun()
  const now = useRun.getState()
  // No run after all: the runtime has said why it could not be worked out.
  if (now.run === null) return
  if (now.status !== 'working') {
    keepPath()
    return
  }
  const docId = currentDoc().id
  const scenarioId = openScenario().id
  const stop = useRun.subscribe((state) => {
    if (state.status === 'working') return
    stop()
    if (state.status === 'ready' && currentDoc().id === docId && openScenario().id === scenarioId && inFactory() && nothingSelected()) keepPath()
  })
}

/** The same as the command runs it: on a picture no first run is made for a path. */
const pathOfRun = unlessFirstRunOfPicture(scenarioFromPath)

/** Why Shift+7 can make nothing right now; undefined when it can. */
function fromHereWaitsFor(): string | undefined {
  return nothingSelected() ? pathWaitsFor() : selectionWaitsFor()
}

function scenarioFromHere(): void {
  if (nothingSelected()) pathOfRun()
  else scenarioFromSelection()
}

/**
 * What `scenario.fromHere` says of each thing a press of it makes: its title, and the second line the palette
 * shows after it. A scenario told along the selection; the path as a scenario of its own; the path as the steps of
 * the copy a built-in scenario is given in the document, which is a scenario made too; or the path written into a
 * scenario of the document's own, which makes none: there the title is the one of Story's own
 * buttons for it. The second line of the copy says what the press does in the words its row
 * has room for: beside the longest title and a key of two caps a second line has 206 px, and every row here is
 * held to its room (./rowsAndPlacing.test.ts). No row is Basic's own: a command says one thing in both interfaces
 *.
 */
export const FROM_HERE_SAYS = {
  selection: { title: FROM_SELECTION_TITLE, hint: 'Told along the selected shapes' },
  ownStory: { title: FROM_PATH_TITLE, hint: 'As a story of its own' },
  stepsOfCopy: { title: FROM_PATH_TITLE, hint: 'Kept in a copy of this scenario' },
  stepsInHand: { title: KEEP_PATH_TITLE, hint: 'Kept as this scenario’s steps' },
} as const

/** What a press of `scenario.fromHere` would make where it is pressed now. */
function fromHereMakes(): keyof typeof FROM_HERE_SAYS {
  if (!nothingSelected()) return 'selection'
  const work = useRun.getState().status === 'ready' ? workToTell() : null
  // No run to read yet, and nothing followed: a scenario that has steps keeps them, so the path its lead takes
  // will be a story of its own.
  const ownStory = work ? !keepsInScenario(work) : useRun.getState().followCase === null && openScenario().steps.length > 0
  if (ownStory) return 'ownStory'
  // A built-in scenario is copied into the document first (`keepAsStory`). And in Basic, where the press makes
  // nothing and the row is greyed, the row is the one of the name the owner approved, whole.
  return scenarioIsBuiltIn() || !inFactory() ? 'stepsOfCopy' : 'stepsInHand'
}

/** What `scenario.fromHere` is called right now, and what the palette says after its title. */
function fromHereTitle(): string {
  return FROM_HERE_SAYS[fromHereMakes()].title
}

function fromHereHint(): string {
  return FROM_HERE_SAYS[fromHereMakes()].hint
}

function retitleFromHere(): void {
  retitle('scenario.fromHere', fromHereTitle())
}

/* ------------------------------------------------------ what work waits for */

/**
 * How the one reader is asked about the moment on the stage: as the stage asks it for the signs it
 * draws. With the stage's own bar (`stageLeast`: in time one beat of a sign on screen, about four
 * hours of a week's run), in steps with Story's second clause beside it, and with the piece of work that is
 * followed told whatever the bar. So the key goes to no shape that carries no sign; with the signs turned off
 * it keeps the same bar.
 */
function askedAsTheStage(): { scope: StationId; least: number; orVisit: boolean; follow?: number } {
  const { motion, followCase } = useRun.getState()
  return { scope: stageScope(), least: stageLeast(), orVisit: motion === 'beats', ...(followCase === null ? {} : { follow: followCase }) }
}

/**
 * How many pieces of work a shape's sign says it holds up: all that stand still for it at that moment
 * (`Stop.standing`), where the reader hands that on, else those whose wait is told (`Stop.cases`). It is the
 * number the stage writes beside the sign and the legend's sentence goes by (`standingAt` in src/factory/stage.ts).
 */
function signSays(stop: Stop): number {
  return stop.standing ?? stop.cases
}

/**
 * The shapes that hold work up now, as the one reader of it says (src/factory/waits), the one whose sign says
 * the greatest number first and of equals as the reader lists them: the order the signs' numbers and the
 * legend's sentence go by. The reader's own order is by the waits that are told
 * (`Stop.cases`), which can put a shape first whose sign says the smaller number: the key then went to one
 * shape while the legend named the other. With the bottleneck taken to the front, "when a load is on the stage
 * and one is named and holds work up at the playhead" (T2.5). That is the stage's own condition for the sign
 * that sets the pace (`paceAt` in src/factory/stage.ts), so the key and the signs read one thing.
 * `useRun.constraint` is held for the scenario's load while the lead plays too, and where the run keeps up its
 * `at` is "the shape most of the waiting is for, never called the bottleneck" (T9.1): neither is taken to the
 * front.
 *
 * "Now" is the moment the signs on the stage are of (`stageMoment`), not the playhead's
 * time: in steps the playhead stands at the START of the hop being shown and the signs are of the moment its
 * last move has arrived, so asked at the playhead the reader would find the work still on its way and the key
 * would say that nothing waits beside a sign. None while no run is on the stage, and in steps until the first
 * step that moves has come to rest.
 */
function heldUpNow(): StationId[] {
  const { run, constraint } = useRun.getState()
  const reader = runReader()
  const moment = stageMoment()
  if (run === null || reader === null || moment === null) return []
  // A copy is sorted, and the sort keeps equals in the reader's order: the legend takes the first of the greatest too.
  const stops = [...waitingAt(run, factoryGraph(), reader, moment, askedAsTheStage()).stops].sort((a, b) => signSays(b) - signSays(a)).map((stop) => stop.at)
  const pace = run.part !== 'lead' && constraint !== null && constraint.none === null ? constraint.at : null
  return pace !== null && stops.includes(pace) ? [pace, ...stops.filter((at) => at !== pace)] : stops
}

/**
 * Why there is nowhere to go; undefined when something holds work up at this moment (ai-factory-toc.md, T7.1).
 * Where the stage has no moment and no step is in hand (no run, or a run in steps before its first
 * step) the scenario is to be played first. A step in hand at which nothing has arrived anywhere
 * yet (the first step while it glides, a first step that only tells, every step of a tour) has no moment
 * either, and there the scenario is playing: nothing waits, and no sign stands on the stage to say otherwise.
 */
function nothingHeldUp(): string | undefined {
  const { run, beat } = useRun.getState()
  if (run === null || (stageMoment() === null && beat < 0)) return playFirstOrInStory(`Play a scenario first${keyHint('run.toggle')}`)
  return heldUpNow().length > 0 ? undefined : 'Nothing waits at this moment'
}

/** The shape "Go to what holds work up now" went to last: asked again, it goes on from there. */
let wentTo: StationId | null = null
/** Whether going there selected it: a shape that could not be selected is gone on from all the same. */
let wentSelected = false

/**
 * True while the person is still at the shape it went to last: that shape alone is what is selected. Someone who
 * has selected another thing since is somewhere else, and asked again it begins with the first: the bottleneck
 * where one is named (T2.5: "it selects the bottleneck first"), else the shape that holds most work up. A shape
 * of a diagram inside another is selected by its own id, the last part of how the run names it.
 */
function stillThere(): boolean {
  if (wentTo === null) return false
  // While presenting nothing stays selected (../presentPointer.ts): asked again, the walk goes on from where it went.
  if (!wentSelected || useUI.getState().presenting) return true
  const { nodeIds, edgeIds } = useUI.getState().selection
  return edgeIds.length === 0 && nodeIds.length === 1 && nodeIds[0] === wentTo.slice(wentTo.lastIndexOf('/') + 1)
}

/**
 * Selects the next of the shapes that hold work up now, or the one before, and brings it into view, going round;
 * from the first (`heldUpNow`) when the shape it went to last no longer holds work up, or is no longer where
 * the person is.
 */
function goToHeldUp(by: 1 | -1): void {
  const stops = heldUpNow()
  if (stops.length === 0) return
  const was = wentTo !== null && stillThere() ? stops.indexOf(wentTo) : -1
  wentTo = stops[was < 0 ? (by > 0 ? 0 : stops.length - 1) : (was + by + stops.length) % stops.length]
  wentSelected = whatIfActions().selectStation(wentTo)
}

/** True when "Play all the work from the start" has somewhere to play it: the fifth view is on the strip and the scenario in hand has a load. */
function streamCanPlay(): boolean {
  return viewHasTab('bottleneck') && hasLoad(openScenario())
}

/** Opens Bottleneck, which plays the load, with the load at its start, playing (T2.6: the strip's button). */
function playStream(): void {
  goToView('bottleneck')
  const run = useRun.getState()
  run.restart()
  run.play()
}

/**
 * "Play all the work from the start" (ai-factory-toc.md, T7.1): the strip's button of T2.6, in the palette and the Factory
 * menu too. It opens Bottleneck, so it is offered with that view's tab and not before (`viewHasTab`): while the
 * view waits for its card the command is in the registry, hidden, and cannot run, as the command that opens the
 * view is. With the tab and no load in the scenario it is greyed and says what to do first.
 */
function streamCommand(): CommandDef {
  return {
    id: 'factory.stream',
    title: PLAY_ALL_TITLE,
    group: 'Factory',
    keywords: 'load stream all work every piece bottleneck play watch start run whole',
    ...(viewHasTab('bottleneck') ? {} : { hidden: true }),
    run: playStream,
    enabled: streamCanPlay,
    meta: {
      hint: `Opens ${VIEW_NAMES.bottleneck} with ${inSentence(ALL_THE_WORK)} at its start`,
      // While the fifth view has no tab there is nowhere to play it, and nothing to say about a load.
      unavailable: () => (viewHasTab('bottleneck') && !hasLoad(openScenario()) ? NO_LOAD_TO_PLAY : undefined),
    },
  }
}

/**
 * The shared commands of "What work waits for" (ai-factory-toc.md, T7.1), each a row of the core design's 7.1.
 *
 * `factory.waits` (Alt+W) shows or hides the signs a run draws on the drawing, in every view: one switch, the one
 * the eye on the legend's block runs, ticked while on. `factory.waits.next` (Alt+G) goes to what holds work up at
 * the moment the signs on the stage are of, the bottleneck first, and round; `factory.waits.previous` goes the
 * other way and has no chord. Neither can run with no run on the stage or while nothing waits, and each says
 * which (a press of Alt+G says it too: `SAYS_WHY`). `factory.stream` is `streamCommand()`.
 */
function waitsCommands(): CommandDef[] {
  return [
    {
      id: 'factory.waits',
      title: WAITS_TITLE,
      group: 'Factory',
      keys: ['Alt+W'],
      keywords: 'signs blocked blocking holds up held waits waiting line closed full bottleneck ties stage toggle',
      run: () => useUI.getState().setWaits(!useUI.getState().waits),
      checked: () => useUI.getState().waits,
      meta: { hint: 'On what waits and what holds it up, in every view' },
    },
    {
      id: 'factory.waits.next',
      title: 'Go to what holds work up now',
      group: 'Factory',
      keys: ['Alt+G'],
      keywords: 'next blocked blocking holds up held waits waiting line closed full bottleneck select find jump',
      run: () => goToHeldUp(1),
      enabled: () => nothingHeldUp() === undefined,
      meta: { hint: 'At this moment, the bottleneck first. Again: the next one', unavailable: nothingHeldUp },
    },
    {
      id: 'factory.waits.previous',
      title: 'Go to what holds work up now: the one before',
      group: 'Factory',
      keywords: 'previous back blocked blocking holds up held waits waiting line closed full bottleneck select find jump',
      run: () => goToHeldUp(-1),
      enabled: () => nothingHeldUp() === undefined,
      meta: { unavailable: nothingHeldUp },
    },
    streamCommand(),
  ]
}

/* ------------------------------------------------------------- the commands */

function interfaceCommands(): CommandDef[] {
  return [
    {
      id: 'factory.interface.basic',
      title: 'Use the Basic interface',
      group: 'Factory',
      keys: ['Shift+0'],
      keywords: 'switch plain diagramming data flow packets simple classic leave ai factory',
      run: () => useUI.getState().setAppMode('basic'),
      checked: () => useUI.getState().appMode === 'basic',
      meta: { hint: 'Plain diagramming, with data flow', names: ['Basic'] },
    },
    {
      id: 'factory.interface.factory',
      title: 'Use the AI factory interface',
      group: 'Factory',
      keywords: 'switch build story simulate observe scenario run leave basic',
      run: () => useUI.getState().setAppMode('factory'),
      checked: inFactory,
      meta: { hint: 'Opens the view that was open last', names: ['AI factory', 'Factory'] },
    },
    // The five, and after them the views that were added before the app's own commands were made (`followAddedViews`).
    ...allViews().map((row) => viewCommand(row.view)),
    presentCommand(),
  ]
}

/**
 * "Present" (2.8): it runs in both interfaces, on the slides of each (../slides.ts).
 * It is filed where a person of each interface looks for it: with the factory's own commands in AI factory, and
 * under View in Basic, where "Factory" names the ways into the other interface and
 * the View menu has its row. A command's group is read as it is registered: this one is registered again
 * whenever the interface changes (below).
 */
function presentCommand(): CommandDef {
  return {
    id: 'factory.present',
    title: 'Present',
    group: inFactory() ? 'Factory' : 'View',
    keys: ['Shift+5'],
    keywords: 'presentation mode full screen slideshow bare stage audience clicker talk show tell hide interface end stop leave presenting',
    run: togglePresenting,
    checked: () => useUI.getState().presenting,
    meta: { hint: () => (walksPhases() ? 'Walks the phases. Again: stops' : 'On a bare stage. Again: stops') },
  }
}

/**
 * The command that opens a view (7.1), on the view's own chord (`VIEW_KEYS`), from AI factory and from Basic.
 *
 * A view that is not on the strip yet (it waits for its card: `viewHasTab`) has its command in the registry all
 * the same, so that it stands after the four whenever its card comes; until then the command is nobody's: it is
 * hidden (no palette, no cheat sheet), has no key and cannot run, and a menu's row for it is not there.
 */
function viewCommand(view: AnyView): CommandDef {
  const onStrip = viewHasTab(view)
  wasOnStrip.set(view, onStrip)
  // A view that was added while the app runs: its row says its name and what it is for, and it has no key of
  // its own (its tab, the palette and the Factory menu open it).
  if (!isBuiltInView(view)) {
    const name = viewName(view)
    addedMade.set(view, madeFrom(view))
    return {
      id: viewCommandId(view),
      title: `Go to ${name}`,
      group: 'Factory',
      keywords: 'view tab switch open ai factory interface added extension',
      run: () => goToView(view),
      ...(onStrip ? {} : { enabled: () => false, hidden: true }),
      checked: () => viewIsOpen(view),
      meta: { hint: viewRow(view)?.about.replace(/\.$/, ''), names: [name] },
    }
  }
  const words = VIEW_WORDS[view]
  const chord = VIEW_KEYS[view]
  return {
    id: `factory.view.${view}`,
    title: `Go to ${VIEW_NAMES[view]}`,
    group: 'Factory',
    keys: onStrip && chord !== undefined ? [chord] : undefined,
    keywords: words ? `view tab switch open ai factory interface ${words}` : 'view tab switch open ai factory interface',
    run: () => goToView(view),
    ...(onStrip ? {} : { enabled: () => false, hidden: true }),
    checked: () => viewIsOpen(view),
    meta: { hint: VIEW_HINTS[view], names: [VIEW_NAMES[view], ...(VIEW_ALSO_NAMED[view] ?? [])] },
  }
}

function shellCommands(): CommandDef[] {
  return [
    {
      id: 'factory.panel',
      title: 'Show this view’s panel',
      group: 'Factory',
      keys: ['Shift+J'],
      keywords: 'side panel sidebar tab view own design properties story simulate observe',
      run: toggleViewPanel,
      checked: viewPanelIsOpen,
      meta: { hint: 'Again: back to Design' },
    },
    {
      id: 'factory.dock',
      title: DOCK_TITLE,
      group: 'Factory',
      keys: ['Y'],
      keywords: 'bottom panel timeline step strip charts list drawer open close toggle under stage',
      run: toggleDock,
      enabled: viewHasDock,
      checked: dockIsOpen,
      meta: {
        hint: 'It holds what needs width',
        unavailable: () => `${nameOfView(useUI.getState().factoryView)} has no ${PANEL_UNDER_DRAWING}`,
      },
    },
    {
      id: 'factory.lens.next',
      title: shapesShow('the next one'),
      group: 'Factory',
      keys: ['9'],
      keywords: 'lens overlay on shapes badge numbers ring colour legend lit cycle switch what shapes show who memory context record people waiting busy load cost time outcomes',
      run: () => {
        const next = lensAfter(lensInUse())
        useUI.getState().setLens(next)
        // The legend says which lens it is now; where neither it nor its plate is on screen, a toast does, in
        // the legend's own words: one writer, so the two never differ by a capital.
        if (!legendOnScreen()) say(legendTitle(next))
      },
      meta: { hint: () => `Now ${lensWords(lensInUse())}. Next: ${lensWords(lensAfter(lensInUse()))}` },
    },
    ...FACTORY_LENSES.map(
      (lens): CommandDef => ({
        id: `factory.lens.${lens}`,
        title: shapesShow(lensWords(lens)),
        group: 'Factory',
        keywords: 'lens overlay on shapes badge numbers ring colour legend lit what shapes show',
        run: () => useUI.getState().setLens(lens),
        // A lens that reads a run waits for one (2.7), as the key 9 passes over it.
        enabled: () => lensWaitsFor(lens) === undefined,
        checked: () => lensInUse() === lens,
        meta: { hint: lensHint(lens), unavailable: () => lensWaitsFor(lens) },
      }),
    ),
  ]
}

/** Whether Play is lit: a run plays, or the flows and the loops play alone. */
const playIsLit = (): boolean => useRun.getState().playing || useLoopsAlone.getState().playing

/**
 * A person paused what plays, or took it back to the start, while a video films the flows as a wave: the video
 * ends there with what it has filmed, sends no wave again, and one sentence says so.
 */
function endVideoInHand(): void {
  if (endClipOfWave()) toast(VIDEO_ENDS_HERE)
}

/**
 * Play or pause, the key Space: what plays is paused, the run and what plays alone alike. Where nothing plays, a
 * drawing marked as a picture with no run on the stage starts none (../../factory/picture.ts), and on every other
 * drawing the run plays as always wherever a piece of work would take a step (../../factory/playable.ts). Where
 * no run is to be made the flows and the loops of the drawing play alone (`playAlone` of ../../sim/simStore.ts):
 * dots along every connector that carries data and arrowheads round every loop that would travel. Where neither
 * would move, a loop that is held says what holds it, a picture says in one sentence why nothing runs, and on
 * every other drawing the run's own Play answers. While a video films the flows as a wave, a pause ends the
 * video there (`endVideoInHand`), and a press that sets something playing says that the video goes on.
 */
function playOrPause(): void {
  const run = useRun.getState()
  const alonePlayed = endPlayingAlone()
  if (run.playing) run.pause()
  else if (!alonePlayed) {
    const picture = playStartsNoRunHere()
    // The flows and the loops are asked where a run is not to be made: on a picture, and where no piece of work would take a step.
    const held = picture || !playable(factoryGraph(), openScenario()).can ? playAlone() : 'none'
    if (held === 'lessMotion') toast(LESS_MOTION_HOLDS_LOOPS)
    else if (held === 'none' && picture) sayOfPicture(PLAY_STARTS_NO_RUN)
    else if (held === 'none') run.play()
    if (clipFilmsWave() && playIsLit()) toast(VIDEO_GOES_ON)
    return
  }
  endVideoInHand()
}

/**
 * Back to the start, Shift+P. What played alone stops, and no run is made for that: a run is taken back where one
 * is on the stage, or nothing played. A video that films the flows as a wave ends there (`endVideoInHand`).
 */
function backToStart(): void {
  const alonePlayed = endPlayingAlone()
  if (!alonePlayed || useRun.getState().run) useRun.getState().restart()
  endVideoInHand()
}

/**
 * The playback. The commands that only move the playhead (play, back to the start, the steps, the speed) run
 * while the stage swaps one diagram for another (`duringSwap`): a story that goes into the diagram inside a
 * shape swaps diagrams by itself, and a key pressed or held just then must not be lost (section 11, point 10).
 */
function runCommands(): CommandDef[] {
  return [
    {
      id: 'run.toggle',
      title: 'Play or pause the scenario',
      group: 'Factory',
      keys: [PLAY_KEY],
      keywords: 'start stop run simulate simulation animate work playback resume halt story',
      duringSwap: true,
      run: playOrPause,
      checked: playIsLit,
      // "play" typed whole is this command, the key Space's, as before "Play all the work from the start" came with its shorter title.
      meta: { hint: () => `“${openScenario().name}”`, names: ['Play'] },
    },
    {
      id: 'run.restart',
      title: 'Back to the start',
      group: 'Factory',
      keys: ['Shift+P'],
      keywords: 'rewind reset beginning first restart stop scenario run playback',
      duringSwap: true,
      run: backToStart,
      meta: { hint: 'Pauses the scenario and goes back to its first moment' },
    },
    {
      id: 'run.stepForward',
      title: 'Next step',
      group: 'Factory',
      keys: ["'"],
      keywords: 'forward advance hop beat scenario run playback one on',
      repeat: true,
      duringSwap: true,
      run: nextStep,
      meta: { hint: 'The next hop of the scenario, or the next thing that happens' },
    },
    {
      // The same for Page Down, which a presenter's clicker sends and which still works with single-key
      // shortcuts off. Page Down also lowers a selected shape (`arrange.liftDown`), so this twin runs only while
      // the person has selected nothing (a shape the story's own swap of diagrams left selected is not theirs),
      // and once for each press.
      id: 'run.stepForward.page',
      title: 'Next step',
      group: 'Factory',
      keys: ['PageDown'],
      hidden: true,
      duringSwap: true,
      run: nextStep,
      enabled: nothingSelected,
    },
    {
      id: 'run.stepBack',
      title: 'Previous step',
      group: 'Factory',
      keys: [';'],
      keywords: 'backward back hop beat scenario run playback one before',
      repeat: true,
      duringSwap: true,
      run: previousStep,
      meta: { hint: 'The hop before, or the last thing that happened' },
    },
    {
      // Page Up, as `run.stepForward.page` is Page Down: it also lifts a selected shape (`arrange.liftUp`).
      id: 'run.stepBack.page',
      title: 'Previous step',
      group: 'Factory',
      keys: ['PageUp'],
      hidden: true,
      duringSwap: true,
      run: previousStep,
      enabled: nothingSelected,
    },
    {
      id: 'run.faster',
      title: 'Faster',
      group: 'Factory',
      keys: ['.'],
      keywords: 'speed up quicker accelerate rate scenario run playback',
      duringSwap: true,
      run: () => changeSpeed(1),
      enabled: () => speed() < RUN_SPEEDS[RUN_SPEEDS.length - 1],
      meta: { hint: () => `The scenario plays at ${speed()}× now`, unavailable: 'This is the fastest a scenario plays' },
    },
    {
      id: 'run.slower',
      title: 'Slower',
      group: 'Factory',
      keys: [','],
      keywords: 'speed down slow decelerate rate scenario run playback',
      duringSwap: true,
      run: () => changeSpeed(-1),
      enabled: () => speed() > RUN_SPEEDS[0],
      meta: { hint: () => `The scenario plays at ${speed()}× now`, unavailable: 'This is the slowest a scenario plays' },
    },
    {
      id: 'run.sendOne',
      title: 'Send one piece of work now',
      group: 'Factory',
      keys: ['E'],
      keywords: 'emit fire inject add request task enter start another scenario run',
      run: unlessFirstRunOfPicture(sendOne),
      enabled: () => handedSays('send') === undefined,
      meta: { hint: 'From the selected source, or from the first one', unavailable: () => handedSays('send') },
    },
    {
      id: 'run.follow',
      // Where the key only holds the camera the title says so: `retitleFollow` keeps it up to date.
      title: followTitle(),
      group: 'Factory',
      keys: ['8'],
      keywords: 'follow track trace camera hold keep in view lead case item watch stay scenario run',
      run: toggleFollow,
      enabled: () => useRun.getState().run !== null,
      checked: following,
      meta: {
        hint: followHint,
        unavailable: noRunYet,
      },
    },
    {
      id: 'run.compare',
      // With a what-if shown the key compares with "No what-if", and the title says so: `retitleCompare` keeps it
      // up to date.
      title: compareTitle(),
      group: 'Factory',
      keys: ['Shift+M'],
      // With the words of both titles, read from them: either typed whole finds the command, whichever of the two it has now.
      keywords: `baseline what if as drawn change difference against before was scenario run ${COMPARE_NO_WHAT_IF} ${COMPARE_AS_DRAWN_TITLE}`,
      run: toggleCompare,
      enabled: () => compareWaitsFor() === undefined,
      checked: () => useRun.getState().comparing !== null,
      meta: { hint: compareHint, unavailable: compareWaitsFor },
    },
    {
      id: 'run.again',
      title: RUN_AGAIN_TITLE,
      group: 'Factory',
      keywords: 'rerun reseed seed random chance dice another scenario',
      run: unlessFirstRunOfPicture(() => useRun.getState().rerun({ reseed: true })),
      // A single piece of work goes the main way everywhere (4.3): another seed would give the same run.
      enabled: () => !luckPlaysNoPart(),
      meta: { hint: 'Every time and every outcome is drawn again', unavailable: noLuckBecause },
    },
    {
      id: 'run.keep',
      title: 'Keep this run to compare with later',
      group: 'Factory',
      keywords: 'save remember pin snapshot baseline summary scenario',
      run: keepRun,
      enabled: () => (handedSays('keep') ?? noWholeRun()) === undefined,
      meta: { hint: 'Its totals stay in the diagram', unavailable: () => handedSays('keep') ?? noWholeRun() },
    },
    {
      id: 'run.save',
      title: 'Save this run as a file',
      group: 'Factory',
      keywords: 'download export record trace json scenario',
      run: saveRun,
      enabled: () => noWholeRun() === undefined,
      meta: { hint: 'The whole record: every piece of work and where it went', unavailable: noWholeRun },
    },
  ]
}

function scenarioCommands(): CommandDef[] {
  return [
    {
      id: 'scenario.pick',
      title: 'Choose a scenario',
      group: 'Factory',
      keys: ['\\'],
      keywords: 'pick select open list picker switch situation',
      run: () => void openScenarioPicker(),
      enabled: () => partShown('strip'),
      meta: { hint: () => `Now “${openScenario().name}”`, unavailable: stripHidden },
    },
    {
      id: 'scenario.next',
      title: 'Next scenario',
      group: 'Factory',
      keys: ["Shift+'"],
      keywords: 'switch cycle following situation',
      run: () => stepScenario(1),
    },
    {
      id: 'scenario.previous',
      title: 'Previous scenario',
      group: 'Factory',
      keys: ['Shift+;'],
      keywords: 'switch cycle before last situation',
      run: () => stepScenario(-1),
    },
    {
      id: 'scenario.new',
      title: 'New scenario',
      group: 'Factory',
      keywords: 'add create make another situation',
      run: newScenario,
      meta: { hint: 'One piece of work, to tell step by step or to change' },
    },
    {
      // The one place a scenario is made from what is on the stage, in every view (2.4, 2.6): told along the
      // selected shapes, or, with nothing selected, the path the followed piece of work took (the lead when
      // none is followed), on Story's one way from a path to steps (9.6).
      id: 'scenario.fromHere',
      // With something selected the press tells the scenario along it, and the title says so: `retitleFromHere`.
      title: fromHereTitle(),
      group: 'Factory',
      keys: ['Shift+7'],
      // With the words of its three titles: each typed whole finds the command, whichever of them it has now.
      keywords: 'new story steps path took selection what is selected shapes keep this path tell this piece of work as it went',
      run: scenarioFromHere,
      enabled: () => fromHereWaitsFor() === undefined,
      meta: { hint: fromHereHint, unavailable: fromHereWaitsFor },
    },
    {
      id: 'scenario.new.day',
      title: newScenarioTitle(ARRIVING_FOR_A_DAY),
      group: 'Factory',
      keywords: 'add create make copy stream sources send work eight hours simulate',
      run: () => newScenarioWithLoad(WORKING_DAY, 'a working day'),
      meta: { hint: 'A copy that sends work for 8 hours' },
    },
    {
      id: 'scenario.new.week',
      title: newScenarioTitle(ARRIVING_FOR_A_WEEK),
      group: 'Factory',
      keywords: 'add create make copy stream sources send work five days simulate',
      run: () => newScenarioWithLoad(WORKING_WEEK, 'a working week'),
      meta: { hint: 'A copy that sends work for 5 days' },
    },
    {
      id: 'scenario.duplicate',
      title: 'Duplicate the scenario',
      group: 'Factory',
      keywords: 'copy clone another situation',
      run: duplicateScenario,
      meta: { hint: () => `A copy of “${openScenario().name}” that is the diagram’s own` },
    },
    {
      id: 'scenario.rename',
      title: 'Rename the scenario',
      group: 'Factory',
      keywords: 'name title label call situation',
      run: () => void renameScenarioInHand(),
      enabled: () => !scenarioIsBuiltIn() && partShown('strip'),
      meta: {
        unavailable: () => (scenarioIsBuiltIn() ? 'A built-in scenario cannot be renamed. Duplicate it first' : stripHidden()),
      },
    },
    {
      id: 'scenario.delete',
      title: 'Delete the scenario',
      group: 'Factory',
      keywords: 'remove erase discard situation',
      run: deleteScenario,
      enabled: () => !scenarioIsBuiltIn(),
      meta: { unavailable: 'A built-in scenario cannot be deleted' },
    },
  ]
}

/* ------------------------------------------------------ a view's own commands */

/**
 * The chords a view's own commands may use: the six of the specification's 2.6. Every view may use the same
 * ones, since one view is open at a time; no shared command and no editing command has any of them. Each means
 * the same in every view: Shift+6 adds one of what the view makes, Shift+8 and Shift+9 are the previous and the
 * next of its list, Shift+Y goes to the next thing that needs a look, Shift+Z does what is offered here,
 * Shift+Q edits what is here.
 */
export const VIEW_CHORDS: readonly string[] = ['Shift+6', 'Shift+8', 'Shift+9', 'Shift+Y', 'Shift+Z', 'Shift+Q']

/**
 * The eight chords of the grammar (2.6): the two that are shared commands in every view, Shift+5
 * (`factory.present`) and Shift+7 (`scenario.fromHere`), and the six of the views.
 */
const GRAMMAR_CHORDS: readonly string[] = ['Shift+5', 'Shift+7', ...VIEW_CHORDS]

/**
 * Chords beside the grammar's on which a press that can run nothing says why (ai-factory-toc.md, T7.1 and T7.3):
 * Alt+G, "Go to what holds work up now", which waits for a run on the stage and for something that waits at the
 * moment the stage shows; and Shift+X, "Reverse connector direction", which waits for a connector or for two
 * shapes that a connector joins; and F9, "Set a breakpoint", which waits for a selected shape that work arrives
 * at. A person who pressed it must not be left guessing whether the key is the wrong one.
 */
const SAYS_WHY: readonly string[] = ['Alt+G', 'Shift+X', 'F9']

/** A view's own command as its view writes it: the group is always Factory. */
export type ViewCommandDef = Omit<CommandDef, 'group'> & { group?: 'Factory' }

const viewCommands = new Map<FactoryView, CommandDef[]>()
/** The same lists as the views wrote them, to gate them again when a view comes onto the strip or leaves it. */
const viewLists = new Map<FactoryView, readonly ViewCommandDef[]>()

/** The view a command id belongs to (`story.record` is Story's), or null for a command that is no view's own. */
export function viewOfCommand(id: string): FactoryView | null {
  return FACTORY_VIEWS.find((view) => id.startsWith(`${view}.`)) ?? null
}

/** What stops a view's command right now: the interface, or the view that is open. */
function viewClosed(view: FactoryView): string | undefined {
  if (!inFactory()) return FACTORY_ONLY
  return viewIsOpen(view) ? undefined : `Go to ${VIEW_NAMES[view]} first${keyHint(`factory.view.${view}`)}`
}

function gateToView(view: FactoryView, def: ViewCommandDef): CommandDef {
  const { enabled, meta } = def
  const reason = meta?.unavailable
  const onStrip = viewHasTab(view)
  wasOnStrip.set(view, onStrip)
  return {
    ...def,
    // The commands of a view that is not on the strip yet are nobody's: no palette, no cheat sheet, no menu.
    ...(onStrip ? {} : { hidden: true }),
    group: 'Factory',
    enabled: () => viewIsOpen(view) && (enabled ? enabled() : true),
    meta: {
      ...meta,
      only: 'factory',
      view,
      unavailable: () => viewClosed(view) ?? (typeof reason === 'function' ? reason() : reason),
    },
  }
}

/** Why a view may not have this command, as an error for whoever wrote it; undefined when it may. */
function refusal(view: FactoryView, def: ViewCommandDef, taken: Map<string, string>): string | undefined {
  if (!def.id.startsWith(`${view}.`) || def.id.length <= view.length + 1) {
    return `${def.id}: a command of the ${VIEW_NAMES[view]} view is named ${view}.<verb>`
  }
  if (def.passthrough) return `${def.id}: a view's command cannot leave its chords to the browser`
  for (const key of def.keys ?? []) {
    const chord = canonicalChord(key)
    if (!VIEW_CHORDS.includes(chord)) {
      return `${def.id}: ${key} is not a chord a view may use. A view may use ${VIEW_CHORDS.join(', ')}`
    }
    const other = taken.get(chord)
    if (other !== undefined) return `${def.id}: ${key} is the chord of ${other} already`
    taken.set(chord, def.id)
  }
  // Every one of those chords types a character.
  if (def.allowInInputs && (def.keys?.length ?? 0) > 0) return `${def.id}: a chord that types cannot run while typing in a field`
  return undefined
}

/**
 * Registers a view's own commands (7.1, 1.6): each is enabled only while that view is open in AI factory, and
 * says which view to go to when it is not. Called once by the view, with all of its commands; calling it again
 * replaces them: a command of the list before that is not in the new one is forgotten by the registry, so its
 * chord is free and nothing that asks the registry (a key, the palette, the cheat sheet, a menu) finds it.
 *
 * Refuses the whole list, with an error that names the command, when one of them is not named `<view>.<verb>`
 * or has a chord that is not one of the six a view may use (`VIEW_CHORDS`), or two of them want one chord.
 * A list that is refused changes nothing: the view keeps the commands it had.
 */
export function registerViewCommands(view: AnyView, commands: readonly ViewCommandDef[]): void {
  // The six chords and the names `<view>.<verb>` are the five's for now: a view that was added brings none.
  if (!isBuiltInView(view)) throw new Error('registerViewCommands: An added view has no commands of its own yet.')
  const taken = new Map<string, string>()
  const seen = new Set<string>()
  for (const def of commands) {
    const why = seen.has(def.id) ? `${def.id} is given twice` : refusal(view, def, taken)
    if (why) throw new Error(`registerViewCommands: ${why}`)
    seen.add(def.id)
  }
  const gated = commands.map((def) => gateToView(view, def))
  // The ones the view had that are not in the new list.
  const dropped = (viewCommands.get(view) ?? []).map((def) => def.id).filter((id) => !seen.has(id))
  viewCommands.set(view, gated)
  viewLists.set(view, [...commands])
  unregisterCommands(dropped)
  forgetCommandMeta(dropped)
  // Before the app's own commands are registered the list waits for them (`factoryCommands`), so that a view's
  // commands always come after the shared ones, whichever module happened to load first.
  if (!getCommand('factory.view.build')) return
  // The registry keeps commands in the order they first came, and the views' modules load in no fixed order.
  // So the views after this one give up their places and take them again behind it: the views' lists stand in
  // the order of the views on every load, which is the order a chord's commands and the palette's rows are in.
  const later = FACTORY_VIEWS.slice(FACTORY_VIEWS.indexOf(view) + 1).flatMap((other) => viewCommands.get(other) ?? [])
  unregisterCommands(later.map((def) => def.id))
  registerCommands(splitDefs(boundHere([...gated, ...later])))
}

let keepingViewChords = false

/**
 * With Shift, the top row of the keyboard is the AI factory's (the eight chords of the grammar, 2.6: two shared
 * commands and the six of the views), also when no command on the key can run right now.
 *
 * A key of the digit row can be read two ways (by its place and by the character it types), and the registry
 * takes the reading that has a command that can run. This takes the key before the registry reads it, so that
 * the press runs no other command, as the key of any command that is greyed runs none, in two cases:
 *
 * - A command of the open view, or a shared command of the grammar, is on the chord as pressed and cannot run.
 *   Shift+9 pressed while the open view's "next" has nothing to step to is not the plain 9, which goes to the
 *   next lens; Shift+7 does not open the palette where it types a slash.
 * - The keyboard types the digit itself with Shift held (a French one), so the key's other reading is the same
 *   key without Shift: the camera's digits, 8 and 9. With Shift that row is the AI factory's as on a US keyboard
 *   (7.1; section 11, point 10), where the press does nothing, whether or not the open view has a command of
 *   its own on the chord: Shift+6 in Build does not turn the camera.
 *
 * Left to the registry: a key that types a character which is a chord off the digit row, in a view that has
 * nothing of its own on the chord as pressed. Where Shift+6 types a slash it opens the palette in Build.
 *
 * THE PRESS SAYS WHY. A chord of the grammar means the same in every view, so a press that does nothing would
 * leave a person guessing whether the key is the wrong one. Where the open view's command on the chord, or the
 * shared one, cannot run and says why (`commandUnavailable`: the sentence the palette and the menus grey it
 * with), the press says that sentence in a toast: once for a press, never while the key is held, and not while
 * presenting or while the keyboard is held back. That goes for the chords that are read one way too (Shift+Y,
 * Shift+Z, Shift+Q), which the registry keeps from the browser by itself. A command that gives no reason says
 * nothing, and neither does a chord that is another view's alone.
 *
 * It listens on the window ahead of the hotkeys, so `registerAllCommands` calls it before they are installed;
 * calling it again adds nothing. A key that a field, a dialog or a control of a view handles is left alone.
 */
export function installViewChords(target: Window = window): void {
  if (keepingViewChords) return
  keepingViewChords = true
  target.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || isImeKey(event) || !inFactory()) return
    const readings = chordsFromEvent(event).filter((chord) => commandsForChord(chord).length > 0)
    if (readings.length > 0 && SAYS_WHY.includes(readings[0])) {
      sayWhyOnPress(event, readings[0])
      return
    }
    if (readings.length === 0 || !GRAMMAR_CHORDS.includes(readings[0])) return
    const onChord = commandsForChord(readings[0])
    if (onChord.some(isEnabled)) return
    const view = useUI.getState().factoryView
    // The open view's own, or one that is no view's: a shared command of the grammar.
    const heard = onChord.find((command) => (viewOfCommand(command.id) ?? view) === view)
    const sameKeyWithoutShift = readings.length > 1 && `Shift+${readings[1]}` === readings[0]
    if (!heard && !sameKeyWithoutShift) return
    // Where the registry runs no hotkey at all the key is not a chord: it types, or it is a dialog's.
    if (isTextInput(event.target) || useUI.getState().dialog !== null || !singleKeysEnabled()) return
    // Read two ways, the key is taken here, before the registry reads it the other way. Read one way only, the
    // registry keeps a bound chord from the browser by itself.
    if (readings.length > 1) event.preventDefault()
    if (heard && !event.repeat) sayWhyNot(heard.id)
  })
}

/**
 * A press of a chord of `SAYS_WHY` on which no command can run: the command says why, once for a press and never
 * while the key is held. Not where the chord is not a hotkey at all (a field that is typed in, an open dialog,
 * a single character while those shortcuts are switched off: a key that does nothing has nothing to explain).
 * The registry keeps a bound chord from the browser by itself, so nothing is taken from the event here.
 */
function sayWhyOnPress(event: KeyboardEvent, chord: string): void {
  const onChord = commandsForChord(chord)
  if (onChord.length === 0 || onChord.some(isEnabled)) return
  if (isTextInput(event.target) || useUI.getState().dialog !== null) return
  if (isSingleKey(chord) && !singleKeysEnabled()) return
  if (!event.repeat) sayWhyNot(onChord[0].id)
}

/**
 * Says why a command of the grammar that was asked for by its key cannot run: its own reason, as a sentence.
 * Nothing while presenting (the stage is the audience's) or while the keyboard is held back (a swap of
 * diagrams, graphics that are gone), and nothing for a command that gives no reason.
 */
function sayWhyNot(id: string): void {
  if (useUI.getState().presenting || inputHeld()) return
  const why = commandUnavailable(id)
  if (why) say(/[.!?…]$/.test(why) ? why : `${why}.`)
}

/** The commands the views have registered so far, in the order of the views. */
function registeredViewCommands(): CommandDef[] {
  return FACTORY_VIEWS.flatMap((view) => viewCommands.get(view) ?? [])
}

/** The shared commands that run only in AI factory, as they were last made, with their keys. */
let sharedCommands: CommandDef[] = []

/** Commands of the AI factory interface as they are registered right now: with their keys there, without them in Basic. */
function boundHere(defs: readonly CommandDef[]): CommandDef[] {
  return inFactory() ? [...defs] : defs.map((def) => ({ ...def, keys: undefined }))
}

/**
 * "Present" as it is filed in the interface that is open now, once the app's own commands were made
 * (`factoryCommands`): a registry that holds other commands under these ids (a test's stand-ins) keeps them.
 */
function presentFiledHere(): CommandDef[] {
  return sharedCommands.length > 0 ? [presentCommand()] : []
}

/*
 * The keys come and go with the interface, and "Present" is filed anew. Registering a command again keeps its
 * place in the registry.
 */
useUI.subscribe((state, prev) => {
  if (state.appMode === prev.appMode || !getCommand('run.toggle')) return
  registerCommands(splitDefs([...presentFiledHere(), ...boundHere([...sharedCommands, ...registeredViewCommands()])]))
})

/*
 * A view that waits for its card is offered from the moment the card is there, and no longer once it is taken
 * back (`viewHasTab`): the command that opens it gets its key and its place in the palette, the cheat sheet and
 * the menus, and the view's own commands come with it, as does "Play all the work from the start", which plays in the fifth
 * view. Registering a command again keeps its place in the registry.
 */
onFactoryViewsChanged(() => {
  const changed = FACTORY_VIEWS.filter((view) => wasOnStrip.has(view) && wasOnStrip.get(view) !== viewHasTab(view))
  if (changed.length === 0) return
  for (const view of changed) {
    const own = viewLists.get(view)
    if (own) viewCommands.set(view, own.map((def) => gateToView(view, def)))
  }
  const opening = changed.map(viewCommand)
  // "Play all the work from the start" opens Bottleneck: it is offered with that view's tab, and not before (`streamCommand`).
  const stream = changed.includes('bottleneck') ? onlyIn('factory', [streamCommand()]) : []
  sharedCommands = sharedCommands.map((def) => stream.find((made) => made.id === def.id) ?? def)
  // Before the app's own commands are registered there is nothing to make again: `factoryCommands` reads the strip then.
  if (!getCommand('factory.view.build')) return
  const own = changed.flatMap((view) => viewCommands.get(view) ?? []).filter((def) => getCommand(def.id) !== undefined)
  registerCommands(splitDefs([...opening, ...boundHere(stream), ...boundHere(own)]))
})

/**
 * The command that opens a view that was added while the app runs (`factory.view.<id>`): it is there from the
 * moment the view's row is on the list of views (src/ui/factory/viewList.ts) and gone when the row is taken
 * back; made again when the row is replaced by one with another name, and when the view comes onto the strip
 * or leaves it (a view that waits for its card). What each was made from, by the view's id.
 */
const addedMade = new Map<AnyView, string>()
const madeFrom = (view: AnyView): string => `${viewName(view)}\n${viewRow(view)?.about ?? ''}\n${viewHasTab(view)}`

function followAddedViews(): void {
  const rows = allViews().filter((row) => !isBuiltInView(row.view))
  const gone = [...addedMade.keys()].filter((view) => !rows.some((row) => row.view === view))
  for (const view of gone) {
    addedMade.delete(view)
    wasOnStrip.delete(view)
  }
  if (gone.length > 0) {
    const ids = gone.map(viewCommandId)
    unregisterCommands(ids)
    forgetCommandMeta(ids)
  }
  // Before the app's own commands are registered there is nothing to make: `interfaceCommands` reads the list then.
  if (!getCommand('factory.view.build')) return
  const anew = rows.filter((row) => addedMade.get(row.view) !== madeFrom(row.view))
  if (anew.length > 0) registerCommands(splitDefs(anew.map((row) => viewCommand(row.view))))
}
onViewRowsChanged(followAddedViews)
onFactoryViewsChanged(followAddedViews)

/* What key 8 does follows the open view, the part on the stage and what is followed: its title follows them. */
useUI.subscribe((state, prev) => {
  if (state.appMode !== prev.appMode || state.factoryView !== prev.factoryView) retitleFollow()
})
useRun.subscribe((state, prev) => {
  if (state.part !== prev.part || state.run !== prev.run || state.followCase !== prev.followCase) retitleFollow()
})

/* What Shift+M sets the run beside follows the what-if on the stage and what the run is beside: its title follows them. */
useRun.subscribe((state, prev) => {
  if (state.whatIf !== prev.whatIf || state.comparing !== prev.comparing) retitleCompare()
})

/*
 * What Shift+7 makes (`fromHereMakes`) follows what is selected, which is AI factory's reading; the scenario in
 * hand and the steps the document holds for it; and the run on the stage with the piece of work followed in it. Its
 * title follows them.
 */
useUI.subscribe((state, prev) => {
  if (state.selection !== prev.selection || state.appMode !== prev.appMode || state.scenarioId !== prev.scenarioId) retitleFromHere()
})
useRun.subscribe((state, prev) => {
  if (state.run !== prev.run || state.status !== prev.status || state.followCase !== prev.followCase) retitleFromHere()
})
useDoc.subscribe((state, prev) => {
  if (state.doc.factory !== prev.doc.factory) retitleFromHere()
})
// A press on the very shape a story left selected makes it the person's and selects nothing anew: no store says so.
onStorySelectionTaken(retitleFromHere)

/**
 * The block for presenting (2.8), which `commandDefs()` puts at its head, before the tools: the first enabled
 * command on a chord wins, so what is registered first is heard first. Its commands are `presentCommands()` of
 * ../present.ts as they are: presenting runs in both interfaces, so they keep their chords in both, and a
 * change of interface does not register them again.
 */
export function presentingBlock(): CommandDef[] {
  return presentCommands()
}

export function factoryCommands(): CommandDef[] {
  sharedCommands = onlyIn('factory', [...shellCommands(), ...waitsCommands(), ...runCommands(), ...scenarioCommands()])
  return [...interfaceCommands(), ...boundHere(sharedCommands), ...boundHere(registeredViewCommands())]
}
