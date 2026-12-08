import { CLEARANCE, nearestThat } from './bar'
import { givesWayOnDrawing, READ_AS_FIXED } from './ranks'
import type { ReadId } from './ranks'
import type { FixedBox, Placed, RoomBox, RoomInput } from './types'

/**
 * WHERE A THING THE DRAWING DRAWS STANDS (a link's plate). The drawing says each one's
 * home, in its own order; the room stands them BEFORE anything is placed and hands them to the one function as
 * this frame's fixed boxes. Such a thing keeps no place: in every call it stands at its home where the home is
 * whole inside the free part, `CLEARANCE` off the read things it gives way to (`givesWayOnDrawing`) and on none
 * of its like stood before it; else at the nearest such place, and says "sent". It is never hidden: with no
 * clear place it stands at its home, kept inside the free part.
 */

/** What the drawing says of one such thing: which it is, and where it stands when nothing is in its way. */
export interface DrawnSays {
  key: string
  home: RoomBox
}

function touches(a: RoomBox, b: RoomBox, within: number): boolean {
  return a.x < b.x + b.width + within && a.x + a.width > b.x - within && a.y < b.y + b.height + within && a.y + a.height > b.y - within
}

const grown = (box: RoomBox, by: number): RoomBox => ({ x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by })

const wholeInside = (box: RoomBox, part: RoomBox): boolean => box.x >= part.x && box.y >= part.y && box.x + box.width <= part.x + part.width && box.y + box.height <= part.y + part.height

/** The box brought inside a part of the stage by the least move; one larger than the part keeps to its left and top. */
function keptInside(box: RoomBox, part: RoomBox): RoomBox {
  const x = Math.max(part.x, Math.min(box.x, part.x + part.width - box.width))
  const y = Math.max(part.y, Math.min(box.y, part.y + part.height - box.height))
  return { ...box, x, y }
}

/** Every thing of a row the drawing declared, by its key, each where it stands on this page: in the order said. */
export function standDrawn(id: ReadId, said: readonly DrawnSays[], page: Pick<RoomInput, 'free' | 'fixed'>): Map<string, Placed> {
  const inTheWay = page.fixed.filter((one) => one.inSight && givesWayOnDrawing(id, one.id)).map((one) => one.box)
  const stood: RoomBox[] = []
  const clear = (box: RoomBox): boolean => wholeInside(box, page.free) && !inTheWay.some((thing) => touches(box, thing, CLEARANCE)) && !stood.some((like) => touches(box, like, 0))
  const places = new Map<string, Placed>()
  for (const { key, home } of said) {
    const atHome = clear(home)
    const from = atHome ? home : keptInside(home, page.free)
    const off = [...inTheWay, ...stood].map((box) => grown(box, CLEARANCE))
    const box = atHome || clear(from) ? from : (nearestThat({ box: from, side: 'above' }, page.free, off, (place) => clear(place.box))?.box ?? from)
    places.set(key, { box, side: null, size: 0, gave: atHome ? '' : 'sent', hidden: false, said: null, stood: null })
    stood.push(box)
  }
  return places
}

/** Those places as the fixed boxes of this frame: what the page's reader makes of a row's book, with the row's own words. */
export function drawnFixed(id: ReadId, places: Iterable<Placed>): FixedBox[] {
  const row = READ_AS_FIXED.find((one) => one.id === id)!
  return [...places].map((place) => ({ id: row.id, box: place.box, pressable: row.pressable, inSight: true, fit: row.fit, names: row.names }))
}
