import { factoryGraph, openScenario } from '../factory'
import { playable } from '../factory/playable'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { isEdgeShown } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { whyNoLoopTravels } from './loopsPlay'
import { runHoldsStage } from './runHoldsStage'
import { buildTopology } from './topology'

/*
 * WHAT WOULD PLAY ALONE IN AI FACTORY, asked before anything is played: by the grey “Play” of the simple
 * interface (../ui/lean/playable.ts), by a clip, which films what Play plays (../export/video.ts), and by the
 * playback that an agent asks of a tab (../remote/uiActions.ts). What plays is `playAlone` of ./simStore.ts.
 */

/**
 * A route for every connector, in the place of the router: whether a shape sends does not turn on how long the
 * way is, and the router lays a route for every connector whose two shapes are in the drawing.
 */
const SOME_ROUTE = { get: () => ({ length: 1 }) }

/** What the answer turns on: the shapes, the connectors and the layers of the drawing, and the shapes that are shown. */
type AskedOf = Pick<ArchDocument, 'nodes' | 'edges' | 'layers'> & { shown: readonly ID[] | null }

/** What the last answer was worked out from, with the answer: it stands until one of these is another. */
let answered: (AskedOf & { would: boolean }) | null = null

const same = (one: AskedOf, other: AskedOf): boolean =>
  one.nodes === other.nodes && one.edges === other.edges && one.layers === other.layers && one.shown === other.shown

/**
 * True where a dot would travel on the stage as it is shown: a shape that sends by itself stands at a connector
 * that carries data. Those are the flows that play alone. It is the answer of the flow graph that the engine
 * plays (./runtime.ts), read off a graph put together with no route worked out: once for each change of the
 * shapes, the connectors, the layers or what is shown, and at no other asking. The two part in one case, for
 * as long as an arrival lasts (`ARRIVE_MS` of ../scene/liveChanges.ts): a connector that still draws itself in
 * counts here from the moment it comes, by whether it is shown and carries data, while the engine sends no dot
 * along it until it stands. So the answer is the one that holds once the connector has arrived, and whoever
 * asked while it came need not ask again.
 */
export function flowsWouldPlay(): boolean {
  const { doc } = useDoc.getState()
  const asked: AskedOf = { nodes: doc.nodes, edges: doc.edges, layers: doc.layers, shown: useUI.getState().shownNodeIds }
  if (!answered || !same(answered, asked)) answered = { ...asked, would: buildTopology(doc, SOME_ROUTE, isEdgeShown).sources.length > 0 }
  return answered.would
}

/**
 * True where a press of Play makes no run and something plays alone instead: no run has the stage
 * (./runHoldsStage.ts), no piece of work would take a step under the scenario in hand, and a dot or the arrowhead
 * of a loop would travel.
 */
export function wouldPlayAlone(): boolean {
  if (runHoldsStage() || playable(factoryGraph(), openScenario()).can) return false
  return flowsWouldPlay() || whyNoLoopTravels() === null
}
