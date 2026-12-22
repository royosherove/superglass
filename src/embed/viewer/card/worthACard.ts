import { SIDES } from '../../../ui/neighbours/map'
import type { CardSays } from './cardSays'

/** True where a side of the map of a shape lists a neighbour. */
export const hasNeighbours = ({ map }: CardSays): boolean => SIDES.some((side) => map[side].tiles.length > 0)

/**
 * True where the card has more to say of a shape than its name, which the shape shows itself: a kind, a state,
 * a diagram inside it, or a neighbour. A shape with none of them has no card.
 */
export const worthACard = (says: CardSays): boolean => says.kind !== '' || says.state !== '' || says.inside !== null || hasNeighbours(says)
