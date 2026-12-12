import { wayTogether } from '../../hoverFlow/rule'
import type { FlowWay } from '../../hoverFlow/rule'
import { notShown } from './map'
import type { Tile } from './map'

/** Which way the stroke beside a neighbour shows: the way its connectors carry together; none where they are still, and none for a neighbour that is not on the stage. */
export const wayOfTile = (tile: Tile): FlowWay | null => (notShown(tile) ? null : wayTogether(tile.joined))

/** Which way the stroke of the row "and N more" shows: the way the connectors of the neighbours `behind` it that are on the stage carry together. */
export const wayOfMore = (behind: readonly Tile[]): FlowWay | null => wayTogether(behind.filter((tile) => !notShown(tile)).flatMap((tile) => tile.joined))
