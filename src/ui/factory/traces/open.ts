import { stampedOtlp } from '../../../aws'
import { toast } from '../../../commands/context'
import { saidAlone } from '../../../drop/words'
import { factoryGraph, useRun } from '../../../factory'
import { isRefusal, madeUpTrace, placeTrace, readSavedRun, readTraceFile, refuse, sayOpened, sayPlaced, sayRecorded, sayTooLarge, shapeOf, stillPlaced, TRACE_LIMITS } from '../../../factory/traces'
import type { FactoryGraph } from '../../../factory/engine'
import type { Placing, SayOptions, TraceFile, TraceReport } from '../../../factory/traces'
import { pickFile } from '../../../persistence/files'
import type { FileSort } from '../../../persistence/files'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { keepNames, leftOutRows, placedNames, rememberLeftOut } from './keep'
import type { Kept } from './keep'
import { ask, letGo, onStage, placeOn, saidOfSaved, showInHand, takeInHand, takeSavedInHand, useTraces } from './store'
import type { Choices } from './store'

/**
 * The way from a trace file to a recorded run in hand (docs/traces.md): the file is read in this browser, placed
 * on the open drawing, asked about in one table only where a name of an agent, a tool or a model is new to the
 * diagram, and then shown in Observe. Nothing is fetched and nothing of the file is sent anywhere: no function
 * here makes a request.
 */

/** What the picker offers first. Every file can be chosen: what a file is, is told from what is in it. */
export const TRACE_FILES: FileSort = {
  id: 'arch3d-trace',
  types: [{ description: 'Trace file', accept: { 'application/json': ['.json', '.jsonl', '.ndjson'] } }],
  accept: '.json,.jsonl,.ndjson,application/json,application/x-ndjson',
}

/** A text longer than this is said to be read before it is parsed: "Reading {name}…". */
export const SAY_READING_OVER = 4 * 1024 * 1024

/** The quotes that the reader's sentences are handed here: a file's name is a stranger's words, and is said as a sentence says the one file that it names. */
const AS_ONE_FILE: SayOptions = { quote: (name) => saidAlone(name, 'the file') }

/** "Opened “run.otlp.json”. 6 of 6 spans are placed on 4 shapes.": what the toast says of a record that was opened. */
export const sayOpenedFile = (report: Pick<TraceReport, 'recorded' | 'added'>): string => sayOpened(report, AS_ONE_FILE)

/**
 * Whether the runtime can take a record onto the stage: the one place that asks (it lives beside what stands
 * behind a yes, in ./store). Where it answers no, the record is set beside the scenario's own run, and the tab
 * says so.
 */
export { onStage }

/** What the toast adds after "Opened …" when the scenario's own run held work a person sent while watching: the record took its place. */
export const SENT_LET_GO = 'Work you sent by hand was let go.'

function inFactory(): boolean {
  return useUI.getState().appMode === 'factory'
}

/** A file that is not read: one toast with the reader's sentence, nothing changes, and the tab keeps the sentence with the file's shape. */
export function refuseWith(say: string, text: string): 'refused' {
  useTraces.setState({ refused: { say, shape: text === '' ? '' : shapeOf(text) } })
  toast(say, 'error')
  return 'refused'
}

/** A name of an agent, a tool or a model that is new to this diagram: it has no shape and was not left out before, or a guess placed it. */
function isNew(row: Placing['rows'][number]): boolean {
  if (row.what === 'step' || row.more !== undefined) return false
  return row.guess || (row.shape === null && row.how !== 'you')
}

/** Whether the table is asked before the run is opened: a new name of an agent, a tool or a model, or a file of which nothing is placed. */
export function asks(placing: Placing): boolean {
  return placing.rows.some(isNew) || placing.rows.every((row) => row.shape === null)
}

export type Outcome = 'opened' | 'asked' | 'refused'

/** A file the reader has read: placed, and opened or asked about. */
export function openRead(file: TraceFile): Outcome {
  if (!inFactory()) return 'refused'
  const placed = placeOn(file, new Map())
  if (asks(placed.placing)) {
    ask({ file, choices: new Map(), again: false, at: null })
    useUI.getState().openDialog('traces')
    return 'asked'
  }
  return finish(file, new Map(), { keep: false }).outcome
}

/** A trace file's text as the open drawing reads it: stamped by its shapes' bindings (docs/live-aws.md), then read. */
export const readOnDrawing = (text: string, name: string) => readTraceFile(stampedOtlp(text, useDoc.getState().doc), name)

/** A text that was read from a file, or the made-up trace: read, then the way of every file. */
export function openText(text: string, name: string): Outcome {
  if (!inFactory()) return 'refused'
  const file = readOnDrawing(text, name)
  // A recorded run that was saved from Superglass holds no spans to place: it is opened as it was written.
  if (isRefusal(file) && file.why === 'recordedRun') return openSaved(text)
  if (isRefusal(file)) return refuseWith(file.say, text)
  return openRead(file)
}

/**
 * A recorded run that was saved from Superglass ("Save this run as a file"), opened again: the record as it was
 * written (the reader's `readSavedRun`), with no table to ask, since no trace is behind it. Observe opens with it
 * on the stage, and the toast says what it was read from and, where the drawing has changed since, how many of
 * its shapes are no longer there. A file that is not as Superglass wrote it, and a record none of whose shapes is in
 * this drawing, is refused in the reader's sentence and nothing changes.
 */
function openSaved(text: string): Outcome {
  const reading = readSavedRun(text)
  if (isRefusal(reading)) return refuseWith(reading.say, '')
  if (stillPlaced(reading.run, factoryGraph()).here.length === 0) return refuseWith(refuse('nothingPlaced').say, '')
  // Read before the record goes onto the stage, as for every file.
  const before = useRun.getState()
  const sentByHand = onStage() && !before.handed && (before.run?.sent ?? 0) > 0
  takeSavedInHand(reading)
  if (useUI.getState().dialog === 'traces') useUI.getState().openDialog(null)
  const ui = useUI.getState()
  if (ui.factoryView !== 'observe') ui.setFactoryView('observe')
  showInHand(false)
  // A record saved before it carried its facts names no file and no instant: the reader's sentence for that.
  const said = reading.run.recorded === undefined ? `${sayRecorded(reading.report.recorded)}.` : sayOpenedFile(reading.report)
  const lost = saidOfSaved({ saved: true, run: reading.run })
  toast([said, lost, sentByHand ? SENT_LET_GO : ''].filter((part) => part !== '').join(' '))
  return 'opened'
}

/** The file a person chose or let go on the app: its size is held against the limit before its text is read. */
export async function openFile(file: File): Promise<Outcome> {
  if (!inFactory()) return 'refused'
  if (file.size > TRACE_LIMITS.text) return refuseWith(sayTooLarge(), '')
  if (file.size > SAY_READING_OVER) toast(`Reading ${saidAlone(file.name, 'a file with no name')}…`)
  let text: string
  try {
    text = await file.text()
  } catch {
    return refuseWith(refuse('notText').say, '')
  }
  return openText(text, file.name)
}

/** "Open a recorded run…": the picker, then the way of every file. */
export async function openRecordedRun(given?: File): Promise<Outcome | null> {
  if (!inFactory()) return null
  const file = given ?? (await pickFile(TRACE_FILES))?.file
  return file ? openFile(file) : null
}

/** "Try a made-up recorded run": the one trace that ships, which says of itself that no system wrote it. */
export function openMadeUp(): Outcome {
  const made = madeUpTrace()
  return openText(made.text, made.name)
}

/** The example the made-up trace fits: its agents land by their names there. */
export const MADE_UP_EXAMPLE = 'Ticket to merged pull request'

let madeUp: TraceFile | null | undefined

/** The made-up trace, read once: null where the reader refuses it (it never does). */
function madeUpFile(): TraceFile | null {
  if (madeUp === undefined) {
    const made = madeUpTrace()
    const file = readTraceFile(made.text, made.name)
    madeUp = isRefusal(file) ? null : file
  }
  return madeUp
}

/** Whether a drawing is the example the made-up trace fits: each of its agents lands on a shape by its name. */
export function madeUpFits(graph: FactoryGraph = factoryGraph()): boolean {
  const file = madeUpFile()
  if (!file) return false
  const agents = placeTrace(file, graph).rows.filter((row) => row.what === 'agent')
  return agents.length > 0 && agents.every((row) => row.how === 'name')
}

export interface Finished {
  outcome: Outcome
  /** What was kept with the diagram, when the box was ticked. */
  kept: Kept | null
}

/**
 * The table's answer, or a file that needs none: the names are kept with the diagram when asked (one undo step),
 * the record is made on the drawing as it then stands, Observe opens, and a toast says what was placed. Where
 * nothing is placed no record is made, the reader's sentence is said and everything stays as it was. `again`:
 * the table of the trace in hand was answered ("Place them"): no file was opened, so the toast says what is
 * placed now and not "Opened …" a second time.
 */
export function finish(file: TraceFile, choices: Choices, opts: { keep: boolean; again?: boolean }): Finished {
  const first = placeOn(file, choices)
  if (first.run === null || first.report === null) {
    toast(first.refusal ?? refuse('nothingPlaced').say, 'error')
    return { outcome: 'refused', kept: null }
  }
  const docId = useDoc.getState().doc.id
  let kept: Kept | null = null
  let placed = first
  if (opts.keep) {
    // What a person left with no shape is remembered in this browser; what they placed is forgotten there.
    rememberLeftOut(docId, leftOutRows(first.placing, choices), placedNames(first.placing))
    const drawn = useDoc.getState().doc
    kept = keepNames(first.placing, factoryGraph(), choices)
    // The facts are part of the drawing now (a name written into one, or taken out of one): the table says
    // "kept with the diagram" of them, and the record is of that drawing.
    if (useDoc.getState().doc !== drawn) placed = placeOn(file, choices)
  }
  if (placed.run === null || placed.report === null) {
    toast(placed.refusal ?? refuse('nothingPlaced').say, 'error')
    return { outcome: 'refused', kept }
  }
  // Read before the record goes onto the stage: the runtime lets the work a person sent while watching go with the run it was sent into.
  const before = useRun.getState()
  const sentByHand = onStage() && !before.handed && (before.run?.sent ?? 0) > 0
  takeInHand(file, choices, { ...placed, report: placed.report })
  if (useUI.getState().dialog === 'traces') useUI.getState().openDialog(null)
  const ui = useUI.getState()
  // Observe's `enter` shows the record in hand; with Observe open already it is shown here.
  if (ui.factoryView !== 'observe') ui.setFactoryView('observe')
  showInHand(opts.again === true)
  const said = opts.again ? sayPlaced(placed.report.recorded, placed.report.added) : sayOpenedFile(placed.report)
  toast(sentByHand ? `${said} ${SENT_LET_GO}` : said)
  return { outcome: 'opened', kept }
}

/** "Close the recorded run": the scenario's own run is all there is again. What was kept with the diagram stays. */
export function closeRecordedRun(): void {
  letGo()
}

/** The dialog was left with Esc, Cancel, the cross or a press beside it: everything is as it was, the file not opened. */
export function cancelAsking(): void {
  useTraces.setState({ asking: null })
  if (useUI.getState().dialog === 'traces') useUI.getState().openDialog(null)
}

/** "Names of this trace…", and "Place…" on a row of "No shape": the table of the trace in hand, again. */
export function askAgain(at: string | null = null): void {
  const hand = useTraces.getState().inHand
  // A record that was opened from a run file has no table: no trace is behind it.
  if (!hand || hand.saved) return
  ask({ file: hand.file, choices: hand.choices, again: true, at })
  useUI.getState().openDialog('traces')
}
