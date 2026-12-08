import type { ID, StationId } from '../../model/types'

/**
 * A shape or a connector of a diagram as the record names it: by its own id on the top diagram (`scope` is ''),
 * and inside a shape by that shape's name in the record, a '/' and its id. The graph is built with these names
 * (graph.ts), so whoever asks the record about a thing of the diagram on the stage names it through here.
 */
export function stationIdOf(id: ID, scope: StationId): StationId {
  return scope ? `${scope}/${id}` : id
}
