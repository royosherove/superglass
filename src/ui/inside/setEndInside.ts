import { useDoc } from '../../store/docStore'
import type { ID, InsidePlace } from '../../model/types'
import { canBeLedTo, contentAt, diagramContent } from './ends'
import type { EndName, Where } from './ends'

/**
 * Writes where a connector goes in (its `target`) or comes out (its `source`) of the diagram inside the shape
 * that end is at: the id of a shape directly inside, or null for nothing said, which takes the field off the
 * end (no own key is left). With it goes the place on that shape's outline where the connector's arrow stands
 * (`at`: where a person let its end go); without one the app chooses the place, also where one was kept before.
 *
 * One undo step, through the store's `apply`, which reaches the open diagram and the frames of `doc.trail`
 * alike: `where` says whether the connector lies in the open diagram or in the one above it (the outer
 * shape's connectors while its inside is open). Choosing what already holds writes nothing and files no step.
 *
 * Answers false, with nothing written, where the end is at no shape with a diagram inside, or the shape named
 * is not one a connector can be led to there (a zone, a text, a note, a picture, a shape of another diagram).
 */
export function setEndInside(edgeId: ID, end: EndName, inside: ID | null, where: Where = 'open', at: InsidePlace | null = null): boolean {
  const { doc, apply } = useDoc.getState()
  const content = contentAt(doc, where)
  const edge = content?.edges[edgeId]
  if (!content || !edge) return false
  if (inside !== null) {
    const shape = content.nodes[edge[end].nodeId]
    const within = shape?.explodesTo ? diagramContent(doc, shape.explodesTo) : null
    const named = within?.nodes[inside]
    if (!named || !canBeLedTo(named)) return false
  }
  apply((draft) => {
    const edges = where === 'open' ? draft.edges : draft.trail?.[draft.trail.length - 1]?.edges
    const written = edges?.[edgeId]?.[end]
    if (!written) return
    if (inside === null) delete written.inside
    else written.inside = inside
    const kept = written.insideAt
    if (inside === null || at === null) delete written.insideAt
    // The place it has already is left as it is: nothing is written, and no step is filed for it.
    else if (kept?.side !== at.side || kept.offset !== at.offset) written.insideAt = { side: at.side, offset: at.offset }
  })
  return true
}
