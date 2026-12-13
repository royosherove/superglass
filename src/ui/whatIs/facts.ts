import { explanationOf } from '../../model/explanation'
import { decidedAbout } from '../decisions/card'
import { connectorIn, joinedBy, shapeIn } from '../../model/neighbours'
import { kindName, kindSentence } from '../../model/shapeWords'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { waitSource } from '../../scene/factory/waitSource'
import { modelInHand } from '../../scene/miniature/state'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { diagramInside } from '../inspector/diagramLinks'
import { firstLine } from '../inspector/summary'
import { inFloatingLayer } from '../kit/focus'
import { hasMap } from '../neighbours/hasMap'
import { inBreakMarkReach } from '../runWatch/follow'
import { shapeName } from '../wrap/words'
import { handsNow } from './hands'
import { useOpenCard } from './open'
import type { WhatIsFacts, WhatIsItem } from './when'

/*
 * What the card reads of the drawing and of the moment: for the card itself (./WhatIsCard.tsx), for the card
 * that is open (./OpenCard.tsx) and for the command that opens it (./commands.ts).
 */

/** The id of the explanation a shape or a connector of a drawing names, if it names one. */
const explainedBy = (doc: ArchDocument, item: WhatIsItem): ID | undefined =>
  ('node' in item ? shapeIn(doc.nodes, item.node) : connectorIn(doc.edges, item.connector))?.explainedBy

/** The facts of this moment: the stores', the hands', and where the keyboard is on the page. */
export function factsNow(): WhatIsFacts {
  const ui = useUI.getState()
  const hands = handsNow()
  const { doc } = useDoc.getState()
  const { nodeIds, edgeIds } = ui.selection
  const holder = document.activeElement
  return {
    factory: ui.appMode === 'factory',
    pointedAt: ui.hoveredNodeId,
    pointedAtConnector: ui.hoveredEdgeId,
    keptAt: hands.keptAt,
    letGoAt: hands.letGoAt,
    walkedTo: hands.walkedTo,
    selectedAlone: nodeIds.length === 1 && edgeIds.length === 0 ? nodeIds[0] : null,
    armed: ui.tool !== 'select',
    dragging: ui.gesture !== null,
    typing: ui.editing !== null,
    // The card that is open is such a layer from the moment it is asked for, before the keyboard is in it.
    layerOpen: ui.dialog !== null || useOpenCard.getState().item !== null || (holder !== null && inFloatingLayer(holder)),
    capturing: ui.exporting,
    moving: ui.diagramTransition !== null,
    inBreakMarkReach: inBreakMarkReach(),
    onModel: modelInHand(),
    // The card of a wait shows somewhere, or will for this shape: a shape that wears a sign is that card's.
    waitSpeaksFor: (node) => ui.waitCard !== null || waitSource().sign(node) !== undefined,
    holdsDiagram: (node) => diagramInside(doc, shapeIn(doc.nodes, node)) !== undefined,
    explains: (item) => explanationOf(doc, explainedBy(doc, item)) !== undefined,
    decided: (item) => decidedAbout(doc, item).length > 0,
    joins: (connector) => joinedBy(doc, connector) !== undefined,
    // Basic has no map.
    hasMap: (node) => ui.appMode === 'factory' && hasMap(doc, node),
    shape: (id) => shapeIn(doc.nodes, id),
  }
}

/**
 * How the card of a shape is headed: by the name of its kind over the kind's one sentence, where the kind has a
 * sentence in this interface; else by the shape's own name alone, whole (a name of two lines on one). Basic says
 * no kind's sentence anywhere, and a text, a sticky note and a picture have none. A named product says its two
 * sentences in the place of that one sentence, under the same name (./ProductSays.tsx).
 */
export function headOf(shape: NodeItem, factory: boolean): { name: string; sentence: string } {
  const sentence = factory ? kindSentence(shape) : ''
  return { name: sentence !== '' ? kindName(shape) : shapeName(shape), sentence }
}

/**
 * What a connector is called: the first line of its own text, else the two shapes it joins, each by its name
 * WHOLE as a tile of the card says it ("Wait for documents to Classify documents": a name of two lines on one);
 * '' where a shape at one of its ends is gone.
 */
export function connectorName(doc: ArchDocument, edge: EdgeItem): string {
  const joins = joinedBy(doc, edge.id)
  return firstLine(edge.label) ?? (joins ? `${shapeName(joins.from)} to ${shapeName(joins.to)}` : '')
}

/** What an item of a drawing is called: a shape by its name, a connector as `connectorName` says; undefined where the drawing has no such item. */
export function itemName(doc: ArchDocument, item: WhatIsItem): string | undefined {
  if ('node' in item) {
    const shape = shapeIn(doc.nodes, item.node)
    return shape && shapeName(shape)
  }
  const connector = connectorIn(doc.edges, item.connector)
  return connector && connectorName(doc, connector)
}
