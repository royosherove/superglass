/**
 * How many rows of a card are drawn where the frame is too low for all of them: whole rows alone, and under
 * them room for one row more, which says that more is there. `bottoms`: where each row ends, from the upper
 * edge of the card, in the order drawn. `room`: how far under that edge a row may end. `sign`: what the row
 * that says more takes, with the gap over it. The first row is drawn whatever the room.
 */
export function rowsThatFit(bottoms: readonly number[], room: number, sign: number): number {
  if (bottoms.length === 0 || bottoms[bottoms.length - 1] <= room) return bottoms.length
  return Math.max(1, bottoms.filter((bottom) => bottom + sign <= room).length)
}
