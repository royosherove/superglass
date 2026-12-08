import type { NodeRef, Scenario, ScenarioStep, StationId, StepHop } from '../../model/types'
import type { FactoryGraph, Link, Station } from './types'

/**
 * How the steps of a told story are read against the drawing (docs/design/ai-factory-spec.md, 4.6), written once:
 * a scenario's steps and a step's hops, the copies of the connector a hop names, whether work travels a connector,
 * where a hop along it starts and ends, and how a scenario names a connector and a shape. Read by the engine's
 * story (`told.ts`) and its ways on (`ways.ts`), and by Story's recording (`../story/path.ts`, `../story/clicks.ts`)
 * and captions (`../story/captions.ts`): by the file, not through `index.ts`.
 *
 * A leaf: it imports types and nothing else, because `told.ts`, which every run is made with, reads it. What asks
 * the engine about a story is a file of its own for that reason (`passedOver.ts`).
 */

/* ------------------------------------------------------------ the list of steps */

/** The steps of a scenario and the hops of a step, also when a hand-made one leaves the list out. */
export const stepsIn = (scenario: Scenario): readonly ScenarioStep[] => scenario.steps ?? []
export const hopsIn = (step: ScenarioStep): readonly StepHop[] => step.hops ?? []

/* ------------------------------------------------------------ reading the graph */

/** The copies of every connector of a graph, by the name a hop has for them. Made once for a graph: its connectors do not change once it is made. */
const copiesByGraph = new WeakMap<FactoryGraph, Map<string, Link[]>>()

/** Every copy of a connector a hop can name, in the order of the graph: one in the main diagram, one for each doorway into an inner one. */
export function copiesOf(graph: FactoryGraph, hop: StepHop): readonly Link[] {
  let copies = copiesByGraph.get(graph)
  if (!copies) {
    copies = new Map()
    for (const link of graph.links.values()) {
      const key = `${link.diagram ?? ''}|${link.edgeId}`
      const list = copies.get(key)
      if (list) list.push(link)
      else copies.set(key, [link])
    }
    copiesByGraph.set(graph, copies)
  }
  return copies.get(`${hop.diagram ?? ''}|${hop.edge}`) ?? []
}

/** Work travels a hand-off and a call, and nothing else: never a relation or a `uses` connector. */
export const travels = (link: Link): boolean => link.role === 'flow' || link.role === 'call'
/** Where a hop along a connector starts and ends: a hand-off can be told against its arrow, a call never is. */
export const startOf = (link: Link, hop: StepHop): StationId => (hop.back && link.role === 'flow' ? link.to : link.from)
export const endOf = (link: Link, hop: StepHop): StationId => (hop.back && link.role === 'flow' ? link.from : link.to)

/** The hop that travels a connector, as a step keeps it; `back`: against its arrow. */
export function hopAlong(link: Link, back = false): StepHop {
  const hop: StepHop = { edge: link.edgeId }
  if (link.diagram !== null) hop.diagram = link.diagram
  if (back) hop.back = true
  return hop
}

/** A shape as a scenario names it. */
export function refOf(station: Station): NodeRef {
  return station.diagram === null ? { node: station.nodeId } : { node: station.nodeId, diagram: station.diagram }
}

/** The shape a scenario names, as the engine finds it: the one in the main diagram by its id, else the first copy of it behind a door. */
export function stationAt(graph: FactoryGraph, ref: NodeRef): Station | undefined {
  const diagram = ref.diagram ?? null
  const main = graph.stations.get(ref.node)
  if (main && main.nodeId === ref.node && main.diagram === diagram) return main
  for (const station of graph.stations.values()) if (station.nodeId === ref.node && station.diagram === diagram) return station
  return undefined
}
