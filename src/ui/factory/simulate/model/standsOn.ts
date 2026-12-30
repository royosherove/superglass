import type { FactoryGraph, Station } from '../../../../factory/engine'
import type { ID, StationId } from '../../../../model/types'

/** What a shape of the run is called on the stage: its name on one line, or the words for none. */
export function labelOf(station: Station | undefined): string {
  return station?.label.replace(/\s+/g, ' ').trim() || 'A shape with no name'
}

/**
 * Where something about a shape of the run stands: on the shape itself when it is in the diagram on the stage,
 * else on the shape of that diagram it is inside, its doorway (`inner` then names the one that was asked for).
 * Null when nothing on the stage leads to it.
 */
export function standsOn(graph: FactoryGraph, id: StationId, scope: StationId): { node: ID; inner: string | null } | null {
  const asked = graph.stations.get(id)
  let station = asked
  for (let depth = 0; station && depth < 16; depth++) {
    if ((station.parent ?? '') === scope) return { node: station.nodeId, inner: station === asked ? null : labelOf(asked) }
    station = station.parent === null ? undefined : graph.stations.get(station.parent)
  }
  return null
}
