import { wayToDiagram } from '../../api/view'
import { currentDoc, selectFromKeyboard, toast } from '../../commands/context'
import { aboutReader } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { useUI } from '../../store/uiStore'
import { goToItems } from '../visited/go'
import { NOT_ON_DRAWING, NOT_WHILE_PRESENTING } from './words'

/**
 * Goes to what a decision is about: the first of its items that is in the drawing. In the open diagram a shape
 * is gone to as the finder goes (../find/go.ts: selected, framed with its surroundings) and a connector is
 * selected; in another diagram, as a search's door goes there (../visited/go.ts: the diagram inside is opened by
 * the way of shapes, the item lit alone, and one "Go back" returns). Says why where there is nothing to go to.
 * Nothing is written to the drawing.
 */
export function goToDecision(record: Decision): boolean {
  const doc = currentDoc()
  const item = record.about.map(aboutReader(doc)).find((one) => one.live)
  if (!item) {
    toast(NOT_ON_DRAWING)
    return false
  }
  const nodeIds = item.type === 'shape' ? [item.id] : []
  const edgeIds = item.type === 'connector' ? [item.id] : []
  const elsewhere = item.diagram !== (doc.openDiagramId ?? null)
  if (useUI.getState().presenting && (elsewhere || item.type === 'connector')) {
    toast(NOT_WHILE_PRESENTING)
    return false
  }
  if (elsewhere) {
    const way = wayToDiagram(doc, item.diagram)
    return way !== null && goToItems({ way, nodeIds, edgeIds })
  }
  // The finder's going reads the stage's rig: fetched when first gone, so that this stands where there is no stage.
  if (item.type === 'shape') void import('../find/go').then(({ goToItem }) => goToItem(item.id))
  else selectFromKeyboard([], edgeIds)
  return true
}
