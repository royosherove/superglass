import type { Rect2 } from '../model/geometry'
import { sheetBoxKept, sheetGlowOf, sheetGlowTooFaint, sheetKept, sheetShapeOf, sheetTintOf } from '../model/layerSheet'
import type { SheetBox, SheetShape } from '../model/layerSheet'
import { tidy } from '../model/lineUp'
import { rectSheetBox, sheetBoxRect, sheetPlaces } from '../model/sheetPlace'
import type { ArchDocument, Layer } from '../model/types'

/**
 * What a layer keeps of the size, the outline, the worn colour and the glowing edge of its sheet (model/layerSheet.ts), as the
 * outline of a drawing, the list of its changes and a refusal of an operation say it. A word of an outline is said only where this
 * build draws it: a file may keep any short word, and such a word is never said by its letters. The size of a
 * sheet is said as the 3D view draws it, which is larger than the box that the layer keeps where a shape or the
 * outline needs the room, in three decimals at the most; a box that is to be sent is written with every digit.
 * A glowing edge is said by its strength as the 3D view draws it, in three decimals at the most.
 */

/** What of a diagram says how the sheets of its layers are drawn: its shapes and the grid of its drawing. */
export type SheetDrawnIn = Pick<ArchDocument, 'nodes' | 'settings'>

/**
 * The sheet of a layer that keeps `box`, as the 3D view draws it: the model's one reckoning (`sheetPlaces`), which
 * draws a kept box the same whichever way the sheets that keep none are fitted.
 */
export function sheetDrawnOf(layer: Layer, box: SheetBox, drawing: SheetDrawnIn): Rect2 {
  return sheetPlaces({ layers: [layer], nodes: drawing.nodes, settings: drawing.settings }, true).layers.get(layer.id) ?? sheetBoxRect(box)
}

/** A kept word that this build does not draw. */
const NOT_DRAWN = 'not drawn'

/** The outline that a layer keeps: the word where this build draws it, `NOT_DRAWN` for any other word, null where the layer keeps none. */
function outlineKept(layer: Layer): SheetShape | typeof NOT_DRAWN | null {
  if (layer.sheetShape === undefined) return null
  const drawn = sheetShapeOf(layer)
  return drawn === layer.sheetShape ? drawn : NOT_DRAWN
}

/** A box as the field "sheet" of an operation takes it. */
export function sheetBoxWritten(box: SheetBox): string {
  return `{ "x": ${box.x}, "z": ${box.z}, "width": ${box.width}, "depth": ${box.depth} }`
}

/** The size of the sheet of a layer that keeps `box` and where its middle lies, as the sheet is drawn. */
function sizeSaid(layer: Layer, box: SheetBox, drawing: SheetDrawnIn): string {
  const drawn = rectSheetBox(sheetDrawnOf(layer, box, drawing))
  return `${tidy(drawn.width)} x ${tidy(drawn.depth)} around ${tidy(drawn.x)},${tidy(drawn.z)}`
}

/** The most decimals that the number of a glowing edge is said with before it is said as it is kept. */
const MOST_DECIMALS = 17

/**
 * The number of a glowing edge as it is said: three decimals, as every measure of a sheet. Where three decimals would say a number that is too faint to
 * show, which updateLayer refuses, one decimal more until the number said shows: 0.0041 is said whole, so that it can be sent back as it is read.
 */
function glowSaid(glow: number): number {
  let said = tidy(glow)
  for (let decimals = 4; sheetGlowTooFaint(said) && decimals <= MOST_DECIMALS; decimals++) said = Number(glow.toFixed(decimals))
  return sheetGlowTooFaint(said) ? glow : said
}

/** The glowing edge of the sheet of a layer: "a glowing edge of 0.6". Null where the edge does not glow. */
function edgeSaid(layer: Layer): string | null {
  const glow = sheetGlowOf(layer)
  return glow > 0 ? `a glowing edge of ${glowSaid(glow)}` : null
}

/** How much more of its colour the sheet of a layer wears: "wearing 0.6 more of its colour". A sheet that is not solid shows none of it, and that is said. Null where it wears no more. */
function tintSaid(layer: Layer): string | null {
  const tint = sheetTintOf(layer)
  if (tint === 0) return null
  return `wearing ${tint} more of its colour${sheetKept(layer).solid === undefined ? ' once it is solid' : ''}`
}

/**
 * The part of a layer's line in the outline of a drawing that says its sheet: "circle sheet", "sheet of 400 x 300
 * around 20,-40", "sheet wearing 0.4 more of its colour", "sheet with a glowing edge of 0.6", or all in one. Null
 * for a layer that keeps none of the four. `drawing`: the diagram of the layer.
 */
export function sheetKeptSaid(layer: Layer, drawing: SheetDrawnIn): string | null {
  const box = sheetBoxKept(layer)
  const outline = outlineKept(layer)
  const edge = edgeSaid(layer)
  const tint = tintSaid(layer)
  if (!box && outline === null && edge === null && tint === null) return null
  const word = outline === null || outline === NOT_DRAWN ? '' : `${outline} `
  const notDrawn = outline === NOT_DRAWN ? ' with an outline this version does not draw' : ''
  return `${word}sheet${box ? ` of ${sizeSaid(layer, box, drawing)}` : ''}${tint ? ` ${tint}` : ''}${notDrawn}${edge ? ` ${notDrawn ? 'and' : 'with'} ${edge}` : ''}`
}

/** The one line that says how the glowing edge of the sheet of a layer changed; none where its strength stands. */
function edgeChange(old: Layer, layer: Layer, name: string): string[] {
  const [was, glow] = [sheetGlowOf(old), sheetGlowOf(layer)]
  if (was === glow) return []
  if (glow === 0) return [`took the glowing edge off the sheet of layer ${name}`]
  return [was === 0 ? `gave the sheet of layer ${name} a glowing edge of ${glowSaid(glow)}` : `changed the glowing edge of the sheet of layer ${name} to ${glowSaid(glow)}`]
}

/** The one line that says how the colour that the sheet of a layer wears changed; none where it stands. */
function tintChange(old: Layer, layer: Layer, name: string): string[] {
  const tint = sheetTintOf(layer)
  if (sheetTintOf(old) === tint) return []
  return [tint === 0 ? `gave the sheet of layer ${name} the quiet wash of its colour again` : `made the sheet of layer ${name} wear ${tint} more of its colour`]
}

/**
 * What changed of the sheet that a layer keeps, one line for its outline, one for its box, one for the colour it wears and one for its glowing edge. `name`: the layer as
 * the lines around these say it. `drawing`: the diagram of the layer as it is now. A box is said where the layer
 * keeps another than before; a sheet that is drawn larger because a shape moved is said by the outline of the
 * drawing, as the sheet of a layer that keeps no box is.
 */
export function sheetKeptChanges(old: Layer, layer: Layer, name: string, drawing: SheetDrawnIn): string[] {
  const lines: string[] = []
  const outline = outlineKept(layer)
  // Two words that this build does not draw read alike here: the words themselves say whether one took the place of the other.
  if (outline !== outlineKept(old) || (outline === NOT_DRAWN && layer.sheetShape !== old.sheetShape)) {
    lines.push(`changed the outline of the sheet of layer ${name} to ${outline === NOT_DRAWN ? 'one this version does not draw' : (outline ?? sheetShapeOf(layer))}`)
  }
  const [was, box] = [sheetBoxKept(old), sheetBoxKept(layer)]
  if (box && (!was || sheetBoxWritten(was) !== sheetBoxWritten(box))) lines.push(`set the sheet of layer ${name} to ${sizeSaid(layer, box, drawing)}`)
  if (was && !box) lines.push(`let the sheet of layer ${name} fit its shapes again`)
  return [...lines, ...tintChange(old, layer, name), ...edgeChange(old, layer, name)]
}
