import { connectorIn, shapeIn } from '../../model/neighbours'
import type { ArchDocument } from '../../model/types'
import { waitSource } from '../../scene/factory/waitSource'
import { modelInHand } from '../../scene/miniature/state'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { inFloatingLayer } from '../kit/focus'
import { hasMap } from '../neighbours/hasMap'
import { inBreakMarkReach } from '../runWatch/follow'
import { shapeName } from '../wrap/words'
import { connectorName } from './called'
import { drawingFacts } from './drawingFacts'
import { handsNow } from './hands'
import { useOpenCard } from './open'
import type { WhatIsFacts, WhatIsItem } from './when'

/*
 * What the card reads of the drawing and of the moment: for the card itself (./WhatIsCard.tsx), for the card
 * that is open (./OpenCard.tsx) and for the command that opens it (./commands.ts).
 */

/* How a shape is headed and what a connector is called stand in ./called.ts, which loads no store: handed on here, where the card and the folders beside it ask them. */
export { connectorName, headOf } from './called'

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
    // Whether a shape has a card goes by what it is on the stage: another kind may have a sentence where the file's has none.
    ...drawingFacts(withShapesOnStage(doc)),
    hasMap: (node) => hasMap(doc, node),
  }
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
