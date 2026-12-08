import type { ID } from '../../model/types'

/**
 * WHAT A GOING BY THE FINDER FRAMES (an item that is found is shown a little closer, with what surrounds it
 * on the diagram, in the flat view and in 3D alike): the shape
 * gone to with the shapes its connectors join it to. Pure: boxes of the picture in, a frame out. The boxes are
 * in ONE measure, across and down (the caller's: the stage's pixels, as the view draws the drawing now), so the
 * one reckoning holds in the flat view and from every angle of the 3D view.
 *
 * "A bit" is two bounds. NEVER SO CLOSE that the shape gone to is wider than a third of the free stage, or
 * taller than a third of it (`LARGEST`): a shape with one near neighbour does not fill the window, and a shape
 * with no neighbour stands in a frame three of its widths wide. NEVER FURTHER OUT than the whole drawing: a
 * frame that would be, is the whole drawing fitted.
 *
 * "SOME of its related surroundings": a shape whose connectors lead all over a large drawing would be framed
 * with the whole of it, and nothing would have zoomed. So a neighbour is held only where the shape's name can
 * still be read in the frame (`Asked.reads`), the nearest first: the connectors to the others lead out of it.
 */

/** A box of the picture: `x` across and `y` down to its first corner, and its size. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** A shape as the picture has it. */
export interface Drawn {
  id: ID
  box: Box
}

export interface Asked {
  /** The shape gone to as a fit frames it: with the name under it, where one lies there. */
  shape: Drawn
  /** The shape gone to by itself, that name left out: ITS middle is the point that stands in the middle third. */
  body: Box
  /** The shapes its connectors join it to that are on the stage, each once. */
  neighbours: readonly Drawn[]
  /** Every shape on the stage, in one box. */
  whole: Box
  /** The part of the stage a fit goes into. */
  stage: Box
  /** The air a fit leaves round what it frames, on each side, as a share of its size. */
  air: number
  /** By how much the picture has to grow, at the least, for the shape's name to be read; under 1, it may shrink that far. */
  reads: number
}

/**
 * Where a going sends the camera: to the shapes named, fitted into a part of the stage (`into`: where their
 * one box, with the fit's air round it, comes to stand); to the whole drawing; or nowhere, where the view
 * holds the frame already.
 */
export type Frame = { ids: readonly ID[]; into: Box } | 'whole' | 'held'

/** More neighbours than this: the nearest ones alone are framed. */
const NEIGHBOURS_MOST = 12

/** The largest share of the free stage the shape gone to takes, across and down. */
const LARGEST = 1 / 3

/** Nothing moves where the view holds the frame within this share: of its size, and of the stage for its place. */
const HELD_WITHIN = 0.1

const middle = (box: Box): { x: number; y: number } => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

function around(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  return { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y }
}

/** A box about the same middle, at least that wide and that tall. */
function atLeast(box: Box, width: number, height: number): Box {
  const at = middle(box)
  const wide = Math.max(box.width, width)
  const tall = Math.max(box.height, height)
  return { x: at.x - wide / 2, y: at.y - tall / 2, width: wide, height: tall }
}

/** The neighbours a frame may hold: the nearest to the shape first, middle to middle, and `NEIGHBOURS_MOST` of them at the most. */
function nearest(shape: Drawn, neighbours: readonly Drawn[]): readonly Drawn[] {
  const from = middle(shape.box)
  const far = (drawn: Drawn): number => Math.hypot(middle(drawn.box).x - from.x, middle(drawn.box).y - from.y)
  return [...neighbours].sort((a, b) => far(a) - far(b)).slice(0, NEIGHBOURS_MOST)
}

/** A stretch made longer at ONE end, until the point `at` stands in its middle third. */
function withInMiddleThird(from: number, to: number, at: number): [from: number, to: number] {
  const third = (to - from) / 3
  if (at - from < third) return [(3 * at - to) / 2, to]
  if (to - at < third) return [from, (3 * at - from) / 2]
  return [from, to]
}

/**
 * The frame round a shape and what is held with it: their box, made longer where the middle of the shape's
 * `body` would stand in an outer third of it (THE ITEM IS IN THE MIDDLE THIRD: the shape a person looks for,
 * not the shape with its name, whose middle lies lower), and no smaller than the shape may be large in it.
 */
function roomRound(shape: Box, body: Box, held: Box): Box {
  const at = middle(body)
  const [left, right] = withInMiddleThird(held.x, held.x + held.width, at.x)
  const [top, bottom] = withInMiddleThird(held.y, held.y + held.height, at.y)
  return atLeast({ x: left, y: top, width: right - left, height: bottom - top }, shape.width / LARGEST, shape.height / LARGEST)
}

/** By how much the picture grows when a box of it is fitted into the stage: under 1, the camera backs off. */
const zoomInto = (stage: Box, box: Box): number => Math.min(stage.width / box.width, stage.height / box.height)

/** Whether the view holds a frame already: it would grow or shrink by no more than a tenth, and its middle is within a tenth of the stage of the stage's middle. */
function heldAlready(stage: Box, room: Box): boolean {
  const zoom = zoomInto(stage, room)
  const from = middle(room)
  const to = middle(stage)
  const sameSize = zoom <= 1 + HELD_WITHIN && zoom >= 1 / (1 + HELD_WITHIN)
  return sameSize && Math.abs(from.x - to.x) <= HELD_WITHIN * stage.width && Math.abs(from.y - to.y) <= HELD_WITHIN * stage.height
}

/** Where a box of the picture comes to stand once `room` is fitted into the stage, about the stage's middle. */
function placedBy(stage: Box, room: Box, box: Box): Box {
  const zoom = zoomInto(stage, room)
  const from = middle(room)
  const to = middle(stage)
  return { x: to.x + (box.x - from.x) * zoom, y: to.y + (box.y - from.y) * zoom, width: box.width * zoom, height: box.height * zoom }
}

/** What a frame holds, with the fit's air round it (`aired`: the box the fit is asked to place), and the frame itself. */
function framed({ shape, body, air }: Asked, held: readonly Drawn[]): { aired: Box; room: Box } {
  const box = around([shape.box, ...held.map((drawn) => drawn.box)])
  const aired = atLeast(box, box.width * (1 + 2 * air), box.height * (1 + 2 * air))
  return { aired, room: roomRound(shape.box, body, aired) }
}

/** The neighbours a frame holds: each of the nearest, in their order, that leaves the shape's name read in the frame. */
function heldWith(asked: Asked): readonly Drawn[] {
  const held: Drawn[] = []
  for (const next of nearest(asked.shape, asked.neighbours)) {
    if (zoomInto(asked.stage, framed(asked, [...held, next]).room) >= asked.reads) held.push(next)
  }
  return held
}

/**
 * The frame of a going: the shape and the neighbours held with it, the fit's air round them, the shape in the
 * middle third, between the two bounds; `'held'` where the view holds that frame within a tenth.
 */
export function frameOf(asked: Asked): Frame {
  const { shape, whole, stage } = asked
  const held = heldWith(asked)
  const { aired, room } = framed(asked, held)
  if (zoomInto(stage, room) <= zoomInto(stage, whole)) return 'whole'
  if (heldAlready(stage, room)) return 'held'
  return { ids: [shape.id, ...held.map((drawn) => drawn.id)], into: placedBy(stage, room, aired) }
}
