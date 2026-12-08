import { getRoutes } from '../../geometry/routing'
import type { ArchDocument, ID } from '../../model/types'
import { buildTopology } from '../../sim/topology'

/**
 * What a shape does in the data flow right now, for the hint under its "Role" field.
 *
 * Asked of the simulation's own flow graph rather than re-derived here, so the hint cannot disagree with
 * what Play shows (the graph also picks a starter for closed loops that nothing feeds, for instance).
 */
export type FlowPart = 'source' | 'process' | 'sink' | 'idle'

type Topology = ReturnType<typeof buildTopology>

/** Documents are immutable snapshots, so one flow graph per document object is enough. */
const topologies = new WeakMap<ArchDocument, Topology>()

/** `idle` when no connector that carries data touches the shape. */
export function flowPart(doc: ArchDocument, nodeId: ID): FlowPart {
  let topology = topologies.get(doc)
  if (!topology) {
    topology = buildTopology(doc, getRoutes(doc))
    topologies.set(doc, topology)
  }
  return topology.nodes.get(nodeId)?.role ?? 'idle'
}

/** One plain sentence about the part a shape plays, shown while its role is left on automatic. */
export function describeFlowPart(part: FlowPart): string {
  switch (part) {
    case 'source':
      return 'Right now it is a source.'
    case 'sink':
      return 'Right now it is a sink: nothing flows out.'
    case 'process':
      return 'Right now it passes data on.'
    case 'idle':
      return 'No data reaches it yet. Connect it to a shape.'
  }
}
