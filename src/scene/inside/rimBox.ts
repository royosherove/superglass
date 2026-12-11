import type { Box3 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument } from '../../model/types'
import { guessWordsWidth, PLATE, PLATE_STEP, plateWidth } from './rimLayout'
import type { RimArrow } from './rimLayout'

/**
 * What a fit of the whole diagram takes in of the rim: the arrows that stand round an open diagram and the
 * room of their plates, so that none of them lands under the breadcrumb, the rails or the panel.
 *
 * `rimBox` is handed what is drawn (`tellRim`, by the stage's layer of this feature, the moment the document
 * or the interface changes) and asks no store itself; whoever tells it also says how to ask, at the moment of
 * a fit, whether the rim is still drawn. It answers null whenever no rim arrow is drawn: no diagram
 * inside is open, a diagram with no shape yet, a capture, an export, while presenting. A fit is then to the number
 * what it was: `withRim` hands back the very box it was given.
 */

/**
 * A plate is fixed in pixels: where nobody says how large the stage is, the room kept for a plate reads a
 * pixel as this many units of the diagram (a fit at 80 %).
 */
export const UNITS_A_PIXEL = 1.25

/** How wide the plate of some words is on the stage, in pixels. */
export type PlateMeasure = (words: string) => number

/** Where no canvas can measure them: a plate as wide as a fair guess of its words. */
const guessPlate: PlateMeasure = (words) => plateWidth(guessWordsWidth(words))

/** The box round the rim arrows and the room of their plates, a pixel read as `units` of the diagram; null with no arrow. Pure. */
export function boxOfRim(doc: ArchDocument, arrows: readonly RimArrow[], units = UNITS_A_PIXEL, widthOf: PlateMeasure = guessPlate): Box3 | null {
  if (arrows.length === 0) return null
  const box: Box3 = { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } }
  const take = (x: number, y: number, z: number): void => {
    box.min.x = Math.min(box.min.x, x)
    box.min.y = Math.min(box.min.y, y)
    box.min.z = Math.min(box.min.z, z)
    box.max.x = Math.max(box.max.x, x)
    box.max.y = Math.max(box.max.y, y)
    box.max.z = Math.max(box.max.z, z)
  }
  // Plates at the north and the south rim are wider than their arrows stand apart: each one more on a side
  // may have to step further out (`clearOfPlates`), and the fit keeps that room.
  const onSide = { w: 0, e: 0, n: 0, s: 0 }
  for (const arrow of arrows) {
    const y = layerElevation(doc, arrow.layerId ?? doc.groundLayerId)
    take(arrow.inner.x, y, arrow.inner.z)
    take(arrow.outer.x, y, arrow.outer.z)
    const wide = widthOf(arrow.drawn) * units
    const high = (PLATE.height + onSide[arrow.side] * PLATE_STEP) * units
    onSide[arrow.side] += 1
    const out = arrow.side === 'w' || arrow.side === 'n' ? -1 : 1
    if (arrow.side === 'w' || arrow.side === 'e') {
      // Above the line, from the end nearer the drawing outward (`plateBoxAt`): north of it in the flat view.
      take(arrow.inner.x + out * wide, y, arrow.inner.z - PLATE.above * units - high)
    } else {
      // Beyond the outer end, centred on the arrow.
      const off = PLATE.off * units
      take(arrow.outer.x - wide / 2, y, arrow.outer.z + out * (off + high))
      take(arrow.outer.x + wide / 2, y, arrow.outer.z + out * (off + high))
    }
  }
  return box
}

/**
 * How many units of the diagram a pixel will be once a fit of `box` with these arrows has landed on a stage
 * of this size: the plates are fixed in pixels, so the room they need in the diagram depends on the very
 * scale the fit is working out. Worked out from what the fit keeps free round its content (its padding and
 * the bars' strips); a fair guess is enough, the fit's own padding takes up the rest.
 */
export function unitsAPixel(box: Box3, arrows: readonly RimArrow[], stage?: { width: number; height: number }, widthOf: PlateMeasure = guessPlate): number {
  if (!stage || !(stage.width > 0) || !(stage.height > 0)) return UNITS_A_PIXEL
  let minX = box.min.x
  let maxX = box.max.x
  let minZ = box.min.z
  let maxZ = box.max.z
  // What the plates take of the stage, in pixels, whatever the scale: beside the drawing at the west and the
  // east, above and below it at the north and the south.
  const room = { w: 0, e: 0, n: 0, s: 0 }
  for (const arrow of arrows) {
    const across = arrow.side === 'w' || arrow.side === 'e'
    // A plate at the west or the east lies over its own arrow: only the arrow's inner end counts beside it.
    for (const end of across ? [arrow.inner] : [arrow.inner, arrow.outer]) {
      minX = Math.min(minX, end.x)
      maxX = Math.max(maxX, end.x)
      minZ = Math.min(minZ, end.z)
      maxZ = Math.max(maxZ, end.z)
    }
    // At the north and the south each plate more on a side may step further out.
    room[arrow.side] = across ? Math.max(room[arrow.side], widthOf(arrow.drawn)) : (room[arrow.side] === 0 ? PLATE.height + PLATE.off : room[arrow.side] + PLATE_STEP)
  }
  // As the fit reckons (`frameCorners`): the content grown by its padding fills the stage across, and keeps
  // clear of the bars' strips up and down.
  const growX = 1 + 2 * FIT_PADDING
  const growY = Math.max(growX, stage.height / Math.max(stage.height - 2 * BARS, 1))
  const wide = stage.width / growX - room.w - room.e
  const high = stage.height / growY - room.n - room.s
  const scale = Math.min(wide / Math.max(maxX - minX, 1), high / Math.max(maxZ - minZ, 1), MOST_SCALE)
  return 1 / Math.max(scale, LEAST_SCALE)
}

/** What a fit of everything keeps free round its content, as a share of its size (`FIT_PADDING.content`), and the bars' strips, in pixels (`BAR_ROOM`). */
const FIT_PADDING = 0.06
const BARS = 56
/** A fit of everything lands between these scales. */
const MOST_SCALE = 2
const LEAST_SCALE = 0.05

let told: { doc: ArchDocument; arrows: readonly RimArrow[]; widthOf: PlateMeasure; still: () => boolean } | null = null

/**
 * The stage's layer says what it draws of the rim now: the open diagram and its arrows, or null for nothing;
 * how wide it paints a plate, where it can measure one; and `still`, asked again at the moment of a fit: a
 * capture frames its picture in the very step that begins it, before the layer has heard, and must find no rim.
 */
export function tellRim(doc: ArchDocument | null, arrows: readonly RimArrow[] = [], widthOf: PlateMeasure = guessPlate, still: () => boolean = () => true): void {
  told = doc && arrows.length > 0 ? { doc, arrows, widthOf, still } : null
}

/** Whether the stage's layer has said that it draws a rim (whatever a capture hides of it meanwhile). */
export function rimTold(): boolean {
  return told !== null
}

let fits = 0

/** How many fits of everything have taken the rim in so far: whoever watches the camera sees when one more has. */
export function rimFits(): number {
  return fits
}

/** The box round the rim arrows that are drawn, or null when none is. */
export function rimBox(units = UNITS_A_PIXEL): Box3 | null {
  return told && told.still() ? boxOfRim(told.doc, told.arrows, units, told.widthOf) : null
}

/**
 * The box a fit frames, with the rim taken in: for a fit of everything only, and only while rim arrows are
 * drawn. Otherwise the very box it was handed. `stage` is the part of the stage the fit goes into: the plates
 * get the room they need at the scale that fit lands at.
 */
export function withRim(box: Box3, everything: boolean, stage?: { width: number; height: number }): Box3 {
  if (!everything || !told || !told.still()) return box
  const rim = rimBox(unitsAPixel(box, told.arrows, stage, told.widthOf))
  if (!rim) return box
  fits += 1
  return {
    min: { x: Math.min(box.min.x, rim.min.x), y: Math.min(box.min.y, rim.min.y), z: Math.min(box.min.z, rim.min.z) },
    max: { x: Math.max(box.max.x, rim.max.x), y: Math.max(box.max.y, rim.max.y), z: Math.max(box.max.z, rim.max.z) },
  }
}
