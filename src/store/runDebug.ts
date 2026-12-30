import { create } from 'zustand'
import type { StoreApi, UseBoundStore } from 'zustand'
import { allNodes, spotOf, spotSaid } from '../model/diagrams'
import type { Spot } from '../model/diagrams'
import type { ArchDocument, FactoryRun, ID, NodeItem, Seconds, ShapeKind } from '../model/types'
import type { Arrival } from '../runDebug/arrivals'
import { browserKey, savedTabJson, saveTabJson } from './browserMemory'

/**
 * What a run is debugged with, and this tab's alone: the breakpoints on shapes, the stop a run stands at, and
 * the stop Basic's data flow stands at.
 *
 * A BREAKPOINT is a shape of one drawing: its id with the diagram it is in (`Spot`). It is in no document, no saved file and no undo step: the
 * tab keeps it (the browser's memory for one tab, `saveTabJson`) by the drawing's `id`, for the drawings it
 * last had breakpoints on. So a reload of the same drawing finds them, and another drawing has its own. It is
 * never dropped because a document came onto the stage: a shared drawing takes every change of the other
 * person that way. An id whose shape is gone stays kept and is passed over by the reader (Redo brings the
 * shape back with its breakpoint); only "clear" and "clear all" drop one. WHAT "CLEAR ALL" TOOK IS HELD, in memory
 * alone, until a breakpoint is next set or cleared: its own command puts them back (`putBackBreakpoints`). No
 * undo step holds a breakpoint. WHICH OF THEM AN AGENT SET the tab keeps beside them, under a key of its own and
 * for as long as it keeps them (`askedByAgent`), until the person sets, clears or puts back that breakpoint
 * themselves: a recorded run pauses only where the person asked (`clearBreakpointsSetByAgent`).
 *
 * It imports nothing of the runtime of a run, so that the runtime reads it without a circle.
 */

/** How many breakpoints one drawing takes, counted over the shapes that are there: the next one is refused. */
export const MOST_BREAKPOINTS = 24
/** How many drawings the tab keeps the breakpoints of: the ones they were last set or cleared on. */
const DRAWINGS_KEPT = 8
const KEPT_KEY = browserKey('breakpoints')
const SET_BY_AGENT_KEY = browserKey('breakpointsSetByAgent')

/** A zone, a text and a note take no breakpoint: no work arrives at one. */
const TAKE_NONE: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['zone', 'text', 'note'])

/** True for a shape that can take a breakpoint. */
export function takesBreakpoint(node: Pick<NodeItem, 'kind'> | undefined): boolean {
  return node !== undefined && !TAKE_NONE.has(node.kind)
}

/** The breakpoints of the drawings, by the drawing's id: the one last touched last. */
type Kept = ReadonlyArray<readonly [drawing: ID, shapes: readonly Spot[]]>

const NO_IDS: readonly ID[] = Object.freeze([])

function rowOf(rows: Kept, drawing: ID): readonly ID[] {
  return rows.find(([id]) => id === drawing)?.[1] ?? NO_IDS
}

/** Where a run stopped by itself: the arrival it stopped for, and where the playhead stood then. */
export interface RunStop extends Pick<Arrival, 'station' | 'shape' | 'scope' | 'case' | 'item' | 'does'> {
  run: FactoryRun
  /** The playhead's moment at the stop. */
  time: Seconds
  /** The step the telling stands on, where the run goes in steps; null where it goes in time. */
  beat: number | null
  /** Why the run stands there: the clock stopped it at a breakpoint, or a debugger's step put it there (src/ui/runDebug/step.ts). */
  why: 'breakpoint' | 'step'
}

/**
 * Where Basic's data flow paused by itself: the shape a packet arrived at, and the flow's clock then. The flow
 * keeps no record, so the stop names no packet.
 */
export interface FlowStop {
  shape: ID
  time: Seconds
}

/** What "clear all" took from a drawing, for as long as it can be put back. */
interface Taken {
  drawing: ID
  /** The breakpoints of the drawing as they were kept, those of shapes that are gone too. */
  shapes: readonly ID[]
  /** `kept` as the clear left it. What was taken can be put back while `kept` is this very list: whatever set or cleared a breakpoint since has made another. */
  left: Kept
  /** Those of `shapes` that an agent had set: a put back that an agent asks for brings them back as set by an agent, and a recorded run that is opened takes them out of `shapes` (`clearBreakpointsSetByAgent`). */
  setByAgent: readonly ID[]
}

export interface RunDebugState {
  kept: Kept
  /** Those of `kept` that an agent set and the person has not set, cleared or put back since. The tab keeps it as it keeps `kept`: ids alone. */
  setByAgent: Kept
  /** What "clear all" took last, or null. Read through `takenFrom` alone, which lets it go once a breakpoint was set or cleared since. In memory alone: the tab keeps `kept`, so a reload puts nothing back. */
  taken: Taken | null
  /** The last stop. It is never emptied when the run goes on: `standsAtStop` says whether the run still stands there. */
  stopped: RunStop | null
  /** The piece of work a stop took in hand: followed by the stop, not by the person, so it does not narrow the stops to itself. */
  byStop: number | null
  /** The last stop of Basic's data flow. Never emptied either: `flowStandsAtStop` says whether the flow still stands there. */
  flowStopped: FlowStop | null
  /** True once the card that steps a piece of work was put away (`putCardAway`): the tab's, for every drawing, until it is asked for again. */
  cardAway: boolean
}

function isIds(value: unknown): value is ID[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string')
}

/** What the tab kept under a key, read as carefully as anything a browser hands back. */
function keptByTab(key: string): Kept {
  const saved = savedTabJson(key)
  if (!Array.isArray(saved)) return []
  return saved.filter((row): row is [ID, ID[]] => Array.isArray(row) && typeof row[0] === 'string' && isIds(row[1])).slice(-DRAWINGS_KEPT)
}

/** Which of the kept breakpoints the tab says an agent set: a mark that names no kept breakpoint is dropped. */
function setByAgentByTab(kept: Kept): Kept {
  return keptByTab(SET_BY_AGENT_KEY)
    .map(([drawing, shapes]) => [drawing, shapes.filter((id) => rowOf(kept, drawing).includes(id))] as const)
    .filter(([, shapes]) => shapes.length > 0)
}

const CARD_AWAY_KEY = browserKey('stepCardAway')

export const useRunDebug: UseBoundStore<StoreApi<RunDebugState>> = create<RunDebugState>()(() => {
  const kept = keptByTab(KEPT_KEY)
  return { kept, setByAgent: setByAgentByTab(kept), taken: null, stopped: null, byStop: null, flowStopped: null, cardAway: savedTabJson(CARD_AWAY_KEY) === true }
})

/** Puts the card that steps a piece of work away, or brings it back: kept by the tab, as the breakpoints are, whatever drawing is on the stage. */
export function putCardAway(away: boolean): void {
  useRunDebug.setState({ cardAway: away })
  saveTabJson(CARD_AWAY_KEY, away)
}

/** The rows with these as the drawing's, last: a drawing with none has no row. */
function withRow(rows: Kept, drawing: ID, shapes: readonly ID[]): Kept {
  const others = rows.filter(([id]) => id !== drawing)
  return shapes.length > 0 ? [...others, [drawing, shapes] as const] : others
}

function keptOf(drawing: ID): readonly ID[] {
  return rowOf(useRunDebug.getState().kept, drawing)
}

/** Those of a drawing's breakpoints that an agent set and the person has not set, cleared or put back since. */
function setByAgentOn(drawing: ID): readonly ID[] {
  const kept = keptOf(drawing)
  return rowOf(useRunDebug.getState().setByAgent, drawing).filter((id) => kept.includes(id))
}

/** True for the length of a call that an agent asked for (`askedByAgent`). */
let agentAsks = false

/**
 * Runs what an agent asked of the person's own commands. The breakpoints that are set meanwhile are noted as set by an agent, and a put back brings back an
 * agent's as an agent's; everything outside such a call is the person's.
 */
export function askedByAgent<T>(run: () => T): T {
  agentAsks = true
  try {
    return run()
  } finally {
    agentAsks = false
  }
}

/**
 * Keeps these as the breakpoints of a drawing, in the store and by the tab; a drawing with none is no longer kept. `byAgent`: those of them that an agent set,
 * kept beside them; a tab on which no agent set one keeps nothing of it. `took`: what this keeping took from the drawing, where it is "clear all": noted with
 * the list it leaves, in the same change of the store, so that who hears `kept` finds both. Every other keeping lets go of what was taken before.
 */
function keep(drawing: ID, shapes: readonly ID[], byAgent: readonly ID[], took: readonly ID[] | null = null): void {
  const state = useRunDebug.getState()
  const taken = took === null ? null : { drawing, shapes: took, setByAgent: setByAgentOn(drawing) }
  const kept = withRow(state.kept, drawing, shapes).slice(-DRAWINGS_KEPT)
  const setByAgent = withRow(
    state.setByAgent,
    drawing,
    byAgent.filter((id) => shapes.includes(id)),
  ).filter(([id]) => kept.some(([has]) => has === id))
  useRunDebug.setState({ kept, setByAgent, taken: taken === null ? null : { ...taken, left: kept } })
  saveTabJson(KEPT_KEY, kept)
  if (setByAgent.length > 0 || state.setByAgent.length > 0) saveTabJson(SET_BY_AGENT_KEY, setByAgent)
}

const NONE: ReadonlySet<ID> = new Set()
/** What `breakpointsNow` answered last, and for what. */
let answered: { doc: ArchDocument; of: readonly Spot[]; shapes: ReadonlySet<Spot> } | null = null

function sameMembers(a: ReadonlySet<ID>, b: ReadonlySet<ID>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/** Those of these breakpoints that name a shape of the drawing that can take one, in any of its diagrams. */
function standingOn(doc: ArchDocument, kept: readonly Spot[]): Set<Spot> {
  const taking = new Set(
    allNodes(doc)
      .filter((placed) => takesBreakpoint(placed.node))
      .map((placed) => spotOf(placed.diagramId, placed.node.id)),
  )
  return new Set(kept.filter((spot) => taking.has(spot)))
}

/**
 * The breakpoints of a drawing as it stands: the ONE reader. Those that name a shape of it that can take one,
 * in any of its diagrams. The same set for as long as it says the same, so that what is worked out for a set is
 * worked out once.
 */
export function breakpointsNow(doc: ArchDocument): ReadonlySet<Spot> {
  const of = keptOf(doc.id)
  if (of.length === 0) return NONE
  if (answered && answered.doc === doc && answered.of === of) return answered.shapes
  const there = standingOn(doc, of)
  const shapes = answered && sameMembers(answered.shapes, there) ? answered.shapes : there
  answered = { doc, of, shapes }
  return shapes
}

/** The shapes of the open diagram that have a breakpoint, by their ids. */
export function breakpointsHere(doc: ArchDocument): ID[] {
  const open = doc.openDiagramId ?? null
  return [...breakpointsNow(doc)].map(spotSaid).flatMap(({ diagramId, nodeId }) => (diagramId === open ? [nodeId] : []))
}

/** Whether a shape of the open diagram has a breakpoint. */
export const hasBreakpoint = (doc: ArchDocument, nodeId: ID): boolean => breakpointsNow(doc).has(spotOf(doc.openDiagramId ?? null, nodeId))

/**
 * Sets a breakpoint on each of these shapes of the open diagram, or clears theirs. A shape that can take none
 * is passed over. `refused`: true when one or more were not set because the drawing has the most it takes.
 */
export function setBreakpoints(doc: ArchDocument, ids: readonly ID[], on: boolean): { refused: boolean } {
  const before = keptOf(doc.id)
  const spotHere = (id: ID): Spot => spotOf(doc.openDiagramId ?? null, id)
  const shapes = ids.map(spotHere)
  if (!on) {
    keep(
      doc.id,
      before.filter((id) => !shapes.includes(id)),
      setByAgentOn(doc.id),
    )
    return { refused: false }
  }
  let room = MOST_BREAKPOINTS - breakpointsNow(doc).size
  const after = [...before]
  let refused = false
  for (const id of ids) {
    if (after.includes(spotHere(id)) || !takesBreakpoint(doc.nodes[id])) continue
    if (room <= 0) {
      refused = true
      continue
    }
    after.push(spotHere(id))
    room--
  }
  // Set by an agent, the new ones are noted as an agent's; set by the person, every shape that was asked for is the person's from here on.
  const byAgent = agentAsks ? [...setByAgentOn(doc.id), ...after.slice(before.length)] : setByAgentOn(doc.id).filter((id) => !shapes.includes(id))
  if (after.length !== before.length) keep(doc.id, after, byAgent)
  return { refused }
}

/**
 * Clears every breakpoint of a drawing, those of shapes that are gone too, and holds what it took (`putBackBreakpoints`). Answers how many stood on shapes that
 * are there.
 */
export function clearAllBreakpoints(doc: ArchDocument): number {
  const count = breakpointsNow(doc).size
  keep(doc.id, NO_IDS, NO_IDS, keptOf(doc.id))
  return count
}

/** What "clear all" took from a drawing that can still be put back: what it took last, while no breakpoint was set or cleared since; null where there is none. */
function takenFrom(doc: ArchDocument): Taken | null {
  const { taken, kept } = useRunDebug.getState()
  return taken !== null && taken.drawing === doc.id && taken.left === kept && taken.shapes.length > 0 ? taken : null
}

/**
 * How many of the breakpoints "clear all" took from a drawing would stand again if they were put back now: those of shapes that are there. None once a
 * breakpoint was set or cleared since, and none on another drawing.
 */
export function breakpointsToPutBack(doc: ArchDocument): number {
  const taken = takenFrom(doc)
  return taken === null ? 0 : standingOn(doc, taken.shapes).size
}

/**
 * Puts back what "clear all" took from a drawing, those of shapes that are gone too (Undo brings such a shape back with its breakpoint). Answers how many of
 * them stand on shapes that are there; nothing is put back, and 0 answered, once a breakpoint was set or cleared since. Put back by the person, all of them are
 * the person's; put back by an agent, those that an agent had set are an agent's again.
 */
export function putBackBreakpoints(doc: ArchDocument): number {
  const taken = takenFrom(doc)
  if (taken === null) return 0
  keep(doc.id, taken.shapes, agentAsks ? taken.setByAgent : NO_IDS)
  return breakpointsNow(doc).size
}

/**
 * Clears the breakpoints of a drawing that an agent set and the person has not set, cleared or put back since; the person's stay. What it clears is not held
 * for a put back, and what the last "clear all" took of an agent's is put back no more either, whoever asked for that clear: a put back from here on brings
 * back the person's alone. Answers how many of the cleared ones stood on shapes that are there.
 */
export function clearBreakpointsSetByAgent(doc: ArchDocument): number {
  const taken = takenFrom(doc)
  if (taken !== null && taken.setByAgent.length > 0) useRunDebug.setState({ taken: { ...taken, shapes: taken.shapes.filter((id) => !taken.setByAgent.includes(id)), setByAgent: NO_IDS } })
  const theirs = setByAgentOn(doc.id)
  if (theirs.length === 0) return 0
  const count = standingOn(doc, theirs).size
  keep(
    doc.id,
    keptOf(doc.id).filter((id) => !theirs.includes(id)),
    NO_IDS,
  )
  return count
}

/**
 * True while the run stands at the last stop: the ONE reading of it. The playhead's own values are handed in
 * (its run, its moment, its step): true only at the stop's moment of that run, and in a run that goes in steps
 * on the stop's step. Whatever moves the playhead makes it false by that alone.
 */
export function standsAtStop(run: FactoryRun | null, time: Seconds, beat: number): boolean {
  const stop = useRunDebug.getState().stopped
  return stop !== null && stop.run === run && stop.time === time && (stop.beat === null || stop.beat === beat)
}

/**
 * True while Basic's data flow stands at its last stop: the ONE reading of it, with the flow's own values handed
 * in (whether it plays, and its clock, which is asked only where a stop is). Paused, at the stop's moment: a
 * flow that goes on, and one that was reset, make it false by that alone.
 */
export function flowStandsAtStop(playing: boolean, clock: () => Seconds): boolean {
  const stop = useRunDebug.getState().flowStopped
  return stop !== null && !playing && stop.time === clock()
}

/**
 * How far the run has gone on from a stop: the moment the clock last played to, for as long as it has only
 * played on from that stop. Null once anything else put the playhead somewhere (a seek, the scrubber) and once
 * a whole glide has passed: the stop is over then, and shortens no glide when the playhead comes by its moment
 * again.
 */
let wentOn: { from: RunStop; to: Seconds } | null = null

/**
 * The clock says where it plays the playhead of a run that goes in time, in one frame: from one moment to
 * another. A frame that sets off at the stop's moment, and each one that sets off where the last one ended,
 * is the run going on from that stop.
 */
export function notePlayedOn(run: FactoryRun | null, from: Seconds, to: Seconds): void {
  const stop = useRunDebug.getState().stopped
  const fromTheStop = stop !== null && stop.run === run && stop.beat === null && (from === stop.time || (wentOn?.from === stop && wentOn.to === from))
  wentOn = fromTheStop ? { from: stop, to } : null
}

/**
 * How long a piece of work that has just hopped is still drawn on its connector, at a moment of a run that
 * goes in time (`glide`, in the run's own seconds). At a stop the picture is the record's: nothing while the
 * run stands there, and as it goes on (`notePlayedOn`) no more than the time gone since, until a whole glide
 * has passed. So the work that stood at the shape stays standing and never goes back onto its connector.
 * Everywhere else the glide is as it was handed in.
 */
export function glideSince(run: FactoryRun | null, glide: Seconds, time: Seconds): Seconds {
  const stop = useRunDebug.getState().stopped
  if (!stop || stop.run !== run || stop.beat !== null) return glide
  if (time === stop.time) return 0
  if (wentOn?.from !== stop || wentOn.to !== time) return glide
  const gone = time - stop.time
  if (gone < glide) return gone
  wentOn = null
  return glide
}
