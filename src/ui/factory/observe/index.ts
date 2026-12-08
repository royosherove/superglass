import { registerViewCommands } from '../../../commands/defs/factory'
import { isTextInput, shortcutLabel } from '../../../commands/registry'
import { useRun } from '../../../factory'
import type { RunState } from '../../../factory'
import { LOOKS } from '../../../factory/observe/looks'
import type { TraceRow } from '../../../factory/observe/trace'
import { observeSaysInSimple } from '../../../factory/words/shellSwitch'
import type { FactoryRun, Seconds } from '../../../model/types'
import { saveJson, savedFields } from '../../../store/browserMemory'
import { leanInUse } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { shownSideTab } from '../../agent/sideTabs'
import { viewOpensOn } from '../../sidePanel/away'
import { registerFactoryView } from '../slots'
import * as actions from './actions'
import { BARS_ORDER, observeCommands } from './commands'
import { ObserveCard } from './ObserveCard'
import { ObserveDock } from './ObserveDock'
import { ObserveExtras } from './ObserveExtras'
import { ObservePanel } from './ObservePanel'
import { caseInHand, listing, reading, startReading, traceOfCase } from './reading'
import { movingPlayhead, startStageLink } from './stageLink'
import { OBSERVE_KEY, REMEMBERED_FIELDS } from './start'
import { useObserve } from './store'
import type { BarsShow, Look } from './store'
import { enterObserve, leaveObserve } from '../traces/store'
import { costUnknown, recordedHint } from '../traces/told'

/**
 * The Observe view of the AI factory interface (docs/design/ai-factory-spec.md, 11; its own design is
 * docs/design/ai-factory-observe.md): what puts its pieces on the screen. Loading this file registers the view's
 * places (the tab, the Trace dock, the card on the stage and the buttons of the playback bar), what it plays and
 * how its dock starts, what happens when the view opens and closes, and its commands. The app loads it by itself
 * (src/app/factoryViews.ts); nothing else imports this folder.
 */

/** `?pick=` looks for the shape in the piece of work in hand, else in the first pieces of work of the run, this many at most. */
const PICK_AMONG = 50

/* ------------------------------------------------------------------ for scripts */

/**
 * Puts the view's handle beside the runtime's, for tests and harness scripts: `window.__arch3d.factory.observe`.
 * The app lays it over the view's pure half (src/app/boot.ts), which is under the same name: `traceOf`, `rowAt`,
 * `sayRow` and the rest of src/factory/observe are there beside these four.
 */
function publish(): void {
  const debug = (globalThis as { __arch3d?: Record<string, unknown> }).__arch3d
  if (!debug) return
  debug.factory = { ...(debug.factory as object | undefined), observe: { useObserve, reading, listing, actions } }
}

/* ------------------------------------------------------------- the URL's options */

interface Options {
  /** `?work=<n>`: follow the n-th piece of work, in the order of entering, and open its trace. */
  work: number | null
  /** `?look=<id>`. */
  look: Look | null
  /** `?bars=time|cost`. */
  bars: BarsShow | null
  /** `?pick=<a shape's name>`: pick its first row. */
  pick: string | null
}

/** The options of this load's address (6.1); null when it has none of them. */
function urlOptions(): Options | null {
  let params: URLSearchParams
  try {
    params = new URLSearchParams(globalThis.location?.search ?? '')
  } catch {
    return null
  }
  const work = Number(params.get('work'))
  const look = params.get('look')
  const bars = params.get('bars')
  const pick = params.get('pick')?.trim().toLowerCase() ?? ''
  const options: Options = {
    work: params.get('work') !== null && Number.isInteger(work) && work >= 1 ? work : null,
    look: look !== null && Object.hasOwn(LOOKS, look) ? (look as Look) : null,
    bars: bars !== null && (BARS_ORDER as readonly string[]).includes(bars) ? (bars as BarsShow) : null,
    pick: pick !== '' ? pick : null,
  }
  return options.work === null && options.look === null && options.bars === null && options.pick === null ? null : options
}

/** What the address can choose of the things this browser remembers. */
type Lent = 'look' | 'bars'

/** Puts back, in what this browser remembers, what it remembered of these fields before the address chose them. */
function putBackRemembered(fields: Iterable<Lent>, before: Record<string, unknown> | null): void {
  const kept = savedFields(OBSERVE_KEY)
  if (!kept) return
  let changed = false
  for (const field of fields) {
    const was = before?.[field]
    if (kept[field] === was) continue
    if (was === undefined) delete kept[field]
    else kept[field] = was
    changed = true
  }
  if (changed) saveJson(OBSERVE_KEY, kept)
}

/**
 * Sets what the address chose, for this load only: what this browser remembers of those fields stays as it
 * was. The store writes everything it remembers whenever one of those things changes, so the fields the
 * address chose are put back after each such write, each until the person chooses that thing themselves: from
 * then on it is theirs, and remembered.
 */
function forThisLoadOnly(fields: readonly Lent[], act: () => void): void {
  const before = savedFields(OBSERVE_KEY)
  const lent = new Set(fields)
  try {
    act()
  } finally {
    putBackRemembered(lent, before)
  }
  // Subscribed after the store's own listener, so it runs after the store has written.
  const stop = useObserve.subscribe((state, prev) => {
    if (REMEMBERED_FIELDS.every((field) => state[field] === prev[field])) return
    for (const field of [...lent]) if (state[field] !== prev[field]) lent.delete(field)
    if (lent.size === 0) stop()
    else putBackRemembered(lent, before)
  })
}

/** The first row at a shape of that name in the trace of a piece of work; null when it never came there. */
function firstRowAt(caseId: number, name: string): TraceRow | null {
  const trace = traceOfCase(caseId)
  if (!trace) return null
  let first: TraceRow | null = null
  for (const row of trace.rows.values()) {
    if (row.station === null || row.title.trim().toLowerCase() !== name) continue
    if (!first || row.start < first.start) first = row
  }
  return first
}

/** `?work=` and `?pick=`, once the run can be read. False while it cannot yet. */
function followAndPick(options: Options): boolean {
  if (useRun.getState().status !== 'ready') return false
  const read = reading()
  if (!read || read.work.length === 0) return false
  if (options.work !== null) {
    const wanted = read.work.find((row) => row.number === options.work)
    if (wanted) actions.openTrace(wanted.case)
  }
  if (options.pick !== null) {
    const inHand = caseInHand()
    const among = inHand !== null ? [inHand] : read.work.slice(0, PICK_AMONG).map((row) => row.case)
    for (const caseId of among) {
      const row = firstRowAt(caseId, options.pick)
      if (!row) continue
      if (inHand === null) actions.openTrace(caseId)
      actions.pick({ case: caseId, row: row.id })
      break
    }
  }
  return true
}

/** The options are for this load only: they are read the first time the view opens, and never again. */
let optionsRead = false
/** Stops waiting for a run that `?work=` and `?pick=` need. */
let stopWaiting: (() => void) | null = null

function readOptions(): void {
  if (optionsRead) return
  optionsRead = true
  const options = urlOptions()
  if (!options) return
  const lent: Lent[] = []
  if (options.look !== null) lent.push('look')
  if (options.bars !== null) lent.push('bars')
  if (lent.length > 0) {
    forThisLoadOnly(lent, () => {
      if (options.look !== null) actions.setLook(options.look)
      if (options.bars !== null) actions.setBars(options.bars)
    })
  }
  if (options.work === null && options.pick === null) return
  const attempt = (): boolean => {
    try {
      return followAndPick(options)
    } catch (error) {
      // An option that cannot be carried out is dropped, and said once: the view opens without it.
      console.error('The Observe view could not carry out the options of the address.', error)
      return true
    }
  }
  if (attempt()) return
  const unsubscribe = useRun.subscribe((state, prev) => {
    if (state.status === prev.status && state.run === prev.run) return
    if (attempt()) stopWaiting?.()
  })
  stopWaiting = () => {
    unsubscribe()
    stopWaiting = null
  }
}

/* ------------------------------------------------------- a run is read whole */

/*
 * Observe reads a run as a record, and everything it shows is "up to the playhead": so a run nobody has watched
 * is read from its end, where the card, the shapes and the tab say what it came to. The view puts the playhead
 * there itself, and that moment is the view's way of reading, not the person's: it follows the run when the run
 * is worked out again, and it is not left to the other views when the view closes.
 *
 * Nobody has watched a run when it is whole, nothing plays and either
 * - it is new to the view (the run it opens on, the run of another scenario, the other part of the scenario,
 *   5.3) and its playhead stands at its very start; or
 * - it took the place of a run whose playhead stood where the view had put it: the factory was changed, the run
 *   was worked out again with other luck or another what-if, or the other part took that playhead over.
 * A run that is being watched, in this view or the one before, keeps its moment. Play at the end starts over,
 * as it does everywhere.
 */

/** A playhead the view itself put at the end of a run. */
interface Put {
  run: FactoryRun
  time: Seconds
}

/** A run that has come onto the stage and has not been looked at yet: it may still be being worked out. */
interface Arrival {
  run: FactoryRun
  /** The playhead as the run came with it. */
  time: Seconds
  /** New to the view: not the run before worked out again. */
  fresh: boolean
  /** The playhead of the run before stood where the view had put it. */
  held: boolean
  /** The run before worked out again: the same scenario and the same part of it. */
  again: boolean
  /** Where the playhead of the run before stood. */
  before: Seconds
}

/** The runs that were looked at for this: a run is put at its end once, and after that its playhead is the person's. */
const seen = new WeakSet<FactoryRun>()
/**
 * Where the view itself put a playhead: one for the run on the stage and, where the store keeps the other part
 * of the scenario with a playhead of its own (5.3), one for that. One is dropped when its run plays, when a run
 * takes its place (the same part of the same scenario, worked out again) and when another scenario is taken in
 * hand. A playhead that is moved and put back is still where the view put it (an export does that).
 *
 * A run that leaves the stage for the other part keeps its place here only when its playhead stood where the
 * view had put it (`leaveForOtherPart`): off the stage nobody can move it, so the record itself says it is still
 * the view's when the store brings it back, whatever the moment reads as then (for a view that tells in steps
 * the store brings a record back at the start of the step it was in, which is before the end the view had put
 * it at).
 */
let put: Put[] = []
let arrival: Arrival | null = null

/** Whether the playhead stands where the view put it: that run is on the stage, at that moment, and nothing plays. */
function stillPut(state: Pick<RunState, 'run' | 'time' | 'playing'>): boolean {
  const mine = put.find((one) => one.run === state.run)
  return mine !== undefined && !state.playing && state.time === mine.time
}

/**
 * What is still the view's once another run is on the stage: the playhead of that very record, should the store
 * have brought it back, and that of the other part of the same scenario. A record that took another's place
 * has that one's playhead, and with another scenario in hand, or no run at all, nothing of the one before is left.
 */
function stillOurs(run: FactoryRun | null): Put[] {
  if (!run || put.some((one) => one.run.scenario.id !== run.scenario.id)) return []
  return put.filter((one) => one.run === run || one.run.part !== run.part)
}

/** Another run has come onto the stage, or none: what the view knew of the playheads is brought up to date. */
function arrive(state: RunState, prev: RunState): void {
  const run = state.run
  const was = prev.run
  const again = was !== null && run !== null && was.scenario.id === run.scenario.id && was.part === run.part
  // The run before may itself not have been looked at yet (two changes in a row): what was known of it goes over.
  const waiting = arrival !== null && arrival.run === was ? arrival : null
  const held = stillPut(prev) || (waiting !== null && waiting.held && !prev.playing)
  const fresh = !again || (waiting !== null && waiting.fresh)
  // The very record, back as the store kept it: its playhead is still where the view put it, as it reads now.
  put = stillOurs(run).map((one) => (one.run === run ? { run: one.run, time: state.time } : one))
  arrival = run ? { run, time: state.time, fresh, held, again, before: prev.time } : null
}

/**
 * The other part of the scenario is asked for (5.3): the record on the stage leaves, and the store keeps it with
 * its playhead. Where that playhead stands somewhere else than the view put it, it is a moment the person chose,
 * and theirs when the record comes back. Asked as the part changes, before the store moves anything: `prev` is
 * the store as it stood then. A record that is not of the part that is left (the other one is still being
 * worked out under it) is not the one that leaves.
 */
function leaveForOtherPart(prev: RunState): void {
  const leaves = prev.run
  if (leaves && leaves.part === prev.part && !stillPut(prev)) put = put.filter((one) => one.run !== leaves)
}

/** Looks at the run that has come onto the stage, once it is whole, and reads it from its end when nobody has watched it. */
function readWhole(): void {
  const { run, status, playing, time, seek } = useRun.getState()
  if (!arrival || !run || arrival.run !== run || status !== 'ready') return
  const { fresh, held, again, before, time: cameAt } = arrival
  arrival = null
  // A record the store kept and brings back (the other part) was looked at when it first came: its moment stands.
  if (seen.has(run)) return
  seen.add(run)
  if (playing || !(run.ended > 0)) return
  // The view's playhead went over to this run: worked out again; or carried to the other part as it was, or as
  // far as that record goes.
  const taken = held && (again || cameAt === before || time === run.ended)
  if (!taken && !(fresh && time === 0)) return
  movingPlayhead(() => seek(run.ended))
  const now = useRun.getState()
  if (now.run === run && now.time > 0) put = [...put.filter((one) => one.run !== run), { run, time: now.time }]
}

/**
 * Back to the start, for the other views: where the person had the playhead before the view moved it (the
 * core's 4.3: "Switching view sets the motion and keeps the moment"). The run counts as not watched when Observe
 * opens again. Left for Basic, the motion is still this view's, time, in which the start is the first step
 * itself; the views that tell in steps had the run before its first step, so the start is said in steps there
 * (a view that moves in time sets its own motion as it opens).
 */
function backToStart(run: FactoryRun): void {
  seen.delete(run)
  movingPlayhead(() => {
    const playback = useRun.getState()
    if (useUI.getState().appMode !== 'factory') playback.setMotion('beats')
    playback.restart()
  })
}

/** Stops waiting for a run that is off the stage with its playhead where the view put it. */
let stopOwed: (() => void) | null = null

/**
 * The view closes. Where the playhead of the run on the stage stands where the view itself put it, it goes back
 * to the start; a moment the person chose (a pick, a step, the ruler, Play) is theirs and stays. A playhead the
 * view put on a run that is off the stage now (the other part of the scenario, which the store keeps) cannot be
 * reached from here: it goes back to the start when that run comes onto the stage again, for the view that
 * opens it. That run is known by its record, not by its moment: the view that opens has set its motion by then,
 * and in steps the store brings a record back at the start of its last step, short of the end it was put at.
 */
function putPlayheadsBack(): void {
  const state = useRun.getState()
  // Also a run that took the view's playhead over and is still being worked out: nobody chose where it stands.
  const mine = stillPut(state) || (arrival !== null && arrival.run === state.run && arrival.held && !state.playing)
  put = put.filter((one) => one.run !== state.run)
  arrival = null
  if (mine && state.run) backToStart(state.run)
  if (put.length === 0 || stopOwed) return
  const unsubscribe = useRun.subscribe((now, prev) => {
    if (now.run === prev.run) return
    // The record the store kept, on the stage again: it left where the view had put it and nobody could move it since.
    const back = !now.playing && put.some((one) => one.run === now.run)
    // Its run is on the stage again, or was worked out again since, or another scenario is in hand: settled.
    put = stillOurs(now.run).filter((one) => one.run !== now.run)
    if (back && now.run) backToStart(now.run)
    if (put.length === 0) stopOwed?.()
  })
  stopOwed = () => {
    unsubscribe()
    stopOwed = null
  }
}

/* ------------------------------------------- the bars of a run with no cost in it */

/** The bars showed cost when a recorded run with no cost in its trace came onto the stage: they show cost again when it leaves. */
let barsWereCost = false

/**
 * A recorded run whose trace carries no cost has nothing for the bars to show by cost (docs/traces.md): they
 * show time while it is on the stage, and what the person had chosen comes back with the next run that has a
 * cost to show. "Bars show cost" is greyed meanwhile, with that reason (./commands).
 */
function barsFollowCost(): void {
  const unknown = costUnknown(useRun.getState().run)
  const { bars } = useObserve.getState()
  if (unknown && bars === 'cost') {
    barsWereCost = true
    actions.setBars('time')
  } else if (!unknown && barsWereCost && useRun.getState().run !== null) {
    barsWereCost = false
    if (bars === 'time') actions.setBars('cost')
  }
}

/* ------------------------------------------------- the keyboard, as the view opens */

/** For so long a text field that has the keyboard as the view opens may still leave the page, in milliseconds; and how often it is looked at. */
const FIELD_WAIT = 1000
const FIELD_EVERY = 16

/**
 * The keyboard goes to the rows of the dock as the view opens, nothing picked (11.3: there the arrows and Enter
 * are the list's, and move no shape on the stage). A dock the person closed stays closed, and the keyboard
 * where it is. It is never taken out of a text field either: someone who is writing keeps the keyboard (the
 * agent's view tool can open the view while they write to it, 5.6), so the letters they type next are not keys
 * of the stage. The palette's own field goes with the palette, a moment after its command opened the view, and
 * the rows get the keyboard then.
 */
function keyboardToRows(): void {
  if (typeof document === 'undefined') return
  const until = Date.now() + FIELD_WAIT
  const look = (): void => {
    const ui = useUI.getState()
    if (ui.appMode !== 'factory' || ui.factoryView !== 'observe' || !ui.dock.observe.open) return
    if (!isTextInput(document.activeElement)) actions.focusRows()
    else if (Date.now() < until) globalThis.setTimeout(look, FIELD_EVERY)
  }
  look()
}

/* --------------------------------------------------------- opening and closing */

let stopReading: (() => void) | null = null
let stopLink: (() => void) | null = null
let stopWhole: (() => void) | null = null

/**
 * The view opens (11.6): the reading and the stage link start, the run on the stage is read from its end when
 * nobody has watched it, and the keyboard goes to the rows of the dock. The motion (time), the part of the
 * scenario, the first run and how the dock starts are the shell's, from what is registered below
 * (src/ui/factory/lifecycle.ts): the dock is as the person left it.
 */
function enter(): void {
  // A playhead the view left on a run that is off the stage is the open view's again.
  stopOwed?.()
  stopReading ??= startReading()
  stopLink ??= startStageLink()
  // A recorded run in hand (docs/traces.md) is Observe's: placed again first where the drawing changed, then on
  // the stage, at the moment it was left at. It is the run the view opens on, so it comes before the view looks
  // at what is on the stage: a record the view has read before keeps the moment it comes with.
  enterObserve()
  const now = useRun.getState()
  arrival = now.run ? { run: now.run, time: now.time, fresh: true, held: false, again: false, before: now.time } : null
  barsFollowCost()
  readWhole()
  stopWhole ??= useRun.subscribe((state, prev) => {
    // Played: that run is being watched, and from here on its moment is the person's.
    if (state.playing && !prev.playing) put = put.filter((one) => one.run !== state.run)
    if (state.part !== prev.part) leaveForOtherPart(prev)
    if (state.run !== prev.run) arrive(state, prev)
    if (state.run !== prev.run) barsFollowCost()
    if (state.run !== prev.run || state.status !== prev.status) readWhole()
  })
  readOptions()

  // The view's own tab comes forward in place of Design; the chat stays where it is, and a panel that a person
  // put away stays away (src/ui/sidePanel/away.ts).
  viewOpensOn('view')
  // One tick later: the app replaces `factory` in its handle when its own import of the runtime resolves.
  globalThis.setTimeout(publish, 0)
  keyboardToRows()
}

/** The view closes: nothing of it stays on the stage. */
function leave(): void {
  // No other view shows a recorded run: it is taken off the stage, and waits in Observe at its moment.
  leaveObserve()
  stopWaiting?.()
  putPlayheadsBack()
  stopWhole?.()
  stopWhole = null
  stopLink?.()
  stopLink = null
  stopReading?.()
  stopReading = null
}

/** What a click does in Observe: the view's sentence of rest. */
const CLICK_SAYS = 'Click a piece of work to follow it, a shape to see what happened there.'

/**
 * That sentence in the simple UI (UI-v2), where the view's tab and its record are closed until they are asked
 * for: it names the key that shows each, as the registry prints it, for as long as that one is not in sight.
 */
function clickSaysInSimple(): string {
  const ui = useUI.getState()
  const tab = { shown: ui.showUI && shownSideTab(ui) === 'view', key: shortcutLabel('factory.panel') }
  return observeSaysInSimple(CLICK_SAYS, tab, { shown: ui.dock.observe.open, key: shortcutLabel('factory.dock') })
}

/** The view's sentence for the status bar, when nothing else has something to say there (11.10): only with a run to read. */
function hint(): string | null {
  const { run } = useRun.getState()
  if (!run) return null
  // A recorded run is told apart whatever is folded or closed (docs/traces.md): when it was recorded, and from which file.
  return recordedHint(run) ?? (leanInUse() ? clickSaysInSimple() : CLICK_SAYS)
}

/** What the Agent tab offers under its message box while Observe is open (12.4). */
const SUGGESTIONS: readonly string[] = ['Why did this take so long?', 'What failed, and where?', 'Where is memory read and written?']

registerFactoryView('observe', {
  Panel: ObservePanel,
  Dock: ObserveDock,
  // Trace starts open, 240 px high (2.1, 11.10): the shell opens it so in a browser that has not chosen, 200 px
  // in a window lower than 800 px, and after that it is as the person left it.
  dock: { open: true, height: 240 },
  Card: ObserveCard,
  Extras: ObserveExtras,
  hint,
  suggestions: SUGGESTIONS,
  enter,
  leave,
  // Observe reads whichever part was on the stage last (2.3), and shows a run the moment it opens (5.3).
  part: 'keep',
  needsRun: true,
})
registerViewCommands('observe', observeCommands())
globalThis.setTimeout(publish, 0)
