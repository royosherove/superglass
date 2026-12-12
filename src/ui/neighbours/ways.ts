import { wayTogether } from '../../hoverFlow/rule'
import type { FlowWay } from '../../hoverFlow/rule'
import type { ArchDocument, NodeItem } from '../../model/types'
import { keptFromHand } from '../connectTo/reach'
import { notShown, offStage } from './map'
import type { Tile } from './map'

/** Which way the stroke beside a neighbour shows: the way its connectors carry together; none where they are still, and none for a neighbour that is not on the stage. */
export const wayOfTile = (tile: Tile): FlowWay | null => (notShown(tile) ? null : wayTogether(tile.joined))

/** Which way the stroke of the row "and N more" shows: the way the connectors of the neighbours `behind` it that are on the stage carry together. */
export const wayOfMore = (behind: readonly Tile[]): FlowWay | null => wayTogether(behind.filter((tile) => !notShown(tile)).flatMap((tile) => tile.joined))

/** Whether each shape of the open diagram is on the stage now, for whoever shows the way of a connector on the drawing: by what the card keeps on its tiles, so the two agree. */
export function onStageOf(doc: ArchDocument): (shape: NodeItem) => boolean {
  const kept = keptFromHand(doc)
  return (shape) => !offStage(kept(shape))
}
