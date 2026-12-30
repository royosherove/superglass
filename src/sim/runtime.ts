import { getRoutes } from '../geometry/routing'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { invalidate } from '../scene/bridge'
import { tiedTo } from '../scene/inside/rimLayout'
import { drawnRim } from '../scene/inside/rimSource'
import { edgeArrival, liveChangesActive } from '../scene/liveChanges'
import { apartOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { isEdgeShown } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { comingIn } from './comesIn'
import type { WayIn } from './comesIn'
import { FlowEngine } from './engine'
import type { FlowSnapshot } from './engine'
import { useLoopsAlone } from './loopsPlay'
import { buildTopology, EMPTY_TOPOLOGY } from './topology'
import type { FlowTopology } from './topology'

/**
 * The one simulation the app runs, and its link to the document and to what the stage shows of it.
 * Kept apart from the store so the live feed can drive the engine without importing the transport state.
 *
 * The flow graph is built from the document and from two things that are not in it:
 * - "show only" (`useUI.shownNodeIds`, docs/ARCHITECTURE.md §4.17): a connector that is off the stage carries
 *   no data, exactly as if its layer were hidden;
 * - arrivals (`scene/liveChanges.ts`, §4.15): a connector that is still drawing itself carries none until it is
 *   drawn. (A shape that is leaving is already gone from the document, and its connectors with it.)
 * And, while a diagram inside a shape is open, from the diagrams above it: the colours that data wears there
 * come in with it (`comesIn.ts`).
 */

export const flowEngine = new FlowEngine()

/**
 * True while the interface in use is not Basic, which the data flow belongs to: its bar, its live feed and what
 * a script asks of it are Basic's alone, whatever the stage plays.
 */
export function basicIsAway(): boolean {
  return useUI.getState().appMode !== 'basic'
}

/**
 * True while the data flow stands down: whenever the interface in use is not Basic, which the flow belongs to
 * (docs/design/ai-factory-core.md, 1.5), unless the flows of the drawing play alone there (./loopsPlay.ts). The
 * AI factory interface shows work with a run of its own; of the data flow nothing is drawn, stepped or put in
 * motion there but those flows, and the run that Basic holds is kept as it stands until Basic is back.
 */
export function flowStandsDown(): boolean {
  return basicIsAway() && !useLoopsAlone.getState().flows
}

let synced: ArchDocument | null = null
let syncedShown: readonly ID[] | null = null
/** The connectors that were still drawing themselves when the graph was last built, as one string of ids. */
let syncedArriving = ''

/** True when two snapshots of a document cannot differ in anything the flow graph is built from. */
function sameFlowInputs(a: ArchDocument, b: ArchDocument): boolean {
  return a.nodes === b.nodes && a.edges === b.edges && a.layers === b.layers && a.settings === b.settings && a.trail === b.trail
}

/** The connectors of `doc` that are still drawing themselves right now ('' when none is, which is nearly always). */
export function arrivingNow(doc: ArchDocument): string {
  if (!liveChangesActive()) return ''
  let ids = ''
  for (const id in doc.edges) if (edgeArrival(id) < 1) ids += `${id} `
  return ids
}

/** Whether a connector can carry data right now, as far as the stage is concerned. */
export function carriesFlow(edge: EdgeItem): boolean {
  return isEdgeShown(edge) && edgeArrival(edge.id) >= 1
}

/** Where a connector of the diagram above comes into the open diagram, as the stage draws it: at the shape its rim arrow is tied to. */
function wayIn(doc: ArchDocument): WayIn {
  const { appMode, activeLayerId } = useUI.getState()
  return (edge) => {
    const arrow = drawnRim(doc, appMode === 'factory', activeLayerId).find((one) => one.edgeId === edge.id && one.points === 'in')
    return arrow ? tiedTo(arrow) : null
  }
}

/** The flow graph of the diagram that is open on the stage. */
function topologyOf(doc: ArchDocument): FlowTopology {
  try {
    return buildTopology(doc, getRoutes(doc), carriesFlow, comingIn(doc, wayIn(doc)))
  } catch (error) {
    // A connector the router cannot route must not take the frame loop (and with it the whole stage) down.
    console.error('Data flow is off for this version of the diagram: its connectors could not be read', error)
    return EMPTY_TOPOLOGY
  }
}

/**
 * Brings the engine's topology up to date with the current document and returns it.
 * Cheap to call every frame: nothing happens unless the document changed in a way that matters to the flow,
 * the set of shapes on the stage changed, or a connector finished (or started) drawing itself.
 */
export function syncFlowTopology(): FlowTopology {
  const doc = apartOnStage(useDoc.getState().doc)
  const shown = useUI.getState().shownNodeIds
  const arriving = arrivingNow(doc)
  const sameStage = shown === syncedShown && arriving === syncedArriving
  if (doc === synced && sameStage) return flowEngine.topology
  const unchanged = sameStage && synced !== null && sameFlowInputs(synced, doc)
  synced = doc
  syncedShown = shown
  syncedArriving = arriving
  if (unchanged) return flowEngine.topology
  const topology = topologyOf(doc)
  flowEngine.setTopology(topology)
  return topology
}

/** The runs of the diagrams of this document that are not on the stage right now, by diagram ('' is the outer one). */
const parked = new Map<ID, FlowSnapshot>()

/**
 * A different diagram of the same document took the stage: a shape was exploded, or its inner diagram closed.
 * The run so far belongs to the diagram that left, so it is set aside with it; the diagram that arrived carries
 * on with the run it had when it left the stage, or starts clean when it has none. Returns its topology.
 *
 * `syncFlowTopology` would not do here: it keeps the packets on every connector whose id the two diagrams
 * happen to share.
 */
export function switchFlowDiagram(left: ID | null, arrived: ID | null): FlowTopology {
  if (flowEngine.pristine) parked.delete(left ?? '')
  else parked.set(left ?? '', flowEngine.snapshot())
  const run = parked.get(arrived ?? '')
  parked.delete(arrived ?? '')
  if (run) return restoreFlowRun(run)
  const topology = stageTopology()
  flowEngine.restart(topology)
  return topology
}

/** Builds the flow graph of what is on the stage right now, and notes that the engine is being brought up to it. */
function stageTopology(): FlowTopology {
  const doc = apartOnStage(useDoc.getState().doc)
  synced = doc
  syncedShown = useUI.getState().shownNodeIds
  syncedArriving = arrivingNow(doc)
  return topologyOf(doc)
}

/**
 * Puts a run back as `flowEngine.snapshot()` took it, on the diagram as it is now: packets on connectors that
 * were edited away since the snapshot are dropped, everything else is exactly as it was. Returns the topology.
 */
export function restoreFlowRun(run: FlowSnapshot): FlowTopology {
  flowEngine.restore(run)
  const topology = stageTopology()
  flowEngine.setTopology(topology)
  return topology
}

/**
 * Sets `runs` aside in place of the runs that are set aside, and hands those out: for whoever shows another flow
 * on the stage for a while (the replay of a take) and gives the runs back by the same call.
 */
export function swapParkedRuns(runs: ReadonlyMap<ID, FlowSnapshot>): Map<ID, FlowSnapshot> {
  const were = new Map(parked)
  parked.clear()
  for (const [diagram, run] of runs) parked.set(diagram, run)
  return were
}

/** Lets go of the runs set aside for diagrams that are not on the stage (Stop, another document). */
export function forgetParkedRuns(): void {
  parked.clear()
}

/** Asks the scene for a frame (it renders on demand, so something has to say when the flow needs one). */
export function wakeScene(): void {
  invalidate()
}
