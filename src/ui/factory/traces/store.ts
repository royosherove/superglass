import { create } from 'zustand'
import { toast } from '../../../commands/context'
import { shortcutLabel } from '../../../commands/registry'
import { useExportRun } from '../../../export/dialog/run'
import { factoryGraph, openScenario, useRun } from '../../../factory'
import type { RunState } from '../../../factory'
import type { FactoryGraph } from '../../../factory/engine'
import { isRefusal, placeTrace, recordOf, sayElsewhere, sayGone, sayRecorded, sayStillPlaced, stillPlaced, TRACE_NAMES_FACT } from '../../../factory/traces'
import type { Placing, PlacingRow, TraceFile, TraceListed, TraceReading, TraceReport } from '../../../factory/traces'
import type { FactoryRun, Seconds, StationId } from '../../../model/types'
import { recordedInHandBy } from '../../../remote/recordedInHand'
import { useDoc } from '../../../store/docStore'
import { isBuiltInView, useUI } from '../../../store/uiStore'
import { leaveBreakpointsToPerson } from '../../breakpoints/leftToPerson'
import { FACTORY_VIEW_INFO, viewName } from '../views'
import { isRowLeftOut, leftOutNow } from './keep'

/**
 * The recorded run in hand (docs/traces.md): the trace file a person opened last, placed on the open document,
 * and its record. One at a time; opening another lets this one go, and so does another document. What is kept is
 * the parsed file (its spans as the reader read them, never its text), the table of names as it was answered,
 * the record and the reader's report of it. Nothing here is saved and nothing is sent anywhere.
 *
 * A recorded run is Observe's: it is shown only while Observe is the open view. Where the runtime can take a
 * record (`onStage()`), it is ON THE STAGE there (`useRun.load`): Observe's `enter` hands it in, at the moment it
 * was left at, and its `leave` takes it off again (`useRun.unload`), so that the view that opens shows the
 * scenario as it always does; one toast says where the recorded run waits. Where the runtime lets it go by itself
 * (another scenario taken in hand), it stays in hand, not shown, until "Show the recorded run".
 *
 * Where the runtime takes no record, the record is set BESIDE the scenario's own run
 * (`useRun.compare({ run, name })`), and Observe's `leave` ends that comparison. It stays beside the run for as
 * long as the person has it shown: where the runtime lets it go by its own rule (a run of the other part comes to
 * stand: the comparison follows the part), it is set beside again; only the person's "Stop comparing", a
 * comparison with something else, and another scenario taken in hand leave it not shown.
 *
 * The record takes the place of whatever the run was compared with ("No what-if" beside a what-if on the stage,
 * the factory as drawn, a kept run), and the runtime reads a comparison that is ended as the person's "Stop
 * comparing". So what stood there is remembered (`displaced`) and asked of the runtime again where this seat ends
 * the record's comparison for good: every other view shows the scenario as it always does.
 *
 * When the drawing changes under it, the trace is placed again with the same choices: a fingerprint of what
 * placing reads (`drawingPrint`) says when. Never the graph's `basis`, and not a shape's place: a drag costs
 * nothing.
 */

/** The person's word for rows of the table: a shape, or null for no shape, by a row's key. */
export type Choices = ReadonlyMap<string, StationId | null>

export interface TraceInHand {
  /** The file as it was read. */
  file: TraceFile
  /** What the person chose in the table, in this session. */
  choices: Choices
  /** The table as it stands on the drawing now. */
  placing: Placing
  /** The record; null while nothing of the file is placed on the drawing as it now is. */
  run: FactoryRun | null
  /** What the reader says of it: the counts, the names, what was left out. */
  report: TraceReport
  /** The one run of the file that is shown alone ("This piece of work alone"), by its trace's id; null: the whole file. */
  only: string | null
  /** The runs of the file as its whole record lists them: which piece of work of that record is which trace. */
  runs: readonly TraceListed[]
  /** The document it is placed on, and the fingerprint of what placing read of its drawing. */
  docId: string
  print: string
  /**
   * The person has it shown: false once they stopped comparing with it or compared with something else, and once
   * another scenario was taken in hand and the runtime let it go, until "Show the recorded run".
   */
  shown: boolean
  /**
   * It was opened from a run file saved from Superglass ("Save this run as a file"): the record as it was written.
   * There is no trace behind it, so nothing is placed again, there is no table to answer and no one run of it to
   * show alone. `file` then stands for the file the record names, with no span in it, `placing` holds the table
   * as it was applied when the record was made, and what the drawing has lost of it is said (`saidOfSaved`).
   */
  saved: boolean
}

/** A file that was read and waits for the table's answer, or the trace in hand whose table is open again. */
export interface Asking {
  /** Another number for every asking: the dialog starts afresh with each. */
  id: number
  file: TraceFile
  /** The choices the table starts with. */
  choices: Choices
  /** True for "Names of this trace…": the trace in hand, not a new file. */
  again: boolean
  /** The row the table opens at ("Place…"), by its key. */
  at: string | null
}

/** The last file that was not read: the reader's sentence, and the file's shape with no value of it. */
export interface Refused {
  say: string
  shape: string
}

export interface TracesState {
  inHand: TraceInHand | null
  asking: Asking | null
  refused: Refused | null
}

export const useTraces = create<TracesState>(() => ({ inHand: null, asking: null, refused: null }))

// What an agent may do to a breakpoint turns on whether a recorded run is in hand, shown or not: said where it is asked.
recordedInHandBy(() => useTraces.getState().inHand !== null)
// As a recorded run comes in hand, it finds the breakpoints of the person alone.
useTraces.subscribe((now, before) => {
  if (now.inHand !== null && before.inHand === null) leaveBreakpointsToPerson()
})

let askings = 0

/** Puts a file before the person: the table is asked. */
export function ask(asking: Omit<Asking, 'id'>): void {
  useTraces.setState({ asking: { ...asking, id: ++askings }, refused: null })
}

/* ------------------------------------------------------------ the drawing */

/**
 * The fingerprint of what placing reads of a drawing: the shapes that take part (their ids, texts, concepts and
 * the fact "Trace names") and the connectors (their ends and kinds). The same text, the same placing.
 */
export function drawingPrint(graph: FactoryGraph): string {
  const parts: string[] = []
  for (const [id, station] of graph.stations) {
    if (station.role === 'none') continue
    const kept = station.facts?.[TRACE_NAMES_FACT]
    parts.push(['s', id, station.label, station.concept ?? '', typeof kept === 'string' ? kept : ''].join('\n'))
  }
  for (const [id, link] of graph.links) parts.push(['c', id, link.from, link.to, link.role, link.fromInside ?? '', link.toInside ?? ''].join('\n'))
  return parts.join('\n\n')
}

/** A file placed on the drawing as it stands, with these choices, and its record: what the table and the store both read. */
export interface Placed {
  placing: Placing
  run: FactoryRun | null
  /** Null only where the reader refuses and says no counts. */
  report: TraceReport | null
  /** The reader's sentence where no record was made. */
  refusal: string | null
  print: string
}

export function placeOn(file: TraceFile, choices: Choices, graph: FactoryGraph = factoryGraph(), only: string | null = null): Placed {
  const { doc } = useDoc.getState()
  // What this browser remembers as left with no shape, but for a name a shape's fact keeps: the fact wins, and
  // the name is forgotten here. A remembered ROW is a word of "no shape" for that row alone (a tool, not a step
  // that is spelled the same), handed in as the table's words are; the table's own word for a row wins over it.
  // A bare name of an older sitting is handed in as the reader takes names that were left out before.
  const remembered = leftOutNow(doc.id, graph)
  const said = new Map<string, StationId | null>()
  for (const entry of remembered) if (isRowLeftOut(entry)) said.set(entry, null)
  for (const [key, shape] of choices) said.set(key, shape)
  const placing = placeTrace(file, graph, { choices: said, leftOut: remembered.filter((entry) => !isRowLeftOut(entry)) })
  // One run of the file alone has its own 0 and plays over the time it really took.
  const reading = recordOf(file, placing, graph, doc, only === null ? undefined : { only })
  const print = drawingPrint(graph)
  if (isRefusal(reading)) return { placing, run: null, report: reading.report ?? null, refusal: reading.say, print }
  return { placing, run: reading.run, report: reading.report, refusal: null, print }
}

/* ------------------------------------------------------------ on the stage */

function observeOpen(): boolean {
  const ui = useUI.getState()
  return ui.appMode === 'factory' && ui.factoryView === 'observe'
}

/** Set by a test of the way a record is set beside the scenario's own run: what a runtime that takes no record leaves. */
let besideOnly = false

/**
 * Whether the runtime can take a record onto the stage: the one place that asks (./open passes it on). It can
 * where `useRun` has `load`; what must stand behind a yes is below: Observe's `leave` takes the record off again,
 * one toast says where it waits, and the moment it was left at is kept.
 */
export function onStage(): boolean {
  return !besideOnly && typeof (useRun.getState() as { load?: unknown }).load === 'function'
}

/** For tests: `true` makes `onStage()` answer no, as before the runtime could take a record. */
export function showBesideOnly(on: boolean): void {
  besideOnly = on
}

/** What a toast says where the runtime cannot read the record on the drawing as it stands (its `load` answers no). */
export const NOT_READ_HERE = 'This recorded run cannot be shown on the drawing as it stands.'

/** True while the record in hand is the run on the stage. */
export function isOnStage(state: Pick<RunState, 'run' | 'handed'> = useRun.getState()): boolean {
  const run = useTraces.getState().inHand?.run ?? null
  return run !== null && state.handed && state.run === run
}

/** A record this module takes off the stage itself was not let go by the runtime. */
let ending = false

/**
 * The moment the record was left at when Observe closed, and the piece of work that was followed: back in
 * Observe it is on the stage again at that moment. Null: it has not been left, or the moment was given back.
 */
let leftAt: { time: Seconds; work: number | null } | null = null

/**
 * Hands the record in hand to the runtime, while Observe is open and the person has it shown. `keep`: the moment
 * stays (the same trace placed again on a drawing that changed). Where the runtime answers no, the record cannot
 * be read on this drawing: it stays in hand, not shown, and one toast says so.
 */
function putOnStage(keep: boolean): boolean {
  const hand = useTraces.getState().inHand
  if (!hand || !hand.run || !hand.shown || !observeOpen()) return false
  if (isOnStage()) return true
  if (useRun.getState().load(hand.run, { keep })) return true
  useTraces.setState({ inHand: { ...hand, shown: false } })
  toast(NOT_READ_HERE, 'error')
  return false
}

/**
 * Takes the record in hand off the stage, if it is the run there. `ask`: Observe stays open, so the scenario's
 * own run is asked for (the runtime asks for none by itself after a record).
 */
function takeOff(ask: boolean): void {
  if (!isOnStage()) return
  ending = true
  try {
    useRun.getState().unload()
  } finally {
    ending = false
  }
  if (ask && observeOpen()) useRun.getState().ensure()
}

/** Shows the record in hand where the runtime lets it be shown: on the stage, else beside the scenario's own run. */
function show(keep = false): void {
  if (onStage()) putOnStage(keep)
  else setBeside()
}

/**
 * True while an export is under way: a capture leaves Observe and comes back. `useUI.exporting` alone does not
 * say it: a capture of the results opens their view BEFORE it sets that flag (only a story's sets it first),
 * and the export that runs says so from before its first step to after its last.
 */
function exporting(): boolean {
  return useUI.getState().exporting || useExportRun.getState().phase === 'running'
}

/**
 * What the view that opens says once, while a recorded run waits in Observe: only when another view of AI
 * factory is open now and nothing is exporting (a capture leaves Observe and comes back).
 */
function sayWaiting(): void {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.factoryView === 'observe' || exporting()) return
  const observe = FACTORY_VIEW_INFO.observe
  toast(sayElsewhere({ view: isBuiltInView(ui.factoryView) ? FACTORY_VIEW_INFO[ui.factoryView].name : viewName(ui.factoryView), scenario: openScenario().name, chord: shortcutLabel(observe.command) ?? 'Shift+4' }))
}

/* ---------------------------------------------------- beside the scenario */

/** What the record is called beside the scenario's run: "Recorded 21 Nov, 14:02 UTC", the words that tell it apart everywhere. */
export function besideName(report: Pick<TraceReport, 'recorded'>): string {
  return sayRecorded(report.recorded)
}

/** True while the record in hand is the one set beside the run on the stage. */
export function isBeside(comparing: { run: FactoryRun | null } | null = useRun.getState().comparing): boolean {
  const run = useTraces.getState().inHand?.run ?? null
  return run !== null && comparing !== null && comparing.run === run
}

/**
 * The run that has just come to stand whole on the stage, with the record beside it and of the other part than
 * the record's. The runtime lets such a record go in that same turn (`refreshBaseline` in the runtime: "the
 * comparison follows the part"), and a trace's record is always of the load: so beside a run of the lead it is
 * let go whenever that run is worked out again. That stop is the runtime's own, not the person's.
 */
let owed: FactoryRun | null = null

/** The scenario whose run the record was last seen beside: its id and its name (the copy of a built-in scenario keeps its name). */
let besideFor: { id: string; name: string } | null = null

function scenarioNow(): { id: string; name: string } {
  const { id, name } = openScenario()
  return { id, name }
}

/**
 * What the run on the stage was compared with when the record took that place. `off`: nothing, by the person's
 * word (a what-if stood on the stage with its run whole and was compared with nothing: the runtime sets "No
 * what-if" beside such a run unasked, unless the person turned comparing off). `nothing`: nothing was compared.
 */
type Displaced =
  | { what: 'asDrawn' | 'noWhatIf' | 'off' | 'nothing' }
  | { what: 'whatIf' | 'kept'; id: string }
  | { what: 'run'; run: FactoryRun; name: string }

/** What is owed back to the run when the record leaves its place; undefined while the record has taken no place. */
let displaced: Displaced | undefined

function comparedWith(): Displaced {
  const { comparing, whatIf, run, status } = useRun.getState()
  if (comparing === null) return whatIf !== null && status === 'ready' && run?.whatIf?.id === whatIf ? { what: 'off' } : { what: 'nothing' }
  if (comparing.what === 'asDrawn' || comparing.what === 'noWhatIf') return { what: comparing.what }
  if (comparing.what === 'kept') return { what: 'kept', id: comparing.summary.id }
  if (comparing.what === 'whatIf') return typeof comparing.whatIf === 'string' ? { what: 'whatIf', id: comparing.whatIf } : { what: 'nothing' }
  // A record another hand set beside the run ("Before my last change"), as it was given. Never a recorded run.
  return comparing.run !== null && comparing.run.source !== 'recorded' ? { what: 'run', run: comparing.run, name: comparing.name } : { what: 'nothing' }
}

/**
 * Asks the runtime again for what the record took the place of, through the runtime's own action: called where
 * this seat has ended the record's comparison for good (Observe is left, the recorded run is closed, nothing of
 * the trace is placed any more). A comparison made since then stands, and so does the person's own stop: the
 * runtime took this seat's end of the comparison for one, which is what `off` asks for and nothing else does.
 */
function giveBack(): void {
  const was = displaced
  // Outside AI factory the runtime compares nothing: it stays owed until Observe is entered again.
  if (was === undefined || useUI.getState().appMode !== 'factory') return
  displaced = undefined
  const { compare } = useRun.getState()
  if (useRun.getState().comparing !== null || was.what === 'off') return
  if (was.what === 'asDrawn' || was.what === 'noWhatIf') compare(was.what)
  else if (was.what === 'whatIf') compare({ whatIf: was.id })
  else if (was.what === 'kept') compare({ kept: was.id })
  else if (was.what === 'run') compare({ run: was.run, name: was.name })
  // A what-if on the stage is compared with "No what-if": also one that came onto the stage while the record was
  // beside the run, and where what the run was compared with is gone or is now the run itself.
  const now = useRun.getState()
  if (now.comparing === null && now.whatIf !== null) compare('noWhatIf')
}

/** Sets the record in hand beside the scenario's own run, while Observe is open and the person has it shown. */
export function setBeside(): void {
  const hand = useTraces.getState().inHand
  if (!hand || !hand.run || !hand.shown || !observeOpen() || isBeside()) return
  owed = null
  besideFor = scenarioNow()
  // What it takes the place of. Where this seat ended the comparison itself a moment ago (the record placed
  // again, the runtime's own stop under the other part) nothing stands there, and what is owed is what it was.
  if (displaced === undefined || useRun.getState().comparing !== null) displaced = comparedWith()
  useRun.getState().compare({ run: hand.run, name: besideName(hand.report) })
}

/** Ends the comparison with the record in hand, if that is what the run is compared with: no other view shows a recorded run's figures. */
export function endBeside(): void {
  owed = null
  if (!isBeside()) return
  ending = true
  try {
    useRun.getState().compare(null)
  } finally {
    ending = false
  }
}

/* -------------------------------------------------------- placing it again */

/** Milliseconds after the last change of the drawing before the trace in hand is placed again. */
export const PLACE_AGAIN_AFTER = 300

let timer: ReturnType<typeof setTimeout> | null = null
let stopDoc: (() => void) | null = null
let stopRun: (() => void) | null = null

function spansAt(rows: readonly PlacingRow[]): Map<StationId, number> {
  const at = new Map<StationId, number>()
  for (const row of rows) if (row.shape !== null) at.set(row.shape, (at.get(row.shape) ?? 0) + row.spans)
  return at
}

/**
 * Places the trace in hand again where what placing reads of the drawing has changed, with the same choices, and
 * sets the new record beside the run in the old one's place, while Observe is open and the person has it shown.
 * One toast for each shape that held spans and is gone. Answers whether anything was placed again.
 */
export function placeAgain(): boolean {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
  const hand = useTraces.getState().inHand
  if (!hand || useDoc.getState().doc.id !== hand.docId) return false
  const graph = factoryGraph()
  if (drawingPrint(graph) === hand.print) return false
  if (hand.saved) {
    // No trace is behind a record that was opened from a run file: nothing is placed again. The same record is
    // read on the drawing as it now stands, at its moment, and the block says what the drawing no longer has.
    useTraces.setState({ inHand: { ...hand, print: drawingPrint(graph) } })
    if (hand.run !== null && isOnStage()) useRun.getState().load(hand.run, { keep: true })
    return true
  }
  const before = spansAt(hand.placing.rows)
  let only = hand.only
  let next = placeOn(hand.file, hand.choices, graph, only)
  // The one run that was shown alone has nothing placed any more: the whole file is what is in hand again.
  if (next.run === null && only !== null) {
    only = null
    next = placeOn(hand.file, hand.choices, graph)
  }
  const runs = only === null && next.report ? next.report.traces : hand.runs
  if (onStage()) {
    // On the stage the new record takes the old one's place in one step, and the moment stays (`keep`): the
    // playhead where it was, playing if it was, the piece of work followed if the record still has it.
    const was = isOnStage()
    useTraces.setState({ inHand: { ...hand, placing: next.placing, run: next.run, report: next.report ?? hand.report, print: next.print, only, runs } })
    if (next.run !== null) putOnStage(was)
    else if (was) {
      // Nothing of the trace is placed any more: no record is left to show, and the scenario's own run comes.
      ending = true
      try {
        useRun.getState().unload()
      } finally {
        ending = false
      }
      if (observeOpen()) useRun.getState().ensure()
    }
  } else {
    // The record that is beside the run goes first: nothing compares with a record that is no longer in hand.
    endBeside()
    useTraces.setState({ inHand: { ...hand, placing: next.placing, run: next.run, report: next.report ?? hand.report, print: next.print, only, runs } })
    // Beside the run again while the person has it shown: also where the runtime let the old record go meanwhile
    // (the change of the drawing made the run on the stage old, and it was worked out again).
    setBeside()
    // Nothing of the trace is placed any more: no record stands in the place the old one took.
    if (next.run === null) giveBack()
  }
  let said = 0
  for (const [shape, spans] of before) {
    if (said >= 3 || (graph.stations.get(shape)?.role ?? 'none') !== 'none') continue
    const names = hand.run?.names
    const name = (names && Object.prototype.hasOwnProperty.call(names, shape) ? names[shape] : '') || 'A shape'
    toast(sayGone(name, spans))
    said++
  }
  return true
}

/** Follows the document and the run while a trace is in hand. */
function watch(): void {
  stopDoc ??= useDoc.subscribe((state, prev) => {
    const hand = useTraces.getState().inHand
    if (!hand) return
    // Another document lets the trace in hand go with it. (The runtime has dropped its run and what it was
    // compared with by now, which the watcher below read as the record let go: nothing is owed to that run.)
    if (state.doc.id !== hand.docId) {
      letGo()
      return
    }
    if (state.doc === prev.doc) return
    if (timer !== null) clearTimeout(timer)
    timer = null
    // In another view it is placed again when Observe is entered.
    if (observeOpen()) timer = setTimeout(placeAgain, PLACE_AGAIN_AFTER)
  })
  stopRun ??= useRun.subscribe((state, prev) => {
    const hand = useTraces.getState().inHand
    if (!hand || !hand.run) return
    const record = hand.run
    if (onStage()) {
      // The runtime let the record go by itself (another scenario was taken in hand): it stays in hand, not
      // shown, until "Show the recorded run". What this module takes off itself is not that.
      const was = prev.handed && prev.run === record
      if (was && !ending && hand.shown && !(state.handed && state.run === record)) useTraces.setState({ inHand: { ...hand, shown: false } })
      return
    }
    if (state.run !== prev.run || state.status !== prev.status) {
      // A run has come to stand whole on the stage (worked out again, or the other part read) with the record
      // beside it. Of the record's own part: the record stays, beside this scenario's run now. Of the other
      // part: the runtime lets the record go next, in this same turn.
      const stands = state.run !== null && state.status === 'ready' && (state.run !== prev.run || prev.status === 'working')
      const beside = state.comparing !== null && state.comparing.run === record
      owed = stands && beside && state.run !== null && state.run.part !== record.part ? state.run : null
      if (stands && beside && owed === null) besideFor = scenarioNow()
    }
    if (ending || state.comparing === prev.comparing) return
    if (!hand.shown || prev.comparing?.run !== record || state.comparing?.run === record || !observeOpen()) return
    if (state.comparing === null && owed !== null && owed === state.run) {
      owed = null
      const now = scenarioNow()
      if (besideFor === null || now.id === besideFor.id || now.name === besideFor.name) {
        // The runtime's own stop, under the same scenario: the person did not ask for it. Beside the run again,
        // once the runtime's turn is over (nothing is asked of a store from inside its own notification).
        queueMicrotask(restore)
        return
      }
      // Another scenario was taken in hand and the runtime let the record go: it stays in hand, not shown.
    }
    // Or the person stopped comparing with it, or compared with something else: it stays in hand, not shown,
    // and what the run is compared with from here on is the person's word (or another scenario's own).
    displaced = undefined
    useTraces.setState({ inHand: { ...hand, shown: false } })
  })
}

/** Beside the run again after the runtime let the record go by its own rule: placed again first where the drawing changed. */
function restore(): void {
  const hand = useTraces.getState().inHand
  if (!hand || !hand.shown || !observeOpen() || isBeside()) return
  if (drawingPrint(factoryGraph()) !== hand.print) {
    // The drawing changed under it: the new record is set beside when the trace is placed again, which is due.
    if (timer === null) placeAgain()
    return
  }
  setBeside()
}

function unwatch(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  stopDoc?.()
  stopDoc = null
  stopRun?.()
  stopRun = null
  owed = null
  besideFor = null
  displaced = undefined
  leftAt = null
}

/* ----------------------------------------------------------- in and out */

/** Takes a placed file in hand: the one before it is let go. */
export function takeInHand(file: TraceFile, choices: Choices, placed: Placed & { report: TraceReport }): void {
  // Beside the run, the record before goes first. On the stage the new record takes its place when it is shown
  // (`showInHand`): what the stage put aside for the first record stays as it was put.
  if (!onStage()) endBeside()
  leftAt = null
  useTraces.setState({
    inHand: {
      file,
      choices,
      placing: placed.placing,
      run: placed.run,
      report: placed.report,
      only: null,
      runs: placed.report.traces,
      docId: useDoc.getState().doc.id,
      print: placed.print,
      shown: true,
      saved: false,
    },
    asking: null,
    refused: null,
  })
  watch()
}

/**
 * Takes a recorded run in hand that was opened from a run file saved from Superglass (the reader's `readSavedRun`):
 * the record as it was written, and the report made again from the facts it carries. The one before it is let go.
 */
export function takeSavedInHand(reading: TraceReading): void {
  if (!onStage()) endBeside()
  leftAt = null
  const facts = reading.report.recorded
  useTraces.setState({
    inHand: {
      // What stands for the file: the record names it, and holds none of its spans.
      file: { from: facts.from, name: facts.file, title: reading.run.scenario.name, hash: '', startedAt: facts.startedAt ?? '', madeUp: facts.madeUp === true, spans: [], found: facts.spans, traces: facts.traces, left: [] },
      choices: new Map(),
      placing: { rows: reading.report.rows, of: new Int32Array(0), hash: '' },
      run: reading.run,
      report: reading.report,
      only: null,
      runs: reading.report.traces,
      docId: useDoc.getState().doc.id,
      print: drawingPrint(factoryGraph()),
      shown: true,
      saved: true,
    },
    asking: null,
    refused: null,
  })
  watch()
}

/**
 * What the block says of a recorded run that was opened from a run file, on the drawing as it stands: "2 of its
 * shapes are no longer in the drawing." (the reader's `stillPlaced` and its sentence); "" where every shape of it
 * is there, and for a trace in hand, which is placed again instead.
 */
export function saidOfSaved(hand: Pick<TraceInHand, 'saved' | 'run'>, graph: FactoryGraph = factoryGraph()): string {
  return hand.saved && hand.run !== null ? sayStillPlaced(stillPlaced(hand.run, graph)) : ''
}

/**
 * Shows the record that was just taken in hand: on the stage, else beside the scenario's own run. `keep`: it is
 * the trace that was on the stage, with its table answered again, so the moment stays; a file that was just
 * opened starts as any run does.
 */
export function showInHand(keep = false): void {
  show(keep)
}

/** Lets the trace in hand go: the scenario's own run is all there is again. The names kept with the diagram stay. */
export function letGo(): void {
  if (onStage()) {
    // Off the stage, and where Observe stays open on the same document the scenario's own run comes.
    takeOff(useDoc.getState().doc.id === useTraces.getState().inHand?.docId)
  } else {
    endBeside()
    giveBack()
  }
  unwatch()
  if (useUI.getState().dialog === 'traces') useUI.getState().openDialog(null)
  useTraces.setState({ inHand: null, asking: null })
}

/** "Show the recorded run": beside the run again, after the person stopped comparing or the runtime let it go. */
export function showAgain(): void {
  const hand = useTraces.getState().inHand
  if (!hand) return
  if (!hand.shown) useTraces.setState({ inHand: { ...hand, shown: true } })
  show()
}

/** Observe opens: the trace in hand is placed again first where the drawing changed, then shown. */
export function enterObserve(): void {
  if (!useTraces.getState().inHand) return
  placeAgain()
  if (!onStage()) {
    setBeside()
    return
  }
  // On the stage again, at the moment it was left at: the playhead, and the piece of work that was followed
  // when the record still has it. A record that was never left opens as any run does.
  const at = leftAt
  leftAt = null
  if (!putOnStage(false) || at === null) return
  const { run, seek, follow } = useRun.getState()
  if (at.time > 0) seek(at.time)
  if (at.work !== null && run !== null && run.items.some((item) => item.case === at.work)) follow(at.work, { camera: false })
}

/**
 * Observe closes: no other view shows a recorded run, and the one that opens shows the scenario as it always
 * does. The record on the stage is taken off, its moment is kept for the way back, and one toast says where it
 * waits (not for a capture, which leaves Observe and comes back, and not when the interface is left).
 */
export function leaveObserve(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  if (!onStage()) {
    endBeside()
    giveBack()
    return
  }
  if (!isOnStage()) return
  const { time, followCase } = useRun.getState()
  leftAt = { time, work: followCase }
  takeOff(false)
  sayWaiting()
}

/**
 * "This piece of work alone" (`only`: its trace's id) and "All {n} runs of the file" (null): the record of one
 * run of the file, with its own 0, in the whole record's place, and the whole again. Answers whether it is shown.
 */
export function showOnly(only: string | null): boolean {
  const hand = useTraces.getState().inHand
  // A record that was opened from a run file holds no one run of a file to make a record of.
  if (!hand || hand.saved || hand.only === only) return false
  const next = placeOn(hand.file, hand.choices, factoryGraph(), only)
  if (next.run === null || next.report === null) return false
  useTraces.setState({ inHand: { ...hand, placing: next.placing, run: next.run, report: next.report, print: next.print, only, runs: only === null ? next.report.traces : hand.runs, shown: true } })
  leftAt = null
  show()
  return true
}

/** Forgets everything (for tests). */
export function resetTraces(): void {
  if (isOnStage()) takeOff(false)
  unwatch()
  useTraces.setState({ inHand: null, asking: null, refused: null })
}
