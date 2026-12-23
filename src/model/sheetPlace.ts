import { footprintOutline, pointInOutline } from '../geometry/outline'
import { footprintBounds, footprintCorners, LEAST_SHEET, rectUnion, SHEET_MARGIN, sheetAround } from './geometry'
import type { Rect2 } from './geometry'
import { sheetBoxKept, sheetShapeOf } from './layerSheet'
import type { SheetBox, SheetShape } from './layerSheet'
import type { ArchDocument, ID, Vec2 } from './types'

/**
 * Where the sheet of each layer lies on its plane and how large it is. A layer that keeps a box of its sheet
 * (./layerSheet.ts) has that box; a layer that keeps none has the box that is worked out from the shapes. Either
 * way the sheet holds every shape of its layer: a kept box grows where a shape would pass it, so nothing that
 * places a shape has to ask the sheet. Pure functions of the drawing.
 *
 * A sheet that has an outline of its own (./layerSheet.ts, `SheetShape`) lies in its box and touches the four
 * sides of it. Its box is the one above, grown about its middle until the outline holds every shape too.
 */

/** The least width of a sheet that fits the shapes of its own layer: half of that of the one sheet around a whole drawing. */
const OWN_LEAST = LEAST_SHEET / 2

/** How near a side of a kept box may come to the shapes of its layer, in steps of the drawing's grid. */
const KEPT_MARGIN_STEPS = 1

/** How much of the shorter side of a rounded sheet each of its corners takes. */
const ROUNDED_CORNER = 0.2

/** The part of a drawing that says where its sheets lie. */
type Drawn = Pick<ArchDocument, 'layers' | 'nodes' | 'settings'>

/** The sheets of a drawing. */
export interface SheetPlaces {
  /** The one sheet around all the shapes of the drawing. */
  whole: Rect2
  /** The sheet of each layer. */
  layers: Map<ID, Rect2>
  /** The box around the shapes of each layer that holds a shape. */
  shapes: Map<ID, Rect2>
}

/** Where a sheet lies on its plane: its box and, where it has an outline of its own, the rim of that in the box. */
export interface SheetReach {
  rect: Rect2
  /** Null for the square, whose rim is its box. */
  rim: readonly Vec2[] | null
}

/** True where a place of the plane of a sheet lies on the sheet: in its box and, where it has a rim of its own, inside that. */
export function onSheet({ rect, rim }: SheetReach, x: number, z: number): boolean {
  if (!(x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ)) return false
  return rim === null || pointInOutline(rim, { x, z })
}

/** The margin between a side of a kept box and the shapes of its layer, on a grid of that step. */
export function keptSheetMargin(gridSize: number): number {
  return KEPT_MARGIN_STEPS * Math.max(1, gridSize)
}

/** The sheet of a layer that keeps no box and fits its own shapes, around the box of those shapes. */
export function sheetOfShapes(shapes: Rect2, gridSize: number): Rect2 {
  return sheetAround(shapes, gridSize, SHEET_MARGIN, OWN_LEAST)
}

/** A box said by its middle and its size, as the rectangle it covers. */
export function sheetBoxRect(box: SheetBox): Rect2 {
  return { minX: box.x - box.width / 2, maxX: box.x + box.width / 2, minZ: box.z - box.depth / 2, maxZ: box.z + box.depth / 2 }
}

/** A rectangle as a box said by its middle and its size. */
export function rectSheetBox(rect: Rect2): SheetBox {
  return { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2, width: rect.maxX - rect.minX, depth: rect.maxZ - rect.minZ }
}

/**
 * A kept box as its sheet lies: each side stays where it is kept unless the shapes of the layer, with the margin
 * around them, pass it; such a side goes out to the next line of the grid.
 */
function grown(kept: Rect2, shapes: Rect2 | undefined, gridSize: number): Rect2 {
  if (!shapes) return kept
  const grid = Math.max(1, gridSize)
  const margin = keptSheetMargin(gridSize)
  const low = (side: number, shape: number) => (shape - margin < side ? Math.floor((shape - margin) / grid) * grid : side)
  const high = (side: number, shape: number) => (shape + margin > side ? Math.ceil((shape + margin) / grid) * grid : side)
  return { minX: low(kept.minX, shapes.minX), maxX: high(kept.maxX, shapes.maxX), minZ: low(kept.minZ, shapes.minZ), maxZ: high(kept.maxZ, shapes.maxZ) }
}

/**
 * A rounded sheet of that size about its own middle: the four quarters of one circle, which the outline of a
 * round shape says from the north and clockwise, each set into the corner that it turns.
 */
function roundedAbout(width: number, depth: number): Vec2[] {
  const radius = ROUNDED_CORNER * Math.min(width, depth)
  const circle = footprintOutline('ellipse', 2 * radius, 2 * radius)
  const quarter = circle.length / 4
  const x = width / 2 - radius
  const z = depth / 2 - radius
  const corners = [
    { x, z: -z },
    { x, z },
    { x: -x, z },
    { x: -x, z: -z },
  ]
  return corners.flatMap((corner, turn) =>
    Array.from({ length: quarter + 1 }, (_, i) => {
      const point = circle[(turn * quarter + i) % circle.length]
      return { x: corner.x + point.x, z: corner.z + point.z }
    }),
  )
}

/** The outline of a sheet of that size about its own middle, as a shape of the same outline has it; null for the square. */
function outlineAbout(shape: SheetShape, width: number, depth: number): Vec2[] | null {
  switch (shape) {
    case 'square':
      return null
    case 'rounded':
      return roundedAbout(width, depth)
    case 'circle':
      return footprintOutline('ellipse', width, depth)
    case 'diamond':
    case 'hexagon':
      return footprintOutline(shape, width, depth)
  }
}

/**
 * The outline of the sheet that lies in that box, as the corners of a closed line on the plane of its layer (the
 * first is not said again). Null for the square, whose outline is its box.
 */
export function sheetOutline(shape: SheetShape, box: Rect2): Vec2[] | null {
  const { x, z, width, depth } = rectSheetBox(box)
  return outlineAbout(shape, width, depth)?.map((point) => ({ x: x + point.x, z: z + point.z })) ?? null
}

/**
 * How far out the furthest of some points lies in an outline about the origin that bulges inward nowhere: 1 on
 * its rim, less inside, and outside the number by which the outline has to grow about the origin to reach it.
 */
function furthest(outline: readonly Vec2[], points: readonly Vec2[]): number {
  // Each side as the direction that reads 1 on the line through it.
  const sides: Vec2[] = []
  outline.forEach((from, i) => {
    const to = outline[(i + 1) % outline.length]
    const along = { x: to.x - from.x, z: to.z - from.z }
    const whole = along.x * from.z - along.z * from.x
    if (whole !== 0) sides.push({ x: -along.z / whole, z: along.x / whole })
  })
  let most = 0
  for (const point of points) for (const side of sides) most = Math.max(most, side.x * point.x + side.z * point.z)
  return most
}

/**
 * The box of a sheet of that outline: `box` where the outline in it holds every one of `corners` with the margin
 * of a kept box to spare, else `box` grown about its middle, each side by whole steps of the grid, by the least
 * that does. Every outline grows with its box in both directions, so the larger box holds what the smaller held.
 */
function holding(shape: SheetShape, box: Rect2, corners: readonly Vec2[] | undefined, gridSize: number): Rect2 {
  const { x, z, width, depth } = rectSheetBox(box)
  const outline = outlineAbout(shape, width, depth)
  if (!outline || !corners) return box
  const margin = keptSheetMargin(gridSize)
  // Each corner from the middle of the box, with the margin beyond it on both axes.
  const spared = corners.map((corner) => ({ x: corner.x - x + Math.sign(corner.x - x) * margin, z: corner.z - z + Math.sign(corner.z - z) * margin }))
  const grow = furthest(outline, spared) - 1
  if (grow <= 0) return box
  const grid = Math.max(1, gridSize)
  const more = (half: number) => Math.ceil((grow * half) / grid) * grid
  return { minX: box.minX - more(width / 2), maxX: box.maxX + more(width / 2), minZ: box.minZ - more(depth / 2), maxZ: box.maxZ + more(depth / 2) }
}

/**
 * The sheets of a drawing. `own`: a layer that keeps no box has the sheet around the shapes of that layer alone,
 * reckoned as the one sheet around all the shapes is; such a layer with no shape has the least sheet at the
 * middle of the drawing, and in a drawing with no shape at all it has `whole`. Without `own` a layer that keeps
 * no box has `whole`. A layer that keeps a box has it under both. A layer whose sheet has an outline of its own
 * has that box grown to hold its shapes inside the outline (`holding`).
 */
export function sheetPlaces(doc: Drawn, own: boolean): SheetPlaces {
  const grid = doc.settings.gridSize
  const shapesOn = new Map<ID, Rect2>()
  let all: Rect2 | null = null
  /** The corners of the footprints on each layer whose sheet has an outline of its own. */
  const cornersOn = new Map<ID, Vec2[]>()
  for (const layer of doc.layers) if (sheetShapeOf(layer) !== 'square') cornersOn.set(layer.id, [])
  for (const node of Object.values(doc.nodes)) {
    cornersOn.get(node.layerId)?.push(...footprintCorners(node))
    const footprint = footprintBounds(node)
    shapesOn.set(node.layerId, rectUnion(shapesOn.get(node.layerId) ?? null, footprint))
    all = rectUnion(all, footprint)
  }
  const whole = sheetAround(all, grid)
  let empty: Rect2 | undefined
  const worked = (layerId: ID): Rect2 => {
    if (!own || !all) return whole
    const shapes = shapesOn.get(layerId)
    if (shapes) return sheetOfShapes(shapes, grid)
    const x = (all.minX + all.maxX) / 2
    const z = (all.minZ + all.maxZ) / 2
    return (empty ??= sheetAround({ minX: x, maxX: x, minZ: z, maxZ: z }, grid, 0, OWN_LEAST))
  }
  const layers = new Map<ID, Rect2>()
  for (const layer of doc.layers) {
    const box = sheetBoxKept(layer)
    const square = box ? grown(sheetBoxRect(box), shapesOn.get(layer.id), grid) : worked(layer.id)
    layers.set(layer.id, holding(sheetShapeOf(layer), square, cornersOn.get(layer.id), grid))
  }
  return { whole, layers, shapes: shapesOn }
}

/**
 * The sheets that the layer `layerId` would have if it kept no box and the shapes of some of the layers `taken`
 * were its own: the first with its own shapes alone, the next with those of the first of `taken` too, and so on
 * to the last, with those of all of them. Each is the sheet that `sheetPlaces` gives a layer that keeps no box
 * under `own`. One walk of the shapes, however many layers are named; an outline of its own is reckoned anew
 * over all the shapes so far only where a layer widens the box around them.
 */
export function sheetsTakingIn(doc: Drawn, layerId: ID, taken: readonly ID[]): Rect2[] {
  return takingIn(doc, layerId, taken).sheets
}

/**
 * The sheets of `sheetsTakingIn`, and from the same walk the box around the shapes of each layer by itself: of
 * `layerId` first, then of each of `taken` in their order; null for a layer with no shape.
 */
export function takingIn(doc: Drawn, layerId: ID, taken: readonly ID[]): { sheets: Rect2[]; shapes: (Rect2 | null)[] } {
  const grid = doc.settings.gridSize
  const outline = sheetShapeOf(doc.layers.find((layer) => layer.id === layerId) ?? {})
  const turnOf = new Map<ID, number>()
  for (const [turn, id] of [layerId, ...taken].entries()) if (!turnOf.has(id)) turnOf.set(id, turn)
  const shapesOf: (Rect2 | null)[] = Array.from({ length: taken.length + 1 }, () => null)
  const cornersOf: Vec2[][] = shapesOf.map(() => [])
  let all: Rect2 | null = null
  for (const node of Object.values(doc.nodes)) {
    const footprint = footprintBounds(node)
    all = rectUnion(all, footprint)
    const turn = turnOf.get(node.layerId)
    if (turn === undefined) continue
    shapesOf[turn] = rectUnion(shapesOf[turn], footprint)
    if (outline !== 'square') cornersOf[turn].push(...footprintCorners(node))
  }
  let shapes: Rect2 | null = null
  let square: Rect2 | undefined
  let sheet: Rect2 | undefined
  const corners: Vec2[] = []
  const within = (inner: Rect2, outer: Rect2): boolean => inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
  const worked = (): Rect2 => {
    if (!all) return sheetAround(all, grid)
    if (shapes) return sheetOfShapes(shapes, grid)
    const x = (all.minX + all.maxX) / 2
    const z = (all.minZ + all.maxZ) / 2
    return sheetAround({ minX: x, maxX: x, minZ: z, maxZ: z }, grid, 0, OWN_LEAST)
  }
  const sheets = shapesOf.map((more, turn) => {
    // A layer that brings no shape leaves the sheet as it is.
    if (sheet && !more) return sheet
    for (const corner of cornersOf[turn]) corners.push(corner)
    // Shapes inside the box around the others leave that box: its outline, which holds the others, grows for the new ones alone.
    if (sheet && square && shapes && more && within(more, shapes)) return (sheet = rectUnion(sheet, holding(outline, square, cornersOf[turn], grid)))
    if (more) shapes = rectUnion(shapes, more)
    square = worked()
    return (sheet = holding(outline, square, corners, grid))
  })
  return { sheets, shapes: shapesOf }
}
