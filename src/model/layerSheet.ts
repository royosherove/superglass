import { glowOf, HALO_GONE } from '../look/glow'
import type { ID, Layer } from './types'

/**
 * What a layer keeps of its sheet in the 3D view, and how that is said. A layer keeps a number (`Layer.solid`,
 * above 0: how solid its sheet is), or that it is outline only (`Layer.outlineOnly`: no surface, a striped
 * edge), or nothing: the see-through sheet every layer starts with. Never both. Pure, so that a file's reader,
 * an operation, the outline and the diff a script reads, and the Layers pane keep it and say it by these lines.
 *
 * Apart from how its sheet looks, a layer may keep the box of its sheet (`SheetBox`): where the sheet lies and
 * how large it is.
 *
 * And a layer may keep the outline of its sheet (`SheetShape`) as one word: no word is the square.
 *
 * And a layer may keep how strongly the edge of its sheet glows (`Layer.sheetGlow`): no number is no glowing edge.
 *
 * And a layer may keep how much more of its colour its solid sheet wears (`Layer.sheetTint`): no number is the
 * quiet wash.
 *
 * A copy of a layer in another diagram (`layerCopied`) takes the look, the outline, the glowing edge and the
 * colour that the sheet wears, and not the box.
 */

/** What a layer keeps of its sheet: nothing (the see-through sheet), a number, or that it is outline only. Never both. */
export type SheetKept = Pick<Layer, 'solid' | 'outlineOnly'>

/** The box of a sheet on the plane of its layer: its middle and its size. */
export interface SheetBox {
  x: number
  z: number
  width: number
  depth: number
}

/** The four numbers a layer keeps of that box, by their names in a file, in the order they are written there. */
export const SHEET_BOX_NAMES = ['sheetDepth', 'sheetWidth', 'sheetX', 'sheetZ'] as const

/** The outlines that a sheet can have, in the order in which they are offered. The first is that of a layer that keeps no word. */
export const SHEET_SHAPES = ['square', 'rounded', 'circle', 'diamond', 'hexagon'] as const

/** The outline of a sheet. */
export type SheetShape = (typeof SHEET_SHAPES)[number]

/** The sheet with no surface, as it is called wherever it is said. */
export const OUTLINE_ONLY = 'outline only'

/**
 * What a layer keeps, read from something that may say more than a layer may keep: a number above 0 alone (a
 * file that says both is read as its number, which is what every build from before "outline only" draws from
 * the same file), else that it is outline only, else nothing.
 */
export function sheetKept(of: SheetKept): SheetKept {
  if (typeof of.solid === 'number' && of.solid > 0) return { solid: of.solid }
  return of.outlineOnly ? { outlineOnly: true } : {}
}

/** Makes a layer keep that of its sheet and nothing else: the one writer of the two fields. */
export function keepSheet(layer: Layer, of: SheetKept): void {
  const { solid, outlineOnly } = sheetKept(of)
  if (solid === undefined) delete layer.solid
  else layer.solid = solid
  if (outlineOnly) layer.outlineOnly = true
  else delete layer.outlineOnly
}

/** The box that a layer keeps of its sheet, or null where it keeps none: four numbers or nothing. */
export function sheetBoxKept(layer: Pick<Layer, (typeof SHEET_BOX_NAMES)[number]>): SheetBox | null {
  const { sheetX: x, sheetZ: z, sheetWidth: width, sheetDepth: depth } = layer
  return x === undefined || z === undefined || width === undefined || depth === undefined ? null : { x, z, width, depth }
}

/** A copy of the layer that keeps no box of its sheet: a copy made for another diagram has its sheet worked out from what went with it. */
export function withoutSheetBox(layer: Layer): Layer {
  const copy = { ...layer }
  keepSheetBox(copy, null)
  return copy
}

/** Makes a layer keep that box of its sheet, or none (null): the one writer of the four numbers. */
export function keepSheetBox(layer: Layer, box: SheetBox | null): void {
  if (!box) {
    for (const name of SHEET_BOX_NAMES) delete layer[name]
    return
  }
  layer.sheetDepth = box.depth
  layer.sheetWidth = box.width
  layer.sheetX = box.x
  layer.sheetZ = box.z
}

/** The outline that the sheet of a layer is drawn in: the word that the layer keeps where this build knows it, else the square. */
export function sheetShapeOf(layer: Pick<Layer, 'sheetShape'>): SheetShape {
  return SHEET_SHAPES.find((shape) => shape === layer.sheetShape) ?? 'square'
}

/** Makes a layer keep that outline of its sheet, or none (the square): the one writer of the word. */
export function keepSheetShape(layer: Layer, shape: string | undefined): void {
  if (shape === undefined || shape === SHEET_SHAPES[0]) delete layer.sheetShape
  else layer.sheetShape = shape
}

/** True for a glow that the edge of a sheet could not show: a number over 0 that is not over the least of a halo. */
export function sheetGlowTooFaint(glow: number): boolean {
  return glow > 0 && !(glow > HALO_GONE)
}

/** A number as the glow of an edge: inside the bounds of every glow (src/look/glow.ts), and 0 for what is too faint to show. */
function edgeGlow(glow: number | undefined): number {
  const within = glowOf({ glow })
  return sheetGlowTooFaint(within) ? 0 : within
}

/**
 * How strongly the edge of a layer's sheet glows, 0 … 1: the number that the layer keeps, inside the bounds of
 * every glow, and 0 where it keeps none or one that is too faint to show. Whoever draws the edge asks here.
 */
export function sheetGlowOf(layer: Pick<Layer, 'sheetGlow'>): number {
  return edgeGlow(layer.sheetGlow)
}

/**
 * Makes a layer keep that glow of the edge of its sheet, or none (nothing, 0, a number too faint to show, or what
 * is no finite number): the one writer of the number.
 */
export function keepSheetGlow(layer: Layer, glow: number | undefined): void {
  const kept = edgeGlow(glow)
  if (kept > 0) layer.sheetGlow = kept
  else delete layer.sheetGlow
}

/** The least and the most that a sheet can wear more of its colour. */
export const SHEET_TINT_BOUNDS = { least: 0, most: 1 } as const

/**
 * How much more of its colour the sheet of a layer wears where it is solid, 0 … 1, in hundredths, as the slider and
 * the outline say it: 0 where the layer keeps no number. Whoever draws the sheet asks here.
 */
export function sheetTintOf(layer: Pick<Layer, 'sheetTint'>): number {
  const { sheetTint } = layer
  return typeof sheetTint === 'number' && sheetTint > 0 ? Math.round(Math.min(SHEET_TINT_BOUNDS.most, sheetTint) * 100) / 100 : 0
}

/** Makes the sheet of a layer wear that much more of its colour, or no more (nothing, 0, or what is no finite number): the one writer of the number. */
export function keepSheetTint(layer: Layer, tint: number | undefined): void {
  if (tint !== undefined && Number.isFinite(tint) && tint > 0) layer.sheetTint = Math.min(SHEET_TINT_BOUNDS.most, tint)
  else delete layer.sheetTint
}

/**
 * The copy of a layer that another diagram gains, under that id: its name and its colour, shown and unlocked, with
 * the look, the outline, the glowing edge and the worn colour of its sheet. Not the box that the layer keeps of its sheet: the sheet
 * of the copy is worked out from what went with it.
 */
export function layerCopied(layer: Layer, id: ID): Layer {
  const copy: Layer = { id, name: layer.name, visible: true, locked: false, color: layer.color, ...sheetKept(layer) }
  keepSheetShape(copy, layer.sheetShape)
  keepSheetGlow(copy, layer.sheetGlow)
  keepSheetTint(copy, layer.sheetTint)
  return copy
}

/**
 * A sheet that is not the see-through one, in the pane's words and rounding: "outline only" where nothing of it
 * is drawn but its edge, "solid" from 99.5%, else how solid ("60% solid"). Null for the see-through sheet, and
 * for a number under half a percent.
 */
export function sheetMark(layer: SheetKept): string | null {
  if (layer.outlineOnly) return OUTLINE_ONLY
  const percent = typeof layer.solid === 'number' && layer.solid > 0 ? Math.round(Math.min(1, layer.solid) * 100) : 0
  if (percent <= 0) return null
  return percent >= 100 ? 'solid' : `${percent}% solid`
}
