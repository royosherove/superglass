import { keyHint, toast } from '../../../commands/context'
import type { ViewCommandDef } from '../../../commands/defs/factory'
import { factoryGraph, graphOfRun, openScenario, runReader, useRun } from '../../../factory'
import type { Station } from '../../../factory/engine/types'
import type { Verdict } from '../../../factory/simulate/types'
import { KEEP_ARRIVING_FIRST, KEEP_ARRIVING_TITLE } from '../../../factory/words/loadTitles'
import { hasLoad } from '../../../model/factory'
import type { ScenarioChange } from '../../../model/types'
import { FACTORY_LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { lucksBlock } from '../lucks/show'
import { focusDock } from '../shell'
import { OPENS_DOCK } from '../shellWords'
import { WHAT_IF_SHOWN, WITHOUT_WHAT_IF_TITLE, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_FOUND_BY, WRITE_WHAT_IF_TITLE } from '../whatIfWords'
import { footNumbers } from './enter'
import { hereFor } from './model/fields'
import { LENGTHS } from './model/presets'
import { resultsText } from './model/text'
import { thingsToTry, verdict } from './model/verdict'
import { changedBy, inForce, isSkipped, linkOf, MOST_LOAD, skipSet, stationsOf } from './model/whatIf'
import type { Target } from './model/whatIf'
import {
  adoptWhatIf,
  canSwap,
  copyWhatIf,
  dropWhatIf,
  goToWaitsMost,
  keepWhatIf,
  onStage,
  push,
  putOnStage,
  resetHere,
  setLength,
  setLoad,
  stepWhatIf,
  swapRuns,
  targetsOfSelection,
  tryChanges,
} from './session'
import { useSimulate } from './store'
import type { ResultsTab } from './store'

/**
 * The Simulate view's own commands (docs/design/ai-factory-spec.md, 10.8). `registerViewCommands` puts them in
 * the group Factory, enables each only while Simulate is open and lists them in the Factory menu's "Simulate"
 * submenu, in the palette and on the cheat sheet, in the order they have here: the rows of 10.8 first, in the
 * table's order, then the commands of the first version that the specification does not list. Those stay
 * and have no chord: the six chords a view may use mean the same in every view (2.6), and in
 * Simulate they are Shift+6 a what-if, Shift+8 and Shift+9 the previous and the next one, Shift+Y where work
 * waits most, Shift+Z the first thing the card offers to try, Shift+Q the numbers of what is selected.
 *
 * A command works nothing out and writes nothing itself: its body is an action of `session.ts` or of
 * `useSimulate`, the same one the card, the panel and the dock call. What a command adds is when it can run
 * and, when it cannot, what to do first. None repeats while its key is held.
 */

/** The title of `simulate.push`, and the name of its button on the bar under the stage (./Extras.tsx). */
export const PUSH_TITLE = 'Double the work that arrives'

/* ------------------------------------------------------------------ why not */

const SELECT_SHAPE = 'Select a shape first'
const SELECT_ANY = 'Select a shape or a connector first'
const SHOW_WHAT_IF_FIRST = 'Show a what-if first'
const COMPARE_RUNS = 'Compare two runs first'

/** Why a command that reads the run cannot: there is none yet. */
function noRun(): string {
  return `There is no run yet. Play the scenario first${keyHint('run.toggle')}`
}

/** The card, the playback bar's buttons, the dock and the panel are all put away with the rest of the interface. */
function onScreen(): boolean {
  return useUI.getState().showUI
}

/** Why a place cannot be asked to take the keyboard: it is hidden with the interface. */
function hidden(): string | undefined {
  return onScreen() ? undefined : `Show the interface first${keyHint('view.ui')}`
}

/* ------------------------------------------------------- the what-if on the stage */

/** A command about the what-if on the stage: it runs with that what-if's id, and asks for one when "No what-if" is there. */
function onStaged(def: Omit<ViewCommandDef, 'run' | 'enabled'>, act: (id: string) => void): ViewCommandDef {
  return {
    ...def,
    run: () => {
      const staged = onStage()
      if (staged) act(staged.id)
    },
    enabled: () => onStage() !== null,
    meta: { ...def.meta, unavailable: SHOW_WHAT_IF_FIRST },
  }
}

/** Why the two runs cannot change places: nothing is compared, or the other run is one that cannot go on the stage. */
function cannotSwap(): string {
  return useRun.getState().comparing === null ? COMPARE_RUNS : 'Compare with a what-if or with “No what-if” first'
}

/* ------------------------------------------------------------- what is selected */

function nothingSelected(): boolean {
  return targetsOfSelection().length === 0
}

/** The selected shapes that are in the run, each with the shape as the engine reads it, by the name that the stage draws. */
function shapesHere(): Array<{ target: Target; station: Station }> {
  const graph = graphAsDrawn(factoryGraph())
  const out: Array<{ target: Target; station: Station }> = []
  for (const target of targetsOfSelection()) {
    const station = 'node' in target ? stationsOf(graph, target)[0] : undefined
    if (station) out.push({ target, station })
  }
  return out
}

/**
 * Whether a number of a shape says anything in a run. A shape that takes no part has none, and a source sends
 * work and does none. How many at once is the number of a shape that works: the line at a waiting place is the
 * line of whoever serves it (R6). How long a visit takes is the diagram's inside the shape when it has one
 * (the core's 3.6).
 */
function says(station: Station, field: 'workers' | 'takes'): boolean {
  if (station.role === 'none' || station.role === 'source') return false
  return field === 'workers' ? station.role === 'work' : station.inner === undefined
}

/**
 * A number of each selected shape as it is in force (the what-if's, else the scenario's, else what is drawn),
 * for the shapes where that number is there: `inForce` is asked, and a shape it has no number for is passed over.
 */
function numbersHere(field: 'workers' | 'takes'): Array<{ target: Target; value: number }> {
  const graph = factoryGraph()
  const scenario = openScenario()
  const staged = onStage()
  const out: Array<{ target: Target; value: number }> = []
  for (const { target, station } of shapesHere()) {
    if (!says(station, field)) continue
    const value = inForce(graph, scenario, staged, target, field)?.value
    if (typeof value === 'number' && Number.isFinite(value)) out.push({ target, value })
  }
  return out
}

/** One more at once. A shape with no limit (0) has nothing to add to. */
const oneMore = (workers: number): number | null => (workers >= 1 && workers < FACTORY_LIMITS.workers ? workers + 1 : null)
/** One fewer at once, and not below one. */
const oneFewer = (workers: number): number | null => (workers >= 2 ? workers - 1 : null)
/** Twice the time a visit takes. */
const twiceAsLong = (takes: number): number | null => (takes > 0 && takes < FACTORY_LIMITS.seconds ? Math.min(FACTORY_LIMITS.seconds, takes * 2) : null)
/** Half the time a visit takes, to the thousandth of a second. */
const halfAsLong = (takes: number): number | null => {
  const half = Math.round(takes * 500) / 1000
  return half > 0 && half < takes ? half : null
}

/** A change for every selected shape whose number can go where `next` takes it. */
function changesHere(field: 'workers' | 'takes', next: (value: number) => number | null): ScenarioChange[] {
  const changes: ScenarioChange[] = []
  for (const { target, value } of numbersHere(field)) {
    const to = next(value)
    if (to !== null) changes.push({ target, set: { [field]: to } })
  }
  return changes
}

/** A label on one line, for a sentence. */
function nameOf(station: Station): string {
  return station.label.replace(/\s+/g, ' ').trim() || 'This shape'
}

/**
 * What to do instead when a selected shape runs the diagram inside it. Work that comes to such a shape goes
 * into that diagram (the core's 3.6): how long a visit takes and how it ends are the inside's, so the card
 * offers neither "takes" nor "Skip it" for the shape, only how many may be inside at once. Undefined when no
 * selected shape is one of those.
 */
function runsInside(): string | undefined {
  const outer = shapesHere().filter(({ station }) => station.inner !== undefined && station.role !== 'source')
  if (outer.length === 0) return undefined
  const open = keyHint('diagram.open')
  return outer.length === 1
    ? `${nameOf(outer[0].station)} runs the diagram inside it. Open it${open} and select a shape in there`
    : `These shapes run the diagrams inside them. Open one${open} and select a shape in there`
}

/** A command that changes one number of the selected shapes in the what-if on the stage (4.1, rules 1 and 2). */
function numberHere(
  def: Omit<ViewCommandDef, 'run' | 'enabled'>,
  field: 'workers' | 'takes',
  next: (value: number) => number | null,
  cannot: string,
): ViewCommandDef {
  return {
    ...def,
    run: () => tryChanges(changesHere(field, next)),
    enabled: () => changesHere(field, next).length > 0,
    meta: {
      ...def.meta,
      unavailable: () => {
        if (shapesHere().length === 0) return SELECT_SHAPE
        // The time a visit takes is the one number a shape with a diagram inside leaves to that diagram.
        return (field === 'takes' ? runsInside() : undefined) ?? cannot
      },
    },
  }
}

/**
 * The selected shapes the card offers "Skip it" for: where a person, an agent or a check works. The card's foot
 * draws that button from the same list (`hereFor(…).buttons`, card/HereFields.tsx), so the command can run
 * exactly where the button stands. Its numbers are Build's (`footNumbers`); a skip is no number.
 */
function skippable(): Array<{ target: Target; station: Station }> {
  const graph = factoryGraph()
  return shapesHere().filter(({ target }) => hereFor(graph, [target]).buttons.some((button) => button.id === 'skip'))
}

/** True when the what-if on the stage skips that shape. */
function isSkippedHere(target: Target): boolean {
  if (!('node' in target)) return false
  const changes = onStage()?.changes ?? []
  return changes.some(
    (change) => 'node' in change.target && change.target.node === target.node && (change.target.diagram ?? null) === (target.diagram ?? null) && isSkipped(change.set),
  )
}

/** Every selected shape that can be skipped is skipped by the what-if on the stage. */
function allSkipped(): boolean {
  const shapes = skippable()
  return shapes.length > 0 && shapes.every(({ target }) => isSkippedHere(target))
}

function toggleSkip(): void {
  const shapes = skippable()
  if (shapes.length === 0) return
  if (shapes.every(({ target }) => isSkippedHere(target))) resetHere(shapes.map(({ target }) => target))
  else tryChanges(shapes.map(({ target, station }) => ({ target, set: skipSet(station) })))
}

/** The selected shapes and connectors that the what-if on the stage changes. */
function changedHere(): Target[] {
  const staged = onStage()
  if (!staged) return []
  const graph = factoryGraph()
  const { stations, links } = changedBy(staged, graph)
  return targetsOfSelection().filter((target) => {
    if ('edge' in target) {
      const link = linkOf(graph, target)
      return link !== null && links.includes(link.id)
    }
    return stationsOf(graph, target).some((station) => stations.includes(station.id))
  })
}

function cannotReset(): string {
  if (nothingSelected()) return SELECT_ANY
  return onStage() === null ? SHOW_WHAT_IF_FIRST : `Select a shape or a connector that the ${WHAT_IF_SHOWN} changes`
}

/* --------------------------------------------------------------------- results */

/** The tabs of Results in their order (3.6). */
const RESULTS_TABS: readonly ResultsTab[] = ['overTime', 'shapes']

/** "Results: next tab": the dock opens on the tab it had; open already, it shows the next one. Either way the keyboard goes into it. */
function nextResults(): void {
  const ui = useUI.getState()
  const simulate = useSimulate.getState()
  if (!ui.dock[ui.factoryView].open) ui.setDock({ open: true })
  else simulate.setTab(RESULTS_TABS[(RESULTS_TABS.indexOf(simulate.tab) + 1) % RESULTS_TABS.length])
  simulate.ask('results')
}

/** "Show the shapes table" (10.4): the dock opens on the one table of shapes, and the keyboard goes into it. */
function showShapes(): void {
  useSimulate.getState().setTab('shapes')
  focusDock()
}

/* ------------------------------------------------------------ on the stage card */

/**
 * Why "Try a change here" cannot put the cursor in the card (10.8), as what to do first; undefined when it can.
 * The card has numbers only for a run of a load (10.3: with no load it is one sentence and "Keep work arriving for the whole run"),
 * and only for a selection Build leads with a number for (`footNumbers`): not for a note or a zone, which take
 * no part in a run, nor for a hand-off that is the only way on, which has no share to change. With nothing
 * selected the command selects the shape to change first, and says itself when there is none.
 */
function cannotTryHere(): string | undefined {
  const off = hidden()
  if (off) return off
  if (!hasLoad(openScenario())) return SEND_STREAM
  const targets = targetsOfSelection()
  if (targets.length === 0) return undefined
  if (useRun.getState().run === null) return noRun()
  if (footNumbers(factoryGraph(), targets).length > 0) return undefined
  return targets.length === 1 ? 'Select a shape or a connector that has a number to change' : 'Select shapes or connectors that share a number to change'
}

/** How long "Try a change here" waits for the shape to change to be selected in the diagram it is in. */
const ARRIVES_WITHIN = 4000
/** Ends that wait, while one is under way. */
let endWait: (() => void) | null = null

/**
 * "Try a change here" (10.8): the cursor goes to the card's numbers for what is selected. With nothing
 * selected the shape to change is selected first (10.3: where work waits most, and for a line in a waiting
 * place whoever serves it); when there is none, `goToWaitsMost` has said why and nothing is asked of the card.
 * The card is left folded as it is: its short form holds the numbers of the selection too.
 *
 * A shape to change that is in another diagram is selected only once that diagram is open, which is the app's
 * own move and takes about half a second: the card is asked when the selection arrives there, so that one press
 * does the whole row. A shape the person selects meanwhile in the diagram they were in is theirs, and nothing
 * is asked for it; nor is anything asked once the view has been left.
 */
function numbersOnCard(): void {
  endWait?.()
  const ask = (): void => useSimulate.getState().ask('here')
  if (!nothingSelected()) return ask()
  const from = useDoc.getState().doc.openDiagramId ?? null
  goToWaitsMost()
  if (!nothingSelected()) return ask()
  const stop = useUI.subscribe((state, before) => {
    if (state.selection === before.selection || state.selection.nodeIds.length + state.selection.edgeIds.length === 0) return
    endWait?.()
    const elsewhere = (useDoc.getState().doc.openDiagramId ?? null) !== from
    if (elsewhere && state.appMode === 'factory' && state.factoryView === 'simulate') ask()
  })
  const timer = globalThis.setTimeout(() => endWait?.(), ARRIVES_WITHIN)
  endWait = () => {
    stop()
    globalThis.clearTimeout(timer)
    endWait = null
  }
}

/** The card's own button for the list of what-ifs carries this mark (card/); the tab's "+" this class (panel/). */
const CARD_LIST = '[data-sim-whatifs]'
const TAB_LIST = 'button.sim-panel-plus'

/**
 * "What if…" (10.8): the list of the tab's "+" opens at the card, which hears the asking and opens it at its
 * own button. While the card has no such button on the screen (a scenario with no load, a card that is not
 * drawn) the Simulate tab is shown and its "+" opens the same list, as the keyboard opens a menu: after the
 * event that asked, because a palette or a menu that ran the command is still closing and would take the
 * keyboard back. Where neither has a "+" there is nothing to simulate, and the command says so (`nothingToChange`).
 */
function listWhatIfs(): void {
  const page = globalThis.document
  if (page?.querySelector(CARD_LIST)) {
    useSimulate.getState().ask('whatIfs')
    return
  }
  useUI.getState().setSidePanel('view')
  globalThis.setTimeout(() => {
    const plus = page?.querySelector<HTMLButtonElement>(TAB_LIST)
    if (plus && !plus.disabled && plus.getAttribute('aria-expanded') !== 'true') plus.click()
  }, 0)
}

/**
 * Why there is no list of what-ifs to open: nothing is drawn, or nothing that is drawn takes part in a run. The
 * card then says "Nothing to simulate yet" or "Nothing here takes part in a run" and the tab "Nothing to try a
 * change on yet" (panel/Panel.tsx): neither has a "+". Undefined where there is one.
 */
function nothingToChange(): string | undefined {
  const { stations } = factoryGraph()
  if (stations.size === 0) return 'Draw a factory first'
  for (const station of stations.values()) if (station.role !== 'none') return undefined
  return 'Draw a shape that takes part in a run first'
}

/**
 * The first thing the card offers to try that makes a what-if (10.5), as the card reads it; null when it offers
 * none. Of a scenario with no load it offers none: the lead is on the stage alone, nothing queues, and the
 * card's one button is "Keep work arriving for the whole run" (10.3), so a wait of the lead's own is not something to try a change on.
 */
function firstTry(): ScenarioChange[] | null {
  const { run } = useRun.getState()
  const scenario = openScenario()
  if (!run || !hasLoad(scenario)) return null
  // With the record's reader, as the card asks: where a bottleneck limits what gets done, the first is for it (R1).
  const tries = thingsToTry(run, factoryGraph(), { scenario, whatIf: onStage() }, runReader())
  return tries.find((one) => one.changes !== undefined && one.changes.length > 0)?.changes ?? null
}

/** The verdicts of a run that keeps up with its work (10.5): all of what is listed ended, or a stream is kept up with. */
const KEEPS_UP: readonly Verdict['kind'][] = ['keepsUp', 'littleToSpare', 'allDone']

/**
 * What "Try the card’s first suggestion" says when the card offers nothing (10.8): that the
 * run keeps up with room to spare, only where the run of a load keeps up. Elsewhere that would not be so, and it
 * says only that there is nothing to try: of a scenario with no load, whose one piece of work has nothing to
 * keep up with however it ended, and of a run that does not keep up (one that stops moving, one that nothing
 * finished in).
 */
function nothingToTry(): string {
  const { run } = useRun.getState()
  const reader = runReader()
  const keepsUp = hasLoad(openScenario()) && run !== null && reader !== null && KEEPS_UP.includes(verdict(run, factoryGraph(), reader).kind)
  return keepsUp ? 'Nothing to try: the run keeps up with room to spare.' : 'Nothing to try here.'
}

/** "Try the card’s first suggestion" (10.8): the card's first "Try" makes its what-if; with none, the command says so. */
function tryFirst(): void {
  const changes = firstTry()
  if (changes) tryChanges(changes)
  else toast(nothingToTry())
}

/* -------------------------------------------------------------------- the load */

const LENGTH_TITLES: Record<(typeof LENGTHS)[number]['id'], string> = {
  day: 'Run for a working day',
  fullDay: 'Run for a day and a night',
  week: 'Run for a working week',
  fullWeek: 'Run for a whole week',
  month: 'Run for a month',
  untilDone: 'Run until the work is done',
}

const LENGTH_HINTS: Record<(typeof LENGTHS)[number]['id'], string> = {
  day: '8 hours',
  fullDay: '24 hours',
  week: '5 days',
  fullWeek: '7 days',
  month: '30 days',
  untilDone: 'However long what is listed takes',
}

function sendsListed(): boolean {
  return openScenario().load === 'one'
}

/**
 * Why the load cannot be pushed: a scenario that sends only what it lists has no stream to double (4.6). And why
 * the card has no numbers to try a change on: with no load it is one sentence and "Keep work arriving for the whole run" (10.3).
 */
const SEND_STREAM = KEEP_ARRIVING_FIRST
/** The title of `simulate.load.listed`; the length that needs it says it with "first". */
const SEND_LISTED = 'Send only the work this scenario lists'

/**
 * The length the run of the scenario in hand has, as the panel's "Runs for" says it (panel/LoadSection.tsx): a
 * scenario with no length of its own runs until what it lists is done, and a stream, which has no end of its
 * own, for a working day. Null for a length that is none of the list's.
 */
function lengthInForce(): (typeof LENGTHS)[number]['id'] | null {
  const scenario = openScenario()
  const { lasts } = scenario.clock
  if (!(lasts > 0)) return scenario.load === 'one' ? 'untilDone' : 'day'
  return LENGTHS.find((length) => length.lasts === lasts)?.id ?? null
}

function lengthCommands(): ViewCommandDef[] {
  return LENGTHS.map(({ id }): ViewCommandDef => {
    const def: ViewCommandDef = {
      id: `simulate.length.${id}`,
      title: LENGTH_TITLES[id],
      keywords: 'runs for length long clock duration time load',
      run: () => setLength(id),
      checked: () => lengthInForce() === id,
      meta: { hint: LENGTH_HINTS[id] },
    }
    // A stream has no end of its own: only a scenario that sends what it lists can run until that is done.
    return id === 'untilDone' ? { ...def, enabled: sendsListed, meta: { ...def.meta, unavailable: `${SEND_LISTED} first` } } : def
  })
}

/* -------------------------------------------------------------------- the card */

/**
 * The card is in its short form. It opens in it (10.3), and after that the fold is the person's: the store
 * keeps it (`cardFolded`), and anything but an unfold of theirs reads as folded.
 */
function cardIsFolded(): boolean {
  return useSimulate.getState().cardFolded !== false
}

/**
 * Why the results cannot be copied right now: there is no run, or the run or the record it is compared with is
 * still being worked out, and the card itself then shows its last numbers dimmed. Undefined when they can.
 */
function notWhole(): string | undefined {
  const { run, status, comparing } = useRun.getState()
  if (!run || status === 'none') return noRun()
  const awaited = comparing !== null && comparing.what !== 'kept' && comparing.run === null
  return status !== 'ready' || awaited ? 'The run is still being worked out' : undefined
}

/**
 * The results as text (10.9), in the pure half's words (`resultsText`): the run on the stage, the what-if on
 * it, the run it is compared with when that is a record (a kept run has only its totals), and the document for
 * the load in words and the shapes that run on usual numbers. Null while there is no run to say anything of.
 *
 * The bottleneck the runtime holds (`useRun.constraint`, ai-factory-toc.md, T6.2 and T9.4) goes with it, so that
 * "Worth a look" lists the findings about it after the others, as the entry "The results" of the export dialog,
 * the trace and the bottleneck's own text do. It is the bottleneck of the scenario's
 * load: handed in with a record of the load and never with the lead's, of which no bottleneck is read.
 */
function resultsAsText(): string | null {
  const { run, comparing, constraint } = useRun.getState()
  const reader = runReader()
  if (!run || !reader) return null
  return resultsText(run, graphOfRun(), reader, {
    was: comparing?.run ?? null,
    whatIf: onStage(),
    doc: useDoc.getState().doc,
    ...(run.part === 'load' && constraint ? { constraint } : {}),
    ...lucksBlock(),
  })
}

async function copyResults(): Promise<void> {
  const text = resultsAsText()
  if (text === null) return
  try {
    await navigator.clipboard.writeText(text)
    toast('Copied the results as text.', 'success')
  } catch {
    toast('The results could not be copied: this browser does not let a page write to the clipboard.', 'error')
  }
}

/* ---------------------------------------------------------------- the commands */

/** The commands of 10.8 in the table's order, then the first version's that stay without a chord. */
export function simulateCommands(): ViewCommandDef[] {
  return [
    {
      id: 'simulate.here',
      title: 'Try a change here',
      keys: ['Shift+Q'],
      keywords: 'what-if change numbers edit card at once takes selection shape connector',
      run: numbersOnCard,
      enabled: () => cannotTryHere() === undefined,
      meta: {
        hint: () => (nothingSelected() ? 'Selects the shape to change, then its numbers on the card' : 'The numbers of what is selected, on the card'),
        unavailable: cannotTryHere,
      },
    },
    {
      id: 'simulate.bottleneck',
      title: 'Go to where work waits most',
      keys: ['Shift+Y'],
      keywords: 'bottleneck line longest wait slowest find select shape change',
      run: goToWaitsMost,
      enabled: () => useRun.getState().run !== null,
      meta: { hint: 'Again: the next, up to the fifth', unavailable: noRun },
    },
    {
      id: 'simulate.whatIf.new',
      title: 'What if…',
      keys: ['Shift+6'],
      keywords: 'what-if new add create make empty ready-made preset list experiment try',
      run: listWhatIfs,
      enabled: () => onScreen() && nothingToChange() === undefined,
      meta: { hint: 'An empty what-if, or a ready-made one for the whole factory', unavailable: () => hidden() ?? nothingToChange() },
    },
    // The two that step through the what-ifs run with none to step through, and say so themselves
    // (`stepWhatIf`: "This scenario has no what-if yet."). Neither is ever greyed in this view, so neither key
    // is ever read as the plain digit, which is the lens (9) and what is followed (8).
    {
      id: 'simulate.whatIf.previous',
      title: 'Previous what-if',
      keys: ['Shift+8'],
      keywords: 'before back cycle stage',
      run: () => stepWhatIf(-1),
      meta: { hint: 'Before the first comes “No what-if”' },
    },
    {
      id: 'simulate.whatIf.next',
      title: 'Next what-if',
      keys: ['Shift+9'],
      keywords: 'after forward cycle stage',
      run: () => stepWhatIf(1),
      meta: { hint: 'After the last comes “No what-if”' },
    },
    {
      id: 'simulate.try',
      title: 'Try the card’s first suggestion',
      keys: ['Shift+Z'],
      keywords: 'offer suggestion fix one more at once let go lets go free its place card do',
      run: tryFirst,
      enabled: () => useRun.getState().run !== null,
      meta: { hint: 'What the card offers under its verdict, as a what-if', unavailable: noRun },
    },
    {
      id: 'simulate.whatIf.none',
      title: WITHOUT_WHAT_IF_TITLE,
      keywords: 'baseline without scenario alone stage off',
      run: () => putOnStage(null),
      checked: () => onStage() === null,
      meta: { hint: 'The scenario as it is: no what-if is shown' },
    },
    {
      ...onStaged({ id: 'simulate.whatIf.rename', title: 'Rename the what-if', keywords: 'name title call' }, () => useSimulate.getState().ask('name')),
      enabled: () => onScreen() && onStage() !== null,
      meta: { unavailable: () => hidden() ?? SHOW_WHAT_IF_FIRST },
    },
    onStaged({ id: 'simulate.whatIf.delete', title: 'Delete the what-if', keywords: 'remove erase discard' }, dropWhatIf),
    onStaged(
      {
        id: 'simulate.whatIf.adopt',
        title: WRITE_WHAT_IF_TITLE,
        keywords: `${WRITE_WHAT_IF_FOUND_BY} keep change real`,
        meta: { hint: WRITE_WHAT_IF_DOES },
      },
      adoptWhatIf,
    ),
    {
      id: 'simulate.here.reset',
      title: 'Take this shape’s changes out of the what-if',
      keywords: 'reset undo remove change what-if drawn',
      run: () => resetHere(changedHere()),
      enabled: () => changedHere().length > 0,
      meta: { hint: `Takes the changes of what is selected out of the ${WHAT_IF_SHOWN}`, unavailable: cannotReset },
    },
    {
      id: 'simulate.load.stream',
      title: KEEP_ARRIVING_TITLE,
      keywords: 'load work arrives sources keep sending many',
      run: () => setLoad('stream'),
      checked: () => openScenario().load === 'stream',
      meta: { hint: 'The sources keep sending' },
    },
    {
      id: 'simulate.load.listed',
      title: SEND_LISTED,
      keywords: 'load work arrives bursts one single',
      run: () => setLoad('one'),
      checked: sendsListed,
      meta: { hint: 'What the scenario lists, and nothing else' },
    },
    ...lengthCommands(),
    {
      id: 'simulate.shapes',
      title: 'Show the shapes table',
      keywords: 'dock results table rows arrived finished line waited busy cost open',
      run: showShapes,
      meta: { hint: OPENS_DOCK },
    },
    {
      id: 'simulate.card',
      title: 'Fold or unfold the scorecard',
      keywords: 'card short long collapse expand more rows',
      run: () => useSimulate.getState().foldCard(!cardIsFolded()),
      enabled: onScreen,
      checked: () => !cardIsFolded(),
      meta: { unavailable: hidden },
    },
    {
      id: 'simulate.copy',
      title: 'Copy the results as text',
      keywords: 'clipboard scorecard result share paste verdict',
      run: copyResults,
      enabled: () => notWhole() === undefined,
      meta: { hint: 'The verdict, the rows and what is worth a look', unavailable: notWhole },
    },

    // What the first version has beyond 10.8. Each still does what it did; none has a chord any more.
    {
      id: 'simulate.push',
      title: PUSH_TITLE,
      keywords: 'load double stress more arrivals rate fill up what-if',
      run: push,
      // Pushing doubles what the sources send. With only what is listed arriving they send nothing.
      enabled: () => !sendsListed(),
      meta: { hint: `Again: twice that, up to ${MOST_LOAD} times`, unavailable: SEND_STREAM },
    },
    {
      id: 'simulate.swap',
      title: 'Swap the two runs',
      keywords: 'exchange compare was other run stage',
      run: swapRuns,
      enabled: canSwap,
      meta: { hint: 'The run compared with becomes the one shown', unavailable: cannotSwap },
    },
    {
      id: 'simulate.compare.with',
      title: 'Compare with…',
      keywords: 'against other run was what-if kept as drawn',
      run: () => {
        useUI.getState().setSidePanel('view')
        useSimulate.getState().ask('compare')
      },
      enabled: onScreen,
      meta: { hint: 'In the Simulate tab', unavailable: hidden },
    },
    {
      id: 'simulate.results.next',
      title: 'Results: next tab',
      keywords: 'dock charts over time shapes table open',
      run: nextResults,
      enabled: onScreen,
      meta: { hint: `${OPENS_DOCK} when it is closed`, unavailable: hidden },
    },
    onStaged({ id: 'simulate.whatIf.duplicate', title: 'Duplicate the what-if', keywords: 'copy clone another', meta: { hint: 'The copy is shown' } }, copyWhatIf),
    onStaged(
      {
        id: 'simulate.whatIf.keep',
        title: 'Keep the what-if’s changes in this scenario',
        keywords: 'keep move changes load situation',
        meta: { hint: 'Its changes become the scenario’s own' },
      },
      keepWhatIf,
    ),
    numberHere(
      { id: 'simulate.here.more', title: 'One more working at the same time here', keywords: 'worker capacity add reviewer parallel at once' },
      'workers',
      oneMore,
      'Select a shape that works on a limited number at once',
    ),
    numberHere(
      { id: 'simulate.here.fewer', title: 'One fewer working at the same time here', keywords: 'worker capacity remove reviewer parallel at once' },
      'workers',
      oneFewer,
      'Select a shape that works on more than one at once',
    ),
    numberHere(
      { id: 'simulate.here.slower', title: 'Twice as slow here', keywords: 'takes longer time double slow model' },
      'takes',
      twiceAsLong,
      'Select a shape whose work takes time',
    ),
    numberHere(
      { id: 'simulate.here.faster', title: 'Twice as fast here', keywords: 'takes shorter time half quick model' },
      'takes',
      halfAsLong,
      'Select a shape whose work takes time',
    ),
    {
      id: 'simulate.here.skip',
      title: 'Skip this shape',
      keywords: 'pass through without bypass no review remove step',
      run: toggleSkip,
      enabled: () => skippable().length > 0,
      checked: allSkipped,
      meta: {
        hint: 'Again: not skipped',
        unavailable: () => (shapesHere().length === 0 ? SELECT_SHAPE : (runsInside() ?? 'Select a shape where a person, an agent or a check works')),
      },
    },
  ]
}
