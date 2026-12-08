import { placeKey } from './ranks.ts'
import type { Declared, RoomBox, RoomPlaces, RoomSize } from './types.ts'

/**
 * THE SUM: what a fit frames the drawing in. Worked out first of all, from what is declared and never from
 * where the selection stands (else the fit and the bar over a selection are a ring). Only where a declared
 * thing is `fit: 'out'`: everywhere else the fit is the free part, to the pixel.
 */

/**
 * The room kept over the foot's bars for the tools of a selection: the bar's 38 px, the
 * gap of 28 it keeps from its shape and the 6 px it keeps from a bar, so that the tools of a shape that stands
 * on the fit's foot stand just under it.
 */
export const TOOLS_BAND = 72

/** The most one side of the stage gives up to what floats there (as `MOST_GIVEN` of src/scene/stage/freePart.ts, which a pure folder may not import). */
export const MOST_GIVEN = 0.45

/** How tall a thing is as the fit counts it: its tallest size, or the size it has (its own last place; at rest, its smallest). */
function tallKept(thing: Declared, before: RoomPlaces | null): number {
  if (thing.keeps === 'largest') return Math.max(...thing.sizes.map((size) => size.height))
  const shown = thing.sizes[before?.get(placeKey(thing))?.size ?? thing.sizes.length - 1] ?? thing.sizes[thing.sizes.length - 1]
  return shown.height
}

/** Whether the sum is worked: a declared thing is `fit: 'out'`, so the view frames the drawing itself, every shape in sight to be pressed. */
export const fitIsWorked = (things: readonly Declared[]): boolean => things.some((thing) => thing.fit === 'out')

/** Whether a fit keeps room for it: a fit keeps out of it, and it has not given its room up (`room: 'none'`). */
const keepsRoom = (thing: Declared): boolean => thing.fit === 'out' && thing.room !== 'none'

const standsAtTop = (thing: Declared): boolean => keepsRoom(thing) && thing.anchor.at === 'edge' && thing.anchor.edge === 'above'

/**
 * The free part less, at the top, every thing a fit keeps out of at the size it keeps, with the room of a pin
 * under it; less, at the foot, the tools' band. Each is kept while its side gives up no more than `MOST_GIVEN`
 * of the stage's height; where a side does not fit, the band goes, then the pin's room, never a thing's size.
 * Where no thing keeps its room (`keepsRoom`) it is the free part: the view frames the drawing itself all the same.
 */
export function roomFit(stage: RoomSize, free: RoomBox, things: readonly Declared[], before: RoomPlaces | null): RoomBox {
  if (!things.some(keepsRoom)) return free
  const most = stage.height * MOST_GIVEN
  const atTop = things.filter(standsAtTop)
  const bare = Math.max(free.y, ...atTop.map((thing) => thing.gap + tallKept(thing, before)))
  const withPin = Math.max(free.y, ...atTop.map((thing) => thing.gap + tallKept(thing, before) + thing.pinRoom))
  const top = withPin <= most ? withPin : bare

  const freeFoot = free.y + free.height
  const withBand = freeFoot - TOOLS_BAND
  const foot = stage.height - withBand <= most ? withBand : freeFoot
  return { x: free.x, y: top, width: free.width, height: Math.max(0, foot - top) }
}
