import { shapeBoxes } from '../../../model/geometry'
import { layerElevation } from '../../../model/layers'
import { storeyPlaces } from '../../../model/storey'
import type { ArchDocument, ID } from '../../../model/types'
import { ISO_AZIMUTH, ISO_POLAR } from '../constants'
import { viewBasis } from '../math'
import { nameColumns, namePlate, plateCorners, platesOf } from './namePlate'
import type { SheetName, Vec3 } from './namePlate'
import { layerSheet, nameRim } from './sheetBox'
import { roughTabWidth, tabLabel } from './tabSlide'

const DEG = Math.PI / 180

/** The four corners of a turn round a drawing, in degrees round from the south: the one a fit looks from first, then a quarter on each time. */
export const CORNERS_OF_TURN = [0, 90, 180, 270].map((round) => Math.round(ISO_AZIMUTH / DEG) + round)

/** A name of a drawing as the rows hand it to `nameColumns`, with the layer that it is the name of. */
export interface NameOfLayer extends SheetName {
  layer: ID
  floor: number
}

/**
 * The names of the layers of a drawing as the stage hands them to `nameColumns`: the sheet of each layer, how
 * high it stands, the width of its name before it is measured, its rim and its storey. Those of the layers that
 * show, as the fit and a picture count them; with `hiddenToo` those of every layer, as the stage does while a
 * person edits.
 */
export function namesOfLayers(doc: ArchDocument, hiddenToo = false): NameOfLayer[] {
  const storeys = storeyPlaces(doc.layers)
  return doc.layers.flatMap((layer, at) =>
    layer.visible || hiddenToo ? [{ layer: layer.id, rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id), floor: storeys[at].storey }] : [],
  )
}

/** A plate that a name brings into a picture: the place of its name in the list, and its four corners in the world. */
export interface PlateInWorld {
  name: number
  corners: Vec3[]
}

/**
 * Every plate of those names for a camera `side` degrees round that looks down as a fit does, a world unit
 * covering `pixels`: the plate of each name that is drawn, and the plate that counts where a column leaves names out.
 */
export function platesInWorld(names: readonly SheetName[], side: number, pixels = 0.3): PlateInWorld[] {
  const axes = viewBasis(side * DEG, ISO_POLAR)
  return nameColumns(names).flatMap((column, name) => {
    if (column.leftOut) return []
    const { y, width } = names[name]
    const plate = namePlate(axes, column.rect, width, () => pixels, column.widest, column.rim)
    return platesOf(column, width).map((one) => ({ name, corners: plateCorners(plate, y, one.width, one.down) }))
  })
}

interface OnScreen {
  left: number
  right: number
  foot: number
  top: number
  /** How far from the camera its middle lies, along the line of sight, in world units. */
  deep: number
}

/** The box on the screen of that camera around some places of the world, and how deep their middle lies. */
function onScreen(places: readonly Vec3[], side: number, pixels: number): OnScreen {
  const { right, up, forward } = viewBasis(side * DEG, ISO_POLAR)
  const across = places.map((at) => (at.x * right.x + at.y * right.y + at.z * right.z) * pixels)
  const high = places.map((at) => (at.x * up.x + at.y * up.y + at.z * up.z) * pixels)
  const deep = places.map((at) => at.x * forward.x + at.y * forward.y + at.z * forward.z)
  return { left: Math.min(...across), right: Math.max(...across), foot: Math.min(...high), top: Math.max(...high), deep: (Math.min(...deep) + Math.max(...deep)) / 2 }
}

const meet = (a: OnScreen, b: OnScreen): boolean => Math.max(b.left - a.right, a.left - b.right, b.foot - a.top, a.foot - b.top) <= 0

/**
 * How many times a shape stands before the plate of a name of its own storey, by the layer of the name: the box
 * of the shape on the screen, with its height, meets the box of the plate, and its middle is nearer the camera.
 * Counted for the layers that show.
 */
export function shapesBeforePlates(doc: ArchDocument, side: number, pixels = 0.3): Record<ID, number> {
  const names = namesOfLayers(doc)
  const storeyOf = new Map(names.map((name) => [name.layer, name.floor]))
  const shapes = Object.values(doc.nodes).filter((shape) => storeyOf.has(shape.layerId))
  const boxes = shapeBoxes(doc, shapes).map(({ min, max }) => onScreen([min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => ({ x, y, z })))), side, pixels))
  const before: Record<ID, number> = Object.fromEntries(names.map((name) => [name.layer, 0]))
  for (const plate of platesInWorld(names, side, pixels)) {
    const { layer, floor } = names[plate.name]
    const box = onScreen(plate.corners, side, pixels)
    shapes.forEach((shape, at) => {
      if (storeyOf.get(shape.layerId) === floor && meet(box, boxes[at]) && boxes[at].deep < box.deep) before[layer] += 1
    })
  }
  return before
}

/** How many pairs of plates of those names meet on the screen of that camera. */
export function platesThatMeet(names: readonly SheetName[], side: number, pixels = 0.3): number {
  const boxes = platesInWorld(names, side, pixels).map((plate) => onScreen(plate.corners, side, pixels))
  let met = 0
  boxes.forEach((one, at) => {
    for (const other of boxes.slice(at + 1)) if (meet(one, other)) met++
  })
  return met
}

/** Every plate of a drawing from the four corners of a turn, each corner of a plate to a thousandth: one line of text. */
export function platesSaid(doc: ArchDocument): string {
  const names = namesOfLayers(doc)
  const said = (n: number) => (Math.round(n * 1000) / 1000 + 0).toFixed(3)
  return CORNERS_OF_TURN.map((side) =>
    platesInWorld(names, side)
      .map((plate) => `${plate.name}:${plate.corners.map((corner) => [corner.x, corner.y, corner.z].map(said).join(',')).join(';')}`)
      .join('|'),
  ).join(' / ')
}
