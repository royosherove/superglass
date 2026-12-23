/**
 * The words of the command that fills the selected shapes with a picture (./pictureFillCommand.ts): its one id,
 * its title, the second line of its row, the words it is found by, and why it is greyed. This file imports
 * nothing, so that whatever shows the command by another door reads the same words.
 */

export const PICTURE_FILL_COMMAND = 'style.picture'
export const FILL_WITH_A_PICTURE = 'Fill with a picture…'
export const PICTURE_FILL_HINT = 'A picture from your computer, repeated on each selected shape or zone'
export const PICTURE_FILL_KEYWORDS = 'texture pattern tiled image photo repeat'
export const NO_SHAPE_FOR_A_PICTURE = 'Select a shape first'
export const NO_PICTURE_HERE = 'No selected shape takes a picture: a plain shape or a zone does'

/**
 * The words of the row "Picture" of the Design tab (src/ui/inspector/PictureFillRow.tsx): its label, what stands
 * where the shown shapes differ, and what a listener hears of its width and of its button.
 */
export const PICTURE_ROW = 'Picture'
export const PICTURES_DIFFER = 'Mixed'
export const SHAPE_TILE_SIZE = 'Tile size of the picture on the selected shapes'
export const REMOVE_SHAPE_PICTURE = 'Remove the picture from the selected shapes'

/** What the row says where `count` of the `of` shown shapes that name a picture are of a kind that draws none. */
export function showsItsColour(count: number, of: number): string {
  if (count < of) return count === 1 ? 'One of these shapes is of a kind that shows its colour, not the picture' : `${count} of these shapes are of a kind that shows its colour, not the picture`
  return of === 1 ? 'This kind of shape shows its colour, not the picture' : 'Shapes of these kinds show their colour, not the picture'
}

/**
 * What the row says where a shown shape or zone has a picture and its fill says a gradient: no gradient is drawn
 * there, whether the file of the picture is here or not. `of`: how many shapes the row shows.
 */
export function gradientNotDrawn(of: number): string {
  return of === 1 ? 'The gradient is not drawn while this shape has a picture' : 'A gradient is not drawn on a shape that has a picture'
}
