import { explanationOf } from '../../model/explanation'
import { connectorIn, joinedBy, shapeIn } from '../../model/neighbours'
import type { ArchDocument, ID } from '../../model/types'
import { decidedAbout } from '../decisions/card'
import { diagramInside } from '../inspector/diagramLinks'
import type { WhatIsFacts, WhatIsItem } from './when'

/** What `saysSomething` (./when.ts) asks of a drawing. */
export type DrawingFacts = Pick<WhatIsFacts, 'holdsDiagram' | 'explains' | 'decided' | 'joins' | 'shape'>

/** The id of the explanation a shape or a connector of a drawing names, if it names one. */
const explainedBy = (doc: ArchDocument, item: WhatIsItem): ID | undefined =>
  ('node' in item ? shapeIn(doc.nodes, item.node) : connectorIn(doc.edges, item.connector))?.explainedBy

/**
 * What the card asks of a drawing, answered from that drawing alone: for the card over the drawing of the store
 * (./facts.ts), and for the film of a recording over the drawing of each of its moments
 * (../../export/filmCard.ts). It loads no store.
 */
export function drawingFacts(doc: ArchDocument): DrawingFacts {
  return {
    holdsDiagram: (node) => diagramInside(doc, shapeIn(doc.nodes, node)) !== undefined,
    explains: (item) => explanationOf(doc, explainedBy(doc, item)) !== undefined,
    decided: (item) => decidedAbout(doc, item).length > 0,
    joins: (connector) => joinedBy(doc, connector) !== undefined,
    shape: (id) => shapeIn(doc.nodes, id),
  }
}
