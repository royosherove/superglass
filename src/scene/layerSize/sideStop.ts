import { footprintUnion, LEAST_SHEET, rectUnion, sheetAround, snap } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { keepSheetBox, sheetShapeOf } from '../../model/layerSheet'
import type { SheetBox } from '../../model/layerSheet'
import { rectSheetBox, sheetPlaces } from '../../model/sheetPlace'
import type { ArchDocument, ID, Layer } from '../../model/types'
import { EXTENT, WORLD } from '../../model/validate'
import { across, outward, sideAxis, SIDES } from './sides'
import type { Side } from './sides'

/**
 * How far a side of a layer's sheet goes under a hand, and what is written of it. A side comes no nearer to the
 * middle than the shapes of its layer let it: the model says the least sheet that holds them (model/sheetPlace.ts),
 * and the side stops there, so the box that is written is the sheet that is drawn. It goes no further out than a
 * file can say. Every number that is written is whole. Pure functions of the drawing: the stop is found once, at
 * the press, and each move of the pointer is reckoned from it.
 *
 * A sheet with an outline of its own lies in its box, and its shapes must lie inside the outline: a side of such a
 * sheet stops where the outline in the box, the other three sides as they stand, still holds them (`holdSideOf`).
 */

/** The part of a drawing that says where its sheets lie. */
type Drawn = Pick<ArchDocument, 'layers' | 'nodes' | 'settings'>

/** A side in a hand: what its drag reckons from. */
export interface SideHold {
  side: Side
  /** Where the side stood, as it was drawn, when it was pressed: its travel counts from there. */
  pressed: number
  /**
   * The sheet at the press as a kept box says it: no side nearer to the shapes than a kept sheet is drawn, each
   * side on a whole number, and as wide and as deep as leaves its middle on one.
   */
  from: Rect2
  /** The nearest to the middle of the sheet that the side comes. */
  stop: number
  /** The furthest from the middle that the side goes: there the sheet is as large, or lies as far out, as a file can say. */
  far: number
}

/** The least sheet that the model draws around the shapes of a layer; null for a layer with no shape. */
export function sheetAtShapes(doc: Drawn, layerId: ID): Rect2 | null {
  const layer = doc.layers.find((l) => l.id === layerId)
  const shapes = footprintUnion(Object.values(doc.nodes).filter((node) => node.layerId === layerId))
  if (!layer || !shapes) return null
  // A box of no size in the middle of the shapes: the model grows it to the least sheet that holds them.
  const point = { sheetX: (shapes.minX + shapes.maxX) / 2, sheetZ: (shapes.minZ + shapes.maxZ) / 2, sheetWidth: 0, sheetDepth: 0 }
  return sheetPlaces({ layers: [{ ...layer, ...point }], nodes: doc.nodes, settings: doc.settings }, true).layers.get(layerId) ?? null
}

/** The least width and depth of the sheet of a layer with no shape: those of the sheet that is worked out for such a layer. */
function emptyLeast(gridSize: number): { x: number; z: number } {
  const least = sheetAround({ minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, gridSize, 0, LEAST_SHEET / 2)
  return { x: least.maxX - least.minX, z: least.maxZ - least.minZ }
}

/** The whole number at a value or next to it, away from the middle of the sheet for a side that faces `out`. */
function wholeOutward(value: number, out: 1 | -1): number {
  return out > 0 ? Math.ceil(value) : Math.floor(value)
}

/** That sheet with each side on a whole number, none moved inward, and a width and a depth that leave its middle on one. */
function whole(rect: Rect2): Rect2 {
  const high = (low: number, value: number): number => {
    const up = Math.ceil(value)
    return (up - low) % 2 === 0 ? up : up + 1
  }
  const minX = Math.floor(rect.minX)
  const minZ = Math.floor(rect.minZ)
  return { minX, maxX: high(minX, rect.maxX), minZ, maxZ: high(minZ, rect.maxZ) }
}

/** The box of that sheet as a layer keeps it, or null where a file cannot say it: a number that is not whole or not finite, or one past the bounds of a file. */
export function boxToWrite(rect: Rect2): SheetBox | null {
  const box = rectSheetBox(rect)
  const size = (value: number) => Number.isInteger(value) && value >= 1 && value <= EXTENT
  const place = (value: number) => Number.isInteger(value) && Math.abs(value) <= WORLD
  return size(box.width) && size(box.depth) && place(box.x) && place(box.z) ? box : null
}

/**
 * Takes a side of a sheet in hand. `drawn`: the sheet as it is drawn; `atShapes`: the least sheet around the
 * shapes of its layer (`sheetAtShapes`). Null where no box of that sheet can be written: its shapes lie further
 * apart, or further out, than a file can say.
 */
export function holdSide(drawn: Rect2, side: Side, atShapes: Rect2 | null, gridSize: number): SideHold | null {
  // A sheet that is worked out may lie nearer to its shapes than a kept one is drawn: what is written is what is drawn after it.
  const from = whole(rectUnion(atShapes, drawn))
  if (!boxToWrite(from)) return null
  const out = outward(side)
  const opposite = from[across(side)]
  const least = wholeOutward(atShapes ? atShapes[side] : opposite + out * emptyLeast(gridSize)[sideAxis(side)], out)
  // A pull inward never pushes a side out: a sheet that is smaller than the least stays as it is.
  const stop = out > 0 ? Math.min(least, from[side]) : Math.max(least, from[side])
  // As wide as a file can say, with its middle no further out than a file can say.
  const far = out > 0 ? Math.min(opposite + EXTENT, 2 * WORLD - opposite) : Math.max(opposite - EXTENT, -2 * WORLD - opposite)
  return out * (far - stop) < 0 ? null : { side, pressed: drawn[side], from, stop, far }
}

/** True where the model draws the sheet of a layer that keeps that box as the box itself: the outline of the sheet holds every shape of the layer there. */
function drawnAsKept(doc: Drawn, layer: Layer, rect: Rect2): boolean {
  const kept = { ...layer }
  keepSheetBox(kept, rectSheetBox(rect))
  const sheet = sheetPlaces({ layers: [kept], nodes: doc.nodes, settings: doc.settings }, true).layers.get(layer.id)
  return !!sheet && SIDES.every((side) => sheet[side] === rect[side])
}

/**
 * Takes a side of the sheet of a layer in hand, as a press finds it; `drawn` is that sheet as it is drawn. A
 * square sheet has the stop of its box (`holdSide`). A sheet with an outline of its own that bears shapes stops
 * at the nearest to its middle that the side comes while the model still draws the box that would be written:
 * nearer than that a shape would pass the rim. Null as for `holdSide`.
 */
export function holdSideOf(doc: Drawn, layerId: ID, drawn: Rect2, side: Side): SideHold | null {
  const atShapes = sheetAtShapes(doc, layerId)
  const layer = doc.layers.find((l) => l.id === layerId)
  if (!layer || !atShapes || sheetShapeOf(layer) === 'square') return holdSide(drawn, side, atShapes, doc.settings.gridSize)
  // The sheet as it is drawn holds its shapes inside its outline: the hold counts from that box, not from the least one.
  const hold = holdSide(drawn, side, null, doc.settings.gridSize)
  if (!hold) return null
  const fits = (at: number) => drawnAsKept(doc, layer, { ...hold.from, [side]: at })
  // The box at the press holds the shapes, and a box that is pulled in holds them until one passes the rim, then
  // no more: the stop is the last whole number, from the press inward, at which it does.
  let stop = hold.from[side]
  let short = hold.from[across(side)] + outward(side)
  if (!fits(stop)) return { ...hold, stop }
  while (Math.abs(stop - short) > 1) {
    const between = Math.round((stop + short) / 2)
    if (fits(between)) stop = between
    else short = between
  }
  return { ...hold, stop }
}

/** A held side as the pointer has it. */
export interface SideDragged {
  /** The sheet: the side where the pointer has it, the other three where they stood. */
  rect: Rect2
  /** Whether the side has gone the way of the pointer by a step or more: until then the layer keeps what it kept at the press. */
  moved: boolean
  /** How many units nearer than its stop the pointer pulls the side. */
  past: number
}

/**
 * The sheet of a held side whose pointer has gone `travel` units along the side's axis since the press: the
 * side that many units on from where it was pressed, in whole steps of `step`, no nearer than its stop and no
 * further than a file can say.
 */
export function sideDragged(hold: SideHold, travel: number, step: number): SideDragged {
  const { side, pressed, from, stop, far } = hold
  const out = outward(side)
  const steps = snap(travel, step)
  const asked = wholeOutward(pressed + steps, out)
  let at = out > 0 ? Math.min(Math.max(asked, stop), far) : Math.max(Math.min(asked, stop), far)
  // The middle of the sheet stays on a whole number: a side that an odd step left one unit short of that goes one further out.
  if ((at - from[across(side)]) % 2 !== 0) at += out
  // A side that stands nearer to its shapes than a kept sheet may is not carried out to its stop by a pull inward.
  const moved = steps !== 0 && Math.sign(at - pressed) === Math.sign(steps)
  const inward = out * travel < 0
  return { rect: { ...from, [side]: at }, moved, past: inward ? Math.max(0, out * (stop - (pressed + travel))) : 0 }
}
