import { revealNodes, untoast } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import type { BreakpointsSaid, StopSaid } from '../../api/view'
import { factoryGraph, runReader, stageScope, useRun } from '../../factory'
import { breakNumber, breaksOutOfFlow, breaksOutOfRun, breaksOutOfTelling, notePlayBegins, runStandsAtStop } from '../../factory/breakStop'
import { shapeWords } from '../../factory/observe/say'
import { showDiagram } from '../../factory/runStore'
import { allNodes, ROOT_DIAGRAM, spotOf, spotSaid } from '../../model/diagrams'
import type { Spot } from '../../model/diagrams'
import type { FactoryRun, ID } from '../../model/types'
import { keepWindow } from '../../remote/viewReach'
import { spotAt } from '../../runDebug/arrivals'
import { flowStopSentence, flowWillNotPause, shapeInSentence, stopCount, stopSentence, willNotStop, workInSentence } from '../../runDebug/words'
import { flowEngine, useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { breakpointsNow, hasBreakpoint, useRunDebug } from '../../store/runDebug'
import type { FlowStop, RunStop } from '../../store/runDebug'
import { shapeOnStage } from '../../store/shapeOnStage'
import { messageLife, useUI } from '../../store/uiStore'
import { onVoiceChange, placeLineStands } from '../chrome/leanStands'
import { graphAsDrawn } from '../lineCard/graphAsDrawn'
import { stopFacts } from '../runWatch/facts'
import { watchRows } from '../runWatch/rows'
import { onValuesSeen, withWatchHint } from '../runWatch/useWatchHint'
import { flowAtStop } from './flowAtStop'

/**
 * What happens when a run stops at a breakpoint. The clock only writes the stop (`useRunDebug.stopped`); this
 * reads it, and acts for a breakpoint's stop and for no other (whoever stops a run for another reason writes
 * the same field and does its own things). In order:
 *
 * 1. In time the piece of work that arrived is taken in hand, noted as the stop's own taking (`byStop`), so
 *    that it does not narrow the next stops to itself. The camera stays the person's. In steps nothing is
 *    followed: following turns a telling's steps into that piece's hops.
 * 2. The stage goes to the diagram the shape is in, and the shape comes into view by the least move.
 * 3. The sentence is said, and stays for as long as the run stands at the stop: it is said again before its
 *    life ends, and taken down when the run goes on. One timer, and none while no run stands at a stop. IT
 *    GOES WITH ITS SIGN: cleared at the stop, by either clear, the breakpoint takes the sentence with it though
 *    the run still stands there, and put back or set again there it is said again (`sentenceFollowsItsSign`). It is
 *    the stop's of the interface in use: it goes when the person leaves for the other interface, and is said
 *    again on the way back while the run still stands there (`sentenceStays` is the one condition). Before a
 *    room it stays: the room is told why what is presented stands. ONE PLACE SAYS IT TO THE EYE: the message,
 *    or, where the place line of the simple UI stands, a chip of that line (`stopSaysNow`) and no message. The
 *    card that steps a piece of work says its own steps and never the stop. TO THE EAR the list of messages
 *    reads the message out; where the chip says the stop, the stage's status region does (`stopWordsNow`;
 *    ../chrome/useAnnouncement.ts). WHICH STOP IT IS AND HOW MANY THERE ARE is said after the sentence by the
 *    chip and the region ("Breakpoint 2 of 18."; `stopWordsNow` is the one place that lays it), never by the
 *    message.
 *
 * BASIC'S DATA FLOW has paused by its own clock when its stop is acted on (`atFlowStop`): the shape comes into
 * view, and the sentence is said and stays the same way. The flow is heard only while such a sentence is up, and
 * for as long as the tab keeps a breakpoint (`hearFlowWhileKept`): with none set it has no listener here.
 *
 * A BREAKPOINT THAT WILL NEVER STOP ANYTHING SAYS SO ONCE, as what it would stop starts to play: a telling
 * and a run in time (`sayWhatWillNotStop`, also when one is set while it is in hand) and Basic's data flow
 * (`sayWhatWillNotPause`).
 */

/** The sentence that is up for the stop the run stands at, and the timer that says it again. */
let said: { message: string; again: ReturnType<typeof setTimeout> } | null = null

function takeDown(): void {
  if (!said) return
  clearTimeout(said.again)
  untoast(said.message)
  said = null
}

/** True while the shape of the stop that the interface in use stands at has its breakpoint still: the sentence of a stop goes with its sign. */
function breakpointStands(): boolean {
  const { stopped, flowStopped } = useRunDebug.getState()
  const { doc } = useDoc.getState()
  // The data flow plays the open diagram; a run stops in whichever diagram the work is in.
  if (!inFactory()) return flowStopped !== null && hasBreakpoint(doc, flowStopped.shape)
  const spot = stopped === null ? undefined : spotAt(factoryGraph(), stopped.station)
  return spot !== undefined && breakpointsNow(doc).has(spot)
}

/** True while what the interface in use plays stands at its stop (AI factory's run, Basic's data flow) and the stop's shape has its breakpoint still. */
function stopStands(): boolean {
  return (inFactory() ? runStandsAtStop() : flowAtStop()) && breakpointStands()
}

/**
 * True while the sentence of a stop belongs on the page as a message: the stop stands and the place line of the
 * simple UI does not; where that line stands a chip says it (`stopSaysNow`; ../chrome/leanStands.ts).
 */
function sentenceStays(): boolean {
  return stopStands() && !placeLineStands()
}

function say(message: string): void {
  takeDown()
  const up = (): void => {
    if (!sentenceStays()) {
      takeDown()
      return
    }
    // A message that is said again while it is up stays up for as long again.
    useUI.getState().toast(message)
    said = { message, again: setTimeout(up, messageLife(message) / 2) }
  }
  up()
}

/** Whose name of a shape a sentence says: the one that the stage draws, or the one in the file. */
type Names = 'drawn' | 'file'

/**
 * What the app says of a stop: where, and which piece of work, as the list of all work calls it. The ONE place
 * that puts the sentence together: the message here says it, and `stopWordsNow` hands it, with the count of
 * the stop after it, to whoever else says the stop (the chip of the simple UI's place line, through `stopSaysNow`).
 * It names the shape as the stage draws it; with `names` 'file', for whoever reads the drawing beside it, as the file does.
 */
export function sentenceOf(stop: RunStop, names: Names = 'drawn'): string {
  const graph = names === 'drawn' ? graphAsDrawn(factoryGraph()) : factoryGraph()
  const reader = runReader()
  const listed = reader?.cases().find((work) => work.case === stop.case)
  const items = reader?.caseOf(stop.case).items ?? []
  const labelled = (items.find((item) => item.id === stop.case)?.label?.trim() ?? '') !== ''
  return stopSentence({
    // A step's own picture shows the work AT a shape it only passes; where the work ends no piece stands, in steps either.
    does: stop.beat !== null && stop.does === 'passes' ? 'stays' : stop.does,
    shape: shapeWords(stop.run, graph, stop.station),
    work: workInSentence(listed?.name ?? 'a piece of work', listed?.number ?? 0, labelled, graph.kinds.values()),
    call: items.find((item) => item.id === stop.item)?.call === true,
  })
}

/** The message of a breakpoint's stop: its sentence, and, until the values of a stop were seen once in this visit of the page, how they are found (../runWatch). */
const stopMessage = (stop: RunStop): string => withWatchHint(sentenceOf(stop))

/** Runs `act` once the stage shows the diagram of a stop (at once when it does), for as long as the run stands at that stop. */
function onceOnStage(stop: RunStop, act: () => void): void {
  const there = (): boolean => stageScope() === stop.scope && useUI.getState().diagramTransition === null
  if (there()) {
    act()
    return
  }
  const offs: Array<() => void> = []
  const look = (): void => {
    const stands = useRunDebug.getState().stopped === stop && runStandsAtStop()
    if (stands && !there()) return
    offs.forEach((off) => off())
    if (stands) act()
  }
  offs.push(useUI.subscribe(look), useDoc.subscribe(look))
}

function atStop(stop: RunStop): void {
  if (stop.beat === null && useRun.getState().followCase !== stop.case) {
    useRunDebug.setState({ byStop: stop.case })
    useRun.getState().follow(stop.case, { camera: false })
  }
  // The stage moves for the person whatever the run is; of a recorded run the reports of the tab do not say that move.
  if (useRun.getState().run?.source === 'recorded') keepWindow()
  showDiagram(stop.scope)
  onceOnStage(stop, () => revealNodes([stop.shape]))
  say(stopMessage(stop))
}

/** The message of a stop of Basic's data flow. */
function flowStopMessage(stop: FlowStop, names: Names = 'drawn'): string {
  const { doc } = useDoc.getState()
  const shape = doc.nodes[stop.shape]
  return flowStopSentence(shapeInSentence((shape && names === 'drawn' ? shapeOnStage(doc, shape) : shape)?.label ?? ''))
}

/**
 * Which stop at a breakpoint the run stands at and how many there are, in the words that `stopWordsNow` ends
 * with: what the clock answers (`breakNumber`) is said, and nothing is reckoned here. Null where the clock has
 * no count for the stop, where no breakpoint's stop stands, and for Basic's data flow, which keeps no record.
 * For the chip of the simple UI's place line, which parts the count from the sentence of the stop.
 */
export function stopCountNow(): string | null {
  const number = inFactory() && stopStands() ? breakNumber() : null
  return number && stopCount(number.which, number.of)
}

/**
 * What is said of the breakpoint's stop that the interface in use stands at, in either UI: for a run its
 * sentence and, where the stop has a count, a blank and the count ("Paused at Reviewer: pull request 12.
 * Breakpoint 2 of 18."); for Basic's data flow the sentence of the flow. Null where no breakpoint's stop
 * stands. Whoever reads it says its whole answer: the chip of the simple UI's place line through
 * `stopSaysNow`, and the stage's status region where that line stands.
 */
export function stopWordsNow(names: Names = 'drawn'): string | null {
  if (!stopStands()) return null
  const { stopped, flowStopped } = useRunDebug.getState()
  if (!inFactory()) return flowStopped ? flowStopMessage(flowStopped, names) : null
  if (stopped?.why !== 'breakpoint') return null
  const sentence = sentenceOf(stopped, names)
  const count = stopCountNow()
  return count === null ? sentence : `${sentence} ${count}`
}

/**
 * What an agent that reads the view is told of the stop, now: what is said of it (`stopWordsNow`) and, for a
 * run, the rows of the watch window in their order; Basic's data flow keeps no record and has no rows. Each is to
 * the letter of the screen but for the name of a shape, which is the file's: that is what the agent reads and
 * edits. Null wherever nothing is said of the stop.
 */
export function stopSaidNow(): StopSaid | null {
  const words = stopWordsNow('file')
  if (words === null) return null
  const facts = inFactory() ? stopFacts('file') : null
  return { words, rows: facts === null ? [] : watchRows(facts).rows.map((row) => row.words) }
}

/**
 * What an agent that reads the view is told of the breakpoints, now: which shapes of the drawing have one
 * (`breakpointsNow`), by its id alone where one shape of the drawing wears it, and with its diagram before it where
 * several do (`g1/n1`, `root/n1`), and, unless the run on the stage is a recorded one, the stop that stands (`stopSaidNow`)
 * with the id of its shape and, where the clock counts the stop (`breakNumber`), which one it is of how many:
 * the numbers that its words end with. Each is absent where there is none.
 */
export function breakpointsSaidNow(recorded: boolean): { breakpoints?: BreakpointsSaid; stop?: StopSaid } {
  const { doc } = useDoc.getState()
  const shapes = [...breakpointsNow(doc)].map((spot) => {
    const { diagramId, nodeId } = spotSaid(spot)
    const worn = allNodes(doc).filter((placed) => placed.node.id === nodeId).length
    return worn === 1 ? nodeId : `${diagramId ?? ROOT_DIAGRAM}/${nodeId}`
  })
  const stop = recorded ? null : stopSaidNow()
  const { stopped, flowStopped } = useRunDebug.getState()
  const shape = (inFactory() ? stopped : flowStopped)?.shape
  const number = inFactory() ? breakNumber() : null
  const counted = number === null ? {} : { which: number.which, ...(number.of === null ? {} : { of: number.of }) }
  return {
    ...(shapes.length === 0 ? {} : { breakpoints: { count: shapes.length, shapes } }),
    ...(stop === null ? {} : { stop: { ...stop, ...(shape === undefined ? {} : { shape }), ...counted } }),
  }
}

/**
 * The stop's words as the chip says them now: what is said of the stop (for a run with its count) and, for a
 * run, how the values are found until they were seen. For the chip of the simple UI's place line (src/ui/lean/Chips.tsx), which says it
 * where no message is said. Null where no breakpoint's stop stands.
 */
export function stopSaysNow(): string | null {
  const words = stopWordsNow()
  return words !== null && inFactory() ? withWatchHint(words) : words
}

/**
 * Says where Basic's data flow stands at a stop, and hears the flow for as long as that sentence is up: a flow
 * that goes on, or is reset, takes it down at once.
 */
function sayFlowStop(stop: FlowStop): void {
  say(flowStopMessage(stop))
  const off = useSim.subscribe(() => {
    if (sentenceStays()) return
    off()
    takeDown()
  })
}

/** Basic's data flow paused at a breakpoint: the shape comes into view, and the sentence is said and stays as a run's does. */
function atFlowStop(stop: FlowStop): void {
  revealNodes([stop.shape])
  sayFlowStop(stop)
}

/**
 * The page changed under a stop (the other interface, a room that came or went, the values of a stop seen, the
 * place line of the simple UI come or gone): the message goes, and is said again where the breakpoint's stop
 * still stands and no chip of the place line says it.
 */
function sentenceFollowsThePage(): void {
  takeDown()
  if (!sentenceStays()) return
  const { stopped, flowStopped } = useRunDebug.getState()
  if (inFactory()) {
    if (stopped?.why === 'breakpoint') say(stopMessage(stopped))
  } else if (flowStopped) sayFlowStop(flowStopped)
}

/**
 * The breakpoints changed. Where the sentence of a stop is up and its shape's breakpoint is gone, it is taken down; where it is not up and the breakpoint is back
 * while the run still stands there, it is said again. A breakpoint set or cleared elsewhere leaves it as it is: one message, said once.
 */
function sentenceFollowsItsSign(): void {
  if ((said !== null) !== sentenceStays()) sentenceFollowsThePage()
}

/** Another phase is in hand: a sentence that is up is said anew where the stage now draws its shape under another name, and is left as it is where it does not. */
function sentenceFollowsTheName(): void {
  if (said === null) return
  const { stopped, flowStopped } = useRunDebug.getState()
  const now = inFactory() ? stopped && stopMessage(stopped) : flowStopped && flowStopMessage(flowStopped)
  if (now !== said.message) sentenceFollowsThePage()
}

/** What plays (a telling, or the drawing whose data flow it is) and the breakpoints of which it was last said that they will not stop it. */
let warned: { of: FactoryRun | ID; shapes: string } | null = null
/** How many breakpoints that will not stop what plays are named: one message each. */
const NAMED = 2

/**
 * The breakpoints to name now, of those that will not stop what plays: the first two, and none where the same
 * was said last for the same telling or drawing. Said once, so that nobody waits for a stop that cannot come
 * and nobody is told twice.
 */
function toWarnOf(of: FactoryRun | ID, out: readonly Spot[]): readonly Spot[] {
  const shapes = out.join(' ')
  if (out.length === 0 || (warned?.of === of && warned.shapes === shapes)) return []
  warned = { of, shapes }
  return out.slice(0, NAMED)
}

/**
 * As a telling or a run in time starts to play, and when a breakpoint is set while it is in hand: a breakpoint
 * that will stop nothing of it is said, in the words of what plays (`willNotStop`).
 */
function sayWhatWillNotStop(): void {
  const { run, motion } = useRun.getState()
  if (!run || !inFactory()) return
  const graph = graphAsDrawn(factoryGraph())
  const plays = motion === 'time' ? 'run' : 'story'
  for (const spot of toWarnOf(run, plays === 'run' ? breaksOutOfRun() : breaksOutOfTelling())) {
    const station = [...graph.stations.values()].find((one) => spotOf(one.diagram, one.nodeId) === spot)
    if (!station) continue
    const inside = station.parent === null ? null : shapeWords(run, graph, station.parent)
    useUI.getState().toast(willNotStop(shapeInSentence(station.label), inside, plays))
  }
}

/**
 * Says it again, whatever was said before: for the jump to the next breakpoint, where work never arrives at
 * any breakpoint that is set. What it says is remembered, so that Play directly after does not say it again.
 */
export function sayAgainWhatWillNotStop(): void {
  warned = null
  sayWhatWillNotStop()
}

/** As Basic's data flow starts to play: a breakpoint that no packet of it arrives at is said, with whether its shape is on the stage. */
function sayWhatWillNotPause(): void {
  if (inFactory()) return
  const { doc } = useDoc.getState()
  const out = toWarnOf(doc.id, breaksOutOfFlow(flowEngine.topology))
  if (out.length === 0) return
  const everywhere = allNodes(doc)
  const open = doc.openDiagramId ?? null
  for (const spot of out) {
    const shape = everywhere.find((placed) => spotOf(placed.diagramId, placed.node.id) === spot)?.node
    const label = shape ? shapeOnStage(doc, shape).label : ''
    useUI.getState().toast(flowWillNotPause(shapeInSentence(label), spotSaid(spot).diagramId === open))
  }
}

/** Ends the hearing of Basic's data flow for what will not pause it; null while it is not heard. */
let flowUnheard: (() => void) | null = null

/**
 * Basic's data flow is heard as it starts to play for as long as the tab keeps a breakpoint, and not
 * otherwise: with none set the flow has no listener of the breakpoints'.
 */
function hearFlowWhileKept(): void {
  const kept = useRunDebug.getState().kept.length > 0
  if (kept && flowUnheard === null) {
    flowUnheard = useSim.subscribe((state, prev) => {
      if (state.playing && !prev.playing) sayWhatWillNotPause()
    })
  } else if (!kept && flowUnheard !== null) {
    flowUnheard()
    flowUnheard = null
  }
}

let installed = false

/**
 * Starts acting on the stops of a run, and tells the clock when play begins (src/factory/breakStop.ts). Called
 * once at startup; calling it again adds nothing.
 */
export function installBreakStops(): void {
  if (installed) return
  installed = true
  useRunDebug.subscribe((state, prev) => {
    if (state.stopped !== null && state.stopped !== prev.stopped && state.stopped.why === 'breakpoint') atStop(state.stopped)
    if (state.flowStopped !== null && state.flowStopped !== prev.flowStopped) atFlowStop(state.flowStopped)
    if (state.kept !== prev.kept) {
      hearFlowWhileKept()
      sayWhatWillNotStop()
      sentenceFollowsItsSign()
    }
  })
  hearFlowWhileKept()
  useRun.subscribe((state, prev) => {
    if (state.playing && !prev.playing) {
      notePlayBegins()
      sayWhatWillNotStop()
    }
    // A piece the person follows themselves is no longer the stop's taking.
    if (state.followCase !== prev.followCase && state.followCase !== useRunDebug.getState().byStop) useRunDebug.setState({ byStop: null })
    if (said && !sentenceStays()) takeDown()
  })
  useUI.subscribe((state, prev) => {
    if (state.appMode !== prev.appMode || state.presenting !== prev.presenting) sentenceFollowsThePage()
    else if (state.phaseHolds?.phase !== prev.phaseHolds?.phase) sentenceFollowsTheName()
  })
  // The values of the stop were seen: the message that ends with how they are found is said anew, the breakpoints' own to the letter.
  onValuesSeen(sentenceFollowsThePage)
  // The place line of the simple UI came or went (the interface hidden, the distraction-free build, the switch): where it stands its chip says the stop, and the message goes.
  let lineStood = placeLineStands()
  onVoiceChange(() => {
    if (lineStood === placeLineStands()) return
    lineStood = !lineStood
    sentenceFollowsThePage()
  })
}
