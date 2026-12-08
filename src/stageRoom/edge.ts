import { nearest, type Candidate } from './bar'
import type { RoomAnchor, RoomBox, RoomSide, RoomSize } from './types'

/**
 * WHERE A THING THAT STANDS AT AN EDGE (a sign of a state) OR AT A PLACE OF THE DRAWING (a link's plate) MAY
 * STAND: where it wishes, then just off each box in its way, the nearest first. A sign slides along its edge
 * and never leaves it; a thing of the drawing takes the nearest place inside the free part of the stage.
 */

type EdgeAnchor = Extract<RoomAnchor, { at: 'edge' }>

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value))

/** Where a thing so long begins along a line of `room` px from `from`: at its start, its middle or its end, `gap` inside. */
function along(where: EdgeAnchor['along'], from: number, room: number, long: number, gap: number): number {
  if (where === 'start') return from + gap
  return where === 'end' ? from + room - gap - long : from + (room - long) / 2
}

/** The wished place of a thing at an edge of the free part, `gap` inside it. */
function wishAtEdge(free: RoomBox, size: RoomSize, anchor: EdgeAnchor, gap: number): RoomBox {
  const upright = anchor.edge === 'above' || anchor.edge === 'below'
  const x = upright ? along(anchor.along, free.x, free.width, size.width, gap) : along(anchor.edge === 'left' ? 'start' : 'end', free.x, free.width, size.width, gap)
  const y = upright ? along(anchor.edge === 'above' ? 'start' : 'end', free.y, free.height, size.height, gap) : along(anchor.along, free.y, free.height, size.height, gap)
  return { x: Math.round(x), y: Math.round(y), ...size }
}

/** Every place of a sign of that size at its edge of the free part: where it wishes, then slid along the edge off each box in its way. */
export function atEdge(free: RoomBox, size: RoomSize, anchor: EdgeAnchor, gap: number, slides: boolean, off: readonly RoomBox[]): Candidate[] {
  const first = { box: wishAtEdge(free, size, anchor, gap), side: anchor.edge }
  const upright = anchor.edge === 'above' || anchor.edge === 'below'
  // The line it slides along: as long as the free part less its gap at both ends, as thick as the sign.
  const line = upright
    ? { x: free.x + gap, y: first.box.y, width: free.width - 2 * gap, height: size.height }
    : { x: first.box.x, y: free.y + gap, width: size.width, height: free.height - 2 * gap }
  return [first, ...(slides ? nearest(first, line, off) : [])]
}

/** Every place of a thing of the drawing of that size: its home kept inside the free part, then the nearest places just off each box in its way. */
export function atHome(free: RoomBox, size: RoomSize, home: RoomBox, side: RoomSide, slides: boolean, off: readonly RoomBox[]): Candidate[] {
  const x = clamp(home.x + (home.width - size.width) / 2, free.x, Math.max(free.x, free.x + free.width - size.width))
  const y = clamp(home.y + (home.height - size.height) / 2, free.y, Math.max(free.y, free.y + free.height - size.height))
  const first = { box: { x: Math.round(x), y: Math.round(y), ...size }, side }
  return [first, ...(slides ? nearest(first, free, off) : [])]
}
