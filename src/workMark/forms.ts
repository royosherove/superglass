import type { MarkForm } from '../model/types'

/**
 * The forms a mark may give its tile (`WorkMark.form`), as numbers that both painters read: the stage's shader
 * (scene/factory/itemMeshes.ts) and the small picture of a mark on the page (ui/workMark/MarkTile.tsx). In
 * half-sizes of a tile, y upward: the tile every piece of work has is the square from -1 to 1 with rounded
 * corners. A dot is the circle in that square. The diamond and the triangle reach past its sides, no further
 * than the ring of the followed piece still has room round them (the tile's quad ends at 1.5). There is no
 * square with sharp corners: at the size a run draws a tile it is not told
 * from the tile as it comes, and a file that names it is read as that tile.
 */

/** How round the corners of the tile every piece of work has are. */
export const TILE_CORNER = 0.26
/** From the middle of the glyph on that tile to its edge. */
export const TILE_GLYPH_HALF = 0.7
/** The diamond, from its middle to each of its four tips. */
export const DIAMOND_REACH = 1.15
/** Half the base of the triangle: equilateral, its point up, as tall as the tile. */
export const TRIANGLE_HALF_BASE = 2 / Math.sqrt(3)
/** The triangle's middle lies this far under the tile's: a third of the way up from its base. Its glyph is printed there. */
export const TRIANGLE_MIDDLE_DOWN = 1 / 3

/** From the middle of the glyph to its edge on each form: as large as stays inside the form, clear of its rim. */
export const GLYPH_HALF: Readonly<Record<MarkForm, number>> = { dot: 0.62, diamond: 0.5, triangle: 0.44 }

/** The number a form rides to the shader as. 0 is the tile as it comes; 2 was the square's and is no form's now: the forms that stay keep theirs. */
export const FORM_CODE: Readonly<Record<MarkForm, number>> = { dot: 1, diamond: 3, triangle: 4 }

/**
 * A tile's ring and its form as the one number the shader reads of both: 1 where the tile wears the ring of the
 * followed piece, and twice its form's code on top. A tile as it comes is 0 or 1, as it always was.
 */
export function ringAndForm(ring: boolean, form: MarkForm | undefined): number {
  return (ring ? 1 : 0) + 2 * (form === undefined ? 0 : FORM_CODE[form])
}
